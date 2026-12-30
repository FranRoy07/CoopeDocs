import logging
import uuid

from config.authentication import enforce_csrf
from config.collaboration import notify_collaboration
from config.exceptions import ServiceUnavailable
from config.throttling import AuthEmailRateThrottle, AuthRateThrottle, MutationRateThrottle
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import transaction
from django.middleware.csrf import get_token, rotate_token
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.serializers import (
    AuthResponseSerializer,
    CsrfTokenSerializer,
    LoginSerializer,
    RegisterSerializer,
    UserResponseSerializer,
    UserSerializer,
)
from apps.accounts.validators import validate_account_password, validate_avatar_data_url
from apps.documents.models import (
    Collection,
    Comment,
    Document,
    DocumentPermission,
    DocumentShareLink,
)
from apps.documents.templates import default_design, get_template
from apps.workspaces.services import create_workspace_with_owner, delete_workspace

GENERIC_LOGIN_ERROR = "Correo o contraseña incorrectos."

logger = logging.getLogger(__name__)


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
    throttle_classes = [AuthRateThrottle, AuthEmailRateThrottle]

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
                    "Ya puedes empezar a crear y colaborar en tus documentos."
                ),
                getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@coopedocs.local"),
                [user.email],
                fail_silently=True,
            )
        except Exception:
            logger.exception("No se pudo enviar el correo de bienvenida.")
        return Response(
            {
                "user": UserSerializer(user).data,
                "csrf_token": get_token(request),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle, AuthEmailRateThrottle]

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
    throttle_classes = [MutationRateThrottle]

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


class PasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: dict})
    def post(self, request):
        enforce_csrf(request)
        current_password = str(request.data.get("current_password") or "")
        new_password = str(request.data.get("new_password") or "")
        user = request.user
        if not user.check_password(current_password):
            raise ValidationError({"current_password": ["La contraseña actual no es correcta."]})
        try:
            validate_account_password(
                new_password,
                name=user.name or "",
                email=user.email or "",
                user=user,
            )
        except DjangoValidationError as exc:
            raise ValidationError({"new_password": list(exc.messages)}) from exc
        if current_password == new_password:
            raise ValidationError({"new_password": ["La nueva contraseña debe ser diferente."]})
        user.set_password(new_password)
        user.save(update_fields=["password"])
        update_session_auth_hash(request, user)
        return Response({"ok": True, "message": "Contraseña actualizada."})


class EmailChangeRequestView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle, AuthEmailRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: dict})
    def post(self, request):
        enforce_csrf(request)
        new_email = str(request.data.get("new_email") or "").strip().lower()
        password = str(request.data.get("password") or "")
        user = request.user
        if not user.check_password(password):
            raise ValidationError({"password": ["La contraseña actual no es correcta."]})
        try:
            validate_email(new_email)
        except DjangoValidationError as exc:
            raise ValidationError({"new_email": ["Ingresa un correo válido."]}) from exc
        if new_email == (user.email or "").lower():
            raise ValidationError({"new_email": ["El nuevo correo debe ser diferente al actual."]})
        if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
            raise ValidationError({"new_email": ["Ya existe una cuenta con este correo."]})
        token = signing.dumps(
            {"uid": str(user.pk), "email": new_email},
            salt="coopedocs-email-change",
            compress=True,
        )
        from django.conf import settings

        frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        link = f"{frontend}/confirm-email/{token}/"
        try:
            send_mail(
                "Confirma tu nuevo correo - CoopeDocs",
                "Para confirmar el cambio de correo en CoopeDocs abre este enlace:\n\n"
                f"{link}\n\nEl enlace vence en 24 horas. Si no pediste esto, ignora este correo.",
                getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@coopedocs.local"),
                [new_email],
                fail_silently=False,
            )
        except Exception as exc:
            logger.exception("No se pudo enviar el correo de cambio de correo.")
            raise ServiceUnavailable(
                "No se pudo enviar el correo de confirmación. Intenta más tarde."
            ) from exc
        return Response(
            {
                "ok": True,
                "message": "Te enviamos un enlace de confirmación al nuevo correo.",
            }
        )


class EmailChangeConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: UserResponseSerializer})
    def post(self, request):
        enforce_csrf(request)
        token = str(request.data.get("token") or "")
        try:
            payload = signing.loads(
                token,
                salt="coopedocs-email-change",
                max_age=60 * 60 * 24,
            )
        except signing.BadSignature:
            raise ValidationError({"token": ["El enlace es inválido o venció."]}) from None
        user_id = payload.get("uid")
        new_email = str(payload.get("email") or "").strip().lower()
        if not user_id or not new_email:
            raise ValidationError({"token": ["El enlace es inválido o venció."]})
        user = User.objects.filter(pk=user_id, is_active=True).first()
        if user is None:
            raise ValidationError({"token": ["El enlace es inválido o venció."]})
        if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
            raise ValidationError({"email": ["Ya existe una cuenta con este correo."]})
        user.email = new_email
        user.save(update_fields=["email"])
        return Response({"user": UserSerializer(user).data})


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle, AuthEmailRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={200: dict})
    def post(self, request):
        enforce_csrf(request)
        email = (request.data.get("email") or "").strip().lower()
        # Respuesta genérica para no revelar si existe el correo.
        from django.conf import settings
        from django.contrib.auth import get_user_model
        from django.contrib.auth.tokens import PasswordResetTokenGenerator

        User = get_user_model()
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user:
            token = PasswordResetTokenGenerator().make_token(user)
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
            link = f"{frontend}/reset-password/{uid}/{token}/"
            try:
                send_mail(
                    "Recuperar contraseña - CoopeDocs",
                    "Usa este enlace para restablecer tu contraseña:\n\n"
                    f"{link}\n\nSi no pediste esto, ignora este correo.",
                    getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@coopedocs.local"),
                    [user.email],
                    fail_silently=False,
                )
            except Exception as exc:
                logger.exception("No se pudo enviar el correo de recuperación.")
                raise ServiceUnavailable(
                    "No se pudo enviar el correo de recuperación. Intenta más tarde."
                ) from exc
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


class AccountExportView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["auth"], responses={200: dict})
    def get(self, request):
        from apps.documents.projection import sanitize_projection
        from apps.documents.views import accessible_documents
        from apps.workspaces.models import WorkspaceMembership

        user = request.user
        memberships = list(
            WorkspaceMembership.objects.filter(user=user)
            .select_related("workspace")
            .order_by("created_at")
        )
        documents = []
        for document in (
            accessible_documents(user)
            .select_related("projection", "collection")
            .order_by("created_at")
        )[:1000]:
            projection = getattr(document, "projection", None)
            documents.append(
                {
                    "id": str(document.id),
                    "title": document.title,
                    "itemType": document.item_type,
                    "workspaceId": str(document.workspace_id),
                    "collectionId": str(document.collection_id),
                    "createdAt": document.created_at.isoformat(),
                    "updatedAt": document.updated_at.isoformat(),
                    "projection": sanitize_projection(getattr(projection, "data", {}) or {}),
                    "plainText": getattr(projection, "plain_text", "") or "",
                }
            )
        comments = [
            {
                "id": str(comment.id),
                "documentId": str(comment.thread.document_id),
                "body": comment.body,
                "createdAt": comment.created_at.isoformat(),
            }
            for comment in Comment.objects.filter(author=user, deleted_at__isnull=True)
            .select_related("thread")
            .order_by("created_at")[:1000]
        ]
        payload = {
            "exportedAt": timezone.now().isoformat(),
            "user": UserSerializer(user).data,
            "workspaces": [
                {
                    "id": str(membership.workspace_id),
                    "name": membership.workspace.name,
                    "role": membership.role,
                    "joinedAt": membership.created_at.isoformat(),
                }
                for membership in memberships
            ],
            "documents": documents,
            "comments": comments,
        }
        response = Response(payload)
        response["Content-Disposition"] = 'attachment; filename="coopedocs-mis-datos.json"'
        return response


class AccountDeleteView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle, MutationRateThrottle]

    @extend_schema(tags=["auth"], request=None, responses={204: None})
    def post(self, request):
        enforce_csrf(request)
        from apps.activity.models import Notification
        from apps.documents.models import CollectionShareLink
        from apps.workspaces.models import Workspace, WorkspaceMembership

        password = str(request.data.get("password") or "")
        user = request.user
        if not user.check_password(password):
            raise ValidationError({"password": ["La contraseña no es correcta."]})
        owned = list(Workspace.objects.filter(owner=user, memberships__user=user))
        shared_owned = [
            workspace.name
            for workspace in owned
            if WorkspaceMembership.objects.filter(workspace=workspace).exclude(user=user).exists()
        ]
        if shared_owned:
            return Response(
                {
                    "error": {
                        "code": "conflict",
                        "message": (
                            "Antes de eliminar tu cuenta debes quitar a los demás miembros o "
                            "eliminar los espacios que compartes: " + ", ".join(shared_owned)
                        ),
                    }
                },
                status=status.HTTP_409_CONFLICT,
            )
        user_id = str(user.id)
        now = timezone.now()
        with transaction.atomic():
            for workspace in owned:
                delete_workspace(workspace)
            WorkspaceMembership.objects.filter(user=user).delete()
            DocumentPermission.objects.filter(user=user).delete()
            Notification.objects.filter(user=user).delete()
            DocumentShareLink.objects.filter(created_by=user, revoked_at__isnull=True).update(
                revoked_at=now
            )
            CollectionShareLink.objects.filter(created_by=user, revoked_at__isnull=True).update(
                revoked_at=now
            )
            user.is_active = False
            user.is_staff = False
            user.is_superuser = False
            user.email = f"deleted-{user.id}@deleted.invalid"
            user.name = "Cuenta eliminada"
            user.avatar_url = ""
            user.set_unusable_password()
            user.save()
            logout(request)
        transaction.on_commit(
            lambda: notify_collaboration(
                f"/internal/v1/users/{user_id}/access-changed",
                {"eventId": str(uuid.uuid4()), "reason": "account_deleted"},
            )
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
