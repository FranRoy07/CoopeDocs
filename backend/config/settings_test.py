# ruff: noqa: F403
import os
from urllib.parse import urlparse

import dj_database_url

from config import settings as base_settings
from config.settings import *  # noqa: F403

TEST_DATABASE_URL = os.getenv("DATABASE_URL_DIRECT_TEST", "").strip()
if not TEST_DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL_DIRECT_TEST no está configurada en .env; las pruebas no pueden ejecutarse."
    )

_parsed = urlparse(TEST_DATABASE_URL)
_hostname = (_parsed.hostname or "").lower()
if _parsed.scheme not in {"postgres", "postgresql"}:
    raise RuntimeError("DATABASE_URL_DIRECT_TEST debe ser una URL de PostgreSQL.")
if "-pooler." in _hostname:
    raise RuntimeError("DATABASE_URL_DIRECT_TEST debe usar conexión directa de Neon (sin -pooler).")
for _dev_variable in ("DATABASE_URL", "DATABASE_URL_DIRECT"):
    _dev_hostname = (urlparse(os.getenv(_dev_variable, "").strip()).hostname or "").lower()
    if _dev_hostname and _dev_hostname == _hostname:
        raise RuntimeError(
            "DATABASE_URL_DIRECT_TEST debe apuntar a la rama de pruebas, no a desarrollo."
        )

DATABASES = {
    "default": dj_database_url.parse(
        TEST_DATABASE_URL,
        conn_max_age=0,
        conn_health_checks=False,
    )
}
DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True
DATABASES["default"].setdefault("OPTIONS", {}).setdefault("sslmode", "require")
DATABASES["default"]["TEST"] = {"NAME": "test_coopedocs"}

DEBUG = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
REST_FRAMEWORK = {
    **base_settings.REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {"auth": "1000/min", "import": "1000/min"},
}
