import uuid
from datetime import timedelta

from config.collaboration import notify_collaboration
from config.exceptions import Conflict
from django.conf import settings
from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db import connection, transaction
from django.db.models import F, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.activity.services import record_activity
from apps.documents.models import Document

MAX_SEARCH_QUERY_LENGTH = 200
MAX_SEARCH_RESULTS = 20
MAX_SNIPPET_LENGTH = 220


def notify_document_access_changed(document_id, reason: str) -> None:
    transaction.on_commit(
        lambda: notify_collaboration(
            f"/internal/v1/documents/{document_id}/access-changed",
            {
                "documentId": str(document_id),
                "eventId": str(uuid.uuid4()),
                "reason": reason,
            },
        )
    )


def trash_purge_after(document: Document) -> str:
    return (document.deleted_at + timedelta(days=settings.TRASH_RETENTION_DAYS)).isoformat()


def _purge_documents(documents, actor=None) -> int:
    """Borrado definitivo explícito o por vencimiento: registra evento y cascada."""
    count = 0
    for document in documents:
        with transaction.atomic():
            record_activity(
                workspace=document.workspace,
                actor=actor,
                verb="document.purged",
                target_type="document",
                target_id=str(document.id),
                reason="expired" if actor is None else "explicit",
            )
            document.delete()
        count += 1
    return count


def purge_expired_trash(workspace_id=None, actor=None) -> int:
    cutoff = timezone.now() - timedelta(days=settings.TRASH_RETENTION_DAYS)
    queryset = Document.objects.filter(deleted_at__lte=cutoff)
    if workspace_id is not None:
        queryset = queryset.filter(workspace_id=workspace_id)
    return _purge_documents(list(queryset.select_related("workspace")), actor=actor)


def purge_document(document: Document, actor) -> None:
    if document.deleted_at is None:
        raise Conflict("El documento debe estar en la papelera antes de eliminarlo definitivamente.")
    _purge_documents([document], actor=actor)


def _excerpt(text: str, query: str) -> str:
    normalized = " ".join(text.split())
    lowered = normalized.lower()
    terms = [term for term in query.lower().split() if len(term) >= 2]
    position = min((lowered.find(term) for term in terms if lowered.find(term) >= 0), default=-1)
    if position < 0:
        return normalized[:MAX_SNIPPET_LENGTH]
    start = max(0, position - 40)
    end = min(len(normalized), start + MAX_SNIPPET_LENGTH)
    return ("…" if start > 0 else "") + normalized[start:end] + ("…" if end < len(normalized) else "")


def postgres_search_queryset(queryset, query: str):
    """Construye la consulta FTS de PostgreSQL sobre título y proyección."""
    vector = SearchVector("title", weight="A", config="spanish") + SearchVector(
        "projection__plain_text", weight="B", config="spanish"
    )
    search_query = SearchQuery(query, config="spanish", search_type="websearch")
    return queryset.annotate(search=vector, rank=SearchRank(vector, search_query)).filter(
        search=search_query
    )


def search_workspace_documents(user, workspace_id: str, query: str, limit: int = 10) -> dict:
    clean_query = query.strip()[:MAX_SEARCH_QUERY_LENGTH]
    if not clean_query:
        return {"query": "", "results": []}
    limit = max(1, min(limit, MAX_SEARCH_RESULTS))
    queryset = (
        Document.objects.filter(workspace_id=workspace_id, deleted_at__isnull=True)
        .filter(
            Q(workspace__memberships__user=user) | Q(direct_permissions__user=user),
        )
        .select_related("projection", "collection")
        .distinct()
    )
    if connection.vendor == "postgresql":
        queryset = postgres_search_queryset(queryset, clean_query).order_by(
            "-rank", "-updated_at", "id"
        )
    else:
        # SQLite local: filtro equivalente sin ranking; FTS real se ejecuta en PostgreSQL.
        queryset = queryset.filter(
            Q(title__icontains=clean_query) | Q(projection__plain_text__icontains=clean_query)
        ).order_by("-updated_at", "id")

    results = []
    for document in queryset[:limit]:
        plain_text = getattr(getattr(document, "projection", None), "plain_text", "") or ""
        results.append(
            {
                "id": str(document.id),
                "title": document.title or "Sin título",
                "collection": document.collection.name,
                "itemType": document.item_type,
                "snippet": _excerpt(plain_text, clean_query),
                "updatedAt": document.updated_at.isoformat(),
            }
        )
    return {"query": clean_query, "results": results}


def validate_search_params(request) -> tuple[str, int]:
    query = request.query_params.get("q", "").strip()
    if len(query) > MAX_SEARCH_QUERY_LENGTH:
        raise ValidationError(
            {"q": [f"La búsqueda no puede superar {MAX_SEARCH_QUERY_LENGTH} caracteres."]}
        )
    raw_limit = request.query_params.get("limit")
    try:
        limit = int(raw_limit) if raw_limit is not None else 10
    except ValueError as exc:
        raise ValidationError({"limit": ["El límite debe ser un número entero."]}) from exc
    return query, limit
