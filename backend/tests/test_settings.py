import pytest
from config.settings import DEFAULT_DATABASE_URL, DIRECT_DATABASE_COMMANDS, resolve_database_url

RUNTIME_URL = (
    "postgresql://user:pass@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
)
DIRECT_URL = "postgresql://user:pass@ep-example.us-east-2.aws.neon.tech/neondb?sslmode=require"


@pytest.mark.parametrize("command", sorted(DIRECT_DATABASE_COMMANDS))
def test_migration_commands_use_direct_url(monkeypatch, command):
    monkeypatch.setenv("DATABASE_URL", RUNTIME_URL)
    monkeypatch.setenv("DATABASE_URL_DIRECT", DIRECT_URL)

    assert resolve_database_url(["manage.py", command]) == DIRECT_URL


def test_runtime_commands_use_pooler_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", RUNTIME_URL)
    monkeypatch.setenv("DATABASE_URL_DIRECT", DIRECT_URL)

    assert resolve_database_url(["manage.py", "runserver"]) == RUNTIME_URL
    assert resolve_database_url(["pytest"]) == RUNTIME_URL


def test_migration_falls_back_to_runtime_url_without_direct_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", RUNTIME_URL)
    monkeypatch.delenv("DATABASE_URL_DIRECT", raising=False)

    assert resolve_database_url(["manage.py", "migrate"]) == RUNTIME_URL


def test_runtime_falls_back_to_default_url(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)

    assert resolve_database_url(["manage.py", "runserver"]) == DEFAULT_DATABASE_URL
