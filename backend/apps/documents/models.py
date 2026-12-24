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
