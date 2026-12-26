from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.views import exception_handler as drf_exception_handler


class Conflict(exceptions.APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "La operación entra en conflicto con el estado actual del recurso."
    default_code = "conflict"


class ServiceUnavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "El servicio requerido no está disponible."
    default_code = "service_unavailable"


def _normalize_fields(detail):
    if isinstance(detail, dict):
        return {str(key): _normalize_fields(value) for key, value in detail.items()}
    if isinstance(detail, list):
        return [str(item) for item in detail]
    return [str(detail)]


def _error_payload(code: str, message: str, fields: dict | None = None) -> dict:
    return {"error": {"code": code, "message": message, "fields": fields or {}}}


def api_exception_handler(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, exceptions.ValidationError):
        fields = _normalize_fields(exc.detail)
        if not isinstance(fields, dict):
            fields = {"non_field_errors": fields}
        payload = _error_payload(
            "validation_error",
            "Los datos enviados no son válidos.",
            fields,
        )
    elif isinstance(exc, exceptions.Throttled):
        fields = {"retry_after": [str(exc.wait)]} if getattr(exc, "wait", None) is not None else {}
        payload = _error_payload(
            "throttled",
            "Demasiadas solicitudes. Intenta nuevamente más tarde.",
            fields,
        )
    elif isinstance(exc, exceptions.NotAuthenticated):
        payload = _error_payload(
            "not_authenticated",
            "Debes iniciar sesión para continuar.",
        )
    elif isinstance(exc, exceptions.AuthenticationFailed):
        payload = _error_payload("authentication_failed", str(exc.detail))
    elif isinstance(exc, exceptions.PermissionDenied):
        code = getattr(exc.detail, "code", None) or "permission_denied"
        payload = _error_payload(code, str(exc.detail))
    elif isinstance(exc, exceptions.NotFound):
        payload = _error_payload("not_found", "Recurso no encontrado.")
    elif isinstance(exc, exceptions.MethodNotAllowed):
        payload = _error_payload("method_not_allowed", "Método no permitido.")
    elif isinstance(exc, exceptions.APIException):
        detail = exc.detail
        code = getattr(detail, "code", None) or getattr(exc, "default_code", "error")
        payload = _error_payload(code, str(detail))
    else:
        payload = _error_payload("error", "No se pudo completar la solicitud.")

    response.data = payload
    return response
