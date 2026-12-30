from django.core.cache import cache
from django.http import JsonResponse

ADMIN_LOGIN_LIMIT = 5
ADMIN_LOGIN_WINDOW_SECONDS = 60


class AdminLoginRateLimitMiddleware:
    """Frena fuerza bruta contra el login del admin de Django por IP."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ""
        if request.method == "POST" and path.rstrip("/") == "/admin/login":
            ip = request.META.get("REMOTE_ADDR", "unknown")
            key = f"admin-login:{ip}"
            attempts = cache.get(key, 0)
            if attempts >= ADMIN_LOGIN_LIMIT:
                return JsonResponse(
                    {
                        "error": {
                            "code": "throttled",
                            "message": "Demasiados intentos. Espera un minuto.",
                        }
                    },
                    status=429,
                )
            cache.set(key, attempts + 1, ADMIN_LOGIN_WINDOW_SECONDS)
        return self.get_response(request)
