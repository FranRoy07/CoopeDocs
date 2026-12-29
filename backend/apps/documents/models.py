import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.models import Workspace


class Collection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="collections",
    )
    name = models.CharField(max_length=120)
    template_key = models.CharField(max_length=64, default="free")
    template_version = models.PositiveIntegerField(default=1)
    theme_key = models.CharField(max_length=64, default="plain")
    layout_key = models.CharField(max_length=64, default="document")
    config = models.JSONField(default=dict, blank=True)
    config_revision = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "name"],
                name="unique_collection_name_per_workspace",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.workspace_id})"


class DocumentOrigin(models.TextChoices):
    SERVER = "server", "Servidor"
    CLIENT = "client", "Cliente"


class DocumentStatus(models.TextChoices):
    ACTIVE = "active", "Activo"
    ARCHIVED = "archived", "Archivado"


class Document(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="documents",
    )
    collection = models.ForeignKey(
        Collection,
        on_delete=models.PROTECT,
        related_name="documents",
    )
    item_type = models.CharField(max_length=32, default="free")
    title = models.CharField(max_length=240, blank=True, default="")
    origin = models.CharField(
        max_length=16,
        choices=DocumentOrigin.choices,
        default=DocumentOrigin.SERVER,
    )
    status = models.CharField(
        max_length=16,
        choices=DocumentStatus.choices,
        default=DocumentStatus.ACTIVE,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_documents",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(blank=True, null=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="deleted_documents",
    )
    content_schema_version = models.PositiveIntegerField(default=1)
    content_epoch = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["-updated_at", "-created_at", "id"]
        indexes = [
            models.Index(fields=["workspace", "status"], name="document_workspace_status_idx"),
            models.Index(fields=["collection", "status"], name="document_collection_status_idx"),
            models.Index(fields=["created_by", "status"], name="document_creator_status_idx"),
            models.Index(fields=["title"], name="document_title_idx"),
        ]

    def __str__(self) -> str:
        return self.title or str(self.id)


class DocumentPermission(models.Model):
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="direct_permissions",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="document_permissions",
    )
    role = models.CharField(max_length=16)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["document", "user"],
                name="unique_document_permission",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "role"], name="document_permission_user_idx"),
        ]


class DocumentState(models.Model):
    document = models.OneToOneField(
        Document,
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="state",
    )
    yjs_state = models.BinaryField()
    revision = models.PositiveBigIntegerField(default=0)
    content_schema_version = models.PositiveIntegerField(default=1)
    content_epoch = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)


class SnapshotReason(models.TextChoices):
    AUTOMATIC = "automatic", "Automático"
    MANUAL = "manual", "Manual"
    PRE_RESTORE = "pre_restore", "Antes de restaurar"


class DocumentSnapshot(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="snapshots",
    )
    state = models.BinaryField()
    projection = models.JSONField(default=dict)
    config_context = models.JSONField(default=dict)
    revision = models.PositiveBigIntegerField()
    content_epoch = models.PositiveIntegerField()
    reason = models.CharField(max_length=16, choices=SnapshotReason.choices)
    label = models.CharField(max_length=120, blank=True, default="")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="document_snapshots",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["document", "-created_at"], name="snapshot_document_created_idx"),
            models.Index(
                fields=["document", "reason", "-created_at"],
                name="snapshot_retention_idx",
            ),
        ]


class DocumentRestoreOperation(models.Model):
    event_id = models.UUIDField(primary_key=True)
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="restore_operations",
    )
    result = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)


class DocumentProjection(models.Model):
    document = models.OneToOneField(
        Document,
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="projection",
    )
    data = models.JSONField(default=dict)
    plain_text = models.TextField(blank=True, default="")
    categories = models.JSONField(default=list)
    source_revision = models.PositiveBigIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)


class CommentThread(models.Model):
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="comment_threads",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_comment_threads",
    )
    anchor = models.JSONField(default=dict, blank=True)
    is_resolved = models.BooleanField(default=False)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_comment_threads",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]
        indexes = [
            models.Index(
                fields=["document", "is_resolved", "-updated_at"],
                name="thread_document_status_idx",
            ),
        ]


class Comment(models.Model):
    thread = models.ForeignKey(
        CommentThread,
        on_delete=models.CASCADE,
        related_name="comments",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="document_comments",
    )
    body = models.TextField(max_length=10000)
    edited_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["thread", "created_at"], name="comment_thread_created_idx"),
        ]


class AssetStatus(models.TextChoices):
    PENDING = "pending", "Pendiente"
    READY = "ready", "Listo"


class Asset(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="assets",
    )
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="assets",
    )
    storage_key = models.CharField(max_length=512)
    mime_type = models.CharField(max_length=64)
    size = models.PositiveIntegerField()
    alt_text = models.CharField(max_length=300, blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=AssetStatus.choices,
        default=AssetStatus.PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class DocumentShareLink(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="share_links",
    )
    token_hash = models.CharField(max_length=64, unique=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_share_links",
    )
    password_hash = models.CharField(max_length=128, blank=True, default="")
    allow_comments = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    last_viewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["document", "revoked_at"], name="share_document_active_idx"),
        ]

    @staticmethod
    def hash_token(token: str) -> str:
        import hashlib

        return hashlib.sha256(token.encode("utf-8")).hexdigest()


class CollectionShareLink(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    collection = models.ForeignKey(
        Collection,
        on_delete=models.CASCADE,
        related_name="share_links",
    )
    token_hash = models.CharField(max_length=64, unique=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_collection_share_links",
    )
    expires_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["collection", "revoked_at"], name="collection_share_active_idx"),
        ]

    @staticmethod
    def hash_token(token: str) -> str:
        import hashlib

        return hashlib.sha256(token.encode("utf-8")).hexdigest()


class PublicShareComment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    share_link = models.ForeignKey(
        DocumentShareLink,
        on_delete=models.CASCADE,
        related_name="public_comments",
    )
    author_name = models.CharField(max_length=80)
    body = models.TextField(max_length=4000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
