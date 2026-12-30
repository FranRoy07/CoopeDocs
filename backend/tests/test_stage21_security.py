"""Auditoría de seguridad Etapa C: cuotas, uploads, límites, docs y configuración."""

import base64
import io
from unittest.mock import Mock

import pytest
from apps.activity.models import AnalyticsEvent
from apps.documents.models import Asset
from config.settings import INSECURE_DEV_SECRET_KEY, resolve_secret_key
from django.core.exceptions import ImproperlyConfigured
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, override_settings
from django.utils import timezone

pytestmark = pytest.mark.django_db


def _workspace(client, name="Equipo"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def _collection(client, workspace_id):
    return client.get(f"/api/v1/workspaces/{workspace_id}/collections/").json()[0]


def _document(client, workspace_id, collection_id, title="Documento"):
    response = client.post(
        "/api/v1/documents/",
        {"workspace": workspace_id, "collection": collection_id, "title": title},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def _rates(**overrides):
    rates = {
        "auth": "20/min",
        "auth_email": "20/min",
        "import": "20/min",
        "public": "120/min",
        "analytics": "30/min",
        "write": "180/min",
        "create": "30/min",
        "upload": "20/min",
    }
    rates.update(overrides)
    return {
        "DEFAULT_AUTHENTICATION_CLASSES": ["config.authentication.CsrfSessionAuthentication"],
        "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
        "DEFAULT_THROTTLE_RATES": rates,
        "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
        "EXCEPTION_HANDLER": "config.exceptions.api_exception_handler",
    }


@override_settings(REST_FRAMEWORK=_rates(create="2/min"))
def test_mutation_quota_limits_workspace_creation(make_user, login_client):
    client = login_client(make_user(email="quota-workspace@example.com"))
    for index in range(2):
        response = client.post("/api/v1/workspaces/", {"name": f"W{index}"}, format="json")
        assert response.status_code == 201, response.content
    blocked = client.post("/api/v1/workspaces/", {"name": "W3"}, format="json")
    assert blocked.status_code == 429


@override_settings(REST_FRAMEWORK=_rates(auth="100/min", auth_email="2/min"))
def test_auth_email_throttle_blocks_across_ips(csrf_client, fetch_csrf, make_user):
    user = make_user(email="email-throttle@example.com")
    for ip in ["10.0.0.1", "10.0.0.2"]:
        token = fetch_csrf(csrf_client)
        response = csrf_client.post(
            "/api/v1/auth/login/",
            {"email": user.email, "password": "Incorrecta#1"},
            format="json",
            HTTP_X_CSRFTOKEN=token,
            REMOTE_ADDR=ip,
        )
        assert response.status_code == 401, response.content
    token = fetch_csrf(csrf_client)
    blocked = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "  EMAIL-THROTTLE@example.com ", "password": "Incorrecta#1"},
        format="json",
        HTTP_X_CSRFTOKEN=token,
        REMOTE_ADDR="10.0.0.3",
    )
    assert blocked.status_code == 429


def test_presigned_upload_signs_content_length_and_confirm_cleans_invalid(
    monkeypatch, make_user, login_client
):
    monkeypatch.setenv("AWS_ENDPOINT_URL_S3", "https://storage.example.com")
    monkeypatch.setenv("AWS_REGION", "us-east-2")
    monkeypatch.setenv("S3_BUCKET", "coopedocs-covers")
    client = login_client(make_user(email="upload-limits@example.com"))
    workspace = _workspace(client)
    collection = _collection(client, workspace["id"])
    document = _document(client, workspace["id"], collection["id"])

    storage = Mock()
    storage.generate_presigned_url.return_value = "https://storage.example.com/upload"
    monkeypatch.setattr("apps.documents.views._storage_client", lambda: storage)

    uploaded = client.post(
        f"/api/v1/documents/{document['id']}/cover/upload/",
        {"mime_type": "image/jpeg", "size": 1234, "alt_text": "Portada"},
        format="json",
    )
    assert uploaded.status_code == 200, uploaded.content
    params = storage.generate_presigned_url.call_args.kwargs["Params"]
    assert params["ContentLength"] == 1234
    asset_id = uploaded.json()["assetId"]

    storage.head_object.return_value = {
        "ContentLength": 6 * 1024 * 1024,
        "ContentType": "image/jpeg",
    }
    rejected = client.post(f"/api/v1/assets/{asset_id}/confirm/", format="json")
    assert rejected.status_code == 400
    storage.delete_object.assert_called_once()
    assert not Asset.objects.filter(id=asset_id).exists()


def test_collab_persist_rejects_oversized_yjs_state(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage21-secret")
    client = login_client(make_user(email="collab-size@example.com"))
    workspace = _workspace(client)
    collection = _collection(client, workspace["id"])
    document = _document(client, workspace["id"], collection["id"], "Tamaño")
    oversized = base64.b64encode(b"x" * 64).decode("ascii")
    with override_settings(COLLAB_MAX_YJS_STATE_BYTES=16):
        response = client.post(
            f"/internal/v1/documents/{document['id']}/state",
            {
                "yjsState": oversized,
                "contentEpoch": 1,
                "title": "Tamaño",
                "plainText": "contenido",
                "data": {"schemaVersion": 1},
            },
            format="json",
            HTTP_AUTHORIZATION="Bearer stage21-secret",
        )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"


def test_parse_file_rejects_zip_bomb_and_invalid_docx(make_user, login_client):
    from docx import Document as DocxDocument

    client = login_client(make_user(email="docx-safety@example.com"))
    buffer = io.BytesIO()
    doc = DocxDocument()
    doc.add_heading("Seguro", level=1)
    doc.add_paragraph("Contenido normal")
    doc.save(buffer)
    valid_bytes = buffer.getvalue()

    with override_settings(DOCX_MAX_UNCOMPRESSED_BYTES=10):
        bomb = SimpleUploadedFile(
            "bomba.docx",
            valid_bytes,
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        response = client.post("/api/v1/documents/parse-file/", {"file": bomb}, format="multipart")
    assert response.status_code == 400

    fake = SimpleUploadedFile(
        "falso.docx",
        b"esto no es un zip",
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    invalid = client.post("/api/v1/documents/parse-file/", {"file": fake}, format="multipart")
    assert invalid.status_code == 400


def test_resolve_secret_key_fails_fast_in_production():
    assert resolve_secret_key(True, None) == INSECURE_DEV_SECRET_KEY
    for value in [None, "", INSECURE_DEV_SECRET_KEY, "corta"]:
        with pytest.raises(ImproperlyConfigured):
            resolve_secret_key(False, value)
    strong = "s" * 40
    assert resolve_secret_key(False, strong) == strong


@override_settings(ENABLE_API_DOCS=False)
def test_api_docs_are_restricted_by_default_flag(api_client):
    assert api_client.get("/api/v1/schema/").status_code == 403
    assert api_client.get("/api/v1/docs/").status_code == 403


def test_purge_expired_command_removes_old_analytics():
    old = AnalyticsEvent.objects.create(name="landing_view", session_id="old", path="/")
    recent = AnalyticsEvent.objects.create(name="landing_view", session_id="new", path="/")
    AnalyticsEvent.objects.filter(pk=old.pk).update(
        created_at=timezone.now() - timezone.timedelta(days=200)
    )
    call_command("purge_expired")
    assert not AnalyticsEvent.objects.filter(pk=old.pk).exists()
    assert AnalyticsEvent.objects.filter(pk=recent.pk).exists()


def test_admin_login_is_rate_limited():
    client = Client()
    for _ in range(5):
        client.post("/admin/login/", {"username": "nadie", "password": "mal"})
    blocked = client.post("/admin/login/", {"username": "nadie", "password": "mal"})
    assert blocked.status_code == 429


def test_search_escapes_html_and_handles_sql_metacharacters(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage21-secret")
    client = login_client(make_user(email="search-safety@example.com"))
    workspace = _workspace(client)
    collection = _collection(client, workspace["id"])
    document = _document(
        client,
        workspace["id"],
        collection["id"],
        "<img src=x onerror=alert(1)> receta",
    )
    persisted = client.post(
        f"/internal/v1/documents/{document['id']}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": "<img src=x onerror=alert(1)> receta",
            "plainText": "<script>alert(1)</script> receta",
            "data": {"schemaVersion": 1},
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage21-secret",
    )
    assert persisted.status_code == 200
    found = client.get(f"/api/v1/workspaces/{workspace['id']}/search/?q=receta")
    assert found.status_code == 200
    title = found.json()["results"][0]["title"]
    snippet = found.json()["results"][0]["snippet"]
    assert "<img" not in title.lower()
    assert "&lt;img" in title
    assert "<script" not in snippet.lower()
    assert "&#x27;" in snippet or "&lt;script" in snippet
    injected = client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/",
        {"q": "' OR 1=1 --"},
    )
    assert injected.status_code == 200
    assert isinstance(injected.json()["results"], list)
