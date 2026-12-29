import re
import uuid
from datetime import timedelta

from config.collaboration import notify_collaboration
from config.exceptions import Conflict
from django.conf import settings
from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db import connection, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.activity.services import record_activity
from apps.documents.models import Document

MAX_SEARCH_QUERY_LENGTH = 200
MAX_SEARCH_RESULTS = 20
MAX_SNIPPET_LENGTH = 220
DEFAULT_PAGE_SIZE = 10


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


def trash_retention_days() -> int:
    try:
        from apps.adminpanel.models import SystemConfig

        configured = (
            SystemConfig.objects.filter(pk=1).values_list("trash_retention_days", flat=True).first()
        )
        if configured and configured > 0:
            return int(configured)
    except Exception:
        pass
    return settings.TRASH_RETENTION_DAYS


def trash_purge_after(document: Document) -> str:
    return (document.deleted_at + timedelta(days=trash_retention_days())).isoformat()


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
    cutoff = timezone.now() - timedelta(days=trash_retention_days())
    queryset = Document.objects.filter(deleted_at__lte=cutoff)
    if workspace_id is not None:
        queryset = queryset.filter(workspace_id=workspace_id)
    return _purge_documents(list(queryset.select_related("workspace")), actor=actor)


def purge_document(document: Document, actor) -> None:
    if document.deleted_at is None:
        raise Conflict(
            "El documento debe estar en la papelera antes de eliminarlo definitivamente."
        )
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
    return (
        ("…" if start > 0 else "") + normalized[start:end] + ("…" if end < len(normalized) else "")
    )


def _highlight_text(text: str, query: str) -> str:
    """Resalta términos de búsqueda en el texto usando <mark> de forma segura."""
    if not text or not query:
        return text or ""
    terms = sorted(
        {term for term in query.lower().split() if len(term) >= 2}, key=len, reverse=True
    )
    if not terms:
        return text

    # Escapar HTML primero para no inyectar markup desde contenido.
    escaped = (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )
    "|".join(
        re.escape(term.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
        for term in terms
    )
    # Los términos vienen del query del usuario (texto plano); buscamos sobre el texto escapado.
    # Construimos patrón sobre términos escapados para coincidencia simple.
    term_patterns = []
    for term in terms:
        escaped_term = (
            term.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace('"', "&quot;")
            .replace("'", "&#39;")
        )
        term_patterns.append(re.escape(escaped_term))
    if not term_patterns:
        return escaped
    regex = re.compile("(" + "|".join(term_patterns) + ")", re.IGNORECASE)
    return regex.sub(r"<mark>\1</mark>", escaped)


def postgres_search_queryset(queryset, query: str):
    """Construye la consulta FTS de PostgreSQL sobre título y proyección."""
    vector = SearchVector("title", weight="A", config="spanish") + SearchVector(
        "projection__plain_text", weight="B", config="spanish"
    )
    search_query = SearchQuery(query, config="spanish", search_type="websearch")
    return queryset.annotate(search=vector, rank=SearchRank(vector, search_query)).filter(
        search=search_query
    )


def _apply_common_filters(
    queryset,
    *,
    category: str = "",
    collection_id: str | None = None,
    author: str | None = None,
    date_from: str | None = None,
):
    if category:
        queryset = queryset.filter(collection__name__icontains=category)
    if collection_id:
        queryset = queryset.filter(collection_id=collection_id)
    if author:
        from apps.accounts.models import User

        user_qs = User.objects.filter(email__icontains=author) | User.objects.filter(
            name__icontains=author
        )
        user_ids = list(user_qs.values_list("id", flat=True))
        queryset = queryset.filter(
            Q(created_by_id__in=user_ids) | Q(direct_permissions__user_id__in=user_ids)
        )
    if date_from:
        try:
            # Acepta ISO datetime o fecha YYYY-MM-DD
            if len(date_from) == 10:
                date_val = timezone.datetime.fromisoformat(date_from + "T00:00:00+00:00")
            else:
                date_val = timezone.datetime.fromisoformat(date_from.replace("Z", "+00:00"))
            if timezone.is_naive(date_val):
                date_val = timezone.make_aware(date_val)
            queryset = queryset.filter(created_at__gte=date_val)
        except ValueError:
            pass
    return queryset


def search_workspace_documents(user, workspace_id: str, params: dict) -> dict:
    """Ejecuta búsqueda con filtros múltiples, resaltado y ordenamiento."""
    query = (params.get("query") or "").strip()[:MAX_SEARCH_QUERY_LENGTH]
    category = (params.get("category") or "").strip()
    collection_id = params.get("collection_id") or None
    date_from = params.get("date_from") or None
    author = (params.get("author") or "").strip() or None
    limit = max(1, min(int(params.get("limit", DEFAULT_PAGE_SIZE)), MAX_SEARCH_RESULTS))
    page = max(1, int(params.get("page", 1)))
    per_page = max(1, min(int(params.get("per_page", limit)), MAX_SEARCH_RESULTS))
    order_by = params.get("order_by", "relevance")

    if not query:
        return {"query": "", "results": []}

    queryset = (
        Document.objects.filter(workspace_id=workspace_id, deleted_at__isnull=True)
        .filter(Q(workspace__memberships__user=user) | Q(direct_permissions__user=user))
        .select_related("projection", "collection")
        .distinct()
    )

    if connection.vendor == "postgresql":
        queryset = postgres_search_queryset(queryset, query)
        queryset = _apply_common_filters(
            queryset,
            category=category,
            collection_id=collection_id,
            author=author,
            date_from=date_from,
        )
        if order_by == "date":
            queryset = queryset.order_by("-created_at", "id")
        elif order_by == "name":
            queryset = queryset.order_by("title", "id")
        elif order_by == "visits":
            queryset = queryset.order_by("-updated_at", "id")
        else:
            queryset = queryset.order_by("-rank", "-updated_at", "id")
    else:
        # SQLite local: filtro equivalente sin ranking; FTS real se ejecuta en PostgreSQL.
        queryset = queryset.filter(
            Q(title__icontains=query) | Q(projection__plain_text__icontains=query)
        )
        queryset = _apply_common_filters(
            queryset,
            category=category,
            collection_id=collection_id,
            author=author,
            date_from=date_from,
        )
        if order_by == "date":
            queryset = queryset.order_by("-created_at", "id")
        elif order_by == "name":
            queryset = queryset.order_by("title", "id")
        else:
            # relevance/visits fallback en SQLite
            queryset = queryset.order_by("-updated_at", "id")

    total = queryset.count()
    offset = (page - 1) * per_page
    page_items = list(queryset[offset : offset + per_page])

    results = []
    for document in page_items:
        plain_text = getattr(getattr(document, "projection", None), "plain_text", "") or ""
        snippet_source = plain_text or (document.title or "")
        excerpt = _excerpt(snippet_source, query)
        snippet = _highlight_text(excerpt, query)
        highlighted_title = _highlight_text(document.title or "Sin título", query)
        results.append(
            {
                "id": str(document.id),
                "title": highlighted_title,
                "plainTitle": document.title or "Sin título",
                "collection": document.collection.name if document.collection else "",
                "collectionId": str(document.collection_id) if document.collection_id else None,
                "itemType": document.item_type,
                "snippet": snippet,
                "updatedAt": document.updated_at.isoformat(),
                "createdAt": document.created_at.isoformat()
                if getattr(document, "created_at", None)
                else None,
            }
        )
    return {
        "query": query,
        "results": results,
        "total": total,
        "page": page,
        "perPage": per_page,
    }


def validate_search_params(request) -> dict:
    """Valida parámetros de búsqueda y retorna dict con todos los filtros."""
    query = request.query_params.get("q", "").strip()
    if len(query) > MAX_SEARCH_QUERY_LENGTH:
        raise ValidationError(
            {"q": [f"La búsqueda no puede superar {MAX_SEARCH_QUERY_LENGTH} caracteres."]}
        )

    category = request.query_params.get("category", "").strip()
    collection_id = (
        request.query_params.get("collection_id", "").strip()
        or request.query_params.get("collection", "").strip()
    )
    date_from = (
        request.query_params.get("date_from", "").strip()
        or request.query_params.get("date", "").strip()
    )
    author = request.query_params.get("author", "").strip()

    raw_limit = request.query_params.get("limit")
    raw_per_page = (
        request.query_params.get("per_page") or request.query_params.get("perPage") or raw_limit
    )
    raw_page = request.query_params.get("page", "1")
    try:
        limit = int(raw_limit) if raw_limit is not None else DEFAULT_PAGE_SIZE
    except ValueError as exc:
        raise ValidationError({"limit": ["El límite debe ser un número entero."]}) from exc
    try:
        per_page = int(raw_per_page) if raw_per_page is not None else limit
    except ValueError as exc:
        raise ValidationError(
            {"per_page": ["El tamaño de página debe ser un número entero."]}
        ) from exc
    try:
        page = int(raw_page)
    except ValueError as exc:
        raise ValidationError({"page": ["La página debe ser un número entero."]}) from exc

    order_by = request.query_params.get(
        "order", request.query_params.get("order_by", "relevance")
    ).strip()

    return {
        "query": query,
        "category": category,
        "collection_id": collection_id or None,
        "date_from": date_from or None,
        "author": author or None,
        "limit": max(1, min(limit, MAX_SEARCH_RESULTS)),
        "per_page": max(1, min(per_page, MAX_SEARCH_RESULTS)),
        "page": max(1, page),
        "order_by": order_by
        if order_by in {"relevance", "date", "name", "visits"}
        else "relevance",
    }
