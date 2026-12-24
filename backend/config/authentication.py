from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import APIException, PermissionDenied


class CsrfFailure(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = (
        "No se pudo verificar la protección CSRF. Recarga la página e inténtalo de nuevo."
    )
    default_code = "csrf_failed"


class CsrfSessionAuthentication(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"

    def enforce_csrf(self, request):
        try:
            super().enforce_csrf(request)
        except PermissionDenied as exc:
            raise CsrfFailure() from exc


class CsrfSessionAuthenticationScheme(OpenApiAuthenticationExtension):
    target_class = "config.authentication.CsrfSessionAuthentication"
    name = "cookieAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "apiKey",
            "in": "cookie",
            "name": "sessionid",
        }


def enforce_csrf(request) -> None:
    CsrfSessionAuthentication().enforce_csrf(request)
