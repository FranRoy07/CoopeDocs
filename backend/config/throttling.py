import hashlib

from django.core.exceptions import ImproperlyConfigured
from rest_framework.settings import api_settings
from rest_framework.throttling import SimpleRateThrottle

FALLBACK_RATES = {
    "auth": "10/min",
    "auth_email": "5/min",
    "import": "20/min",
    "public": "120/min",
    "analytics": "30/min",
    "write": "180/min",
    "create": "30/min",
    "upload": "20/min",
}
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})


def configured_rate(scope: str) -> str:
    rates = api_settings.DEFAULT_THROTTLE_RATES or {}
    if scope in rates:
        return rates[scope]
    if scope in FALLBACK_RATES:
        return FALLBACK_RATES[scope]
    raise ImproperlyConfigured(f"No hay una tasa configurada para el throttle '{scope}'.")


class PublicRateThrottle(SimpleRateThrottle):
    scope = "public"

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class AuthRateThrottle(SimpleRateThrottle):
    scope = "auth"

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class AuthEmailRateThrottle(SimpleRateThrottle):
    """Limita intentos por email normalizado (independiente de la IP)."""

    scope = "auth_email"

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        if request.method != "POST" or not hasattr(request, "data"):
            return None
        raw_email = request.data.get("email") or request.data.get("new_email") or ""
        normalized = str(raw_email).strip().lower()
        if not normalized:
            return None
        digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:32]
        return self.cache_format % {
            "scope": self.scope,
            "ident": f"email:{digest}",
        }


class ImportRateThrottle(SimpleRateThrottle):
    scope = "import"

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class AnalyticsRateThrottle(SimpleRateThrottle):
    scope = "analytics"

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class _UserMutationThrottle(SimpleRateThrottle):
    """Throttle por usuario autenticado (o IP como respaldo) solo para mutaciones."""

    def get_rate(self):
        return configured_rate(self.scope)

    def get_cache_key(self, request, view):
        if request.method in SAFE_METHODS:
            return None
        user = getattr(request, "user", None)
        if user is not None and getattr(user, "is_authenticated", False):
            ident = f"user:{user.pk}"
        else:
            ident = f"ip:{self.get_ident(request)}"
        return self.cache_format % {"scope": self.scope, "ident": ident}


class MutationRateThrottle(_UserMutationThrottle):
    scope = "write"


class CreationRateThrottle(_UserMutationThrottle):
    scope = "create"


class UploadRateThrottle(_UserMutationThrottle):
    scope = "upload"
