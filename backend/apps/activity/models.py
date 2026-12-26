import uuid

from django.conf import settings
from django.db import models

ACTIVITY_VERBS = frozenset(
    {
        "document.created",
        "document.renamed",
        "document.trashed",
        "document.restored",
        "document.purged",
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
