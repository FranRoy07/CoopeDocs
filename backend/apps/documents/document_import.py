import base64
import binascii
import uuid

from config.exceptions import Conflict
from config.throttling import CreationRateThrottle, ImportRateThrottle, MutationRateThrottle
from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.activity.services import record_activity
from apps.documents.models import Collection, Document, DocumentProjection, DocumentState
from apps.documents.views import require_editor
from apps.workspaces.models import Workspace


def _bad_request(message: str) -> Response:
    return Response({"error": [message]}, status=status.HTTP_400_BAD_REQUEST)


def _parse_uuid(value, field_name: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError) as exc:
        raise ValidationError({field_name: ["Identificador no válido."]}) from exc


def _decode_yjs_state(yjs_state: str) -> bytes:
    max_chars = getattr(settings, "IMPORT_MAX_YJS_STATE_CHARS", 1_500_000)
    if not isinstance(yjs_state, str):
        raise ValueError("El estado Yjs debe ser texto en base64.")
    if len(yjs_state) > max_chars:
        raise ValueError("El estado Yjs supera el tamaño máximo permitido.")
    try:
        padded = yjs_state + "=" * (-len(yjs_state) % 4)
        yjs_bytes = base64.b64decode(padded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("El estado Yjs no es válido.") from exc
    if not yjs_bytes:
        raise ValueError("El estado Yjs no es válido.")
    return yjs_bytes


def _import_document_yjs(
    yjs_state: str,
    title: str,
    workspace_id: str,
    collection_id: str,
    actor: User,
    plain_text: str = "",
) -> Document:
    """Importa un documento Yjs desde el modo invitado a la base de datos."""
    workspace_uuid = _parse_uuid(workspace_id, "workspaceId")
    collection_uuid = _parse_uuid(collection_id, "collectionId")
    yjs_bytes = _decode_yjs_state(yjs_state)
    require_editor(actor, workspace_uuid)
    normalized_text = (plain_text or "").strip()[:200_000]

    # Bloquea la fila del workspace para serializar importaciones concurrentes
    # y evitar duplicados por carrera (TOCTOU) en PostgreSQL.
    with transaction.atomic():
        workspace = Workspace.objects.select_for_update().filter(id=workspace_uuid).first()
        if not workspace:
            raise Conflict("Workspace no disponible")
        if not Collection.objects.filter(id=collection_uuid, workspace_id=workspace_uuid).exists():
            raise ValidationError({"collectionId": ["La colección no pertenece a este workspace."]})

        existing = Document.objects.filter(
            workspace_id=workspace_uuid,
            collection_id=collection_uuid,
            title=title,
            deleted_at__isnull=True,
        ).first()
        if existing:
            raise Conflict(f"Ya existe un documento llamado '{title}' en esta colección.")

        document = Document(
            workspace_id=workspace_uuid,
            collection_id=collection_uuid,
            title=title,
            origin="client",  # Importado desde cliente/guest
            status="active",
            created_by=actor,
        )
        try:
            document.save()
        except IntegrityError as exc:
            raise Conflict("Error al guardar documento. Intente nuevamente.") from exc

        DocumentState.objects.create(
            document=document,
            yjs_state=yjs_bytes,
            revision=0,
            content_schema_version=1,
            content_epoch=1,
        )

        DocumentProjection.objects.update_or_create(
            document=document,
            defaults={
                "data": {"schemaVersion": 1, "title": title},
                "plain_text": normalized_text or title,
            },
        )

        record_activity(
            workspace=workspace,
            actor=actor,
            verb="document.imported",
            target_type="document",
            target_id=str(document.id),
        )
    return document


class DocumentImportView(APIView):
    """Importa un documento desde modo invitado a la base de datos."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ImportRateThrottle, MutationRateThrottle, CreationRateThrottle]

    def post(self, request, *args, **kwargs):
        yjs_state = request.data.get("yjsState")
        raw_title = request.data.get("title")
        raw_plain_text = request.data.get("plainText")
        collection_id = request.data.get("collectionId")
        workspace_id = request.data.get("workspaceId")

        if not yjs_state:
            return Response(
                {"error": ["El campo yjsState es obligatorio."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not all([collection_id, workspace_id]):
            return Response(
                {"error": ["Faltan collectionId o workspaceId."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if raw_title is not None and not isinstance(raw_title, str):
            return _bad_request("El título debe ser texto.")
        title = (raw_title or "Sin título").strip() or "Sin título"
        max_title = Document._meta.get_field("title").max_length
        if len(title) > max_title:
            return _bad_request(f"El título no puede superar {max_title} caracteres.")

        if raw_plain_text is not None and not isinstance(raw_plain_text, str):
            return _bad_request("El texto del documento debe ser texto plano.")
        plain_text = raw_plain_text or ""

        try:
            document = _import_document_yjs(
                yjs_state=yjs_state,
                title=title,
                workspace_id=workspace_id,
                collection_id=collection_id,
                actor=request.user,
                plain_text=plain_text,
            )
        except ValidationError as exc:
            messages = []
            for value in exc.detail.values():
                messages.extend(value if isinstance(value, list) else [str(value)])
            return Response({"error": messages}, status=status.HTTP_400_BAD_REQUEST)
        except ValueError as exc:
            return _bad_request(str(exc))
        except Conflict as exc:
            return Response(
                {"error": [str(exc)]},
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            {
                "id": str(document.id),
                "title": document.title,
                "message": "Documento importado exitosamente a tu cuenta.",
            },
            status=status.HTTP_201_CREATED,
        )
