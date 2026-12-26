import pytest
from django.utils import timezone
from datetime import timedelta

from apps.documents.models import DocumentPermission

pytestmark = pytest.mark.django_db


def create_workspace(client, name="Equipo"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def create_collection(client, workspace_id, name="General", template_key="free"):
    existing = client.get(f"/api/v1/workspaces/{workspace_id}/collections/").json()
    for item in existing:
        if item["name"] == name:
            return item
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/collections/",
        {"name": name, "template_key": template_key},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def create_document(client, workspace_id, collection_id, title="Documento"):
    response = client.post(
        "/api/v1/documents/",
        {"workspace": workspace_id, "collection": collection_id, "title": title},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def persist_projection(client, document_id, title, plain_text):
    response = client.post(
        f"/internal/v1/documents/{document_id}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": title,
            "plainText": plain_text,
            "data": {"schemaVersion": 1},
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage12-secret",
    )
    assert response.status_code == 200, response.content


def test_search_multiple_filters_highlight_order_and_pagination(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage12-secret")
    owner = make_user(email="owner-s12@example.com", name="Owner Search")
    other = make_user(email="other-s12@example.com", name="Other Author")
    owner_client = login_client(owner)
    other_client = login_client(other)

    workspace = create_workspace(owner_client, "Equipo Search")
    col_a = create_collection(owner_client, workspace["id"], name="Recetas", template_key="free")
    col_b = create_collection(owner_client, workspace["id"], name="Actas", template_key="free")

    # Docs en colección Recetas
    d1 = create_document(owner_client, workspace["id"], col_a["id"], "Pan de masa madre")
    persist_projection(owner_client, d1["id"], "Pan de masa madre", "Harina agua sal y levadura natural")
    d2 = create_document(owner_client, workspace["id"], col_a["id"], "Focaccia")
    persist_projection(owner_client, d2["id"], "Focaccia", "Aceite oliva y levadura")
    # Doc en otra colección (no debe salir al filtrar por col_a)
    d3 = create_document(owner_client, workspace["id"], col_b["id"], "Acta levadura")
    persist_projection(owner_client, d3["id"], "Acta levadura", "Discusión sobre levadura")

    # Filtro por colección
    res = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura&collection_id={col_a['id']}"
    ).json()
    ids = {item["id"] for item in res["results"]}
    assert ids == {d1["id"], d2["id"]}
    assert res["total"] == 2

    # Resaltado
    assert any("<mark>" in item["snippet"].lower() for item in res["results"])

    # Orden por nombre
    res_name = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura&collection_id={col_a['id']}&order=name"
    ).json()
    titles = [item["plainTitle"] for item in res_name["results"]]
    assert titles == sorted(titles)

    # Orden por fecha
    res_date = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura&order=date"
    ).json()
    assert len(res_date["results"]) >= 2

    # Paginación
    res_p1 = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura&per_page=1&page=1"
    ).json()
    res_p2 = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura&per_page=1&page=2"
    ).json()
    assert res_p1["total"] >= 2
    assert len(res_p1["results"]) == 1
    assert len(res_p2["results"]) == 1
    assert res_p1["results"][0]["id"] != res_p2["results"][0]["id"]
    assert res_p1["page"] == 1
    assert res_p2["page"] == 2


def test_search_filter_by_author_and_date_from(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage12-secret")
    owner = make_user(email="owner-s12b@example.com", name="Owner B")
    owner_client = login_client(owner)
    workspace = create_workspace(owner_client, "Equipo Fecha")
    col = create_collection(owner_client, workspace["id"], name="Docs")

    d1 = create_document(owner_client, workspace["id"], col["id"], "Manual de café")
    persist_projection(owner_client, d1["id"], "Manual de café", "Receta café espresso")

    # Filtro por autor (nombre)
    res = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=Manual&author=Owner"
    ).json()
    assert any(item["id"] == d1["id"] for item in res["results"])

    # Filtro por autor inexistente
    res_none = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=Manual&author=zzzz-no-existe"
    ).json()
    assert res_none["results"] == []

    # Filtro por fecha_from futura (no debería traer resultados)
    future = (timezone.now() + timedelta(days=2)).date().isoformat()
    res_future = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=Manual&date_from={future}"
    ).json()
    assert res_future["results"] == []

    # Fecha pasada sí trae
    past = (timezone.now() - timedelta(days=2)).date().isoformat()
    res_past = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=Manual&date_from={past}"
    ).json()
    assert any(item["id"] == d1["id"] for item in res_past["results"])


def test_search_index_updates_on_document_create(make_user, login_client):
    """La señal post_save crea proyección mínima para que el título sea buscable."""
    owner = make_user(email="owner-s12c@example.com", name="Owner C")
    owner_client = login_client(owner)
    workspace = create_workspace(owner_client, "Equipo Señal")
    col = create_collection(owner_client, workspace["id"], name="General")

    # Crear documento sin persist_projection explícita: la señal debe crear proyección semilla
    d = create_document(owner_client, workspace["id"], col["id"], "Zanahoria glaseada")
    res = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=Zanahoria"
    ).json()
    assert any(item["id"] == d["id"] for item in res["results"])
