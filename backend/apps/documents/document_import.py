import base64
import binascii

from config.exceptions import Conflict
from django.db import IntegrityError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.services import record_activity
from apps.accounts.models import User
from apps.documents.models import Document, DocumentProjection, DocumentState
from apps.workspaces.models import WorkspaceMembership


def _import_document_yjs(yjs_state: str, title: str, workspace_id: str, collection_id: str, actor: User) -> Document:
    """Importa un documento Yjs desde el modo invitado a la base de datos."""
    workspace_membership = (
        WorkspaceMembership.objects.select_related("workspace")
        .filter(workspace_id=workspace_id, user=actor)
        .first()
    )
    if not workspace_membership:
        raise Conflict("Usuario no es miembro de este workspace")

    workspace = workspace_membership.workspace

    existing = Document.objects.filter(
        workspace_id=workspace_id,
        collection_id=collection_id,
        title=title,
        deleted_at__isnull=True,
    ).first()
    if existing:
        raise Conflict(f"Ya existe un documento llamado '{title}' en esta colección.")

    try:
        # Acepta base64 estándar; el cliente envía Y.encodeStateAsUpdate(...) en base64.
        padded = yjs_state + "=" * (-len(yjs_state) % 4)
        yjs_bytes = base64.b64decode(padded, validate=False)
        if not yjs_bytes and yjs_state:
            # fallback para payloads simples
            yjs_bytes = yjs_state.encode("utf-8")
    except Exception as exc:
        raise Conflict("El estado Yjs no es válido.") from exc

    document = Document(
        workspace_id=workspace_id,
        collection_id=collection_id,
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
            "plain_text": title,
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

    def post(self, request, *args, **kwargs):
        yjs_state = request.data.get("yjsState")
        title = (request.data.get("title") or "Sin título").strip() or "Sin título"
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

        try:
            document = _import_document_yjs(
                yjs_state=yjs_state,
                title=title,
                workspace_id=workspace_id,
                collection_id=collection_id,
                actor=request.user,
            )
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
