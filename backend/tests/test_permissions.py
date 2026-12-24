import uuid

import pytest
from apps.workspaces.policies import (
    can_administer_workspace,
    can_manage_members,
    effective_document_role,
)
from django.conf import settings
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def create_workspace(client, name: str = "Equipo") -> dict:
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


@pytest.mark.parametrize(
    ("workspace_role", "direct_role", "expected"),
    [
        (None, None, None),
        ("viewer", None, "viewer"),
        (None, "commenter", "commenter"),
        ("viewer", "editor", "editor"),
        ("editor", "viewer", "editor"),
        ("commenter", "commenter", "commenter"),
        ("owner", "viewer", "owner"),
        ("editor", "owner", "owner"),
    ],
)
def test_s3_direct_permission_only_expands_effective_role(
    workspace_role,
    direct_role,
    expected,
):
    assert effective_document_role(workspace_role, direct_role) == expected


def test_s3_rejects_unknown_roles():
    with pytest.raises(ValueError):
        effective_document_role("viewer", "superadmin")


@pytest.mark.parametrize(
    ("role", "can_admin", "can_manage"),
    [
        ("owner", True, True),
        ("editor", False, False),
        ("commenter", False, False),
        ("viewer", False, False),
        (None, False, False),
    ],
)
def test_workspace_administration_is_owner_only(role, can_admin, can_manage):
    assert can_administer_workspace(role) is can_admin
    assert can_manage_members(role) is can_manage


def test_two_users_share_workspace_and_third_user_is_isolated(make_user, login_client):
    user_a = make_user(email="comparte-a@example.com", name="Ana")
    user_b = make_user(email="comparte-b@example.com", name="Bruno")
    outsider = make_user(email="comparte-c@example.com", name="Carla")
    client_a = login_client(user_a)
    client_b = login_client(user_b)
    client_c = login_client(outsider)

    workspace = create_workspace(client_a, "Proyecto compartido")
    added = client_a.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": user_b.email, "role": "editor"},
        format="json",
    )
    assert added.status_code == 201

    for client in (client_a, client_b):
        listing = client.get("/api/v1/workspaces/")
        assert listing.status_code == 200
        assert listing.json()["count"] == 1
        assert listing.json()["results"][0]["id"] == workspace["id"]
        detail = client.get(f"/api/v1/workspaces/{workspace['id']}/")
        assert detail.status_code == 200

    assert client_b.get(f"/api/v1/workspaces/{workspace['id']}/").json()["role"] == "editor"
    members = client_b.get(f"/api/v1/workspaces/{workspace['id']}/members/")
    assert members.status_code == 200
    assert members.json()["count"] == 2

    assert client_c.get("/api/v1/workspaces/").json()["count"] == 0
    for response in (
        client_c.get(f"/api/v1/workspaces/{workspace['id']}/"),
        client_c.get(f"/api/v1/workspaces/{workspace['id']}/members/"),
        client_c.post(
            f"/api/v1/workspaces/{workspace['id']}/members/",
            {"email": outsider.email, "role": "editor"},
            format="json",
        ),
    ):
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "not_found"


def test_editor_cannot_administer_workspace_or_escalate_role(make_user, login_client):
    owner = make_user(email="escalada-owner@example.com")
    editor = make_user(email="escalada-editor@example.com")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    workspace = create_workspace(owner_client, "Sin escalada")
    added = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    assert added.status_code == 201

    attempts = (
        editor_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/",
            {"name": "Tomado"},
            format="json",
        ),
        editor_client.delete(f"/api/v1/workspaces/{workspace['id']}/"),
        editor_client.post(
            f"/api/v1/workspaces/{workspace['id']}/members/",
            {"email": "tercero@example.com", "role": "editor"},
            format="json",
        ),
        editor_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/members/{editor.id}/",
            {"role": "owner"},
            format="json",
        ),
        editor_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/",
            {"role": "viewer"},
            format="json",
        ),
        editor_client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/"),
    )
    for response in attempts:
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "permission_denied"


def test_authenticated_mutations_require_csrf_token(make_user, login_client):
    owner = make_user(email="csrf-owner@example.com")
    client = login_client(owner)
    created = create_workspace(client, "CSRF")
    workspace_id = created["id"]

    session_cookie = client.cookies[settings.SESSION_COOKIE_NAME]
    attacker = APIClient(enforce_csrf_checks=True)
    attacker.cookies[settings.SESSION_COOKIE_NAME] = session_cookie.value

    without_token = attacker.post(
        "/api/v1/workspaces/",
        {"name": "Ataque"},
        format="json",
    )
    assert without_token.status_code == 403
    assert without_token.json()["error"]["code"] == "csrf_failed"
    assert without_token.json()["error"]["message"]

    attacker.cookies[settings.CSRF_COOKIE_NAME] = client.cookies[settings.CSRF_COOKIE_NAME].value
    wrong_token = attacker.patch(
        f"/api/v1/workspaces/{workspace_id}/",
        {"name": "Ataque"},
        format="json",
        HTTP_X_CSRFTOKEN="token-invalido",
    )
    assert wrong_token.status_code == 403
    assert wrong_token.json()["error"]["code"] == "csrf_failed"

    missing = APIClient(enforce_csrf_checks=True)
    missing_response = missing.get(f"/api/v1/workspaces/{uuid.uuid4()}/")
    assert missing_response.status_code == 401
    assert missing_response.json()["error"]["code"] == "not_authenticated"


def test_removed_member_loses_access_immediately(make_user, login_client):
    owner = make_user(email="revoca-owner@example.com")
    member = make_user(email="revoca-member@example.com")
    owner_client = login_client(owner)
    member_client = login_client(member)
    workspace = create_workspace(owner_client, "Revocación")
    added = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": member.email, "role": "editor"},
        format="json",
    )
    assert added.status_code == 201
    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").status_code == 200

    removed = owner_client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/")
    assert removed.status_code == 204

    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").status_code == 404
    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/members/").status_code == 404
    rejected = member_client.patch(
        f"/api/v1/workspaces/{workspace['id']}/",
        {"name": "Ya no"},
        format="json",
    )
    assert rejected.status_code == 404
