import uuid

from django.conf import settings
from django.db import models

ACTIVITY_VERBS = frozenset(
    {
        "document.created",
        "document.imported",
        "document.moved",
        "document.renamed",
        "document.trashed",
        "document.restored",
        "document.purged",
        "collection.created",
        "collection.deleted",
        "design.changed",
        "design.reset",
        "invitation.created",
        "invitation.revoked",
        "invitation.accepted",
        "member.role_changed",
        "member.removed",
        "permission.created",
        "permission.deleted",
        "comment.created",
        "snapshot.restored",
    }
)

ACTIVITY_TARGET_TYPES = frozenset(
    {"document", "collection", "workspace", "invitation", "member", "permission"}
)


class ActivityEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        related_name="activity_events",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="activity_events",
    )
    verb = models.CharField(
        max_length=32, choices=[(verb, verb) for verb in sorted(ACTIVITY_VERBS)]
    )
    target_type = models.CharField(
        max_length=24,
        choices=[(kind, kind) for kind in sorted(ACTIVITY_TARGET_TYPES)],
    )
    target_id = models.CharField(max_length=64, blank=True, default="")
    success = models.BooleanField(default=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["workspace", "-created_at", "-id"],
                name="activity_workspace_created_idx",
            ),
            models.Index(
                fields=["workspace", "target_type", "target_id"],
                name="activity_target_idx",
            ),
        ]


NOTIFICATION_VERBS = frozenset(
    {
        "comment.created",
        "comment.mention",
        "comment.public",
        "invitation.accepted",
        "member.role_changed",
        "member.removed",
        "permission.created",
        "document.shared",
    }
)


class Notification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="triggered_notifications",
    )
    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    verb = models.CharField(max_length=32)
    message = models.CharField(max_length=240)
    url = models.CharField(max_length=255, blank=True, default="")
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["user", "read_at", "-created_at"], name="notif_user_read_idx"),
        ]


ANALYTICS_EVENTS = frozenset(
    {
        "landing_view",
        "template_selected",
        "guest_doc_created",
        "guest_editor_used",
        "signup_started",
        "signup_completed",
        "document_created",
        "share_created",
        "public_share_viewed",
        "public_comment_created",
        "invite_link_created",
        "invite_link_accepted",
        "import_file_used",
    }
)


class AnalyticsEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=48)
    session_id = models.CharField(max_length=64, blank=True, default="")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="analytics_events",
    )
    path = models.CharField(max_length=200, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["name", "-created_at"], name="analytics_name_created_idx"),
            models.Index(fields=["-created_at"], name="analytics_created_idx"),
        ]
