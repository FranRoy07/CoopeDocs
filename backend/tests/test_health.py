import pytest
from rest_framework.test import APIClient


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


def test_liveness_returns_ok_without_database(api_client, monkeypatch):
    def fail_if_called() -> bool:
        raise AssertionError("liveness must not check the database")

    monkeypatch.setattr("config.health.database_is_ready", fail_if_called)

    response = api_client.get("/api/v1/health/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "api"}


def test_readiness_returns_ok_when_database_is_available(api_client, monkeypatch):
    monkeypatch.setattr("config.health.database_is_ready", lambda: True)

    response = api_client.get("/api/v1/health/ready/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "api", "database": "ok"}


def test_readiness_returns_503_when_database_is_unavailable(api_client, monkeypatch):
    monkeypatch.setattr("config.health.database_is_ready", lambda: False)

    response = api_client.get("/api/v1/health/ready/")

    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "api",
        "database": "unavailable",
    }
