import pytest
from rest_framework.test import APIClient
import uuid


@pytest.mark.django_db
def test_import_document_success(make_user, login_client):
    """Test que un documento puede importarse desde modo invitado."""
    from apps.documents.models import Collection
    from apps.workspaces.models import WorkspaceMembership, WorkspaceRole

    owner = make_user(email="owner-import@example.com", name="OwnerImport")
    client = login_client(owner)

    # Crear workspace mediante la API
    response = client.post("/api/v1/workspaces/", {"name": "Import Test"}, format="json")
    workspace = response.json()

    # Crear colección en el workspace
    collection = Collection.objects.create(
        workspace_id=workspace["id"], name="Import Collection"
    )

    # Datos de importación simulados desde modo invitado
    yjs_state = "test-yjs-state-data"
    data = {
        "yjsState": yjs_state,
        "title": "Documento Importado",
        "collectionId": str(collection.id),
        "workspaceId": workspace["id"],
    }

    response = client.post("/api/v1/documents/import/", data, format="json")
    assert response.status_code == 201
    assert response.data["title"] == "Documento Importado"
    assert "id" in response.data


@pytest.mark.django_db
def test_import_document_missing_yjs_state(make_user, login_client):
    """Test que el endpoint rechaza importación sin yjsState."""
    from apps.documents.models import Collection
    from apps.workspaces.models import WorkspaceMembership, WorkspaceRole

    owner = make_user(email="test-import@example.com", name="TestImport")
    client = login_client(owner)

    # Crear workspace mediante la API
    response = client.post("/api/v1/workspaces/", {"name": "Import Test 2"}, format="json")
    workspace = response.json()

    # Crear colección en el workspace
    collection = Collection.objects.create(
        workspace_id=workspace["id"], name="Import Collection 2"
    )

    # El usuario dueño ya está autenticado via login_client
    data = {
        "title": "Sin título",
        "collectionId": str(collection.id),
        "workspaceId": workspace["id"],
    }

    response = client.post("/api/v1/documents/import/", data, format="json")
    assert response.status_code == 400
    err_list = response.data["error"]
    assert any("yjsState" in err for err in err_list)


@pytest.mark.django_db
def test_import_document_missing_fields(make_user, login_client):
    """Test que el endpoint rechaza importación con campos faltantes."""
    from apps.documents.models import Collection
    from apps.workspaces.models import WorkspaceMembership, WorkspaceRole

    owner = make_user(email="test-import-3@example.com", name="TestImport3")
    client = login_client(owner)

    # Crear workspace mediante la API
    response = client.post("/api/v1/workspaces/", {"name": "Import Test 3"}, format="json")
    workspace = response.json()

    # Crear colección en el workspace
    collection = Collection.objects.create(
        workspace_id=workspace["id"], name="Import Collection 3"
    )

    # El usuario dueño ya está autenticado via login_client
    yjs_state = "test-yjs-state-data"
    data = {
        "yjsState": yjs_state,
        "title": "Sin título",
        # Faltan collectionId y workspaceId
    }

    response = client.post("/api/v1/documents/import/", data, format="json")
    assert response.status_code == 400