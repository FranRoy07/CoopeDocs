import uuid

import pytest
from apps.workspaces.models import Workspace, WorkspaceMembership

pytestmark = pytest.mark.django_db

OWNER_ONLY_MESSAGE = "Solo el propietario del workspace puede realizar esta acción."
OWNER_IMMUTABLE_MESSAGE = "El propietario del workspace no puede ser degradado ni eliminado."
INVALID_ROLE_MESSAGE = "Rol no válido. El propietario no se puede asignar desde esta operación."


def error_payload(code: str, message: str, fields: dict | None = None) -> dict:
    return {"error": {"code": code, "message": message, "fields": fields or {}}}


def create_workspace(client, name: str = "Equipo") -> dict:
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def add_member(client, workspace_id: str, email: str, role: str | None = None):
    payload = {"email": email}
    if role is not None:
        payload["role"] = role
    return client.post(
        f"/api/v1/workspaces/{workspace_id}/members/",
        payload,
        format="json",
    )


def test_workspace_endpoints_require_authentication(api_client):
    workspace_id = uuid.uuid4()
    requests = [
        api_client.get("/api/v1/workspaces/"),
        api_client.post("/api/v1/workspaces/", {"name": "Equipo"}, format="json"),
        api_client.get(f"/api/v1/workspaces/{workspace_id}/"),
        api_client.get(f"/api/v1/workspaces/{workspace_id}/members/"),
    ]

    for response in requests:
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "not_authenticated"


def test_create_workspace_creates_owner_membership_and_unique_slug(make_user, login_client):
    owner = make_user(email="ana@example.com", name="Ana")
    client = login_client(owner)

    first = create_workspace(client, "Equipo de Investigación")
    assert first["name"] == "Equipo de Investigación"
    assert first["slug"] == "equipo-de-investigacion"
    assert first["role"] == "owner"
    assert first["status"] == "active"
    assert first["member_count"] == 1
    assert first["owner"] == {
        "id": str(owner.id),
        "email": "ana@example.com",
        "name": "Ana",
        "avatar_url": "",
        "is_staff": False,
    }
    assert first["id"]

    workspace = Workspace.objects.get(pk=first["id"])
    assert workspace.owner_id == owner.id
    membership = WorkspaceMembership.objects.get(workspace=workspace)
    assert membership.user_id == owner.id
    assert membership.role == "owner"

    second = create_workspace(client, "Equipo de Investigación")
    assert second["slug"] == "equipo-de-investigacion-2"
    assert second["id"] != first["id"]


def test_create_workspace_requires_non_blank_name(make_user, login_client):
    client = login_client(make_user())

    for payload in ({}, {"name": ""}, {"name": "   "}):
        response = client.post("/api/v1/workspaces/", payload, format="json")
        assert response.status_code == 400
        error = response.json()["error"]
        assert error["code"] == "validation_error"
        assert "name" in error["fields"]

    too_long = client.post("/api/v1/workspaces/", {"name": "x" * 121}, format="json")
    assert too_long.status_code == 400
    assert "name" in too_long.json()["error"]["fields"]
    assert Workspace.objects.count() == 0


def test_workspace_list_and_pagination(make_user, login_client):
    owner = make_user(email="lista@example.com")
    client = login_client(owner)
    other = login_client(make_user(email="otro@example.com"))
    created_ids = [create_workspace(client, f"Espacio {index}")["id"] for index in range(3)]
    create_workspace(other, "Ajeno")

    first_page = client.get("/api/v1/workspaces/?page_size=2")
    assert first_page.status_code == 200
    body = first_page.json()
    assert body["count"] == 3
    assert body["previous"] is None
    assert body["next"] is not None
    assert len(body["results"]) == 2
    assert {item["id"] for item in body["results"]} <= set(created_ids)

    second_page = client.get("/api/v1/workspaces/?page_size=2&page=2")
    assert second_page.status_code == 200
    second_body = second_page.json()
    assert second_body["count"] == 3
    assert second_body["next"] is None
    assert second_body["previous"] is not None
    assert len(second_body["results"]) == 1

    all_ids = {item["id"] for item in body["results"] + second_body["results"]}
    assert all_ids == set(created_ids)
    assert all(item["role"] == "owner" for item in body["results"] + second_body["results"])


def test_workspace_isolation_between_users(make_user, login_client):
    user_a = make_user(email="a@example.com", name="A")
    user_b = make_user(email="b@example.com", name="B")
    client_a = login_client(user_a)
    client_b = login_client(user_b)
    workspace_a = create_workspace(client_a, "Solo A")
    workspace_b = create_workspace(client_b, "Solo B")
    missing_id = uuid.uuid4()

    assert client_a.get("/api/v1/workspaces/").json()["count"] == 1
    assert client_a.get("/api/v1/workspaces/").json()["results"][0]["id"] == workspace_a["id"]
    assert client_b.get("/api/v1/workspaces/").json()["count"] == 1
    assert client_b.get("/api/v1/workspaces/").json()["results"][0]["id"] == workspace_b["id"]

    not_found = error_payload("not_found", "Recurso no encontrado.")
    missing_get = client_b.get(f"/api/v1/workspaces/{missing_id}/")
    assert missing_get.status_code == 404
    assert missing_get.json() == not_found

    for response in (
        client_b.get(f"/api/v1/workspaces/{workspace_a['id']}/"),
        client_b.patch(
            f"/api/v1/workspaces/{workspace_a['id']}/",
            {"name": "Secuestrado"},
            format="json",
        ),
        client_b.delete(f"/api/v1/workspaces/{workspace_a['id']}/"),
        client_b.get(f"/api/v1/workspaces/{workspace_a['id']}/members/"),
        add_member(client_b, workspace_a["id"], "b@example.com", "editor"),
        client_b.patch(
            f"/api/v1/workspaces/{workspace_a['id']}/members/{user_a.id}/",
            {"role": "viewer"},
            format="json",
        ),
        client_b.delete(f"/api/v1/workspaces/{workspace_a['id']}/members/{user_a.id}/"),
    ):
        assert response.status_code == 404
        assert response.json() == not_found

    assert client_a.get(f"/api/v1/workspaces/{workspace_b['id']}/").status_code == 404
    assert Workspace.objects.get(pk=workspace_a["id"]).name == "Solo A"
    assert WorkspaceMembership.objects.filter(workspace_id=workspace_a["id"]).count() == 1


def test_owner_shares_workspace_and_member_can_view_but_not_administer(
    make_user,
    login_client,
):
    owner = make_user(email="owner@example.com", name="Owner")
    member = make_user(email="member@example.com", name="Member")
    owner_client = login_client(owner)
    member_client = login_client(member)
    workspace = create_workspace(owner_client, "Compartido")

    added = add_member(owner_client, workspace["id"], "  MEMBER@Example.com ", "editor")
    assert added.status_code == 201
    membership = added.json()
    assert membership["user"] == {
        "id": str(member.id),
        "email": "member@example.com",
        "name": "Member",
        "avatar_url": "",
        "is_staff": False,
    }
    assert membership["role"] == "editor"

    detail = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/")
    assert detail.status_code == 200
    assert detail.json()["member_count"] == 2
    assert detail.json()["role"] == "owner"

    member_list = member_client.get("/api/v1/workspaces/")
    assert member_list.status_code == 200
    assert member_list.json()["count"] == 1
    assert member_list.json()["results"][0]["role"] == "editor"

    member_detail = member_client.get(f"/api/v1/workspaces/{workspace['id']}/")
    assert member_detail.status_code == 200
    assert member_detail.json()["role"] == "editor"

    members = member_client.get(f"/api/v1/workspaces/{workspace['id']}/members/")
    assert members.status_code == 200
    assert members.json()["count"] == 2
    assert {item["user"]["email"] for item in members.json()["results"]} == {
        "owner@example.com",
        "member@example.com",
    }

    forbidden = error_payload("permission_denied", OWNER_ONLY_MESSAGE)
    for response in (
        member_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/",
            {"name": "No permitido"},
            format="json",
        ),
        member_client.delete(f"/api/v1/workspaces/{workspace['id']}/"),
        add_member(member_client, workspace["id"], "otro@example.com", "viewer"),
        member_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/",
            {"role": "viewer"},
            format="json",
        ),
        member_client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/"),
    ):
        assert response.status_code == 403
        assert response.json() == forbidden

    assert Workspace.objects.get(pk=workspace["id"]).name == "Compartido"
    assert (
        WorkspaceMembership.objects.get(
            workspace_id=workspace["id"],
            user=owner,
        ).role
        == "owner"
    )

    changed = owner_client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/",
        {"role": "viewer"},
        format="json",
    )
    assert changed.status_code == 200
    assert changed.json()["role"] == "viewer"
    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").json()["role"] == "viewer"

    removed = owner_client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/")
    assert removed.status_code == 204
    assert not WorkspaceMembership.objects.filter(
        workspace_id=workspace["id"],
        user=member,
    ).exists()
    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").status_code == 404
    assert member_client.get("/api/v1/workspaces/").json()["count"] == 0


@pytest.mark.parametrize("role", ["viewer", "commenter", "editor"])
def test_member_roles_do_not_allow_workspace_administration(
    role,
    make_user,
    login_client,
):
    owner = make_user(email=f"owner-{role}@example.com")
    member = make_user(email=f"member-{role}@example.com")
    owner_client = login_client(owner)
    member_client = login_client(member)
    workspace = create_workspace(owner_client, f"Roles {role}")
    assert add_member(owner_client, workspace["id"], member.email, role).status_code == 201

    responses = (
        member_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/",
            {"name": "Cambio"},
            format="json",
        ),
        member_client.delete(f"/api/v1/workspaces/{workspace['id']}/"),
        add_member(member_client, workspace["id"], "nuevo@example.com", "viewer"),
        member_client.patch(
            f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/",
            {"role": "editor"},
            format="json",
        ),
        member_client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/"),
    )
    for response in responses:
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "permission_denied"

    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").status_code == 200


def test_add_member_validation_and_conflicts(make_user, login_client):
    owner = make_user(email="val-owner@example.com")
    member = make_user(email="val-member@example.com")
    client = login_client(owner)
    workspace = create_workspace(client, "Validaciones")

    unknown = add_member(client, workspace["id"], "nadie@example.com", "viewer")
    assert unknown.status_code == 400
    assert unknown.json() == error_payload(
        "validation_error",
        "Los datos enviados no son válidos.",
        {"email": ["No existe un usuario registrado con ese correo."]},
    )

    owner_role = add_member(client, workspace["id"], member.email, "owner")
    assert owner_role.status_code == 400
    assert owner_role.json()["error"]["fields"]["role"] == [INVALID_ROLE_MESSAGE]

    bad_email = add_member(client, workspace["id"], "correo-invalido", "viewer")
    assert bad_email.status_code == 400
    assert "email" in bad_email.json()["error"]["fields"]

    default_role = add_member(client, workspace["id"], member.email)
    assert default_role.status_code == 201
    assert default_role.json()["role"] == "viewer"

    duplicate = add_member(client, workspace["id"], "VAL-MEMBER@example.com", "editor")
    assert duplicate.status_code == 409
    assert duplicate.json() == error_payload(
        "conflict",
        "El usuario ya es miembro de este workspace.",
    )

    self_add = add_member(client, workspace["id"], owner.email, "viewer")
    assert self_add.status_code == 409
    assert self_add.json()["error"]["code"] == "conflict"

    invalid_update = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/",
        {"role": "owner"},
        format="json",
    )
    assert invalid_update.status_code == 400
    assert invalid_update.json()["error"]["fields"]["role"] == [INVALID_ROLE_MESSAGE]

    missing_role = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/",
        {},
        format="json",
    )
    assert missing_role.status_code == 400
    assert missing_role.json()["error"]["fields"]["role"] == ["El rol es obligatorio."]

    missing_member = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{uuid.uuid4()}/",
        {"role": "editor"},
        format="json",
    )
    assert missing_member.status_code == 404
    missing_delete = client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{uuid.uuid4()}/")
    assert missing_delete.status_code == 404

    assert WorkspaceMembership.objects.filter(
        workspace_id=workspace["id"],
        user=member,
        role="viewer",
    ).exists()


def test_owner_membership_cannot_be_demoted_or_removed(make_user, login_client):
    owner = make_user(email="propietario@example.com")
    client = login_client(owner)
    workspace = create_workspace(client, "Propiedad")

    demote = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/",
        {"role": "editor"},
        format="json",
    )
    assert demote.status_code == 409
    assert demote.json() == error_payload("conflict", OWNER_IMMUTABLE_MESSAGE)

    remove = client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/")
    assert remove.status_code == 409
    assert remove.json() == error_payload("conflict", OWNER_IMMUTABLE_MESSAGE)

    owner_role = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/members/{owner.id}/",
        {"role": "owner"},
        format="json",
    )
    assert owner_role.status_code == 400
    assert owner_role.json()["error"]["fields"]["role"] == [INVALID_ROLE_MESSAGE]

    membership = WorkspaceMembership.objects.get(
        workspace_id=workspace["id"],
        user=owner,
    )
    assert membership.role == "owner"
    assert Workspace.objects.get(pk=workspace["id"]).owner_id == owner.id


def test_members_list_pagination_and_non_member_cannot_read(make_user, login_client):
    owner = make_user(email="page-owner@example.com")
    member_one = make_user(email="page-one@example.com")
    member_two = make_user(email="page-two@example.com")
    outsider = make_user(email="page-outsider@example.com")
    client = login_client(owner)
    outsider_client = login_client(outsider)
    workspace = create_workspace(client, "Miembros paginados")
    assert add_member(client, workspace["id"], member_one.email, "viewer").status_code == 201
    assert add_member(client, workspace["id"], member_two.email, "commenter").status_code == 201

    first_page = client.get(f"/api/v1/workspaces/{workspace['id']}/members/?page_size=2")
    assert first_page.status_code == 200
    first_body = first_page.json()
    assert first_body["count"] == 3
    assert len(first_body["results"]) == 2
    assert first_body["next"] is not None
    assert first_body["previous"] is None

    second_page = client.get(f"/api/v1/workspaces/{workspace['id']}/members/?page_size=2&page=2")
    assert second_page.status_code == 200
    second_body = second_page.json()
    assert second_body["count"] == 3
    assert len(second_body["results"]) == 1
    assert second_body["next"] is None
    assert second_body["previous"] is not None
    emails = {item["user"]["email"] for item in first_body["results"] + second_body["results"]}
    assert emails == {
        "page-owner@example.com",
        "page-one@example.com",
        "page-two@example.com",
    }

    outsider_response = outsider_client.get(f"/api/v1/workspaces/{workspace['id']}/members/")
    assert outsider_response.status_code == 404
    assert outsider_response.json()["error"]["code"] == "not_found"


def test_workspace_patch_and_method_not_allowed(make_user, login_client):
    owner = make_user(email="patch-owner@example.com")
    client = login_client(owner)
    workspace = create_workspace(client, "Nombre original")
    original_slug = workspace["slug"]

    patched = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/",
        {"name": "  Nombre nuevo  "},
        format="json",
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Nombre nuevo"
    assert patched.json()["slug"] == original_slug
    assert patched.json()["role"] == "owner"

    invalid = client.patch(
        f"/api/v1/workspaces/{workspace['id']}/",
        {"name": "   "},
        format="json",
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["fields"]["name"] == ["El nombre del workspace es obligatorio."]

    put_response = client.put(
        f"/api/v1/workspaces/{workspace['id']}/",
        {"name": "No permitido"},
        format="json",
    )
    assert put_response.status_code == 405
    assert put_response.json()["error"]["code"] == "method_not_allowed"
    assert Workspace.objects.get(pk=workspace["id"]).name == "Nombre nuevo"


def test_delete_workspace_cascades_memberships(make_user, login_client):
    owner = make_user(email="delete-owner@example.com")
    member = make_user(email="delete-member@example.com")
    owner_client = login_client(owner)
    member_client = login_client(member)
    workspace = create_workspace(owner_client, "Temporal")
    assert add_member(owner_client, workspace["id"], member.email, "editor").status_code == 201

    deleted = owner_client.delete(f"/api/v1/workspaces/{workspace['id']}/")
    assert deleted.status_code == 204
    assert not Workspace.objects.filter(pk=workspace["id"]).exists()
    assert not WorkspaceMembership.objects.filter(workspace_id=workspace["id"]).exists()
    assert member_client.get(f"/api/v1/workspaces/{workspace['id']}/").status_code == 404
    assert owner_client.get("/api/v1/workspaces/").json()["count"] == 0
