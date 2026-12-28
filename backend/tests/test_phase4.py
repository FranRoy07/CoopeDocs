import pytest
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core import mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

pytestmark = pytest.mark.django_db


def _workspace(client, name="Equipo"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def _collection(client, workspace_id, name="General"):
    existing = client.get(f"/api/v1/workspaces/{workspace_id}/collections/").json()
    for item in existing:
        if item["name"] == name:
            return item
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/collections/",
        {"name": name, "template_key": "free"},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def _document(client, workspace_id, collection_id, title="Documento"):
    response = client.post(
        "/api/v1/documents/",
        {"workspace": workspace_id, "collection": collection_id, "title": title},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def test_duplicate_document_creates_copy(make_user, login_client):
    owner = make_user(email="dup-owner@example.com")
    client = login_client(owner)
    ws = _workspace(client)
    col = _collection(client, ws["id"])
    doc = _document(client, ws["id"], col["id"], title="Original")

    response = client.post(f"/api/v1/documents/{doc['id']}/duplicate/")
    assert response.status_code == 201, response.content
    data = response.json()
    assert data["title"].startswith("Copia de")
    assert data["id"] != doc["id"]
    assert data["workspace"] == ws["id"]


def test_duplicate_document_requires_editor_role(make_user, login_client):
    owner = make_user(email="dup-owner2@example.com")
    viewer = make_user(email="dup-viewer@example.com")
    owner_client = login_client(owner)
    viewer_client = login_client(viewer)
    ws = _workspace(owner_client)
    col = _collection(owner_client, ws["id"])
    doc = _document(owner_client, ws["id"], col["id"], title="Original")

    add = owner_client.post(
        f"/api/v1/workspaces/{ws['id']}/members/",
        {"email": viewer.email, "role": "viewer"},
        format="json",
    )
    assert add.status_code == 201, add.content

    response = viewer_client.post(f"/api/v1/documents/{doc['id']}/duplicate/")
    assert response.status_code == 403


def test_password_reset_request_is_generic(make_user, login_client, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.FRONTEND_URL = "http://localhost:5173"
    user = make_user(email="reset@example.com")
    # no login needed
    from rest_framework.test import APIClient

    client = APIClient(enforce_csrf_checks=True)
    # get csrf
    csrf = client.get("/api/v1/auth/csrf/").json()["csrf_token"]
    response = client.post(
        "/api/v1/auth/password-reset/",
        {"email": user.email},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert len(mail.outbox) == 1
    assert "reset-password" in mail.outbox[0].body


def test_password_reset_confirm_changes_password(make_user, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    user = make_user(email="reset2@example.com", password="oldpass123")
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = PasswordResetTokenGenerator().make_token(user)

    from rest_framework.test import APIClient

    client = APIClient(enforce_csrf_checks=True)
    csrf = client.get("/api/v1/auth/csrf/").json()["csrf_token"]
    response = client.post(
        "/api/v1/auth/password-reset/confirm/",
        {"uid": uid, "token": token, "password": "newpass123"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert response.status_code == 200, response.content
    user.refresh_from_db()
    assert user.check_password("newpass123")


def test_password_reset_confirm_rejects_bad_token(make_user):
    user = make_user(email="reset3@example.com", password="oldpass123")
    uid = urlsafe_base64_encode(force_bytes(user.pk))

    from rest_framework.test import APIClient

    client = APIClient(enforce_csrf_checks=True)
    csrf = client.get("/api/v1/auth/csrf/").json()["csrf_token"]
    response = client.post(
        "/api/v1/auth/password-reset/confirm/",
        {"uid": uid, "token": "bad-token", "password": "newpass123"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert response.status_code == 400
