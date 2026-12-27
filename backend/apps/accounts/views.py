import uuid

from config.authentication import enforce_csrf
from config.collaboration import notify_collaboration
from config.throttling import AuthRateThrottle
from django.contrib.auth import authenticate, login, logout
from django.db import transaction
from django.middleware.csrf import get_token, rotate_token
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.serializers import (
    AuthResponseSerializer,
    CsrfTokenSerializer,
    LoginSerializer,
    RegisterSerializer,
    UserResponseSerializer,
    UserSerializer,
)
from apps.documents.models import Collection, Document
from apps.documents.templates import default_design, get_template
from apps.workspaces.services import create_workspace_with_owner

GENERIC_LOGIN_ERROR = "Correo o contraseña incorrectos."


def _seed_examples_for_user(user):
    """Crea ejemplos iniciales borrables para que el usuario entienda el producto."""
    workspace = create_workspace_with_owner(owner=user, name="Mi espacio")
    recipe_template = get_template("cooking")
    wiki_template = get_template("wiki")
    if recipe_template:
        recipes = Collection.objects.create(
            workspace=workspace,
            name="Recetas",
            template_key="cooking",
            template_version=recipe_template["version"],
            theme_key=recipe_template["themes"][0],
            layout_key=recipe_template["layouts"][0],
            config=default_design("cooking"),
        )
        Document.objects.create(
            workspace=workspace,
            collection=recipes,
            item_type="cooking",
            title="Receta de ejemplo (puedes borrarla)",
            created_by=user,
        )
    if wiki_template:
        wiki = Collection.objects.create(
            workspace=workspace,
            name="Mi wiki",
            template_key="wiki",
            template_version=wiki_template["version"],
            theme_key=wiki_template["themes"][0],
            layout_key=wiki_template["layouts"][0],
            config=default_design("wiki"),
        )
        Document.objects.create(
            workspace=workspace,
            collection=wiki,
            item_type="wiki",
            title="Ficha de ejemplo (puedes borrarla)",
            created_by=user,
        )


class CsrfTokenView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(tags=["auth"], responses={200: CsrfTokenSerializer})
    def get(self, request):
        return Response({"csrf_token": get_token(request)})


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(
        tags=["auth"],
        request=RegisterSerializer,
        responses={201: AuthResponseSerializer},
    )
    def post(self, request):
        enforce_csrf(request)
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        _seed_examples_for_user(user)
        login(request, user)
        rotate_token(request)
        return Response(
            {
                "user": UserSerializer(user).data,
                "csrf_token": get_token(request),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(
        tags=["auth"],
        request=LoginSerializer,
        responses={200: AuthResponseSerializer},
    )
    def post(self, request):
        enforce_csrf(request)
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request,
            username=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
        )
        if user is None:
            raise AuthenticationFailed(GENERIC_LOGIN_ERROR)
        login(request, user)
        rotate_token(request)
        return Response(
            {
                "user": UserSerializer(user).data,
                "csrf_token": get_token(request),
            }
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["auth"], request=None, responses={200: CsrfTokenSerializer})
    def post(self, request):
        enforce_csrf(request)
        user_id = request.user.id
        logout(request)
        rotate_token(request)
        transaction.on_commit(
            lambda: notify_collaboration(
                f"/internal/v1/users/{user_id}/access-changed",
                {
                    "eventId": str(uuid.uuid4()),
                    "reason": "logout",
                },
            )
        )
        return Response({"csrf_token": get_token(request)})


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["auth"], responses={200: UserResponseSerializer})
    def get(self, request):
        return Response({"user": UserSerializer(request.user).data})
