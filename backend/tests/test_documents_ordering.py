import pytest

pytestmark = pytest.mark.django_db


def _setup_docs(client):
    ws = client.post("/api/v1/workspaces/", {"name": "Orden"}, format="json").json()
    cols = client.get(f"/api/v1/workspaces/{ws['id']}/collections/").json()
    col_id = cols[0]["id"]
    for title in ["Zeta", "Alfa", "Media"]:
        res = client.post(
            "/api/v1/documents/",
            {"workspace": ws["id"], "collection": col_id, "title": title},
            format="json",
        )
        assert res.status_code == 201, res.content
    return ws["id"]


def test_documents_list_supports_whitelisted_ordering(make_user, login_client):
    user = make_user(email="ordering@example.com", name="Orden")
    client = login_client(user)
    ws_id = _setup_docs(client)

    alpha = client.get(f"/api/v1/documents/?workspace={ws_id}&ordering=title")
    assert alpha.status_code == 200
    titles = [item["title"] for item in alpha.json()["results"]]
    assert titles == ["Alfa", "Media", "Zeta"]

    desc = client.get(f"/api/v1/documents/?workspace={ws_id}&ordering=-title")
    assert desc.status_code == 200
    assert [item["title"] for item in desc.json()["results"]] == ["Zeta", "Media", "Alfa"]

    # Orden no permitido se ignora (no expone campos internos).
    bad = client.get(f"/api/v1/documents/?workspace={ws_id}&ordering=password")
    assert bad.status_code == 200
    assert len(bad.json()["results"]) == 3


def test_documents_list_pagination_and_page_size(make_user, login_client):
    user = make_user(email="pagination-order@example.com", name="Paginación")
    client = login_client(user)
    ws_id = _setup_docs(client)
    first = client.get(f"/api/v1/documents/?workspace={ws_id}&ordering=title&page_size=2")
    assert first.status_code == 200
    body = first.json()
    assert [item["title"] for item in body["results"]] == ["Alfa", "Media"]
    assert body["next"]
