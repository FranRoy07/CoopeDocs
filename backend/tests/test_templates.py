from unittest.mock import Mock

import pytest
from apps.documents.models import Asset, Collection, DocumentProjection
from apps.documents.projection import sanitize_projection

pytestmark = pytest.mark.django_db


def create_workspace(client, name="Recetario"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201
    return response.json()


def test_template_catalog_exposes_free_and_cooking(make_user, login_client):
    client = login_client(make_user(email="templates@example.com"))

    response = client.get("/api/v1/templates/")

    assert response.status_code == 200
    templates = {item["key"]: item for item in response.json()}
    assert {"free", "cooking", "wiki"}.issubset(set(templates))
    assert {"budget", "event-plan", "habit-tracker"}.issubset(set(templates))
    assert len(templates) >= 16
    assert "ingredients" in templates["cooking"]["components"]
    assert "character-sheet" in templates["wiki"]["components"]
    assert templates["wiki"]["defaultDesign"]["schemaVersion"] == 1
    assert templates["cooking"]["description"]
    assert templates["cooking"]["icon"]


def test_cannot_change_template_but_owner_can_change_design(make_user, login_client):
    owner = make_user(email="owner-template@example.com")
    editor = make_user(email="editor-template@example.com")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    workspace = create_workspace(owner_client)

    created = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/",
        {
            "name": "Mis recetas",
            "template_key": "cooking",
            "template_version": 1,
            "theme_key": "warm",
            "layout_key": "recipe-wide",
            "config": {},
        },
        format="json",
    )
    assert created.status_code == 201
    collection = created.json()

    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )

    editor_response = editor_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": "plain",
            "layout_key": "recipe-default",
            "config": {},
            "config_revision": 1,
        },
        format="json",
    )
    assert editor_response.status_code == 403

    catalog = owner_client.get("/api/v1/templates/").json()
    cooking = next(item for item in catalog if item["key"] == "cooking")
    config = cooking["defaultDesign"]
    for component in config["components"]:
        if component["type"] == "steps":
            component["settings"]["showDurations"] = False
    owner_response = owner_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": "plain",
            "layout_key": "recipe-default",
            "config": config,
            "config_revision": 1,
        },
        format="json",
    )
    assert owner_response.status_code == 200
    assert owner_response.json()["config_revision"] == 2

    template_change = owner_client.patch(
        f"/api/v1/collections/{collection['id']}/",
        {"template_key": "free"},
        format="json",
    )
    assert template_change.status_code == 409
    assert Collection.objects.get(pk=collection["id"]).template_key == "cooking"


def test_editor_can_rename_collection_but_not_change_design(make_user, login_client):
    owner = make_user(email="rename-owner@example.com")
    editor = make_user(email="rename-editor@example.com")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    workspace = create_workspace(owner_client)
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    collection = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/collections/"
    ).json()[0]

    renamed = editor_client.patch(
        f"/api/v1/collections/{collection['id']}/",
        {"name": "Carpeta renombrada"},
        format="json",
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Carpeta renombrada"

    design = editor_client.patch(
        f"/api/v1/collections/{collection['id']}/",
        {"config": {}},
        format="json",
    )
    assert design.status_code == 403


def test_collection_rejects_incompatible_layout(make_user, login_client):
    client = login_client(make_user(email="layout-template@example.com"))
    workspace = create_workspace(client)

    response = client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/",
        {
            "name": "Documento",
            "template_key": "free",
            "theme_key": "plain",
            "layout_key": "recipe-wide",
        },
        format="json",
    )

    assert response.status_code == 400


def test_projection_sanitizes_recipe_limits():
    projection = sanitize_projection(
        {
            "schemaVersion": 1,
            "template": "cooking",
            "title": "Tortilla",
            "fields": {
                "servings": 4,
                "prepMinutes": -20,
                "cookMinutes": 25,
                "cover": "assets/cover.jpg",
            },
            "categories": ["vegetariano", 42],
            "ingredients": [
                {
                    "id": "i1",
                    "order": "a0",
                    "amount": 4,
                    "unit": "unidad",
                    "name": "huevo",
                    "note": "",
                },
                "invalid",
            ],
            "steps": [
                {
                    "id": "s1",
                    "order": "a0",
                    "duration": 3,
                    "bodyText": "Cortar",
                }
            ],
            "bodyText": "Texto",
        }
    )

    assert projection["fields"]["servings"] == 4
    assert projection["fields"]["prepMinutes"] is None
    assert projection["categories"] == ["vegetariano"]
    assert projection["ingredients"][0]["name"] == "huevo"
    assert projection["steps"][0]["bodyText"] == "Cortar"


def test_category_filter_reads_sanitized_projection(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage5-secret")
    client = login_client(make_user(email="category-template@example.com"))
    workspace = create_workspace(client)
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Tortilla",
        },
        format="json",
    ).json()

    persisted = client.post(
        f"/internal/v1/documents/{document['id']}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": "Tortilla",
            "plainText": "Tortilla clásica",
            "data": {
                "schemaVersion": 1,
                "template": "cooking",
                "title": "Tortilla",
                "categories": ["vegetariano"],
            },
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage5-secret",
    )
    assert persisted.status_code == 200
    assert DocumentProjection.objects.get(document_id=document["id"]).categories == ["vegetariano"]

    filtered = client.get(
        "/api/v1/documents/",
        {"workspace": workspace["id"], "collection": collection["id"], "category": "vegetariano"},
    )
    assert filtered.status_code == 200
    assert filtered.json()["count"] == 1


def test_cover_upload_url_and_confirm(monkeypatch, make_user, login_client):
    monkeypatch.setenv("AWS_ENDPOINT_URL_S3", "https://storage.example.com")
    monkeypatch.setenv("AWS_REGION", "us-east-2")
    monkeypatch.setenv("S3_BUCKET", "coopedocs-covers")

    client = login_client(make_user(email="cover-template@example.com"))
    workspace = create_workspace(client)
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Portada",
            "item_type": "free",
        },
        format="json",
    )
    assert document.status_code == 201

    storage = Mock()
    storage.generate_presigned_url.return_value = "https://storage.example.com/upload"
    storage.head_object.return_value = {
        "ContentLength": 1024,
        "ContentType": "image/jpeg",
    }

    monkeypatch.setattr(
        "apps.documents.views._storage_client",
        lambda: storage,
    )

    uploaded = client.post(
        f"/api/v1/documents/{document.json()['id']}/cover/upload/",
        {
            "mime_type": "image/jpeg",
            "size": 1024,
            "alt_text": "Portada del documento",
        },
        format="json",
    )
    assert uploaded.status_code == 200
    asset_id = uploaded.json()["assetId"]
    assert uploaded.json()["uploadUrl"]

    confirmed = client.post(
        f"/api/v1/assets/{asset_id}/confirm/",
        format="json",
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "ready"
    assert Asset.objects.get(pk=asset_id).status == "ready"
