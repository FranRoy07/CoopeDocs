from rest_framework import serializers

from apps.accounts.serializers import UserSerializer
from apps.workspaces.models import (
    ASSIGNABLE_ROLE_CHOICES,
    Workspace,
    WorkspaceMembership,
    WorkspaceRole,
)
from apps.workspaces.services import create_workspace_with_owner

WORKSPACE_NAME_ERRORS = {
    "required": "El nombre del workspace es obligatorio.",
    "blank": "El nombre del workspace es obligatorio.",
    "max_length": "El nombre no puede superar los 120 caracteres.",
}
INVALID_ROLE_MESSAGE = "Rol no válido. El propietario no se puede asignar desde esta operación."


class WorkspaceSerializer(serializers.ModelSerializer):
    owner = UserSerializer(read_only=True)
    role = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()

    class Meta:
        model = Workspace
        fields = (
            "id",
            "name",
            "slug",
            "owner",
            "role",
            "status",
            "member_count",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_role(self, obj: Workspace) -> str | None:
        if hasattr(obj, "current_role"):
            return obj.current_role
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return None
        return (
            obj.memberships.filter(user_id=request.user.id).values_list("role", flat=True).first()
        )

    def get_member_count(self, obj: Workspace) -> int:
        if hasattr(obj, "member_count"):
            return obj.member_count
        return obj.memberships.count()


class WorkspaceCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, error_messages=WORKSPACE_NAME_ERRORS)

    def validate_name(self, value: str) -> str:
        name = value.strip()
        if not name:
            raise serializers.ValidationError("El nombre del workspace es obligatorio.")
        return name

    def create(self, validated_data: dict) -> Workspace:
        return create_workspace_with_owner(
            owner=self.context["request"].user,
            name=validated_data["name"],
        )


class WorkspaceUpdateSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=120, error_messages=WORKSPACE_NAME_ERRORS)

    class Meta:
        model = Workspace
        fields = ("name",)

    def validate_name(self, value: str) -> str:
        name = value.strip()
        if not name:
            raise serializers.ValidationError("El nombre del workspace es obligatorio.")
        return name


class MemberSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = WorkspaceMembership
        fields = ("user", "role", "created_at", "updated_at")
        read_only_fields = fields


class MemberCreateSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    role = serializers.ChoiceField(
        choices=ASSIGNABLE_ROLE_CHOICES,
        default=WorkspaceRole.VIEWER.value,
        error_messages={"invalid_choice": INVALID_ROLE_MESSAGE},
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class MemberUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(
        choices=ASSIGNABLE_ROLE_CHOICES,
        error_messages={
            "required": "El rol es obligatorio.",
            "invalid_choice": INVALID_ROLE_MESSAGE,
        },
    )


class PaginatedWorkspaceSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = WorkspaceSerializer(many=True)


class PaginatedMemberSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = MemberSerializer(many=True)
