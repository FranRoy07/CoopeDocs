import secrets
import smtplib
from datetime import timedelta

from config.exceptions import Conflict, ServiceUnavailable
from config.throttling import AuthRateThrottle, CreationRateThrottle, MutationRateThrottle
from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.activity.notifications import notify_user
from apps.activity.services import record_activity
from apps.workspaces.email import QuotedPrintableEmailMessage
from apps.workspaces.models import (
    ASSIGNABLE_ROLE_VALUES,
    InvitationStatus,
    WorkspaceInvitation,
    WorkspaceMembership,
)
from apps.workspaces.views import (
    _notify_workspace_access_changed,
    _require_owner,
    _workspace_or_404,
)

INVITATION_TTL = timedelta(days=7)


def _invitation_data(invitation: WorkspaceInvitation) -> dict:
    return {
        "id": str(invitation.id),
        "workspace": str(invitation.workspace_id),
        "email": invitation.email,
        "role": invitation.role,
        "status": invitation.status,
        "expires_at": invitation.expires_at.isoformat(),
        "created_at": invitation.created_at.isoformat(),
    }


class WorkspaceInvitationListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle, MutationRateThrottle, CreationRateThrottle]

    def get(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        invitations = WorkspaceInvitation.objects.filter(workspace=workspace)
        return Response([_invitation_data(item) for item in invitations])

    def post(self, request, workspace_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        email = serializers.EmailField(max_length=254).run_validation(request.data.get("email", ""))
        email = email.strip().lower()
        role = request.data.get("role")
        if role not in ASSIGNABLE_ROLE_VALUES:
            raise ValidationError({"role": ["El rol de invitación no es válido."]})
        if (
            User.objects.filter(email__iexact=email).exists()
            and WorkspaceMembership.objects.filter(
                workspace=workspace,
                user__email__iexact=email,
            ).exists()
        ):
            raise Conflict("La persona ya pertenece a este workspace.")

        token = secrets.token_urlsafe(32)
        invitation = WorkspaceInvitation(
            workspace=workspace,
            email=email,
            role=role,
            token_hash=WorkspaceInvitation.hash_token(token),
            invited_by=request.user,
            expires_at=timezone.now() + INVITATION_TTL,
        )
        invitation_url = f"{settings.FRONTEND_URL}/invitations/{token}"
        message = (
            f"{request.user.get_full_name()} te invitó al workspace "
            f"{workspace.name} como {role}.\n\n"
            f"Acepta o rechaza la invitación en: {invitation_url}\n"
            "El enlace vence en 7 días y se puede usar una sola vez."
        )
        try:
            with transaction.atomic():
                invitation.save()
                sent = QuotedPrintableEmailMessage(
                    subject=f"Invitación a {workspace.name} en Coope Docs",
                    body=message,
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    to=[email],
                ).send(fail_silently=False)
                if sent != 1:
                    raise ServiceUnavailable("No se pudo entregar la invitación por correo.")
        except (OSError, smtplib.SMTPException) as exc:
            raise ServiceUnavailable("No se pudo enviar la invitación por correo.") from exc
        except IntegrityError as exc:
            raise Conflict("Ya existe una invitación pendiente para este correo.") from exc
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="invitation.created",
            target_type="invitation",
            target_id=str(invitation.id),
            role=role,
        )

        return Response(_invitation_data(invitation), status=status.HTTP_201_CREATED)


class WorkspaceInvitationRevokeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle, MutationRateThrottle]

    def delete(self, request, workspace_id, invitation_id):
        workspace = _workspace_or_404(request.user, workspace_id)
        _require_owner(workspace)
        invitation = get_object_or_404(
            WorkspaceInvitation,
            id=invitation_id,
            workspace=workspace,
        )
        if invitation.status != InvitationStatus.PENDING:
            raise Conflict("Solo se pueden revocar invitaciones pendientes.")
        invitation.status = InvitationStatus.REVOKED
        invitation.save(update_fields=["status", "updated_at"])
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="invitation.revoked",
            target_type="invitation",
            target_id=str(invitation.id),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class InvitationTokenView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle]

    def _get_invitation(self, request, token):
        if len(token) > 128:
            from django.http import Http404

            raise Http404
        invitation = get_object_or_404(
            WorkspaceInvitation.objects.select_related("workspace", "invited_by"),
            token_hash=WorkspaceInvitation.hash_token(token),
        )
        if invitation.email.casefold() != request.user.email.casefold():
            raise PermissionDenied("Esta invitación fue enviada a otro correo.")
        if invitation.status != InvitationStatus.PENDING:
            raise Conflict("La invitación ya no está pendiente.")
        if invitation.is_expired():
            invitation.status = InvitationStatus.EXPIRED
            invitation.save(update_fields=["status", "updated_at"])
            return None
        return invitation

    def get(self, request, token):
        invitation = self._get_invitation(request, token)
        if invitation is None:
            return Response(
                {"error": {"code": "invitation_expired", "message": "La invitación venció."}},
                status=status.HTTP_410_GONE,
            )
        return Response(
            {
                "workspace": {
                    "id": str(invitation.workspace_id),
                    "name": invitation.workspace.name,
                },
                "invited_by": invitation.invited_by.get_full_name(),
                "role": invitation.role,
                "expires_at": invitation.expires_at.isoformat(),
            }
        )

    def post(self, request, token):
        if len(token) > 128:
            from django.http import Http404

            raise Http404
        action = request.data.get("action")
        if action not in {"accept", "reject"}:
            raise ValidationError({"action": ["La acción debe ser accept o reject."]})
        with transaction.atomic():
            invitation = get_object_or_404(
                WorkspaceInvitation.objects.select_for_update().select_related("workspace"),
                token_hash=WorkspaceInvitation.hash_token(token),
            )
            if invitation.email.casefold() != request.user.email.casefold():
                raise PermissionDenied("Esta invitación fue enviada a otro correo.")
            if invitation.status != InvitationStatus.PENDING:
                raise Conflict("La invitación ya no está pendiente.")
            if invitation.is_expired():
                invitation.status = InvitationStatus.EXPIRED
                invitation.save(update_fields=["status", "updated_at"])
                return Response(
                    {"error": {"code": "invitation_expired", "message": "La invitación venció."}},
                    status=status.HTTP_410_GONE,
                )
            if action == "reject":
                invitation.status = InvitationStatus.REJECTED
                invitation.save(update_fields=["status", "updated_at"])
                return Response({"status": invitation.status})

            if WorkspaceMembership.objects.filter(
                workspace=invitation.workspace,
                user=request.user,
            ).exists():
                raise Conflict("Ya perteneces a este workspace.")
            try:
                WorkspaceMembership.objects.create(
                    workspace=invitation.workspace,
                    user=request.user,
                    role=invitation.role,
                )
            except IntegrityError as exc:
                raise Conflict("Ya perteneces a este workspace.") from exc
            invitation.status = InvitationStatus.ACCEPTED
            invitation.accepted_by = request.user
            invitation.save(update_fields=["status", "accepted_by", "updated_at"])
            record_activity(
                workspace=invitation.workspace,
                actor=request.user,
                verb="invitation.accepted",
                target_type="invitation",
                target_id=str(invitation.id),
                role=invitation.role,
            )
            notify_user(
                invitation.invited_by,
                verb="invitation.accepted",
                message=(
                    f"{request.user.get_full_name()} aceptó tu invitación a "
                    f"«{invitation.workspace.name}».",
                ),
                actor=request.user,
                workspace=invitation.workspace,
                url="/app",
            )
            transaction.on_commit(
                lambda: _notify_workspace_access_changed(
                    invitation.workspace_id,
                    [request.user.id],
                )
            )
        return Response({"status": InvitationStatus.ACCEPTED})
