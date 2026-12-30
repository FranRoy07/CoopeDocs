import re

from config.throttling import MutationRateThrottle
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.activity.models import NOTIFICATION_VERBS, Notification

MENTION_PATTERN = re.compile(r"(?<![\w.+-])@([\w.+-]+@[\w-]+(?:\.[\w-]+)+)")


def extract_mentions(body: str) -> set[str]:
    return {match.group(1).lower() for match in MENTION_PATTERN.finditer(body or "")}


def notify_user(
    user,
    *,
    verb: str,
    message: str,
    actor=None,
    workspace=None,
    url: str = "",
) -> Notification | None:
    """Crea una notificación in-app si el destinatario existe, está activo y no es el actor."""
    if user is None or verb not in NOTIFICATION_VERBS:
        return None
    if getattr(user, "is_active", True) is False:
        return None
    if actor is not None and getattr(actor, "id", None) == getattr(user, "id", None):
        return None
    actor_value = actor if getattr(actor, "is_authenticated", False) else None
    return Notification.objects.create(
        user=user,
        actor=actor_value,
        workspace=workspace,
        verb=verb,
        message=(message or "")[:240],
        url=(url or "")[:255],
    )


def notify_users(users, **kwargs) -> None:
    seen: set = set()
    for user in users:
        if user is None or user.id in seen:
            continue
        seen.add(user.id)
        notify_user(user, **kwargs)


def mentioned_users(body: str, workspace_id=None) -> list[User]:
    emails = extract_mentions(body)
    if not emails:
        return []
    queryset = User.objects.filter(email__in=emails, is_active=True)
    if workspace_id is not None:
        queryset = queryset.filter(workspace_memberships__workspace_id=workspace_id)
    return list(queryset.distinct()[:20])


def _notification_data(item: Notification) -> dict:
    return {
        "id": str(item.id),
        "verb": item.verb,
        "message": item.message,
        "url": item.url,
        "read": item.read_at is not None,
        "createdAt": item.created_at.isoformat(),
        "actor": (
            {
                "id": str(item.actor_id),
                "name": item.actor.name or item.actor.email,
            }
            if item.actor
            else None
        ),
    }


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = Notification.objects.filter(user=request.user).select_related("actor")
        unread_count = queryset.filter(read_at__isnull=True).count()
        items = list(queryset[:30])
        return Response(
            {
                "results": [_notification_data(item) for item in items],
                "unreadCount": unread_count,
            }
        )


class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def post(self, request, notification_id):
        item = Notification.objects.filter(id=notification_id, user=request.user).first()
        if item is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if item.read_at is None:
            item.read_at = timezone.now()
            item.save(update_fields=["read_at"])
        return Response({"ok": True})


class NotificationReadAllView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def post(self, request):
        Notification.objects.filter(user=request.user, read_at__isnull=True).update(
            read_at=timezone.now()
        )
        return Response({"ok": True})
