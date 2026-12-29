# ruff: noqa: F403,F405
from config.settings import *  # noqa: F403,F405

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        # DB separada para pruebas E2E/Playwright (no tocar e2e.sqlite3 de dev/demo)
        "NAME": BASE_DIR / "e2e_test.sqlite3",
    }
}

DEBUG = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SECURE_SSL_REDIRECT = False
SECURE_HSTS_SECONDS = 0
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {"auth": "1000/min", "import": "1000/min", "public": "10000/min"},
}
