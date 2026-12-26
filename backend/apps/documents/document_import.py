import uuid

from config.exceptions import Conflict
from django.http import JsonResponse
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.services import record_activity
from apps.accounts.models import User
from apps.documents.models import Document, DocumentProjection
from apps.workspaces.models import WorkspaceMembership, WorkspaceRole


def _import_document_yjs(yjs_state: str, title: str, workspace_id: str, collection_id: str, actor: User) -> Document:
    """Importa un documento Yjs desde el modo invitado a la base de datos."""
    from apps.documents.views import accessible_documents
    
    # Verificar que el actor tenga membership en el workspace
    workspace_membership = WorkspaceMembership.objects.select_related("user")\
        .filter(workspace_id=workspace_id, user=actor).first()
    
    if not workspace_membership:
        from config.exceptions import Conflict
        raise Conflict("Usuario no es miembro de este workspace")
    
    workspace = workspace_membership.workspace
    
    # Verificar que no exista un documento con mismo título en la colección
    existing = Document.objects.filter(
        workspace_id=workspace_id,
        collection_id=collection_id,
        title=title,
        deleted_at__isnull=True,
    ).first()
    
    if existing:
        from config.exceptions import Conflict
        raise Conflict(f"Ya existe un documento llamado '{title}' en esta colección.")
    
    # Crear documento
    from django.utils import timezone
    from uuid import uuid4
    
    document_id = uuid4()
    
    document = Document(
        id=document_id,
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
    
    # Crear proyección vacía
    DocumentProjection.objects.update_or_create(
        document=document,
        defaults={
            "data": {"schemaVersion": 1},
            "plain_text": title,
        },
    )
    
    # Registrar actividad
    record_activity(
        workspace=document.workspace,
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
        title = request.data.get("title", "Sin título")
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
        
        actor = request.user
        
        try:
            document = _import_document_yjs(
                yjs_state=yjs_state,
                title=title,
                workspace_id=workspace_id,
                collection_id=collection_id,
                actor=actor,
            )
        except Conflict as exc:
            return Response(
                {"error": [str(exc)]},
                status=status.HTTP_409_CONFLICT,
            )
        
        record_activity(
            workspace=document.workspace,
            actor=actor,
            verb="document.imported",
            target_type="document",
            target_id=str(document.id),
        )
        
        return Response(
            {
                "id": str(document.id),
                "title": document.title,
                "message": "Documento importado exitosamente a tu cuenta.",
            },
            status=status.HTTP_201_CREATED,
        )

