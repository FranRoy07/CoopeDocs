from config.exceptions import Conflict
from config.pagination import StandardResultsSetPagination
from config.throttling import CreationRateThrottle, MutationRateThrottle
from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.activity.notifications import notify_user
from apps.activity.services import record_activity
from apps.documents.models import Document, DocumentPermission
from apps.documents.organization import (
    notify_document_access_changed,
    purge_document,
    purge_expired_trash,
    search_workspace_documents,
    trash_purge_after,
    validate_search_params,
)
from apps.documents.views import require_editor, require_member
from apps.workspaces.models import WorkspaceMembership, WorkspaceRole


class WorkspaceTrashView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["trash"])
    def get(self, request, workspace_id):
        role = require_member(request.user, workspace_id)
        purge_expired_trash(workspace_id=workspace_id)
        queryset = (
            Document.objects.filter(workspace_id=workspace_id, deleted_at__isnull=False)
            .filter(
                Q(workspace__memberships__user=request.user)
                | Q(direct_permissions__user=request.user),
            )
            .select_related("deleted_by")
            .distinct()
            .order_by("-deleted_at", "-id")
        )
        page = StandardResultsSetPagination().paginate_queryset(queryset, request, view=self)
        return Response(
            {
                "results": [
                    {
                        "id": str(document.id),
                        "title": document.title or "Sin título",
                        "deletedAt": document.deleted_at.isoformat(),
                        "deletedBy": document.deleted_by.get_full_name()
                        if document.deleted_by
                        else None,
                        "purgeAfter": trash_purge_after(document),
                        "canRestore": role in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR},
                        "canPurge": role == WorkspaceRole.OWNER,
                    }
                    for document in page
                ]
            }
        )


class DocumentTrashRestoreView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["trash"])
    def post(self, request, document_id):
        document = get_object_or_404(
            Document,
            id=document_id,
            deleted_at__isnull=False,
        )
        require_editor(request.user, document.workspace_id)
        document.deleted_at = None
        document.deleted_by = None
        document.status = "active"
        document.save(update_fields=["deleted_at", "deleted_by", "status", "updated_at"])
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="document.restored",
            target_type="document",
            target_id=str(document.id),
        )
        notify_document_access_changed(document.id, "document_restored")
        return Response({"id": str(document.id), "status": "active"})


class DocumentPurgeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["trash"], responses={204: None})
    def delete(self, request, document_id):
        document = get_object_or_404(Document, id=document_id)
        role = require_member(request.user, document.workspace_id)
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede eliminar definitivamente.")
        purge_document(document, actor=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _user_has_workspace_access(user, workspace_id):
    """Check if user has access via membership OR direct permissions on documents."""
    from apps.documents.models import Document
    from apps.workspaces.models import WorkspaceMembership

    has_membership = WorkspaceMembership.objects.filter(
        workspace_id=workspace_id, user=user
    ).exists()
    has_direct = Document.objects.filter(
        workspace_id=workspace_id,
        direct_permissions__user=user,
        deleted_at__isnull=True,
    ).exists()
    return has_membership or has_direct


class WorkspaceSearchView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["search"])
    def get(self, request, workspace_id):
        if not _user_has_workspace_access(request.user, workspace_id):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("No tienes acceso a la búsquedas de este workspace.")
        params = validate_search_params(request)
        return Response(search_workspace_documents(request.user, workspace_id, params))


class DocumentPermissionsView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    @extend_schema(tags=["permissions"])
    def get(self, request, document_id):
        document = get_object_or_404(Document, id=document_id, deleted_at__isnull=True)
        require_member(request.user, document.workspace_id)
        permissions = DocumentPermission.objects.filter(document=document).select_related("user")
        return Response(
            {
                "results": [
                    {
                        "userId": str(permission.user_id),
                        "name": permission.user.get_full_name(),
                        "role": permission.role,
                    }
                    for permission in permissions
                ]
            }
        )

    @extend_schema(tags=["permissions"])
    def post(self, request, document_id):
        document = get_object_or_404(Document, id=document_id, deleted_at__isnull=True)
        role = require_member(request.user, document.workspace_id)
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede otorgar permisos directos.")
        user_id = request.data.get("userId")
        permission_role = request.data.get("role")
        if permission_role not in {"viewer", "commenter", "editor", "owner"}:
            raise ValidationError({"role": ["El rol no es válido."]})
        target = get_object_or_404(User, id=user_id) if user_id else None
        if target is None:
            raise ValidationError({"userId": ["El usuario no existe."]})
        if WorkspaceMembership.objects.filter(
            workspace_id=document.workspace_id,
            user=target,
        ).exists():
            raise Conflict("El usuario ya pertenece al workspace.")

        permission, created = DocumentPermission.objects.update_or_create(
            document=document,
            user=target,
            defaults={"role": permission_role},
        )
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="permission.created",
            target_type="permission",
            target_id=str(permission.id),
            documentId=str(document.id),
            role=permission_role,
        )
        notify_user(
            target,
            verb="permission.created",
            message=(
                f"{request.user.get_full_name()} te dio acceso a "
                f"«{document.title or 'Sin título'}».",
            ),
            actor=request.user,
            workspace=document.workspace,
            url=f"/app/doc/{document.id}",
        )
        notify_document_access_changed(document.id, "permission_changed")
        return Response(
            {
                "userId": str(target.id),
                "name": target.get_full_name(),
                "role": permission.role,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class DocumentPermissionDeleteView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["permissions"], responses={204: None})
    def delete(self, request, document_id, user_id):
        document = get_object_or_404(Document, id=document_id, deleted_at__isnull=True)
        role = require_member(request.user, document.workspace_id)
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede retirar permisos directos.")
        permission = get_object_or_404(DocumentPermission, document=document, user_id=user_id)
        permission.delete()
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="permission.deleted",
            target_type="permission",
            target_id=str(user_id),
            documentId=str(document.id),
        )
        notify_document_access_changed(document.id, "permission_changed")
        return Response(status=status.HTTP_204_NO_CONTENT)
