import base64

import pytest
from apps.documents.models import Document, DocumentState

pytestmark = pytest.mark.django_db


def create_document(client, title="Colaboración"):
    workspace = client.post(
        "/api/v1/workspaces/",
        {"name": "Workspace colaboración"},
        format="json",
    )
    assert workspace.status_code == 201
    workspace_body = workspace.json()
    collection = client.get(f"/api/v1/workspaces/{workspace_body['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace_body["id"],
            "collection": collection["id"],
            "title": title,
        },
        format="json",
    )
    assert document.status_code == 201
    return document.json()


def test_collab_token_contains_session_identity(monkeypatch, make_user, login_client):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    private_key = Ed25519PrivateKey.generate()
    private_pem = private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode("ascii")
    monkeypatch.setenv("COLLAB_JWT_PRIVATE_KEY", private_pem)

    owner = make_user(email="collab-token@example.com")
    client = login_client(owner)
    document = create_document(client)

    response = client.post(
        f"/api/v1/documents/{document['id']}/collab-token/",
        {"contentSchemaVersion": 1},
        format="json",
    )

    assert response.status_code == 200
    body = response.json()
    assert body["documentId"] == document["id"]
    assert body["role"] == "owner"
    assert body["readOnly"] is False
    assert body["token"]


def test_collab_token_is_readonly_for_schema_mismatch(monkeypatch, make_user, login_client):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    private_key = Ed25519PrivateKey.generate()
    private_pem = private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode("ascii")
    monkeypatch.setenv("COLLAB_JWT_PRIVATE_KEY", private_pem)

    owner = make_user(email="schema-collab@example.com")
    client = login_client(owner)
    document = create_document(client)

    response = client.post(
        f"/api/v1/documents/{document['id']}/collab-token/",
        {"contentSchemaVersion": 99},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["readOnly"] is True


def test_internal_access_resolve_requires_secret(monkeypatch, api_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage4-secret")
    response = api_client.post(
        "/internal/v1/collab/access/resolve",
        {"documentId": "00000000-0000-0000-0000-000000000000", "userIds": []},
        format="json",
    )
    assert response.status_code == 401


def test_internal_access_resolve_returns_effective_role(
    monkeypatch,
    make_user,
    login_client,
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage4-secret")
    owner = make_user(email="internal-owner@example.com")
    member = make_user(email="internal-member@example.com")
    owner_client = login_client(owner)
    member_client = login_client(member)
    document = create_document(owner_client)

    added = owner_client.post(
        f"/api/v1/workspaces/{document['workspace']}/members/",
        {"email": member.email, "role": "viewer"},
        format="json",
    )
    assert added.status_code == 201

    response = member_client.post(
        "/internal/v1/collab/access/resolve",
        {
            "documentId": document["id"],
            "userIds": [str(member.id)],
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage4-secret",
    )
    assert response.status_code == 200
    body = response.json()
    assert body["documentActive"] is True
    assert body["users"][0]["allowed"] is True
    assert body["users"][0]["role"] == "viewer"
    assert body["users"][0]["readOnly"] is True


def test_internal_persistence_updates_state_projection_atomically(
    monkeypatch,
    make_user,
    login_client,
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage4-secret")
    owner = make_user(email="persist-collab@example.com")
    client = login_client(owner)
    document = create_document(client, "Antes")

    state = base64.b64encode(b"\x00\x01\x02\x03").decode("ascii")
    response = client.post(
        f"/internal/v1/documents/{document['id']}/state",
        {
            "yjsState": state,
            "contentEpoch": 1,
            "title": "Persistido",
            "plainText": "Contenido persistido",
            "data": {"title": "Persistido"},
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage4-secret",
    )

    assert response.status_code == 200
    assert response.json()["revision"] == 1
    stored = Document.objects.get(pk=document["id"])
    assert stored.title == "Persistido"
    assert DocumentState.objects.get(document=stored).revision == 1
    assert DocumentState.objects.get(document=stored).yjs_state
