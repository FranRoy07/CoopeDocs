"""Auditoría de seguridad Fase 2: importación, aislamiento, exportación, CSV y límites."""

import base64
import csv
import io

import pytest
from django.test import override_settings

pytestmark = pytest.mark.django_db

VALID_YJS = base64.b64encode(b"test-yjs-state-data").decode("ascii")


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


def _import_payload(workspace_id, collection_id, **overrides):
    payload = {
        "yjsState": VALID_YJS,
        "title": "Importado",
        "workspaceId": workspace_id,
        "collectionId": collection_id,
    }
    payload.update(overrides)
    return payload


def test_import_rejects_invalid_size_types_and_cross_workspace_collection(make_user, login_client):
    owner = make_user(email="sec-import-owner@example.com")
    other = make_user(email="sec-import-other@example.com")
    owner_client = login_client(owner)
    other_client = login_client(other)

    workspace = _workspace(owner_client, "Importación")
    collection = _collection(owner_client, workspace["id"])
    other_workspace = _workspace(other_client, "Ajena")
    other_collection = _collection(other_client, other_workspace["id"])

    # Tamaño máximo de yjsState
    oversized = base64.b64encode(b"A" * 1_600_000).decode("ascii")
    res = owner_client.post(
        "/api/v1/documents/import/",
        _import_payload(workspace["id"], collection["id"], yjsState=oversized),
        format="json",
    )
    assert res.status_code == 400

    # Base64 inválido / tipo inválido
    res = owner_client.post(
        "/api/v1/documents/import/",
        _import_payload(workspace["id"], collection["id"], yjsState="!!!not-base64!!!"),
        format="json",
    )
    assert res.status_code == 400
    res = owner_client.post(
        "/api/v1/documents/import/",
        _import_payload(workspace["id"], collection["id"], yjsState=["ab", "cd"]),
        format="json",
    )
    assert res.status_code == 400

    # IDs inválidos y colección de otro workspace
    assert (
        owner_client.post(
            "/api/v1/documents/import/",
            _import_payload("no-es-uuid", collection["id"]),
            format="json",
        ).status_code
        == 400
    )
    assert (
        owner_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], other_collection["id"]),
            format="json",
        ).status_code
        == 400
    )

    # Título demasiado largo (evita DataError 500 en PostgreSQL)
    assert (
        owner_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], collection["id"], title="x" * 241),
            format="json",
        ).status_code
        == 400
    )

    # Usuario ajeno al workspace no puede importar allí
    assert (
        other_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], collection["id"]),
            format="json",
        ).status_code
        == 403
    )

    # Importación válida y rechazo por duplicado en la misma colección
    assert (
        owner_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], collection["id"]),
            format="json",
        ).status_code
        == 201
    )
    assert (
        owner_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], collection["id"]),
            format="json",
        ).status_code
        == 409
    )


def test_import_requires_editor_role(make_user, login_client):
    owner = make_user(email="sec-imp-owner@example.com")
    viewer = make_user(email="sec-imp-viewer@example.com")
    owner_client = login_client(owner)
    viewer_client = login_client(viewer)

    workspace = _workspace(owner_client, "Roles import")
    collection = _collection(owner_client, workspace["id"])
    res = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": viewer.email, "role": "viewer"},
        format="json",
    )
    assert res.status_code == 201

    assert (
        viewer_client.post(
            "/api/v1/documents/import/",
            _import_payload(workspace["id"], collection["id"]),
            format="json",
        ).status_code
        == 403
    )


def test_search_activity_and_trash_do_not_leak_other_workspace_data(
    monkeypatch, make_user, login_client
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage20-secret")
    owner = make_user(email="sec-leak-owner@example.com")
    editor = make_user(email="sec-leak-editor@example.com")
    outsider = make_user(email="sec-leak-outsider@example.com")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    outsider_client = login_client(outsider)

    workspace = _workspace(owner_client, "Privado")
    collection = _collection(owner_client, workspace["id"])
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    doc = _document(owner_client, workspace["id"], collection["id"], "Sopa secreta")
    persist = owner_client.post(
        f"/internal/v1/documents/{doc['id']}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": "Sopa secreta",
            "plainText": "INGREDIENTE_SECRETO_AJI",
            "data": {"schemaVersion": 1},
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage20-secret",
    )
    assert persist.status_code == 200

    # Los eventos sensibles de miembros no se exponen a editores.
    editor_events = editor_client.get(f"/api/v1/workspaces/{workspace['id']}/activity/").json()[
        "results"
    ]
    assert all(
        item["verb"] not in {"member.role_changed", "member.removed"} for item in editor_events
    )
    assert all(item["targetType"] != "invitation" for item in editor_events)

    # Búsqueda: outsider no ve resultados ni snippet de otro workspace.
    outsider_search = outsider_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/", {"q": "INGREDIENTE_SECRETO_AJI"}
    )
    assert outsider_search.status_code == 403
    outsider_own = _workspace(outsider_client, "Ajena")
    search_other = outsider_client.get(
        f"/api/v1/workspaces/{outsider_own['id']}/search/", {"q": "INGREDIENTE_SECRETO_AJI"}
    )
    assert search_other.status_code == 200
    assert search_other.json()["results"] == []

    # Papelera: outsider no ve ni restaura ni purga documentos ajenos.
    assert owner_client.delete(f"/api/v1/documents/{doc['id']}/").status_code == 204
    assert outsider_client.get(f"/api/v1/workspaces/{workspace['id']}/trash/").status_code == 403
    assert outsider_client.post(f"/api/v1/documents/{doc['id']}/restore/").status_code == 403
    assert outsider_client.delete(f"/api/v1/documents/{doc['id']}/purge/").status_code == 403
    trash = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/trash/").json()["results"]
    assert any(item["id"] == doc["id"] for item in trash)


def test_html_export_escapes_scripts_and_sets_hardening_headers(
    monkeypatch, make_user, login_client
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage20-secret")
    owner = make_user(email="sec-export@example.com")
    client = login_client(owner)
    workspace = _workspace(client, "Export")
    collection = _collection(client, workspace["id"])
    doc = _document(client, workspace["id"], collection["id"], "<script>alert(1)</script>")

    payload = {
        "yjsState": "AAE=",
        "contentEpoch": 1,
        "title": "<script>alert(1)</script>",
        "plainText": "<img src=x onerror=alert(2)> & 'texto'",
        "data": {"schemaVersion": 1},
    }
    assert (
        client.post(
            f"/internal/v1/documents/{doc['id']}/state",
            payload,
            format="json",
            HTTP_AUTHORIZATION="Bearer stage20-secret",
        ).status_code
        == 200
    )

    res = client.get(f"/api/v1/documents/{doc['id']}/export/html/")
    assert res.status_code == 200
    body = res.content.decode("utf-8")
    assert "<script>" not in body.lower()
    assert "<img" not in body.lower()
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in body
    assert "&lt;img src=x onerror=alert(2)&gt;" in body
    assert "attachment;" in res["Content-Disposition"]
    assert "sandbox" in res["Content-Security-Policy"]
    assert res["X-Content-Type-Options"] == "nosniff"


def test_admin_csv_export_neutralizes_formula_injection(make_user, login_client):
    from apps.accounts.models import User

    admin = make_user(email="admin-csv@example.com", name="Admin CSV")
    admin.is_staff = True
    admin.save(update_fields=["is_staff"])
    client = login_client(admin)
    # Simula datos creados con fórmulas (registro/editadas por admin).
    User.objects.filter(pk=admin.pk).update(
        email='=HYPERLINK("http://evil.example")@example.com',
        name="+CMD|calc",
    )
    # Genera un evento de actividad con el actor (email/name con fórmulas).
    workspace = _workspace(client, "CSV")
    collection = _collection(client, workspace["id"])
    _document(client, workspace["id"], collection["id"], "Evento CSV")

    res = client.get("/api/v1/admin/logs/?export=csv")
    assert res.status_code == 200
    assert "text/csv" in res["Content-Type"]
    reader = csv.DictReader(io.StringIO(res.content.decode("utf-8")))
    rows = list(reader)
    assert rows
    assert all(not (row["user"] or "").startswith("=") for row in rows)
    assert all(not (row["userName"] or "").startswith("+") for row in rows)
    assert any((row["user"] or "").startswith("'=HYPERLINK") for row in rows)
    assert any((row["userName"] or "").startswith("'+CMD") for row in rows)


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/v1/admin/users/"),
        ("get", "/api/v1/admin/logs/"),
        ("get", "/api/v1/admin/config/"),
        ("get", "/api/v1/admin/health/"),
        ("get", "/api/v1/admin/logs/?export=csv"),
    ],
)
def test_admin_endpoints_deny_regular_users(method, path, make_user, login_client):
    user = make_user(email="sec-admin-deny@example.com")
    client = login_client(user)
    assert getattr(client, method)(path).status_code == 403
    assert client.get("/api/v1/admin/users/").status_code == 403


def test_admin_user_detail_denies_regular_users(make_user, login_client):
    user = make_user(email="sec-admin-detail@example.com")
    target = make_user(email="sec-admin-target@example.com")
    client = login_client(user)
    assert (
        client.patch(
            f"/api/v1/admin/users/{target.id}/", {"isStaff": True}, format="json"
        ).status_code
        == 403
    )


THROTTLE_SETTINGS = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "config.authentication.CsrfSessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_THROTTLE_RATES": {"auth": "2/min", "import": "2/min"},
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "config.exceptions.api_exception_handler",
}


@override_settings(REST_FRAMEWORK=THROTTLE_SETTINGS)
def test_rate_limits_on_register_and_login(csrf_client, fetch_csrf):
    # Registro: 2 permitidos, tercero -> 429
    for i in range(2):
        token = fetch_csrf(csrf_client)
        res = csrf_client.post(
            "/api/v1/auth/register/",
            {
                "email": f"throttle-reg-{i}@example.com",
                "password": "ClaveSegura#2026",
                "name": "Throttle",
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        assert res.status_code == 201, res.content
    token = fetch_csrf(csrf_client)
    res = csrf_client.post(
        "/api/v1/auth/register/",
        {
            "email": "throttle-reg-3@example.com",
            "password": "ClaveSegura#2026",
            "name": "Throttle",
        },
        format="json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert res.status_code == 429
    assert "retry_after" in str(res.json())

    # Login: misma clave de throttle (IP), ya consumida -> 429
    res = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "throttle-reg-0@example.com", "password": "ClaveSegura#2026"},
        format="json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert res.status_code == 429


@override_settings(REST_FRAMEWORK=THROTTLE_SETTINGS)
def test_rate_limits_on_invitations(make_user, login_client):
    from django.core.cache import cache

    owner = make_user(email="throttle-owner@example.com")
    client = login_client(owner)
    # Aísla el contador de invitaciones del login previo.
    cache.clear()
    workspace = client.post("/api/v1/workspaces/", {"name": "Inv"}, format="json").json()
    for i in range(2):
        res = client.post(
            f"/api/v1/workspaces/{workspace['id']}/invitations/",
            {"email": f"inv-{i}@example.com", "role": "editor"},
            format="json",
        )
        assert res.status_code == 201, res.content
    res = client.post(
        f"/api/v1/workspaces/{workspace['id']}/invitations/",
        {"email": "inv-3@example.com", "role": "editor"},
        format="json",
    )
    assert res.status_code == 429
