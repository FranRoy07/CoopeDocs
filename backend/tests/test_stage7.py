import base64
import re
import uuid

import pytest
from apps.documents.models import (
    Comment,
    CommentThread,
    Document,
    DocumentSnapshot,
    DocumentState,
    SnapshotReason,
)
from apps.workspaces.models import WorkspaceInvitation, WorkspaceMembership
from django.core import mail
from django.test import override_settings

pytestmark = pytest.mark.django_db


def create_document(client, name="Etapa 7"):
    workspace_response = client.post(
        "/api/v1/workspaces/",
        {"name": f"Workspace {name}"},
        format="json",
    )
    assert workspace_response.status_code == 201
    workspace = workspace_response.json()
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document_response = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": name,
        },
        format="json",
    )
    assert document_response.status_code == 201
    return workspace, collection, document_response.json()


def test_invitation_email_is_hashed_one_time_and_accepts_matching_user(
    make_user,
    login_client,
):
    owner = make_user(email="invite-owner@example.com")
    invited = make_user(email="invitee@example.com")
    owner_client = login_client(owner)
    invited_client = login_client(invited)
    workspace, _, _ = create_document(owner_client, "Invitación")

    with override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        DEFAULT_FROM_EMAIL="noreply@example.test",
    ):
        response = owner_client.post(
            f"/api/v1/workspaces/{workspace['id']}/invitations/",
            {"email": invited.email, "role": "commenter"},
            format="json",
        )

    assert response.status_code == 201
    assert len(mail.outbox) == 1
    token_match = re.search(r"/invitations/([A-Za-z0-9_-]+)", mail.outbox[0].body)
    assert token_match is not None
    token = token_match.group(1)
    invitation = WorkspaceInvitation.objects.get(pk=response.json()["id"])
    assert invitation.token_hash != token
    assert invitation.token_hash == WorkspaceInvitation.hash_token(token)

    details = invited_client.get(f"/api/v1/workspaces/invitation/{token}/")
    assert details.status_code == 200
    assert details.json()["workspace"]["id"] == workspace["id"]
    accepted = invited_client.post(
        f"/api/v1/workspaces/invitation/{token}/",
        {"action": "accept"},
        format="json",
    )
    assert accepted.status_code == 200
    assert (
        WorkspaceMembership.objects.get(
            workspace_id=workspace["id"],
            user=invited,
        ).role
        == "commenter"
    )
    assert (
        invited_client.post(
            f"/api/v1/workspaces/invitation/{token}/",
            {"action": "accept"},
            format="json",
        ).status_code
        == 409
    )


def test_invitation_rejects_an_account_with_a_different_email(make_user, login_client):
    owner = make_user(email="invite-owner-mismatch@example.com")
    other = make_user(email="other-invitee@example.com")
    owner_client = login_client(owner)
    other_client = login_client(other)
    workspace, _, _ = create_document(owner_client, "Invitación privada")
    with override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        DEFAULT_FROM_EMAIL="noreply@example.test",
    ):
        response = owner_client.post(
            f"/api/v1/workspaces/{workspace['id']}/invitations/",
            {"email": "intended@example.com", "role": "viewer"},
            format="json",
        )
    token = re.search(r"/invitations/([A-Za-z0-9_-]+)", mail.outbox[-1].body).group(1)

    assert response.status_code == 201
    assert other_client.get(f"/api/v1/workspaces/invitation/{token}/").status_code == 403


def test_comments_follow_member_permissions_and_resolve_without_deleting(
    make_user,
    login_client,
):
    owner = make_user(email="comments-owner@example.com")
    commenter = make_user(email="comments-user@example.com")
    viewer = make_user(email="comments-viewer@example.com")
    owner_client = login_client(owner)
    commenter_client = login_client(commenter)
    viewer_client = login_client(viewer)
    workspace, _, document = create_document(owner_client, "Comentarios")

    for user, role in ((commenter, "commenter"), (viewer, "viewer")):
        added = owner_client.post(
            f"/api/v1/workspaces/{workspace['id']}/members/",
            {"email": user.email, "role": role},
            format="json",
        )
        assert added.status_code == 201

    url = f"/api/v1/documents/{document['id']}/comments/"
    created = owner_client.post(url, {"body": "Revisar el título"}, format="json")
    assert created.status_code == 201
    thread = created.json()
    thread_id = thread["id"]
    first_comment_id = thread["comments"][0]["id"]

    reply = commenter_client.post(
        f"{url}threads/{thread_id}/replies/",
        {"body": "Lo reviso"},
        format="json",
    )
    assert reply.status_code == 201
    assert (
        commenter_client.patch(
            f"{url}{reply.json()['id']}/",
            {"body": "Ya lo revisé"},
            format="json",
        ).status_code
        == 200
    )
    assert viewer_client.get(url).status_code == 200
    assert viewer_client.post(url, {"body": "No permitido"}, format="json").status_code == 403
    assert viewer_client.delete(f"{url}{first_comment_id}/").status_code == 403

    resolved = owner_client.post(
        f"{url}threads/{thread_id}/resolve/",
        {"resolved": True},
        format="json",
    )
    assert resolved.status_code == 200
    assert resolved.json()["is_resolved"] is True
    assert CommentThread.objects.get(pk=thread_id).comments.count() == 2
    assert Comment.objects.filter(thread_id=thread_id).count() == 2
    assert (
        commenter_client.post(
            f"{url}threads/{thread_id}/replies/",
            {"body": "Todavía está cerrado"},
            format="json",
        ).status_code
        == 409
    )
    assert (
        owner_client.post(
            f"{url}threads/{thread_id}/resolve/",
            {"resolved": False},
            format="json",
        ).json()["is_resolved"]
        is False
    )


def test_snapshots_enforce_retention_and_expose_comparison(
    make_user,
    login_client,
):
    owner = make_user(email="snapshots-owner@example.com")
    client = login_client(owner)
    _, _, document_data = create_document(client, "Versiones")
    document = Document.objects.get(pk=document_data["id"])
    DocumentState.objects.create(
        document=document,
        yjs_state=b"\x00\x01",
        revision=1,
        content_epoch=1,
    )

    snapshot_ids = []
    for index in range(12):
        created = client.post(
            f"/api/v1/documents/{document.id}/snapshots/",
            {"label": f"Versión {index}"},
            format="json",
        )
        assert created.status_code == 201
        snapshot_ids.append(created.json()["id"])

    assert (
        DocumentSnapshot.objects.filter(
            document=document,
            reason=SnapshotReason.MANUAL,
        ).count()
        == 10
    )
    compared = client.get(f"/api/v1/documents/{document.id}/snapshots/{snapshot_ids[-1]}/compare/")
    assert compared.status_code == 200
    assert compared.json()["to"]["label"] == "Versión actual"


def test_persisted_revision_threshold_creates_automatic_snapshot(
    monkeypatch,
    make_user,
    login_client,
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage7-internal")
    owner = make_user(email="automatic-snapshot@example.com")
    client = login_client(owner)
    _, _, document = create_document(client, "Automático")
    state = base64.b64encode(b"\x01\x02\x03").decode("ascii")
    for _revision in range(50):
        response = client.post(
            f"/internal/v1/documents/{document['id']}/state",
            {
                "yjsState": state,
                "contentEpoch": 1,
                "title": "Automático",
                "plainText": "Guardado",
                "data": {"title": "Automático"},
            },
            format="json",
            HTTP_AUTHORIZATION="Bearer stage7-internal",
        )
        assert response.status_code == 200

    snapshots = DocumentSnapshot.objects.filter(
        document_id=document["id"],
        reason=SnapshotReason.AUTOMATIC,
    )
    assert snapshots.count() == 1
    assert snapshots.get().revision == 50


def test_restore_commit_is_atomic_and_idempotent(
    monkeypatch,
    make_user,
    login_client,
):
    monkeypatch.setenv("INTERNAL_SERVICE_SECRET", "stage7-internal")
    owner = make_user(email="restore-owner@example.com")
    client = login_client(owner)
    _, _, document_data = create_document(client, "Antes")
    document = Document.objects.get(pk=document_data["id"])
    state = DocumentState.objects.create(
        document=document,
        yjs_state=b"\x01\x02",
        revision=7,
        content_epoch=1,
    )
    snapshot = DocumentSnapshot.objects.create(
        document=document,
        state=b"\x03\x04",
        projection={"title": "Histórico"},
        config_context={},
        revision=4,
        content_epoch=1,
        reason=SnapshotReason.MANUAL,
        author=owner,
        label="Versión anterior",
    )
    event_id = uuid.uuid4()
    context = client.post(
        f"/internal/v1/documents/{document.id}/restore-context",
        {
            "eventId": str(event_id),
            "snapshotId": str(snapshot.id),
            "expectedEpoch": 1,
            "actorUserId": str(owner.id),
        },
        format="json",
        HTTP_AUTHORIZATION="Bearer stage7-internal",
    )
    assert context.status_code == 200
    assert base64.b64decode(context.json()["snapshotState"]) == b"\x03\x04"

    payload = {
        "eventId": str(event_id),
        "snapshotId": str(snapshot.id),
        "expectedEpoch": 1,
        "preRestoreState": base64.b64encode(bytes(state.yjs_state)).decode("ascii"),
        "preRestoreProjection": {"title": "Antes"},
        "yjsState": base64.b64encode(b"\x05\x06").decode("ascii"),
        "title": "Histórico",
        "plainText": "Contenido histórico",
        "data": {"title": "Histórico"},
    }
    url = f"/internal/v1/documents/{document.id}/restore-commit"
    committed = client.post(
        url,
        payload,
        format="json",
        HTTP_AUTHORIZATION="Bearer stage7-internal",
    )
    repeated = client.post(
        url,
        payload,
        format="json",
        HTTP_AUTHORIZATION="Bearer stage7-internal",
    )

    assert committed.status_code == repeated.status_code == 200
    assert committed.json() == repeated.json()
    document.refresh_from_db()
    state.refresh_from_db()
    assert document.content_epoch == state.content_epoch == 2
    assert state.revision == 8
    assert bytes(state.yjs_state) == b"\x05\x06"
    assert (
        DocumentSnapshot.objects.filter(
            document=document,
            reason=SnapshotReason.PRE_RESTORE,
        ).count()
        == 1
    )
    pre_restore_snapshot = DocumentSnapshot.objects.get(
        document=document,
        reason=SnapshotReason.PRE_RESTORE,
    )
    assert pre_restore_snapshot.projection["title"] == "Antes"
