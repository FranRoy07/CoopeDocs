import uuid

import pytest
from apps.documents.models import Collection, Document

pytestmark = pytest.mark.django_db


def create_workspace(client, name="Documentos"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def test_workspace_gets_general_collection(make_user, login_client):
    owner = make_user(email="general@example.com")
    client = login_client(owner)
    workspace = create_workspace(client)

    response = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["name"] == "General"
    assert response.json()[0]["template_key"] == "free"


def test_document_crud_and_search(make_user, login_client):
    owner = make_user(email="documentos@example.com")
    client = login_client(owner)
    workspace = create_workspace(client)
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]

    created = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Notas de reunión",
            "item_type": "free",
        },
        format="json",
    )
    assert created.status_code == 201
    document = created.json()
    assert document["title"] == "Notas de reunión"
    assert document["origin"] == "server"

    listed = client.get(
        "/api/v1/documents/",
        {"workspace": workspace["id"], "search": "reunión"},
    )
    assert listed.status_code == 200
    assert listed.json()["count"] == 1

    updated = client.patch(
        f"/api/v1/documents/{document['id']}/",
        {"title": "Acta de reunión"},
        format="json",
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "Acta de reunión"

    deleted = client.delete(f"/api/v1/documents/{document['id']}/")
    assert deleted.status_code == 204
    assert Document.objects.get(pk=document["id"]).deleted_at is not None
    assert client.get(f"/api/v1/documents/{document['id']}/").status_code == 404


def test_document_create_is_idempotent_for_client_uuid(make_user, login_client):
    owner = make_user(email="idempotencia@example.com")
    client = login_client(owner)
    workspace = create_workspace(client)
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document_id = uuid.uuid4()
    payload = {
        "id": str(document_id),
        "workspace": workspace["id"],
        "collection": collection["id"],
        "title": "Documento offline",
        "origin": "client",
    }

    first = client.post("/api/v1/documents/", payload, format="json")
    second = client.post("/api/v1/documents/", payload, format="json")

    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json()["id"] == str(document_id)
    assert Document.objects.filter(pk=document_id).count() == 1


def test_document_access_is_isolated_by_workspace(make_user, login_client):
    owner = make_user(email="owner-doc@example.com")
    outsider = make_user(email="outsider-doc@example.com")
    owner_client = login_client(owner)
    outsider_client = login_client(outsider)
    workspace = create_workspace(owner_client)
    collection = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]

    created = owner_client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Privado",
        },
        format="json",
    )
    document_id = created.json()["id"]

    assert outsider_client.get("/api/v1/documents/").json()["count"] == 0
    assert outsider_client.get(f"/api/v1/documents/{document_id}/").status_code == 404


@pytest.mark.parametrize("role", ["viewer", "commenter"])
def test_viewer_and_commenter_cannot_mutate_documents(role, make_user, login_client):
    owner = make_user(email=f"owner-{role}@example.com")
    member = make_user(email=f"{role}@example.com")
    owner_client = login_client(owner)
    member_client = login_client(member)
    workspace = create_workspace(owner_client)
    collection = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": member.email, "role": role},
        format="json",
    )

    created = owner_client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Solo lectura",
        },
        format="json",
    )
    document_id = created.json()["id"]

    assert member_client.get(f"/api/v1/documents/{document_id}/").status_code == 200
    assert (
        member_client.patch(
            f"/api/v1/documents/{document_id}/",
            {"title": "No permitido"},
            format="json",
        ).status_code
        == 403
    )
    assert member_client.delete(f"/api/v1/documents/{document_id}/").status_code == 403


def test_collection_and_document_match_workspace(make_user, login_client):
    owner = make_user(email="coincidencia@example.com")
    client = login_client(owner)
    workspace_a = create_workspace(client, "Workspace A")
    workspace_b = create_workspace(client, "Workspace B")
    collection_b = client.get(f"/api/v1/workspaces/{workspace_b['id']}/collections/").json()[0]

    response = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace_a["id"],
            "collection": collection_b["id"],
            "title": "Cruce inválido",
        },
        format="json",
    )

    assert response.status_code == 404
    assert Collection.objects.filter(workspace_id=workspace_a["id"]).count() == 1
