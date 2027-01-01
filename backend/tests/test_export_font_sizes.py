import io

import pytest
from apps.documents.models import DocumentProjection
from docx import Document as DocxDocument
from docx.shared import Pt

pytestmark = pytest.mark.django_db


def _create_workspace(client, name="Equipo"):
    response = client.post("/api/v1/workspaces/", {"name": name}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def _create_collection(client, workspace_id, name="General", template_key="free"):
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


def _create_document(client, workspace_id, collection_id, title="Documento con tamaños"):
    response = client.post(
        "/api/v1/documents/",
        {"workspace": workspace_id, "collection": collection_id, "title": title},
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def test_exports_preserve_font_sizes_and_sanitize_body_html(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "font-sizes-secret")
    owner = make_user(email="fontsizes@example.com", name="Fuentes")
    client = login_client(owner)
    workspace = _create_workspace(client)
    collection = _create_collection(client, workspace["id"])
    doc = _create_document(client, workspace["id"], collection["id"])

    body_html = (
        '<p><span style="font-size: 24px">Grande</span> y <strong>negrita</strong></p>'
        '<p><span style="font-size: 32px" onclick="alert(1)">Titular</span></p>'
        '<script>alert("xss")</script>'
    )
    response = client.post(
        f"/internal/v1/documents/{doc['id']}/state",
        {
            "yjsState": "AAE=",
            "contentEpoch": 1,
            "title": "Documento con tamaños",
            "plainText": "Grande y negrita Titular",
            "data": {"schemaVersion": 1, "bodyHtml": body_html},
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer font-sizes-secret",
    )
    assert response.status_code == 200, response.content

    stored = DocumentProjection.objects.get(document_id=doc["id"]).data["bodyHtml"]
    assert "font-size: 24px" in stored
    assert "font-size: 32px" in stored
    assert "onclick" not in stored
    assert "<script" not in stored

    html_res = client.get(f"/api/v1/documents/{doc['id']}/export/html/")
    assert html_res.status_code == 200
    html = html_res.content.decode("utf-8")
    assert "font-size: 24px" in html
    assert "font-size: 32px" in html
    assert "onclick" not in html
    assert "<script" not in html

    pdf_res = client.get(f"/api/v1/documents/{doc['id']}/export/pdf/")
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")

    docx_res = client.get(f"/api/v1/documents/{doc['id']}/export/docx/")
    assert docx_res.status_code == 200
    document = DocxDocument(io.BytesIO(docx_res.content))
    runs = {
        run.text: run.font.size
        for paragraph in document.paragraphs
        for run in paragraph.runs
        if run.text.strip()
    }
    assert runs["Grande"] == Pt(18)
    assert runs["Titular"] == Pt(24)
    assert "negrita" in runs
