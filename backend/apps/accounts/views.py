import uuid

from config.authentication import enforce_csrf
from config.collaboration import notify_collaboration
from config.throttling import AuthRateThrottle
from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.middleware.csrf import get_token, rotate_token
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, ValidationError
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
from apps.accounts.validators import validate_account_password, validate_avatar_data_url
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
        try:
            from django.conf import settings
            from django.core.mail import send_mail

            send_mail(
                "Bienvenido/a a CoopeDocs",
                (
                    f"Hola {user.name or user.email},\n\n"
                    "Tu cuenta en CoopeDocs fue creada correctamente.\n\n"
                    "Ya podés empezar a crear y colaborar en tus documentos."
                ),
                getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@coopedocs.local"),
                [user.email],
                fail_silently=True,
            )
        except Exception:
            pass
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

    @extend_schema(tags=["auth"], responses={200: UserResponseSerializer})
    def patch(self, request):
        enforce_csrf(request)
        user = request.user
        name = request.data.get("name")
        avatar_url = request.data.get("avatar_url")
        if name is not None:
            name = str(name).strip()
            if len(name) > 150:
                return Response(
                    {
                        "error": {
                            "code": "VALIDATION_ERROR",
                            "message": "El nombre es demasiado largo.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.name = name
        if avatar_url is not None:
            raw_avatar = str(avatar_url).strip()
            if raw_avatar != (user.avatar_url or ""):
                try:
                    user.avatar_url = validate_avatar_data_url(raw_avatar)
                except ValueError as exc:
                    return Response(
                        {
                            "error": {
                                "code": "VALIDATION_ERROR",
                                "message": str(exc),
                            }
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        user.save(update_fields=["name", "avatar_url", "updated_at"])
        return Response({"user": UserSerializer(request.user).data})


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: dict})
    def post(self, request):
        enforce_csrf(request)
        email = (request.data.get("email") or "").strip().lower()
        # Respuesta genérica para no revelar si existe el correo.
        from django.conf import settings
        from django.contrib.auth import get_user_model
        from django.contrib.auth.tokens import PasswordResetTokenGenerator
        from django.core.mail import send_mail
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        User = get_user_model()
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user:
            token = PasswordResetTokenGenerator().make_token(user)
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
            link = f"{frontend}/reset-password/{uid}/{token}/"
            send_mail(
                "Recuperar contraseña - CoopeDocs",
                "Usa este enlace para restablecer tu contraseña:\n\n"
                f"{link}\n\nSi no pediste esto, ignora este correo.",
                getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@coopedocs.local"),
                [user.email],
                fail_silently=True,
            )
        return Response({"ok": True, "message": "Si el correo existe, recibirás instrucciones."})


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: dict})
    def post(self, request):
        enforce_csrf(request)
        uid = request.data.get("uid") or ""
        token = request.data.get("token") or ""
        password = request.data.get("password") or ""
        from django.contrib.auth import get_user_model
        from django.contrib.auth.tokens import PasswordResetTokenGenerator
        from django.utils.encoding import force_str
        from django.utils.http import urlsafe_base64_decode

        User = get_user_model()
        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_id, is_active=True)
        except Exception:
            raise ValidationError({"token": ["Enlace inválido o vencido."]}) from None
        if not PasswordResetTokenGenerator().check_token(user, token):
            raise ValidationError({"token": ["Enlace inválido o vencido."]})
        try:
            validate_account_password(
                password,
                name=user.name or "",
                email=user.email or "",
                user=user,
            )
        except DjangoValidationError as exc:
            raise ValidationError({"password": list(exc.messages)}) from exc
        user.set_password(password)
        user.save(update_fields=["password"])
        return Response({"ok": True})
