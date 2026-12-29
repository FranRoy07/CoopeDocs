import pytest
from apps.accounts.models import User
from apps.activity.models import AnalyticsEvent, Notification
from apps.adminpanel.models import SystemConfig
from apps.documents.models import (
    Asset,
    AssetStatus,
    Collection,
    Document,
    DocumentProjection,
)
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def _workspace_setup(client, name="Equipo"):
    workspace = client.post("/api/v1/workspaces/", {"name": name}, format="json").json()
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": "Documento base",
            "item_type": "free",
        },
        format="json",
    ).json()
    return workspace, collection, document


def test_share_link_password_comments_and_expiry_options(make_user, login_client):
    owner = make_user(email="pw-owner@example.com")
    client = login_client(owner)
    _, _, document = _workspace_setup(client)
    DocumentProjection.objects.update_or_create(
        document_id=document["id"],
        defaults={
            "data": {"schemaVersion": 1, "title": "Documento base", "bodyText": "Hola"},
            "plain_text": "Hola",
        },
    )
    created = client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"expires_in_days": 7, "password": "clave-secreta", "allow_comments": True},
        format="json",
    )
    assert created.status_code == 201, created.content
    payload = created.json()
    assert payload["hasPassword"] is True
    assert payload["allowComments"] is True
    assert payload["expiresAt"] is not None
    token = payload["token"]

    anonymous = APIClient()
    protected = anonymous.get(f"/api/v1/public/share/{token}/")
    assert protected.status_code == 403
    assert protected.json()["error"]["code"] == "password_required"

    wrong = anonymous.post(f"/api/v1/public/share/{token}/", {"password": "otra"}, format="json")
    assert wrong.status_code == 403
    unlocked = anonymous.post(
        f"/api/v1/public/share/{token}/", {"password": "clave-secreta"}, format="json"
    )
    assert unlocked.status_code == 200
    assert unlocked.json()["title"] == "Documento base"

    unlocked_headers = {"HTTP_X_SHARE_PASSWORD": "clave-secreta"}
    posted = anonymous.post(
        f"/api/v1/public/share/{token}/comments/",
        {"authorName": "Visitante", "body": "Buen documento", "password": "clave-secreta"},
        format="json",
    )
    assert posted.status_code == 201, posted.content
    listing = anonymous.get(f"/api/v1/public/share/{token}/comments/", **unlocked_headers)
    assert listing.status_code == 200
    assert listing.json()["results"][0]["authorName"] == "Visitante"
    assert Notification.objects.filter(user=owner, verb="comment.public").count() == 1

    no_comments = client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"expires_in_days": 0, "allow_comments": False},
        format="json",
    )
    assert no_comments.status_code == 201
    assert no_comments.json()["expiresAt"] is None
    token2 = no_comments.json()["token"]
    disabled = anonymous.post(
        f"/api/v1/public/share/{token2}/comments/",
        {"authorName": "X", "body": "Y"},
        format="json",
    )
    assert disabled.status_code == 403
    assert disabled.json()["error"]["code"] == "comments_disabled"
    # Al crear un enlace nuevo se revoca el anterior.
    assert anonymous.get(f"/api/v1/public/share/{token}/").status_code == 404

    bad_password = client.post(
        f"/api/v1/documents/{document['id']}/share-links/",
        {"password": "ab"},
        format="json",
    )
    assert bad_password.status_code == 400


def test_collection_share_link_lifecycle(make_user, login_client):
    owner = make_user(email="col-owner@example.com")
    viewer = make_user(email="col-viewer@example.com")
    client = login_client(owner)
    workspace, collection, document = _workspace_setup(client)
    DocumentProjection.objects.update_or_create(
        document_id=document["id"],
        defaults={
            "data": {"schemaVersion": 1, "title": "Documento base", "bodyText": "Contenido"},
            "plain_text": "Contenido",
        },
    )
    client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": viewer.email, "role": "viewer"},
        format="json",
    )
    viewer_client = login_client(viewer)
    denied = viewer_client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/{collection['id']}/share-links/",
        {},
        format="json",
    )
    assert denied.status_code == 403

    created = client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/{collection['id']}/share-links/",
        {"expires_in_days": 30},
        format="json",
    )
    assert created.status_code == 201, created.content
    token = created.json()["token"]
    anonymous = APIClient()
    public = anonymous.get(f"/api/v1/public/collection/{token}/")
    assert public.status_code == 200
    body = public.json()
    assert body["documents"][0]["title"] == "Documento base"
    assert "Contenido" in body["documents"][0]["bodyText"]

    revoked = client.delete(
        f"/api/v1/workspaces/{workspace['id']}/collections/{collection['id']}"
        f"/share-links/{created.json()['id']}/"
    )
    assert revoked.status_code == 204
    assert anonymous.get(f"/api/v1/public/collection/{token}/").status_code == 404


def test_document_move_and_collection_delete(make_user, login_client):
    owner = make_user(email="move-owner@example.com")
    editor = make_user(email="move-editor@example.com")
    client = login_client(owner)
    workspace, collection, document = _workspace_setup(client)
    second = client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/",
        {"name": "Destino"},
        format="json",
    )
    assert second.status_code == 201
    second_id = second.json()["id"]

    empty_delete = client.delete(f"/api/v1/collections/{second_id}/")
    assert empty_delete.status_code == 204
    second = client.post(
        f"/api/v1/workspaces/{workspace['id']}/collections/",
        {"name": "Destino"},
        format="json",
    ).json()

    non_empty = client.delete(f"/api/v1/collections/{collection['id']}/")
    assert non_empty.status_code == 409

    client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": editor.email, "role": "editor"},
        format="json",
    )
    editor_client = login_client(editor)
    moved = editor_client.patch(
        f"/api/v1/documents/{document['id']}/",
        {"collection": second["id"]},
        format="json",
    )
    assert moved.status_code == 200, moved.content
    assert moved.json()["collection"] == second["id"]
    assert str(Document.objects.get(id=document["id"]).collection_id) == second["id"]

    moved_empty = editor_client.delete(f"/api/v1/collections/{collection['id']}/")
    assert moved_empty.status_code == 403
    owner_delete = client.delete(f"/api/v1/collections/{collection['id']}/")
    assert owner_delete.status_code == 204
    assert Collection.objects.filter(id=collection["id"]).exists() is False


def test_account_export_and_delete(make_user, login_client):
    owner = make_user(email="del-owner@example.com", name="Owner")
    member = make_user(email="del-member@example.com")
    client = login_client(owner)
    workspace, _, document = _workspace_setup(client)
    client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": member.email, "role": "viewer"},
        format="json",
    )
    exported = client.get("/api/v1/auth/export/")
    assert exported.status_code == 200
    assert "attachment" in exported["Content-Disposition"]
    export = exported.json()
    assert export["user"]["email"] == "del-owner@example.com"
    assert export["workspaces"][0]["name"] == "Equipo"
    assert export["documents"][0]["id"] == document["id"]

    blocked = client.post(
        "/api/v1/auth/account/delete/", {"password": "ClaveSegura#2026"}, format="json"
    )
    assert blocked.status_code == 409
    assert "Equipo" in blocked.json()["error"]["message"]

    client.delete(f"/api/v1/workspaces/{workspace['id']}/members/{member.id}/")
    wrong = client.post("/api/v1/auth/account/delete/", {"password": "incorrecta"}, format="json")
    assert wrong.status_code == 400
    deleted = client.post(
        "/api/v1/auth/account/delete/", {"password": "ClaveSegura#2026"}, format="json"
    )
    assert deleted.status_code == 204
    owner.refresh_from_db()
    assert owner.is_active is False
    assert owner.email.startswith("deleted-")
    assert _workspace_missing(workspace["id"])
    assert client.get("/api/v1/auth/me/").status_code in {401, 403}


def _workspace_missing(workspace_id):
    from apps.workspaces.models import Workspace

    return not Workspace.objects.filter(id=workspace_id).exists()


def test_anchored_comments_mentions_and_notifications(make_user, login_client):
    owner = make_user(email="notif-owner@example.com", name="Owner")
    commenter = make_user(email="notif-commenter@example.com", name="Commenter")
    client = login_client(owner)
    workspace, _, document = _workspace_setup(client)
    client.post(
        f"/api/v1/workspaces/{workspace['id']}/members/",
        {"email": commenter.email, "role": "commenter"},
        format="json",
    )
    assert Notification.objects.filter(user=commenter, verb="permission.created").count() == 1

    commenter_client = login_client(commenter)
    invalid = commenter_client.post(
        f"/api/v1/documents/{document['id']}/comments/",
        {"body": "Mal anclaje", "anchor": {"from": 10, "to": 2, "quote": "x"}},
        format="json",
    )
    assert invalid.status_code == 400
    created = commenter_client.post(
        f"/api/v1/documents/{document['id']}/comments/",
        {
            "body": "Hola @notif-owner@example.com revisa esto",
            "anchor": {"from": 0, "to": 5, "quote": "Texto"},
        },
        format="json",
    )
    assert created.status_code == 201, created.content
    assert created.json()["anchor"] == {"from": 0, "to": 5, "quote": "Texto"}
    mention = Notification.objects.filter(user=owner, verb="comment.mention").first()
    assert mention is not None
    assert "mencionó" in mention.message
    assert Notification.objects.filter(user=owner, verb="comment.created").count() == 0

    reply = commenter_client.post(
        f"/api/v1/documents/{document['id']}/comments/threads/{created.json()['id']}/replies/",
        {"body": "Otra respuesta"},
        format="json",
    )
    assert reply.status_code == 201
    # El autor del hilo no se auto-notifica; el creador del documento recibe comment.created.
    assert Notification.objects.filter(user=owner, verb="comment.created").count() == 1

    listing = client.get("/api/v1/notifications/")
    assert listing.status_code == 200
    assert listing.json()["unreadCount"] == 2
    notification_id = listing.json()["results"][0]["id"]
    marked = client.post(f"/api/v1/notifications/{notification_id}/read/")
    assert marked.status_code == 200
    assert client.get("/api/v1/notifications/").json()["unreadCount"] == 1
    client.post("/api/v1/notifications/read-all/")
    assert client.get("/api/v1/notifications/").json()["unreadCount"] == 0


def test_analytics_events_and_admin_summary(make_user, login_client):
    anonymous = APIClient()
    bad = anonymous.post("/api/v1/analytics/events/", {"name": "no_existe"}, format="json")
    assert bad.status_code == 400
    payload = {
        "events": [
            {"name": "landing_view", "sessionId": "s1", "path": "/", "meta": {"ref": "x"}},
            {"name": "signup_started", "sessionId": "s1", "path": "/register"},
            {"name": "template_selected", "sessionId": "s2", "meta": {"template": "cooking"}},
            {"name": "no_existe", "sessionId": "s2"},
        ]
    }
    recorded = anonymous.post("/api/v1/analytics/events/", payload, format="json")
    assert recorded.status_code == 201
    assert recorded.json()["recorded"] == 3
    assert AnalyticsEvent.objects.count() == 3

    normal = login_client(make_user(email="normal-analytics@example.com"))
    assert normal.get("/api/v1/admin/analytics/").status_code == 403
    staff = login_client(make_user(email="staff-analytics@example.com", is_staff=True))
    summary = staff.get("/api/v1/admin/analytics/?days=7")
    assert summary.status_code == 200
    body = summary.json()
    assert body["totalEvents"] == 3
    assert body["uniqueSessions"] == 2
    funnel = {item["name"]: item["count"] for item in body["funnel"]}
    assert funnel["landing_view"] == 1
    assert funnel["template_selected"] == 1


def test_presence_resolve_includes_profile(make_user, login_client, monkeypatch):
    owner = make_user(email="presence-owner@example.com", name="Ana Pérez")
    client = login_client(owner)
    _, _, document = _workspace_setup(client)
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "test-internal-secret")
    anonymous = APIClient()
    response = anonymous.post(
        "/internal/v1/collab/access/resolve",
        {"documentId": document["id"], "userIds": [str(owner.id)]},
        format="json",
        HTTP_AUTHORIZATION="Bearer test-internal-secret",
    )
    assert response.status_code == 200
    user = response.json()["users"][0]
    assert user["name"] == "Ana Pérez"
    assert user["allowed"] is True
    assert User.objects.get(id=owner.id).name == "Ana Pérez"


def test_cover_read_ignores_inline_images(make_user, login_client):
    client = login_client(make_user(email="cover-owner@example.com"))
    workspace, _, document = _workspace_setup(client, name="Cover")
    cover = Asset.objects.create(
        workspace_id=workspace["id"],
        document_id=document["id"],
        storage_key=f"documents/{document['id']}/cover-abc.jpg",
        mime_type="image/jpeg",
        size=100,
        status=AssetStatus.READY,
    )
    Asset.objects.create(
        workspace_id=workspace["id"],
        document_id=document["id"],
        storage_key=f"documents/{document['id']}/images/inline.png",
        mime_type="image/png",
        size=200,
        status=AssetStatus.READY,
    )
    response = client.get(f"/api/v1/documents/{document['id']}/cover/")
    assert response.status_code == 200
    assert response.json()["assetId"] == str(cover.id)
    assert response.json()["coverUrl"] == f"/api/v1/assets/{cover.id}/content/"


def test_trash_retention_uses_admin_system_config(make_user, login_client):
    from apps.documents.organization import trash_retention_days

    client = login_client(make_user(email="retention@example.com"))
    staff = login_client(make_user(email="retention-staff@example.com", is_staff=True))
    patched = staff.patch(
        "/api/v1/admin/config/",
        {"trashRetentionDays": 7},
        format="json",
    )
    assert patched.status_code == 200
    assert SystemConfig.get_solo().trash_retention_days == 7
    assert trash_retention_days() == 7
    assert client.get("/api/v1/auth/me/").status_code == 200


def test_delete_workspace_with_documents_succeeds(make_user, login_client):
    from apps.workspaces.models import Workspace

    client = login_client(make_user(email="ws-delete@example.com"))
    workspace, _, document = _workspace_setup(client, name="Borrar")
    assert Document.objects.filter(id=document["id"]).exists()
    response = client.delete(f"/api/v1/workspaces/{workspace['id']}/")
    assert response.status_code == 204, response.content
    assert not Workspace.objects.filter(id=workspace["id"]).exists()
    assert not Document.objects.filter(id=document["id"]).exists()


def test_export_csv_neutralizes_formula_injection():
    from apps.documents.export import _as_csv

    csv_text = _as_csv(
        {
            "tables": [
                {
                    "label": "Tabla",
                    "columns": [{"key": "a", "label": "A"}],
                    "rows": [{"a": "=1+1"}, {"a": "@SUM(A1)"}, {"a": "texto"}],
                }
            ],
            "title": "no usado",
            "fields": [],
            "categories": [],
            "ingredients": [],
            "steps": [],
            "attributes": [],
        }
    )
    assert "'=1+1" in csv_text
    assert "'@SUM(A1)" in csv_text
    assert "texto" in csv_text.splitlines()


def test_deactivated_user_loses_collaboration_access(make_user, login_client, monkeypatch):
    owner = make_user(email="presence-owner2@example.com", name="Luis")
    client = login_client(owner)
    _, _, document = _workspace_setup(client)
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "test-internal-secret")
    anonymous = APIClient()
    headers = {"HTTP_AUTHORIZATION": "Bearer test-internal-secret"}

    def resolve():
        return anonymous.post(
            "/internal/v1/collab/access/resolve",
            {"documentId": document["id"], "userIds": [str(owner.id)]},
            format="json",
            **headers,
        )

    assert resolve().json()["users"][0]["allowed"] is True
    owner.is_active = False
    owner.save(update_fields=["is_active"])
    body = resolve().json()
    assert body["users"][0]["allowed"] is False
    assert body["users"][0]["name"] == "Usuario"
