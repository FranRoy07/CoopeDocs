import uuid

from config.collaboration import notify_collaboration
from config.exceptions import Conflict
from config.pagination import StandardResultsSetPagination
from config.throttling import CreationRateThrottle, MutationRateThrottle
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef, Subquery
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
from apps.documents.models import Document
from apps.workspaces.models import Workspace, WorkspaceMembership, WorkspaceRole
from apps.workspaces.serializers import (
    MemberCreateSerializer,
    MemberSerializer,
    MemberUpdateSerializer,
    PaginatedMemberSerializer,
    PaginatedWorkspaceSerializer,
    WorkspaceCreateSerializer,
    WorkspaceSerializer,
    WorkspaceUpdateSerializer,
)
from apps.workspaces.services import delete_workspace

OWNER_ONLY_MESSAGE = "Solo el propietario del workspace puede realizar esta acción."
OWNER_IMMUTABLE_MESSAGE = "El propietario del workspace no puede ser degradado ni eliminado."


def _workspace_queryset_for(user):
    membership = WorkspaceMembership.objects.filter(
        workspace=OuterRef("pk"),
        user=user,
    )
    return (
        Workspace.objects.filter(Exists(membership))
        .select_related("owner")
        .annotate(
            member_count=Count("memberships"),
            current_role=Subquery(membership.values("role")[:1]),
        )
        .order_by("-created_at", "id")
    )


def _workspace_or_404(user, workspace_id):
    return get_object_or_404(_workspace_queryset_for(user), pk=workspace_id)


def _require_owner(workspace: Workspace) -> None:
    if workspace.current_role != WorkspaceRole.OWNER:
        raise PermissionDenied(OWNER_ONLY_MESSAGE)


def _notify_workspace_access_changed(workspace_id, user_ids=None):
    document_ids = list(
        Document.objects.filter(workspace_id=workspace_id, deleted_at__isnull=True).values_list(
            "id", flat=True
        )
    )
    for document_id in document_ids:
        transaction.on_commit(
            lambda document_id=document_id: notify_collaboration(
                f"/internal/v1/documents/{document_id}/access-changed",
                {
                    "documentId": str(document_id),
                    "eventId": str(uuid.uuid4()),
                    "reason": "membership_changed",
                    "userIds": [str(user_id) for user_id in user_ids]
                    if user_ids is not None
                    else None,
                },
            )
        )


def _paginate(request, view, queryset, serializer_class):
    paginator = StandardResultsSetPagination()
    page = paginator.paginate_queryset(queryset, request, view=view)
    serializer = serializer_class(
        page,
        many=True,
        context={"request": request, "view": view},
    )
    return paginator.get_paginated_response(serializer.data)


class WorkspaceListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    @extend_schema(tags=["workspaces"], responses={200: PaginatedWorkspaceSerializer})
    def get(self, request):
        return _paginate(
            request,
            self,
            _workspace_queryset_for(request.user),
            WorkspaceSerializer,
        )

    @extend_schema(
        tags=["workspaces"],
        request=WorkspaceCreateSerializer,
        responses={201: WorkspaceSerializer},
    )
    def post(self, request):
        serializer = WorkspaceCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        workspace = serializer.save()
        workspace = _workspace_queryset_for(request.user).get(pk=workspace.pk)
        return Response(
            WorkspaceSerializer(workspace, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class WorkspaceDetailView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["workspaces"], responses={200: WorkspaceSerializer})
    def get(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        return Response(WorkspaceSerializer(workspace, context={"request": request}).data)

    @extend_schema(
        tags=["workspaces"],
        request=WorkspaceUpdateSerializer,
        responses={200: WorkspaceSerializer},
    )
    def patch(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        serializer = WorkspaceUpdateSerializer(
            workspace,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        workspace = _workspace_queryset_for(request.user).get(pk=workspace.pk)
        return Response(WorkspaceSerializer(workspace, context={"request": request}).data)

    @extend_schema(tags=["workspaces"], responses={204: None})
    def delete(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        _notify_workspace_access_changed(workspace.id)
        delete_workspace(workspace)
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkspaceMemberListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    @extend_schema(tags=["members"], responses={200: PaginatedMemberSerializer})
    def get(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        queryset = (
            WorkspaceMembership.objects.filter(workspace=workspace)
            .select_related("user")
            .order_by("created_at", "id")
        )
        return _paginate(request, self, queryset, MemberSerializer)

    @extend_schema(
        tags=["members"],
        request=MemberCreateSerializer,
        responses={201: MemberSerializer},
    )
    def post(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        serializer = MemberCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        role = serializer.validated_data["role"]
        target_user = User.objects.filter(email=email).first()
        if target_user is None:
            raise ValidationError({"email": ["No existe un usuario registrado con ese correo."]})
        if WorkspaceMembership.objects.filter(
            workspace=workspace,
            user=target_user,
        ).exists():
            raise Conflict("El usuario ya es miembro de este workspace.")
        try:
            membership = WorkspaceMembership.objects.create(
                workspace=workspace,
                user=target_user,
                role=role,
            )
        except IntegrityError as exc:
            raise Conflict("El usuario ya es miembro de este workspace.") from exc
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="member.role_changed",
            target_type="member",
            target_id=str(target_user.id),
            role=role,
        )
        notify_user(
            target_user,
            verb="permission.created",
            message=f"{request.user.get_full_name()} te agregó a «{workspace.name}» como {role}.",
            actor=request.user,
            workspace=workspace,
            url="/app",
        )
        _notify_workspace_access_changed(workspace.id, [target_user.id])
        return Response(
            MemberSerializer(membership).data,
            status=status.HTTP_201_CREATED,
        )


class WorkspaceMemberDetailView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(
        tags=["members"],
        request=MemberUpdateSerializer,
        responses={200: MemberSerializer},
    )
    def patch(self, request, workspace_id, user_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        membership = get_object_or_404(
            WorkspaceMembership.objects.select_related("user"),
            workspace=workspace,
            user_id=user_id,
        )
        serializer = MemberUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if membership.role == WorkspaceRole.OWNER:
            raise Conflict(OWNER_IMMUTABLE_MESSAGE)
        membership.role = serializer.validated_data["role"]
        membership.save(update_fields=["role", "updated_at"])
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="member.role_changed",
            target_type="member",
            target_id=str(membership.user_id),
            role=membership.role,
        )
        notify_user(
            membership.user,
            verb="member.role_changed",
            message=f"Tu rol en «{workspace.name}» cambió a {membership.role}.",
            actor=request.user,
            workspace=workspace,
            url="/app",
        )
        _notify_workspace_access_changed(workspace.id, [membership.user_id])
        return Response(MemberSerializer(membership).data)

    @extend_schema(tags=["members"], responses={204: None})
    def delete(self, request, workspace_id, user_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        membership = get_object_or_404(
            WorkspaceMembership.objects.select_related("user"),
            workspace=workspace,
            user_id=user_id,
        )
        if membership.role == WorkspaceRole.OWNER:
            raise Conflict(OWNER_IMMUTABLE_MESSAGE)
        removed_user_id = membership.user_id
        removed_user = membership.user
        membership.delete()
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="member.removed",
            target_type="member",
            target_id=str(removed_user_id),
        )
        notify_user(
            removed_user,
            verb="member.removed",
            message=f"Fuiste retirado del espacio «{workspace.name}».",
            actor=request.user,
            workspace=workspace,
            url="/app",
        )
        _notify_workspace_access_changed(workspace.id, [removed_user_id])
        return Response(status=status.HTTP_204_NO_CONTENT)
