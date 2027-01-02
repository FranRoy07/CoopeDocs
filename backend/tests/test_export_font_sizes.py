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


def test_pdf_and_docx_include_page_numbers():
    import zipfile

    from apps.documents.export import _as_docx, _as_pdf

    dataset = {
        "title": "Numeración",
        "fields": [],
        "tables": [],
        "categories": [],
        "ingredients": [],
        "steps": [],
        "attributes": [],
        "relations": [],
        "body": "Texto de prueba.",
        "bodyHtml": "<p>Texto de prueba.</p>",
    }
    import base64
    import re
    import zlib

    pdf = _as_pdf(dataset)
    assert pdf.startswith(b"%PDF")
    stream_text = []
    for stream in re.findall(rb"stream\r?\n(.*?)endstream", pdf, re.S):
        data = stream.strip()
        decoded = data
        try:
            decoded = zlib.decompress(base64.a85decode(data.removesuffix(b"~>"), adobe=False))
        except Exception:  # noqa: BLE001 - probar FlateDecode directo
            try:
                decoded = zlib.decompress(data)
            except zlib.error:
                pass
        stream_text.append(decoded.decode("latin-1", errors="ignore"))
    combined_pdf_text = "\n".join(stream_text)
    # ReportLab escribe el acento como escape PDF (P\341gina); basta verificar el pie completo.
    assert "gina 1 de 1" in combined_pdf_text

    docx_bytes = _as_docx(dataset)
    with zipfile.ZipFile(io.BytesIO(docx_bytes)) as archive:
        footer_names = [name for name in archive.namelist() if name.startswith("word/footer")]
        assert footer_names
        footer_xml = b"".join(archive.read(name) for name in footer_names).decode("utf-8")
    assert "PAGE" in footer_xml
    assert "NUMPAGES" in footer_xml
    assert "Página" in footer_xml
