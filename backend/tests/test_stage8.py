import uuid

import pytest
from apps.documents.models import DocumentPermission, DocumentProjection
from apps.documents.projection import sanitize_projection

pytestmark = pytest.mark.django_db


def create_workspace(client, name="Equipo"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def create_collection(client, workspace_id, name, template_key="wiki"):
    catalog = client.get("/api/v1/templates/").json()
    template = next(item for item in catalog if item["key"] == template_key)
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/collections/",
        {
            "name": name,
            "template_key": template_key,
            "template_version": 1,
            "theme_key": template["defaultTheme"],
            "layout_key": template["defaultLayout"],
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json(), template


def create_document(client, workspace_id, collection_id, title, item_type="wiki"):
    response = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace_id,
            "collection": collection_id,
            "title": title,
            "item_type": item_type,
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def persist_projection(client, document_id, title, data):
    response = client.post(
        f"/internal/v1/documents/{document_id}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": title,
            "plainText": title,
            "data": data,
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage8-secret",
    )
    assert response.status_code == 200, response.content


def test_designer_publishes_validates_and_resets(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage8-secret")
    owner = make_user(email="owner-stage8@example.com")
    editor = make_user(email="editor-stage8@example.com")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    workspace = create_workspace(owner_client, "Wiki")
    collection, template = create_collection(owner_client, workspace["id"], "Personajes")

    assert collection["config"] == template["defaultDesign"]
    assert collection["config_revision"] == 1
    specs = {item["key"]: item for item in template["componentSpecs"]}
    assert specs["character-sheet"]["settingsSchema"]["showTypes"]["type"] == "boolean"
    assert collection["theme_key"] == template["defaultTheme"]

    document = create_document(owner_client, workspace["id"], collection["id"], "Héroe oculto")
    persist_projection(
        owner_client,
        document["id"],
        "Héroe oculto",
        {
            "schemaVersion": 1,
            "attributes": [{"id": "a1", "key": "Nivel", "type": "number", "value": 12}],
        },
    )

    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    forbidden = editor_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": "warm",
            "layout_key": "wiki-wide",
            "config": template["defaultDesign"],
            "config_revision": 1,
        },
        format="json",
    )
    assert forbidden.status_code == 403
    forbidden_reset = editor_client.post(
        f"/api/v1/collections/{collection['id']}/design/reset/",
        {"config_revision": 1},
        format="json",
    )
    assert forbidden_reset.status_code == 403

    draft = {
        "schemaVersion": 1,
        "components": [
            {
                "type": item["type"],
                "enabled": item["enabled"] and item["type"] != "cover",
                "order": len(template["defaultDesign"]["components"]) - item["order"] + 1,
                "settings": {**item["settings"]},
            }
            for item in reversed(template["defaultDesign"]["components"])
        ],
    }
    for component in draft["components"]:
        if component["type"] == "character-sheet":
            component["settings"]["showTypes"] = False
        if component["type"] == "article-index":
            component["enabled"] = True
            component["settings"]["sort"] = "updated"

    published = owner_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": "warm",
            "layout_key": "wiki-wide",
            "config": draft,
            "config_revision": 1,
        },
        format="json",
    )
    assert published.status_code == 200, published.content
    result = published.json()
    assert result["config_revision"] == 2
    assert result["theme_key"] == "warm"
    assert [item["type"] for item in result["config"]["components"]] == [
        item["type"] for item in draft["components"]
    ]
    assert DocumentProjection.objects.get(document_id=document["id"]).data["attributes"] == [
        {"id": "a1", "key": "Nivel", "type": "number", "value": 12}
    ]

    stale = owner_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": "warm",
            "layout_key": "wiki-wide",
            "config": draft,
            "config_revision": 1,
        },
        format="json",
    )
    assert stale.status_code == 409

    invalid_configs = []
    unknown_component = {
        "schemaVersion": 1,
        "components": [
            *draft["components"],
            {"type": "tabla", "enabled": True, "order": 99, "settings": {}},
        ],
    }
    invalid_configs.append(unknown_component)
    invalid_configs.append({**draft, "unknown": True})
    invalid_configs.append(
        {
            "schemaVersion": 1,
            "components": [
                {**item, "settings": {**item["settings"], "desconocido": 1}}
                if item["type"] == "character-sheet"
                else item
                for item in draft["components"]
            ],
        }
    )
    invalid_configs.append(
        {
            "schemaVersion": 1,
            "components": [
                {**item, "enabled": False} if item["type"] == "body" else item
                for item in draft["components"]
            ],
        }
    )
    invalid_configs.append(
        {
            "schemaVersion": 1,
            "components": [
                {**item, "order": 1} if index > 0 else item
                for index, item in enumerate(draft["components"])
            ],
        }
    )
    for config in invalid_configs:
        response = owner_client.put(
            f"/api/v1/collections/{collection['id']}/design/",
            {
                "theme_key": "warm",
                "layout_key": "wiki-wide",
                "config": config,
                "config_revision": 2,
            },
            format="json",
        )
        assert response.status_code == 400, response.content

    stale_reset = owner_client.post(
        f"/api/v1/collections/{collection['id']}/design/reset/",
        {"config_revision": 1},
        format="json",
    )
    assert stale_reset.status_code == 409

    reset = owner_client.post(
        f"/api/v1/collections/{collection['id']}/design/reset/",
        {"config_revision": 2},
        format="json",
    )
    assert reset.status_code == 200, reset.content
    assert reset.json()["config"] == template["defaultDesign"]
    assert reset.json()["theme_key"] == template["defaultTheme"]
    assert reset.json()["layout_key"] == template["defaultLayout"]
    assert reset.json()["config_revision"] == 3


def test_designer_rejects_out_of_range_setting():
    from apps.documents.templates import default_design, validate_collection_config
    from rest_framework.exceptions import ValidationError

    config = default_design("cooking")
    for component in config["components"]:
        if component["type"] == "recipe-gallery":
            component["enabled"] = True
            component["settings"]["columns"] = 99
    with pytest.raises(ValidationError):
        validate_collection_config("cooking", config)


def test_projection_sanitizes_typed_attributes_and_relations():
    target = str(uuid.uuid4())
    projection = sanitize_projection(
        {
            "schemaVersion": 1,
            "attributes": [
                {"id": "a1", "key": "Nivel", "type": "number", "value": 12},
                {"id": "a2", "key": "Vivo", "type": "boolean", "value": True},
                {"id": "a3", "key": "Título", "type": "text", "value": "Guardián"},
                {"id": "a4", "key": "Desde", "type": "date", "value": "2026-12-26"},
                {"id": "a5", "key": "Fecha inválida", "type": "date", "value": "26/12/2026"},
                {"id": "a6", "key": "Número inválido", "type": "number", "value": True},
                {"id": "a7", "key": "Desconocido", "type": "tabla", "value": "x"},
            ],
            "relations": [
                {"id": "r1", "type": "aliado", "targetId": target.upper()},
                {"id": "r2", "type": "aliado", "targetId": target},
                {"id": "r3", "type": "enemigo", "targetId": "no-es-uuid"},
            ],
        }
    )

    assert projection["attributes"] == [
        {"id": "a1", "key": "Nivel", "type": "number", "value": 12},
        {"id": "a2", "key": "Vivo", "type": "boolean", "value": True},
        {"id": "a3", "key": "Título", "type": "text", "value": "Guardián"},
        {"id": "a4", "key": "Desde", "type": "date", "value": "2026-12-26"},
    ]
    assert projection["relations"] == [{"id": "r1", "type": "aliado", "targetId": target}]


def test_relations_hide_deleted_and_unauthorized_targets(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage8-secret")
    owner = make_user(email="owner-relations@example.com")
    external = make_user(email="external-relations@example.com")
    owner_client = login_client(owner)
    external_client = login_client(external)
    workspace = create_workspace(owner_client, "Universo")
    wiki, _ = create_collection(owner_client, workspace["id"], "Fichas", "wiki")
    other_collection, _ = create_collection(owner_client, workspace["id"], "Recetario", "cooking")
    alpha = create_document(owner_client, workspace["id"], wiki["id"], "Alpha Secreta")
    beta = create_document(owner_client, workspace["id"], wiki["id"], "Beta Privada")
    gamma = create_document(owner_client, workspace["id"], wiki["id"], "Gamma Oculta")
    delta = create_document(owner_client, workspace["id"], wiki["id"], "Delta Abierta")
    recipe = create_document(
        owner_client, workspace["id"], other_collection["id"], "Tortilla", "cooking"
    )
    missing = str(uuid.uuid4())

    persist_projection(
        owner_client,
        alpha["id"],
        "Alpha Secreta",
        {
            "schemaVersion": 1,
            "attributes": [{"id": "a1", "key": "Nivel", "type": "number", "value": 90}],
            "relations": [
                {"id": "r1", "type": "aliado", "targetId": beta["id"]},
                {"id": "r2", "type": "rival", "targetId": gamma["id"]},
                {"id": "r3", "type": "aliado", "targetId": delta["id"]},
                {"id": "r4", "type": "referencia", "targetId": recipe["id"]},
                {"id": "r5", "type": "perdido", "targetId": missing},
            ],
        },
    )
    persist_projection(
        owner_client,
        gamma["id"],
        "Gamma Oculta",
        {
            "schemaVersion": 1,
            "relations": [{"id": "r6", "type": "mentor", "targetId": alpha["id"]}],
        },
    )

    owner_view = owner_client.get(f"/api/v1/documents/{alpha['id']}/relations/")
    assert owner_view.status_code == 200
    outgoing = {item["id"]: item for item in owner_view.json()["outgoing"]}
    incoming = owner_view.json()["incoming"]
    assert outgoing["r1"]["available"] is True
    assert outgoing["r1"]["title"] == "Beta Privada"
    assert outgoing["r2"]["title"] == "Gamma Oculta"
    assert outgoing["r3"]["title"] == "Delta Abierta"
    assert outgoing["r4"]["available"] is False
    assert "targetId" not in outgoing["r4"]
    assert outgoing["r5"]["available"] is False
    assert incoming == [
        {
            "id": "r6",
            "type": "mentor",
            "targetId": gamma["id"],
            "available": True,
            "title": "Gamma Oculta",
        }
    ]

    deleted = owner_client.delete(f"/api/v1/documents/{beta['id']}/")
    assert deleted.status_code == 204
    after_delete = owner_client.get(f"/api/v1/documents/{alpha['id']}/relations/")
    deleted_entry = next(item for item in after_delete.json()["outgoing"] if item["id"] == "r1")
    assert deleted_entry["available"] is False
    assert deleted_entry["label"] == "No disponible"
    assert "targetId" not in deleted_entry
    assert "Beta Privada" not in after_delete.content.decode("utf-8")

    DocumentPermission.objects.create(document_id=alpha["id"], user=external, role="viewer")
    external_view = external_client.get(f"/api/v1/documents/{alpha['id']}/relations/")
    assert external_view.status_code == 200
    external_body = external_view.content.decode("utf-8")
    external_outgoing = {item["id"]: item for item in external_view.json()["outgoing"]}
    assert external_outgoing["r1"]["available"] is False
    assert external_outgoing["r2"]["available"] is False
    assert external_outgoing["r3"]["available"] is False
    assert external_outgoing["r3"]["label"] == "No disponible"
    assert "targetId" not in external_outgoing["r3"]
    assert external_view.json()["incoming"] == [
        {
            "id": "r6",
            "type": "mentor",
            "available": False,
            "title": None,
            "label": "No disponible",
        }
    ]
    for secret_title in ("Beta Privada", "Gamma Oculta", "Delta Abierta", "Tortilla"):
        assert secret_title not in external_body
    assert gamma["id"] not in external_body
    assert delta["id"] not in external_body


def test_projection_redaction_hides_unauthorized_target_ids():
    from apps.documents.relations import redact_projection_relations

    visible = str(uuid.uuid4())
    hidden = str(uuid.uuid4())
    projection = {
        "schemaVersion": 1,
        "relations": [
            {"id": "r1", "type": "aliado", "targetId": visible},
            {"id": "r2", "type": "rival", "targetId": hidden},
            {"id": "r3", "type": "perdido", "targetId": str(uuid.uuid4())},
        ],
    }
    clean = redact_projection_relations(projection, {visible})
    assert clean["relations"] == [
        {"id": "r1", "type": "aliado", "targetId": visible, "available": True},
        {"id": "r2", "type": "rival", "available": False},
        {"id": "r3", "type": "perdido", "available": False},
    ]
    assert hidden not in str(clean)
    assert projection["relations"][1]["targetId"] == hidden
