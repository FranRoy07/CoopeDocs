import itertools

import pytest
from apps.accounts.models import User
from django.core.cache import cache
from rest_framework.test import APIClient

DEFAULT_PASSWORD = "ClaveSegura#2026"


@pytest.fixture(autouse=True)
def clear_throttle_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def csrf_client():
    return APIClient(enforce_csrf_checks=True)


@pytest.fixture
def fetch_csrf():
    def _fetch(client) -> str:
        response = client.get("/api/v1/auth/csrf/")
        assert response.status_code == 200, response.content
        return response.json()["csrf_token"]

    return _fetch


@pytest.fixture
def make_user(db):
    counter = itertools.count(1)

    def _make(
        email: str | None = None,
        name: str = "Usuario",
        password: str = DEFAULT_PASSWORD,
        **extra,
    ) -> User:
        if email is None:
            email = f"usuario{next(counter)}@example.com"
        return User.objects.create_user(email=email, password=password, name=name, **extra)

    return _make


@pytest.fixture
def login_client(fetch_csrf):
    def _login(user: User, password: str = DEFAULT_PASSWORD) -> APIClient:
        client = APIClient(enforce_csrf_checks=True)
        csrf_token = fetch_csrf(client)
        response = client.post(
            "/api/v1/auth/login/",
            {"email": user.email, "password": password},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        assert response.status_code == 200, response.content
        client.defaults["HTTP_X_CSRFTOKEN"] = response.json()["csrf_token"]
        return client

    return _login


@pytest.fixture
def create_workspace(login_client):
    def _create(client, name: str = "Equipo") -> dict:
        response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
        assert response.status_code == 201, response.content
        return response.json()

    return _create
