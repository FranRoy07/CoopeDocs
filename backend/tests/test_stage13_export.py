import pytest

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
        HTTP_AUTHORIZATION="Bearer stage13-secret",
    )
    assert response.status_code == 200, response.content


def test_document_export_formats_and_permissions(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage13-secret")
    owner = make_user(email="owner-export@example.com", name="Owner Export")
    other = make_user(email="other-export@example.com", name="Other Export")
    owner_client = login_client(owner)
    other_client = login_client(other)

    workspace = create_workspace(owner_client, "Equipo Export")
    col = create_collection(owner_client, workspace["id"], name="Recetas")
    doc = create_document(owner_client, workspace["id"], col["id"], "Receta de Pan")
    persist_projection(owner_client, doc["id"], "Receta de Pan", "Harina, agua y sal.")

    # Markdown (default)
    res = owner_client.get(f"/api/v1/documents/{doc['id']}/export/")
    assert res.status_code == 200
    assert "text/markdown" in res["Content-Type"]
    assert "attachment;" in res["Content-Disposition"]
    body = res.content.decode("utf-8")
    assert "# Receta de Pan" in body
    assert "Harina, agua y sal." in body

    # HTML
    res_html = owner_client.get(f"/api/v1/documents/{doc['id']}/export/html/")
    assert res_html.status_code == 200
    assert "text/html" in res_html["Content-Type"]
    html = res_html.content.decode("utf-8")
    assert "<h1>Receta de Pan</h1>" in html
    assert "Harina, agua y sal." in html

    # TXT
    res_txt = owner_client.get(f"/api/v1/documents/{doc['id']}/export/txt/")
    assert res_txt.status_code == 200
    assert "text/plain" in res_txt["Content-Type"]
    assert "Receta de Pan" in res_txt.content.decode("utf-8")

    # JSON
    res_json = owner_client.get(f"/api/v1/documents/{doc['id']}/export/json/")
    assert res_json.status_code == 200
    payload = res_json.json()
    assert payload["title"] == "Receta de Pan"
    assert payload["plainText"] == "Harina, agua y sal."

    # PDF
    res_pdf = owner_client.get(f"/api/v1/documents/{doc['id']}/export/pdf/")
    assert res_pdf.status_code == 200
    assert "application/pdf" in res_pdf["Content-Type"]
    assert res_pdf.content.startswith(b"%PDF")
    assert ".pdf" in res_pdf["Content-Disposition"]

    # DOCX
    res_docx = owner_client.get(f"/api/v1/documents/{doc['id']}/export/docx/")
    assert res_docx.status_code == 200
    assert "openxmlformats" in res_docx["Content-Type"]
    assert res_docx.content.startswith(b"PK")
    assert ".docx" in res_docx["Content-Disposition"]

    # Sin acceso
    denied = other_client.get(f"/api/v1/documents/{doc['id']}/export/md/")
    assert denied.status_code == 403


def test_export_deleted_document_returns_404(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage13-secret")
    owner = make_user(email="owner-export2@example.com", name="Owner Export2")
    owner_client = login_client(owner)
    workspace = create_workspace(owner_client, "Equipo Export2")
    col = create_collection(owner_client, workspace["id"], name="Docs")
    doc = create_document(owner_client, workspace["id"], col["id"], "Borrable")
    persist_projection(owner_client, doc["id"], "Borrable", "Texto")

    # soft delete
    del_res = owner_client.delete(f"/api/v1/documents/{doc['id']}/")
    assert del_res.status_code == 204

    res = owner_client.get(f"/api/v1/documents/{doc['id']}/export/md/")
    assert res.status_code == 404
