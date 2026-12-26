from config.pagination import StandardResultsSetPagination
from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.models import ActivityEvent
from apps.documents.models import Collection, Document
from apps.documents.views import member_role, require_member
from apps.workspaces.models import WorkspaceRole

VERB_LABELS = {
    "document.created": "Documento creado",
    "document.renamed": "Documento renombrado",
    "document.trashed": "Documento enviado a la papelera",
    "document.restored": "Documento restaurado",
    "document.purged": "Documento eliminado definitivamente",
    "design.changed": "Diseño de colección actualizado",
    "design.reset": "Diseño de colección restaurado",
    "invitation.created": "Invitación enviada",
    "invitation.revoked": "Invitación revocada",
    "invitation.accepted": "Invitación aceptada",
    "member.role_changed": "Rol de miembro actualizado",
    "member.removed": "Miembro retirado",
    "permission.created": "Permiso directo otorgado",
    "permission.deleted": "Permiso directo retirado",
    "comment.created": "Comentario agregado",
    "snapshot.restored": "Versión restaurada",
}


class WorkspaceActivityView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["activity"])
    def get(self, request, workspace_id):
        role = require_member(request.user, workspace_id)
        accessible_ids = [
            str(value)
            for value in Document.objects.filter(
                workspace_id=workspace_id,
                deleted_at__isnull=True,
            )
            .filter(
                Q(workspace__memberships__user=request.user)
                | Q(direct_permissions__user=request.user),
            )
            .values_list("id", flat=True)
        ]
        visibility = Q(target_type__in={"workspace", "collection", "member"})
        if role == WorkspaceRole.OWNER:
            visibility |= Q(target_type="invitation")
        visibility |= Q(metadata__documentId__in=accessible_ids)
        visibility |= Q(target_type="document", target_id__in=accessible_ids)

        queryset = (
            ActivityEvent.objects.filter(workspace_id=workspace_id)
            .filter(visibility)
            .select_related("actor")
            .order_by("-created_at", "-id")
        )
        page = StandardResultsSetPagination().paginate_queryset(queryset, request, view=self)
        titles = dict(
            Document.objects.filter(id__in=accessible_ids, workspace_id=workspace_id).values_list(
                "id", "title"
            )
        )
        collection_names = dict(
            Collection.objects.filter(workspace_id=workspace_id).values_list("id", "name")
        )
        results = []
        for event in page:
            target = None
            document_id = event.metadata.get("documentId") or (
                event.target_id if event.target_type == "document" else None
            )
            if document_id:
                target = {
                    "id": document_id,
                    "title": titles.get(document_id, "No disponible"),
                    "unavailable": document_id not in titles,
                }
            elif event.target_type == "collection" and event.target_id in collection_names:
                target = {"id": event.target_id, "name": collection_names[event.target_id]}
            results.append(
                {
                    "id": str(event.id),
                    "verb": event.verb,
                    "label": VERB_LABELS.get(event.verb, event.verb),
                    "actor": {
                        "id": str(event.actor_id),
                        "name": event.actor.get_full_name(),
                    }
                    if event.actor
                    else None,
                    "targetType": event.target_type,
                    "target": target,
                    "createdAt": event.created_at.isoformat(),
                }
            )
        return Response({"results": results})
