import io

import pytest
from apps.documents.models import DocumentProjection
from apps.workspaces.models import WorkspaceMembership
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def _setup(client, email_suffix="a"):
    workspace = client.post(
        "/api/v1/workspaces/", {"name": f"Growth {email_suffix}"}, format="json"
    ).json()
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Documento compartido",
            "item_type": "budget",
        },
        format="json",
    ).json()
    return workspace, collection, document


def test_public_share_link_lifecycle_and_redaction(make_user, login_client):
    owner = make_user(email="share-owner@example.com")
    viewer = make_user(email="share-viewer@example.com")
    client = login_client(owner)
    workspace, _, document = _setup(client)
    client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": viewer.email, "role": "viewer"},
        format="json",
    )
    DocumentProjection.objects.update_or_create(
        document_id=document["id"],
        defaults={
            "data": {
                "schemaVersion": 1,
                "template": "budget",
                "title": "Documento compartido",
                "bodyText": "Resumen público",
                "fields": {
                    "currency": "ARS",
                    "incomeTotal": 1500,
                    "items": [{"product": "Harina", "quantity": "2"}],
                },
                "relations": [
                    {
                        "id": "r1",
                        "type": "alias",
                        "targetId": "11111111-1111-1111-1111-111111111111",
                    }
                ],
            },
            "plain_text": "Resumen público",
        },
    )

    created = client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"expires_in_days": 30},
        format="json",
    )
    assert created.status_code == 201, created.content
    token = created.json()["token"]
    assert created.json()["url"] == f"/s/{token}/"

    viewer_client = login_client(viewer)
    denied = viewer_client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"expires_in_days": 30},
        format="json",
    )
    assert denied.status_code == 403

    anonymous = APIClient()
    public = anonymous.get(f"/api/v1/public/share/{token}/")
    assert public.status_code == 200, public.content
    payload = public.json()
    assert payload["title"] == "Documento compartido"
    assert payload["data"]["fields"]["currency"] == "ARS"
    assert payload["data"]["relations"] == []
    assert payload["bodyText"] == "Resumen público"

    second = client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"expires_in_days": 30},
        format="json",
    )
    assert second.status_code == 201
    assert anonymous.get(f"/api/v1/public/share/{token}/").status_code == 404
    new_link_id = second.json()["id"]
    revoked = client.delete(f"/api/v1/documents/{document['id']}/share-links/{new_link_id}/")
    assert revoked.status_code == 204
    assert anonymous.get(f"/api/v1/public/share/{second.json()['token']}/").status_code == 404


def test_workspace_invite_link_create_accept_and_revoke(make_user, login_client):
    owner = make_user(email="invite-owner@example.com")
    guest = make_user(email="invite-guest@example.com")
    owner_client = login_client(owner)
    guest_client = login_client(guest)
    workspace = owner_client.post(
        "/api/v1/workspaces/", {"name": "Equipo Link"}, format="json"
    ).json()

    denied = guest_client.post(
        f"/api/v1/workspaces/{workspace['id']}/invite-links/",
        {"role": "editor", "expires_in_days": 7},
        format="json",
    )
    assert denied.status_code in {403, 404}

    created = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/invite-links/",
        {"role": "editor", "expires_in_days": 7},
        format="json",
    )
    assert created.status_code == 201, created.content
    token = created.json()["token"]
    link_id = created.json()["id"]
    assert created.json()["role"] == "editor"

    details = guest_client.get(f"/api/v1/workspaces/invite-link/{token}/")
    assert details.status_code == 200
    assert details.json()["workspace"]["name"] == "Equipo Link"
    assert details.json()["alreadyMember"] is False

    accepted = guest_client.post(f"/api/v1/workspaces/invite-link/{token}/", {}, format="json")
    assert accepted.status_code == 200, accepted.content
    assert accepted.json()["status"] == "accepted"
    membership = WorkspaceMembership.objects.get(workspace_id=workspace["id"], user=guest)
    assert membership.role == "editor"

    again = guest_client.post(f"/api/v1/workspaces/invite-link/{token}/", {}, format="json")
    assert again.status_code == 200
    assert again.json()["status"] == "already_member"

    revoked = owner_client.delete(f"/api/v1/workspaces/{workspace['id']}/invite-links/{link_id}/")
    assert revoked.status_code == 204
    assert guest_client.get(f"/api/v1/workspaces/invite-link/{token}/").status_code == 404


def test_parse_import_files_markdown_html_docx_and_validation(make_user, login_client):
    client = login_client(make_user(email="file-import@example.com"))

    markdown = SimpleUploadedFile(
        "notas.md",
        b"# Titulo\n\nTexto con **negrita** y [enlace](https://example.com)\n\n- Uno\n- Dos\n",
        content_type="text/markdown",
    )
    md_response = client.post(
        "/api/v1/documents/parse-file/", {"file": markdown}, format="multipart"
    )
    assert md_response.status_code == 200, md_response.content
    md_payload = md_response.json()
    assert md_payload["title"] == "notas"
    assert "<h1>Titulo</h1>" in md_payload["html"]
    assert "<strong>negrita</strong>" in md_payload["html"]
    assert "<li>Uno</li>" in md_payload["html"]
    assert "https://example.com" in md_payload["html"]

    html_file = SimpleUploadedFile(
        "pagina.html",
        (
            b"<script>alert(1)</script><h2>Hola</h2>"
            b"<p>Mundo <a href='javascript:alert(1)'>malo</a></p>"
        ),
        content_type="text/html",
    )
    html_response = client.post(
        "/api/v1/documents/parse-file/", {"file": html_file}, format="multipart"
    )
    assert html_response.status_code == 200
    html_payload = html_response.json()
    assert "<script" not in html_payload["html"].lower()
    assert "javascript:" not in html_payload["html"].lower()
    assert "<h2>Hola</h2>" in html_payload["html"]

    from docx import Document as DocxDocument

    buffer = io.BytesIO()
    doc = DocxDocument()
    doc.add_heading("Informe DOCX", level=1)
    doc.add_paragraph("Contenido desde Word")
    doc.save(buffer)
    buffer.seek(0)
    docx_file = SimpleUploadedFile(
        "informe.docx",
        buffer.read(),
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    docx_response = client.post(
        "/api/v1/documents/parse-file/", {"file": docx_file}, format="multipart"
    )
    assert docx_response.status_code == 200, docx_response.content
    docx_payload = docx_response.json()
    assert "Informe DOCX" in docx_payload["html"]
    assert "Contenido desde Word" in docx_payload["plainText"]

    bad = SimpleUploadedFile("programa.exe", b"MZ", content_type="application/octet-stream")
    bad_response = client.post("/api/v1/documents/parse-file/", {"file": bad}, format="multipart")
    assert bad_response.status_code == 400
