import secrets
from datetime import timedelta

from config.authentication import enforce_csrf
from config.exceptions import Conflict
from config.throttling import AuthRateThrottle, CreationRateThrottle, MutationRateThrottle
from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.notifications import notify_user
from apps.activity.services import record_activity
from apps.workspaces.models import (
    ASSIGNABLE_ROLE_VALUES,
    WorkspaceInviteLink,
    WorkspaceMembership,
)
from apps.workspaces.views import (
    _notify_workspace_access_changed,
    _require_owner,
    _workspace_or_404,
)


def _active_links(workspace):
    now = timezone.now()
    return workspace.invite_links.filter(revoked_at__isnull=True).filter(
        expires_at__isnull=True,
    ) | workspace.invite_links.filter(
        revoked_at__isnull=True,
        expires_at__gt=now,
    )


def _friendly_link_data(link: WorkspaceInviteLink) -> dict:
    return {
        "id": str(link.id),
        "role": link.role,
        "createdAt": link.created_at.isoformat(),
        "expiresAt": link.expires_at.isoformat() if link.expires_at else None,
        "acceptedCount": link.accepted_count,
    }


class WorkspaceInviteLinkListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def get(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        links = _active_links(workspace).order_by("-created_at", "-id")
        return Response({"results": [_friendly_link_data(link) for link in links]})

    def post(self, request, workspace_id):
        enforce_csrf(request)
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        role = request.data.get("role")
        if role not in ASSIGNABLE_ROLE_VALUES:
            raise ValidationError({"role": ["El rol de invitación no es válido."]})
        raw_days = request.data.get("expires_in_days", 7)
        try:
            days = int(raw_days) if raw_days is not None else 7
        except (TypeError, ValueError):
            raise ValidationError({"expires_in_days": ["Días inválidos."]}) from None
        if days < 1 or days > 90:
            raise ValidationError({"expires_in_days": ["Debe estar entre 1 y 90 días."]})
        now = timezone.now()
        workspace.invite_links.filter(revoked_at__isnull=True).update(revoked_at=now)
        token = secrets.token_urlsafe(32)
        link = WorkspaceInviteLink.objects.create(
            workspace=workspace,
            token_hash=WorkspaceInviteLink.hash_token(token),
            role=role,
            created_by=request.user,
            expires_at=now + timedelta(days=days),
        )
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="invitation.created",
            target_type="invitation",
            target_id=str(link.id),
            role=role,
        )
        frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        return Response(
            {
                **_friendly_link_data(link),
                "token": token,
                "url": f"{frontend}/invite/{token}",
            },
            status=status.HTTP_201_CREATED,
        )


class WorkspaceInviteLinkRevokeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def delete(self, request, workspace_id, link_id):
        enforce_csrf(request)
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        link = get_object_or_404(WorkspaceInviteLink, id=link_id, workspace=workspace)
        if link.revoked_at is None:
            link.revoked_at = timezone.now()
            link.save(update_fields=["revoked_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class InviteLinkTokenView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle]

    def _link_or_404(self, token: str) -> WorkspaceInviteLink:
        if not token or len(token) > 128:
            return None
        link = (
            WorkspaceInviteLink.objects.select_related("workspace", "created_by")
            .filter(token_hash=WorkspaceInviteLink.hash_token(token), revoked_at__isnull=True)
            .first()
        )
        if link is None or (link.expires_at is not None and link.expires_at <= timezone.now()):
            return None
        return link

    def get(self, request, token):
        link = self._link_or_404(token)
        if link is None:
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        already_member = WorkspaceMembership.objects.filter(
            workspace=link.workspace,
            user=request.user,
        ).exists()
        return Response(
            {
                "workspace": {"id": str(link.workspace.id), "name": link.workspace.name},
                "role": link.role,
                "expiresAt": link.expires_at.isoformat() if link.expires_at else None,
                "invitedBy": link.created_by.get_full_name(),
                "alreadyMember": already_member,
            }
        )

    def post(self, request, token):
        enforce_csrf(request)
        link = self._link_or_404(token)
        if link is None:
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if WorkspaceMembership.objects.filter(workspace=link.workspace, user=request.user).exists():
            return Response(
                {
                    "status": "already_member",
                    "workspaceId": str(link.workspace.id),
                    "workspaceName": link.workspace.name,
                }
            )
        try:
            with transaction.atomic():
                WorkspaceMembership.objects.create(
                    workspace=link.workspace,
                    user=request.user,
                    role=link.role,
                )
                link.accepted_count += 1
                link.save(update_fields=["accepted_count"])
        except IntegrityError:
            raise Conflict("Ya perteneces a este espacio.") from None
        record_activity(
            workspace=link.workspace,
            actor=request.user,
            verb="invitation.accepted",
            target_type="invitation",
            target_id=str(link.id),
            role=link.role,
        )
        notify_user(
            link.workspace.owner,
            verb="invitation.accepted",
            message=(
                f"{request.user.get_full_name()} se unió a «{link.workspace.name}» con un enlace."
            ),
            actor=request.user,
            workspace=link.workspace,
            url="/app",
        )
        _notify_workspace_access_changed(link.workspace.id, [request.user.id])
        return Response(
            {
                "status": "accepted",
                "workspaceId": str(link.workspace.id),
                "workspaceName": link.workspace.name,
            }
        )
