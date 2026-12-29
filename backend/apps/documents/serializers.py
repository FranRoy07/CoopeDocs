from rest_framework import serializers

from apps.documents.models import Collection, Document


class CollectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Collection
        fields = (
            "id",
            "workspace",
            "name",
            "template_key",
            "template_version",
            "theme_key",
            "layout_key",
            "config",
            "config_revision",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "workspace",
            "config_revision",
            "created_at",
            "updated_at",
        )


class CollectionCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    template_key = serializers.CharField(max_length=64, default="free")
    template_version = serializers.IntegerField(min_value=1, default=1)
    theme_key = serializers.CharField(max_length=64, default="plain")
    layout_key = serializers.CharField(max_length=64, default="document")
    config = serializers.JSONField(required=False, default=dict)

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("El nombre no puede estar vacío.")
        return value


class DocumentCreateSerializer(serializers.Serializer):
    id = serializers.UUIDField(required=False)
    workspace = serializers.UUIDField()
    collection = serializers.UUIDField()
    title = serializers.CharField(max_length=240, required=False, allow_blank=True, default="")
    item_type = serializers.CharField(max_length=32, required=False, default="free")
    origin = serializers.ChoiceField(
        choices=("server", "client"),
        required=False,
        default="server",
    )


class DocumentUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=240, allow_blank=True, required=False)
    collection = serializers.UUIDField(required=False)


class DocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = (
            "id",
            "workspace",
            "collection",
            "item_type",
            "title",
            "origin",
            "status",
            "created_by",
            "created_at",
            "updated_at",
            "deleted_at",
        )
        read_only_fields = fields


class PaginatedDocumentSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = DocumentSerializer(many=True)


class CollectionUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, required=False)
    template_key = serializers.CharField(max_length=64, required=False)
    theme_key = serializers.CharField(max_length=64, required=False)
    layout_key = serializers.CharField(max_length=64, required=False)
    config = serializers.JSONField(required=False)
    config_revision = serializers.IntegerField(min_value=1, required=False)

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("El nombre no puede estar vacío.")
        return value


class CollectionDesignSerializer(serializers.Serializer):
    theme_key = serializers.CharField(max_length=64)
    layout_key = serializers.CharField(max_length=64)
    config = serializers.JSONField(required=False, default=dict)
    config_revision = serializers.IntegerField(min_value=1)


class CollectionDesignResetSerializer(serializers.Serializer):
    config_revision = serializers.IntegerField(min_value=1)


class CoverUploadSerializer(serializers.Serializer):
    mime_type = serializers.ChoiceField(
        choices=("image/jpeg", "image/png", "image/webp"),
    )
    size = serializers.IntegerField(min_value=1, max_value=5 * 1024 * 1024)
    alt_text = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
