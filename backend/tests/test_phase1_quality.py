import base64
from unittest.mock import Mock

import pytest
from apps.documents.models import DocumentProjection

pytestmark = pytest.mark.django_db

PASSWORD = "ClaveSegura#2026"


def _setup_document(client, title="Documento"):
    workspace = client.post("/api/v1/workspaces/", {"name": "Calidad"}, format="json").json()
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": title,
            "item_type": "free",
        },
        format="json",
    ).json()
    return workspace, collection, document


def test_asset_urls_are_stable_and_content_proxy_streams(monkeypatch, make_user, login_client):
    monkeypatch.setenv("AWS_ENDPOINT_URL_S3", "https://storage.example.com")
    monkeypatch.setenv("AWS_REGION", "us-east-2")
    monkeypatch.setenv("S3_BUCKET", "coopedocs-covers")
    owner = make_user(email="asset-owner@example.com")
    stranger = make_user(email="asset-stranger@example.com")
    client = login_client(owner)
    _, _, document = _setup_document(client, "Portada proxy")

    storage = Mock()
    storage.generate_presigned_url.return_value = "https://storage.example.com/upload"
    storage.head_object.return_value = {
        "ContentLength": 1234,
        "ContentType": "image/jpeg",
    }
    storage.get_object.return_value = {
        "Body": Mock(iter_chunks=Mock(return_value=[b"fake-", b"jpeg-bytes"])),
    }
    monkeypatch.setattr("apps.documents.views._storage_client", lambda: storage)

    uploaded = client.post(
        f"/api/v1/documents/{document['id']}/cover/upload/",
        {"mime_type": "image/jpeg", "size": 1234, "alt_text": "Portada"},
        format="json",
    )
    assert uploaded.status_code == 200, uploaded.content
    asset_id = uploaded.json()["assetId"]
    confirmed = client.post(f"/api/v1/assets/{asset_id}/confirm/", format="json")
    assert confirmed.status_code == 200, confirmed.content

    read_url = client.get(f"/api/v1/assets/{asset_id}/url/")
    assert read_url.status_code == 200
    expected_url = f"/api/v1/assets/{asset_id}/content/"
    assert read_url.json()["url"] == expected_url

    cover = client.get(f"/api/v1/documents/{document['id']}/cover/")
    assert cover.status_code == 200
    assert cover.json()["coverUrl"] == expected_url

    content = client.get(expected_url)
    assert content.status_code == 200
    assert content["Content-Type"] == "image/jpeg"
    assert b"".join(content.streaming_content) == b"fake-jpeg-bytes"

    stranger_client = login_client(stranger)
    assert stranger_client.get(expected_url).status_code == 404


def test_import_uses_plain_text_projection_for_search(make_user, login_client):
    owner = make_user(email="import-projection@example.com")
    client = login_client(owner)
    workspace, collection, _ = _setup_document(client, "Base")

    response = client.post(
        "/api/v1/documents/import/",
        {
            "yjsState": base64.b64encode(b"yjs-state").decode("ascii"),
            "title": "Receta importada",
            "plainText": "Harina integral y levadura madre",
            "collectionId": collection["id"],
            "workspaceId": workspace["id"],
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    document_id = response.json()["id"]
    projection = DocumentProjection.objects.get(document_id=document_id)
    assert "levadura madre" in projection.plain_text

    search = client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/",
        {"q": "levadura", "page": 1, "per_page": 10, "order": "relevance"},
    )
    assert search.status_code == 200
    assert any(item["id"] == document_id for item in search.json()["results"])


def test_email_change_returns_503_when_mail_delivery_fails(monkeypatch, csrf_client, fetch_csrf):
    csrf = fetch_csrf(csrf_client)
    registered = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "mail-fail@example.com", "password": PASSWORD, "name": "Mail"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert registered.status_code == 201
    csrf = registered.json()["csrf_token"]

    def _boom(*args, **kwargs):
        raise OSError("smtp down")

    monkeypatch.setattr("apps.accounts.views.send_mail", _boom)
    response = csrf_client.post(
        "/api/v1/auth/email-change/",
        {"new_email": "mail-fail-new@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"
    assert "No se pudo enviar" in response.json()["error"]["message"]


def test_password_reset_surfaces_mail_failure_for_existing_user(
    monkeypatch, csrf_client, fetch_csrf, make_user
):
    make_user(email="reset-fail@example.com")
    csrf = fetch_csrf(csrf_client)

    def _boom(*args, **kwargs):
        raise OSError("smtp down")

    monkeypatch.setattr("apps.accounts.views.send_mail", _boom)
    response = csrf_client.post(
        "/api/v1/auth/password-reset/",
        {"email": "reset-fail@example.com"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf,
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"


def test_purge_expired_command_removes_old_trash_and_activity(make_user, login_client, settings):
    from datetime import timedelta

    from apps.activity.models import ActivityEvent
    from apps.documents.models import Document
    from django.core.management import call_command
    from django.utils import timezone

    owner = make_user(email="purge-owner@example.com")
    client = login_client(owner)
    workspace, collection, document = _setup_document(client, "Para purgar")
    target = Document.objects.get(id=document["id"])
    target.deleted_at = timezone.now() - timedelta(days=settings.TRASH_RETENTION_DAYS + 2)
    target.status = "archived"
    target.save(update_fields=["deleted_at", "status"])
    old_event = ActivityEvent.objects.create(
        workspace_id=workspace["id"],
        actor=owner,
        verb="document.created",
        target_type="document",
        target_id=str(target.id),
    )
    ActivityEvent.objects.filter(pk=old_event.pk).update(
        created_at=timezone.now() - timedelta(days=settings.ACTIVITY_RETENTION_DAYS + 2),
    )

    call_command("purge_expired")

    assert not Document.objects.filter(id=target.id).exists()
    assert not ActivityEvent.objects.filter(pk=old_event.pk).exists()
