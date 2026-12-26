import re
from datetime import timedelta

import pytest
from apps.activity.models import ActivityEvent
from apps.documents.models import Document, DocumentPermission, DocumentProjection
from apps.documents.organization import postgres_search_queryset
from django.conf import settings
from django.core import mail
from django.test import override_settings
from django.utils import timezone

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
        {
            "workspace": workspace_id,
            "collection": collection_id,
            "title": title,
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    return response.json()


def persist_projection(client, document_id, title, plain_text, editor_user_id=None):
    body = {
        "yjsState": "AAE=",
        "contentEpoch": 1,
        "title": title,
        "plainText": plain_text,
        "data": {"schemaVersion": 1},
    }
    if editor_user_id:
        body["editorUserId"] = editor_user_id
    response = client.post(
        f"/internal/v1/documents/{document_id}/state",
        body,
        format="json",
        HTTP_AUTHORIZATION="Bearer stage9-secret",
    )
    assert response.status_code == 200, response.content


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
def test_invitation_email_uses_quoted_printable_and_preserves_accents(
    monkeypatch, make_user, login_client
):
    monkeypatch.setattr(settings, "DEFAULT_FROM_EMAIL", "Coope Docs <noreply@coopedocs.local>")
    owner = make_user(email="owner-mail@example.com", name="Martín")
    invited = make_user(email="invitada-mail@example.com", name="Ana")
    owner_client = login_client(owner)
    workspace = create_workspace(owner_client, "Cocina ñ y té")

    response = owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/invitations/",
        {"email": invited.email, "role": "editor"},
        format="json",
    )
    assert response.status_code == 201, response.content
    assert len(mail.outbox) == 1
    raw = mail.outbox[0].message().as_string()
    assert "Content-Transfer-Encoding: quoted-printable" in raw
    assert "Mart=C3=ADn" in raw
    assert "Cocina =C3=B1 y t=C3=A9" in raw
    assert "Martín" in mail.outbox[0].body
    assert "Cocina ñ y té" in mail.outbox[0].body
    assert "=?utf-8?" in mail.outbox[0].message()["Subject"]


def test_activity_records_events_and_redacts_inaccessible_documents(
    monkeypatch, make_user, login_client
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage9-secret")
    owner = make_user(email="owner-activity@example.com", name="Owner")
    editor = make_user(email="editor-activity@example.com", name="Editor")
    outsider = make_user(email="outsider-activity@example.com", name="Ajena")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    outsider_client = login_client(outsider)

    workspace = create_workspace(owner_client, "Equipo")
    collection = create_collection(owner_client, workspace["id"])
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    doc = create_document(owner_client, workspace["id"], collection["id"], "Receta visible")
    persist_projection(owner_client, doc["id"], "Receta renombrada", "Ingredientes", editor.id)
    owner_client.post(
        f"/api/v1/documents/{doc['id']}/comments/",
        {"body": "Comentario de prueba"},
        format="json",
    )
    catalog = owner_client.get("/api/v1/templates/").json()
    free = next(item for item in catalog if item["key"] == "free")
    owner_client.put(
        f"/api/v1/collections/{collection['id']}/design/",
        {
            "theme_key": free["defaultTheme"],
            "layout_key": free["defaultLayout"],
            "config": free["defaultDesign"],
            "config_revision": 1,
        },
        format="json",
    )

    owner_events = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/activity/").json()[
        "results"
    ]
    verbs = {item["verb"] for item in owner_events}
    assert {
        "member.role_changed",
        "document.created",
        "document.renamed",
        "comment.created",
        "design.changed",
    } <= verbs
    renamed = next(item for item in owner_events if item["verb"] == "document.renamed")
    assert renamed["actor"]["id"] == str(editor.id)
    # El target muestra "No disponible" por redacción RF-027.
    assert renamed["target"]["title"] == "No disponible"
    assert all("Ingredientes" not in str(item) and "Comentario de prueba" not in str(item)
               for item in owner_events)
    assert all("metadata" not in item or "body" not in item["metadata"] for item in owner_events)

    editor_events = editor_client.get(
        f"/api/v1/workspaces/{workspace['id']}/activity/"
    ).json()["results"]
    # Los eventos de invitación (con correos) solo son visibles para el Owner.
    assert all(item["targetType"] != "invitation" for item in editor_events)

    # Quien no pertenece al workspace no puede consultar su actividad.
    assert (
        outsider_client.get(f"/api/v1/workspaces/{workspace['id']}/activity/").status_code == 403
    )

    # El evento de renombrado no guarda el título en la base de actividad.
    renamed_event = ActivityEvent.objects.get(
        workspace_id=workspace["id"], verb="document.renamed"
    )
    assert "Receta renombrada" not in str(renamed_event.metadata)
    assert "Invitación enviada" not in {item["label"] for item in editor_events}


def test_trash_lifecycle_expiration_and_explicit_purge(monkeypatch, make_user, login_client):
    owner = make_user(email="owner-trash@example.com", name="Owner")
    editor = make_user(email="editor-trash@example.com", name="Editor")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    workspace = create_workspace(owner_client, "Equipo")
    collection = create_collection(owner_client, workspace["id"])
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    doc = create_document(owner_client, workspace["id"], collection["id"], "Borrador")
    DocumentProjection.objects.update_or_create(
        document_id=doc["id"],
        defaults={"plain_text": "contenido privado", "data": {"schemaVersion": 1}},
    )

    assert editor_client.delete(f"/api/v1/documents/{doc['id']}/").status_code == 204
    assert editor_client.get(f"/api/v1/documents/{doc['id']}/").status_code == 404
    trash = editor_client.get(f"/api/v1/workspaces/{workspace['id']}/trash/").json()["results"]
    assert len(trash) == 1
    assert trash[0]["title"] == "Borrador"
    assert trash[0]["canRestore"] is True
    assert trash[0]["canPurge"] is False
    assert trash[0]["deletedBy"] == "Editor"

    # El editor no puede purgar; el Owner sí puede restaurar.
    assert editor_client.delete(f"/api/v1/documents/{doc['id']}/purge/").status_code == 403
    assert editor_client.post(f"/api/v1/documents/{doc['id']}/restore/").status_code == 200
    assert editor_client.get(f"/api/v1/documents/{doc['id']}/").status_code == 200

    # Borrado definitivo explícito requiere papelera y Owner.
    assert owner_client.delete(f"/api/v1/documents/{doc['id']}/purge/").status_code == 409
    assert owner_client.delete(f"/api/v1/documents/{doc['id']}/").status_code == 204
    assert owner_client.delete(f"/api/v1/documents/{doc['id']}/purge/").status_code == 204
    assert not Document.objects.filter(id=doc["id"]).exists()
    assert not DocumentProjection.objects.filter(document_id=doc["id"]).exists()
    assert owner_client.get(f"/api/v1/workspaces/{workspace['id']}/trash/").json()["results"] == []
    assert ActivityEvent.objects.filter(
        workspace_id=workspace["id"], verb="document.purged"
    ).exists()

    # Vencimiento configurable: se purga al consultar la papelera.
    expired = create_document(owner_client, workspace["id"], collection["id"], "Expirado")
    Document.objects.filter(id=expired["id"]).update(
        deleted_at=timezone.now() - timedelta(days=settings.TRASH_RETENTION_DAYS + 1)
    )
    assert owner_client.get(f"/api/v1/workspaces/{workspace['id']}/trash/").status_code == 200
    assert not Document.objects.filter(id=expired["id"]).exists()


def test_content_search_respects_permissions_and_workspace(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage9-secret")
    owner = make_user(email="owner-search@example.com", name="Owner")
    editor = make_user(email="editor-search@example.com", name="Editor")
    external = make_user(email="external-search@example.com", name="Externa")
    owner_client = login_client(owner)
    editor_client = login_client(editor)
    external_client = login_client(external)
    workspace = create_workspace(owner_client, "Equipo")
    other_workspace = create_workspace(external_client, "Otro")
    collection = create_collection(owner_client, workspace["id"])
    other_collection = create_collection(external_client, other_workspace["id"])

    visible = create_document(owner_client, workspace["id"], collection["id"], "Receta de pan")
    persist_projection(owner_client, visible["id"], "Receta de pan", "Harina y levadura madre")
    restricted = create_document(owner_client, workspace["id"], collection["id"], "Plan secreto")
    persist_projection(owner_client, restricted["id"], "Plan secreto", "Levadura confidencial")
    foreign = create_document(
        external_client, other_workspace["id"], other_collection["id"], "Pan ajeno"
    )
    persist_projection(external_client, foreign["id"], "Pan ajeno", "Harina de otro equipo")

    # Editor del workspace ve solo documentos accesibles de ese workspace.
    owner_client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    result = editor_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura"
    ).json()
    assert set(item["id"] for item in result["results"]) == {visible["id"], restricted["id"]}
    assert any("levadura" in item["snippet"].lower() for item in result["results"])
    # Etapa 12: resaltado de términos
    assert any("<mark>" in item["snippet"].lower() for item in result["results"])

    # Permiso directo a un usuario externo: solo ve ese documento en el workspace.
    DocumentPermission.objects.create(document_id=visible["id"], user=external, role="viewer")
    external_result = external_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura"
    ).json()
    assert [item["id"] for item in external_result["results"]] == [visible["id"]]

    # Los documentos en papelera no aparecen en la búsqueda.
    owner_client.delete(f"/api/v1/documents/{visible['id']}/")
    result = owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=levadura"
    ).json()
    assert [item["id"] for item in result["results"]] == [restricted["id"]]

    assert owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q="
    ).json() == {"query": "", "results": []}
    assert owner_client.get(
        f"/api/v1/workspaces/{workspace['id']}/search/?q=" + "a" * 201
    ).status_code == 400


def test_postgres_fts_query_builds_spanish_vector(make_user, login_client):
    owner = make_user(email="owner-fts@example.com", name="Owner")
    client = login_client(owner)
    workspace = create_workspace(client, "Equipo")
    collection = create_collection(client, workspace["id"])
    create_document(client, workspace["id"], collection["id"], "Receta")
    queryset = postgres_search_queryset(Document.objects.all(), "harina y levadura")
    sql = str(queryset.query)
    assert "to_tsvector" in sql
    assert "websearch_to_tsquery" in sql
    assert "spanish" in sql


def test_direct_permissions_activity_and_revocation(monkeypatch, make_user, login_client):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage9-secret")
    owner = make_user(email="owner-perms@example.com", name="Owner")
    guest = make_user(email="guest-perms@example.com", name="Invitada")
    owner_client = login_client(owner)
    guest_client = login_client(guest)
    workspace = create_workspace(owner_client, "Equipo")
    collection = create_collection(owner_client, workspace["id"])
    doc = create_document(owner_client, workspace["id"], collection["id"], "Ficha compartida")

    assert guest_client.get(f"/api/v1/documents/{doc['id']}/").status_code == 404
    response = owner_client.post(
        f"/api/v1/documents/{doc['id']}/permissions/",
        {"userId": str(guest.id), "role": "viewer"},
        format="json",
    )
    assert response.status_code == 201, response.content
    assert guest_client.get(f"/api/v1/documents/{doc['id']}/").status_code == 200
    assert guest_client.patch(
        f"/api/v1/documents/{doc['id']}/", {"title": "Cambio"}, format="json"
    ).status_code == 403

    activity = owner_client.get(f"/api/v1/workspaces/{workspace['id']}/activity/").json()[
        "results"
    ]
    assert any(item["verb"] == "permission.created" for item in activity)
    assert guest_client.get(f"/api/v1/workspaces/{workspace['id']}/activity/").status_code == 200
    guest_activity = guest_client.get(
        f"/api/v1/workspaces/{workspace['id']}/activity/"
    ).json()["results"]
    assert all(item["verb"] != "permission.created" for item in guest_activity)

    assert owner_client.delete(
        f"/api/v1/documents/{doc['id']}/permissions/{guest.id}/"
    ).status_code == 204
    assert guest_client.get(f"/api/v1/documents/{doc['id']}/").status_code == 404
