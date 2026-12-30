import base64
import binascii
import hmac
import json
import os
import urllib.error
import urllib.request
import uuid

from config.collaboration import notify_collaboration
from config.exceptions import Conflict, ServiceUnavailable
from config.throttling import CreationRateThrottle, MutationRateThrottle
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.notifications import mentioned_users, notify_user, notify_users
from apps.activity.services import record_activity
from apps.documents.models import (
    Comment,
    CommentThread,
    Document,
    DocumentProjection,
    DocumentRestoreOperation,
    DocumentSnapshot,
    DocumentState,
    SnapshotReason,
)
from apps.documents.projection import sanitize_projection
from apps.documents.relations import (
    authorized_target_ids,
    redact_projection_relations,
    resolve_relations,
)
from apps.documents.snapshots import create_snapshot
from apps.documents.views import _effective_role, accessible_documents, require_member
from apps.workspaces.models import WorkspaceRole

MAX_SNAPSHOT_STATE_BYTES = 8 * 1024 * 1024
MAX_COMMENT_LENGTH = 10000


def _internal_authorized(request) -> bool:
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "").strip()
    authorization = request.headers.get("Authorization", "")
    if not secret or not authorization.startswith("Bearer "):
        return False
    return hmac.compare_digest(authorization.removeprefix("Bearer ").strip(), secret)


def _snapshot_data(snapshot: DocumentSnapshot, user) -> dict:
    authorized = authorized_target_ids(snapshot.document.collection_id, user)
    return {
        "id": str(snapshot.id),
        "document": str(snapshot.document_id),
        "revision": snapshot.revision,
        "content_epoch": snapshot.content_epoch,
        "reason": snapshot.reason,
        "label": snapshot.label,
        "author": snapshot.author.get_full_name() if snapshot.author else None,
        "projection": redact_projection_relations(snapshot.projection, authorized),
        "config_context": snapshot.config_context,
        "created_at": snapshot.created_at.isoformat(),
    }


def _member_document(user, document_id) -> Document:
    document = accessible_documents(user).filter(id=document_id).first()
    if document is None:
        from django.http import Http404

        raise Http404
    require_member(user, document.workspace_id)
    return document


def _comment_role(user, document: Document) -> str:
    role = _effective_role(user.id, document)
    if role not in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.COMMENTER}:
        raise PermissionDenied("Tu rol no permite comentar en este documento.")
    return role


def _comment_data(comment: Comment) -> dict:
    return {
        "id": str(comment.id),
        "author": {
            "id": str(comment.author_id),
            "name": comment.author.get_full_name(),
        },
        "body": "" if comment.deleted_at else comment.body,
        "created_at": comment.created_at.isoformat(),
        "updated_at": comment.updated_at.isoformat(),
        "edited_at": comment.edited_at.isoformat() if comment.edited_at else None,
        "deleted": comment.deleted_at is not None,
    }


def _thread_data(thread: CommentThread) -> dict:
    return {
        "id": str(thread.id),
        "document": str(thread.document_id),
        "author": {
            "id": str(thread.author_id),
            "name": thread.author.get_full_name(),
        },
        "anchor": thread.anchor,
        "is_resolved": thread.is_resolved,
        "resolved_at": thread.resolved_at.isoformat() if thread.resolved_at else None,
        "created_at": thread.created_at.isoformat(),
        "updated_at": thread.updated_at.isoformat(),
        "comments": [
            _comment_data(comment) for comment in thread.comments.select_related("author").all()
        ],
    }


def _validated_body(request) -> str:
    body = request.data.get("body")
    if not isinstance(body, str) or not body.strip():
        raise ValidationError({"body": ["El comentario no puede estar vacío."]})
    if len(body) > MAX_COMMENT_LENGTH:
        raise ValidationError({"body": ["El comentario supera el límite de 10.000 caracteres."]})
    return body.strip()


def _notify_comments_changed(document_id) -> None:
    transaction.on_commit(
        lambda: notify_collaboration(
            f"/internal/v1/documents/{document_id}/comments-changed",
            {"documentId": str(document_id), "eventId": str(uuid.uuid4())},
        )
    )


def _validated_anchor(raw_anchor) -> dict:
    if raw_anchor in (None, {}):
        return {}
    if not isinstance(raw_anchor, dict):
        raise ValidationError({"anchor": ["El anclaje del comentario no es válido."]})
    start = raw_anchor.get("from")
    end = raw_anchor.get("to")
    quote = raw_anchor.get("quote", "")
    if (
        not isinstance(start, int)
        or isinstance(start, bool)
        or not isinstance(end, int)
        or isinstance(end, bool)
        or start < 0
        or end < start
        or end > 1_000_000
    ):
        raise ValidationError({"anchor": ["El rango de texto seleccionado no es válido."]})
    if not isinstance(quote, str) or len(quote) > 300:
        raise ValidationError({"anchor": ["La cita seleccionada es demasiado larga."]})
    return {"from": start, "to": end, "quote": quote.strip()[:300]}


def _notify_comment_event(document: Document, actor, body: str, thread=None) -> None:
    title = document.title or "Sin título"
    url = f"/app/doc/{document.id}"
    actor_name = actor.get_full_name()
    mentioned = mentioned_users(body, document.workspace_id)
    mentioned_ids = {user.id for user in mentioned} - {actor.id}
    for user in mentioned:
        notify_user(
            user,
            verb="comment.mention",
            message=f"{actor_name} te mencionó en «{title}».",
            actor=actor,
            workspace=document.workspace,
            url=url,
        )
    recipients = []
    creator = document.created_by
    if creator is not None and creator.id != actor.id:
        recipients.append(creator)
    if thread is not None:
        author_ids = set(
            Comment.objects.filter(thread=thread, deleted_at__isnull=True)
            .exclude(author_id=actor.id)
            .values_list("author_id", flat=True)
        )
        if thread.author_id != actor.id:
            author_ids.add(thread.author_id)
        if author_ids:
            from apps.accounts.models import User

            recipients.extend(User.objects.filter(id__in=author_ids, is_active=True))
    recipients = [user for user in recipients if user.id not in mentioned_ids]
    notify_users(
        recipients,
        verb="comment.created",
        message=f"{actor_name} comentó en «{title}».",
        actor=actor,
        workspace=document.workspace,
        url=url,
    )


class DocumentRelationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, document_id):
        document = Document.objects.filter(
            id=document_id, deleted_at__isnull=True, status="active"
        ).first()
        if document is None or _effective_role(request.user.id, document) is None:
            from django.http import Http404

            raise Http404
        return Response(resolve_relations(document, request.user))


class DocumentCommentsView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def get(self, request, document_id):
        document = _member_document(request.user, document_id)
        threads = (
            CommentThread.objects.filter(document=document)
            .select_related("author")
            .prefetch_related("comments__author")
        )
        return Response([_thread_data(thread) for thread in threads])

    def post(self, request, document_id):
        document = _member_document(request.user, document_id)
        _comment_role(request.user, document)
        anchor = _validated_anchor(request.data.get("anchor", {}))
        body = _validated_body(request)
        with transaction.atomic():
            thread = CommentThread.objects.create(
                document=document,
                author=request.user,
                anchor=anchor,
            )
            comment = Comment.objects.create(
                thread=thread,
                author=request.user,
                body=body,
            )
            thread.updated_at = timezone.now()
            thread.save(update_fields=["updated_at"])
            record_activity(
                workspace=document.workspace,
                actor=request.user,
                verb="comment.created",
                target_type="document",
                target_id=str(document.id),
                documentId=str(document.id),
            )
            _notify_comment_event(document, request.user, body, thread=thread)
            _notify_comments_changed(document.id)
        comment.refresh_from_db()
        return Response(_thread_data(thread), status=status.HTTP_201_CREATED)


class CommentReplyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def post(self, request, document_id, thread_id):
        document = _member_document(request.user, document_id)
        _comment_role(request.user, document)
        thread = CommentThread.objects.filter(
            id=thread_id,
            document=document,
        ).first()
        if thread is None:
            from django.http import Http404

            raise Http404
        if thread.is_resolved:
            raise Conflict("Reabre el hilo antes de responder.")
        body = _validated_body(request)
        with transaction.atomic():
            comment = Comment.objects.create(
                thread=thread,
                author=request.user,
                body=body,
            )
            thread.updated_at = timezone.now()
            thread.save(update_fields=["updated_at"])
            record_activity(
                workspace=document.workspace,
                actor=request.user,
                verb="comment.created",
                target_type="document",
                target_id=str(document.id),
                documentId=str(document.id),
            )
            _notify_comment_event(document, request.user, body, thread=thread)
            _notify_comments_changed(document.id)
        return Response(_comment_data(comment), status=status.HTTP_201_CREATED)


class CommentDetailView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def patch(self, request, document_id, comment_id):
        document = _member_document(request.user, document_id)
        role = _comment_role(request.user, document)
        comment = (
            Comment.objects.filter(
                id=comment_id,
                thread__document=document,
                deleted_at__isnull=True,
            )
            .select_related("author", "thread")
            .first()
        )
        if comment is None:
            from django.http import Http404

            raise Http404
        if comment.author_id != request.user.id and role not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Solo puedes editar tus propios comentarios.")
        comment.body = _validated_body(request)
        comment.edited_at = timezone.now()
        comment.save(update_fields=["body", "edited_at", "updated_at"])
        comment.thread.save(update_fields=["updated_at"])
        _notify_comments_changed(document.id)
        return Response(_comment_data(comment))

    def delete(self, request, document_id, comment_id):
        document = _member_document(request.user, document_id)
        role = _comment_role(request.user, document)
        comment = (
            Comment.objects.filter(
                id=comment_id,
                thread__document=document,
                deleted_at__isnull=True,
            )
            .select_related("author", "thread")
            .first()
        )
        if comment is None:
            from django.http import Http404

            raise Http404
        if comment.author_id != request.user.id and role not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Solo puedes eliminar tus propios comentarios.")
        comment.deleted_at = timezone.now()
        comment.save(update_fields=["deleted_at", "updated_at"])
        comment.thread.save(update_fields=["updated_at"])
        _notify_comments_changed(document.id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CommentThreadResolveView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def post(self, request, document_id, thread_id):
        document = _member_document(request.user, document_id)
        role = _comment_role(request.user, document)
        thread = (
            CommentThread.objects.filter(
                id=thread_id,
                document=document,
            )
            .select_related("author")
            .first()
        )
        if thread is None:
            from django.http import Http404

            raise Http404
        resolved = request.data.get("resolved")
        if not isinstance(resolved, bool):
            raise ValidationError({"resolved": ["El valor debe ser verdadero o falso."]})
        if thread.author_id != request.user.id and role not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Solo quien inició el hilo o un editor puede resolverlo.")
        thread.is_resolved = resolved
        thread.resolved_by = request.user if resolved else None
        thread.resolved_at = timezone.now() if resolved else None
        thread.save(update_fields=["is_resolved", "resolved_by", "resolved_at", "updated_at"])
        _notify_comments_changed(document.id)
        return Response(_thread_data(thread))


class DocumentSnapshotsView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def get(self, request, document_id):
        document = _member_document(request.user, document_id)
        snapshots = document.snapshots.select_related("author", "document").all()
        return Response([_snapshot_data(snapshot, request.user) for snapshot in snapshots])

    def post(self, request, document_id):
        document = _member_document(request.user, document_id)
        role = _effective_role(request.user.id, document)
        if role not in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR}:
            raise PermissionDenied("Solo un propietario o editor puede crear una versión.")
        label = request.data.get("label", "")
        if not isinstance(label, str) or len(label) > 120:
            raise ValidationError({"label": ["La descripción no puede superar 120 caracteres."]})
        with transaction.atomic():
            state = DocumentState.objects.select_for_update().filter(document=document).first()
            if state is None:
                raise Conflict("El documento todavía no tiene cambios guardados en la nube.")
            snapshot = create_snapshot(
                document=document,
                state_bytes=bytes(state.yjs_state),
                revision=state.revision,
                content_epoch=state.content_epoch,
                reason=SnapshotReason.MANUAL,
                author_id=request.user.id,
                label=label.strip(),
            )
        return Response(_snapshot_data(snapshot, request.user), status=status.HTTP_201_CREATED)


class SnapshotCompareView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, document_id, snapshot_id):
        document = _member_document(request.user, document_id)
        selected = document.snapshots.filter(id=snapshot_id).first()
        if selected is None:
            from django.http import Http404

            raise Http404
        authorized = authorized_target_ids(document.collection_id, request.user)
        compare_id = request.query_params.get("with", "current")
        if compare_id == "current":
            current = DocumentProjection.objects.filter(document=document).first()
            right_side = {
                "revision": (
                    DocumentState.objects.filter(document=document)
                    .values_list("revision", flat=True)
                    .first()
                    or 0
                ),
                "projection": redact_projection_relations(current.data, authorized)
                if current
                else {},
                "created_at": timezone.now().isoformat(),
                "label": "Versión actual",
            }
        else:
            other = document.snapshots.filter(id=compare_id).first()
            if other is None:
                from django.http import Http404

                raise Http404
            right_side = {
                "revision": other.revision,
                "projection": redact_projection_relations(other.projection, authorized),
                "created_at": other.created_at.isoformat(),
                "label": other.label or other.get_reason_display(),
            }
        return Response(
            {
                "from": {
                    "id": str(selected.id),
                    "revision": selected.revision,
                    "projection": redact_projection_relations(selected.projection, authorized),
                    "created_at": selected.created_at.isoformat(),
                    "label": selected.label or selected.get_reason_display(),
                },
                "to": right_side,
            }
        )


def _call_collaboration(path: str, payload: dict) -> dict:
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "").strip()
    if not secret:
        raise ServiceUnavailable("La restauración requiere configurar el servicio colaborativo.")
    base_url = os.getenv("COLLAB_INTERNAL_URL", "http://127.0.0.1:1234").rstrip("/")
    req = urllib.request.Request(
        f"{base_url}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {secret}",
            "X-Request-Id": str(uuid.uuid4()),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == status.HTTP_409_CONFLICT:
            raise Conflict("El documento cambió; vuelve a cargar el historial.") from exc
        raise ServiceUnavailable("El servicio colaborativo rechazó la restauración.") from exc
    except (
        urllib.error.URLError,
        TimeoutError,
        json.JSONDecodeError,
        UnicodeDecodeError,
    ) as exc:
        raise ServiceUnavailable("El servicio colaborativo no está disponible.") from exc
    if not isinstance(result, dict) or result.get("ok") is not True:
        raise ServiceUnavailable("El servicio colaborativo no confirmó la restauración.")
    return result


class SnapshotRestoreView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def post(self, request, document_id, snapshot_id):
        document = _member_document(request.user, document_id)
        if _effective_role(request.user.id, document) != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede restaurar una versión.")
        snapshot = document.snapshots.filter(id=snapshot_id).first()
        if snapshot is None:
            from django.http import Http404

            raise Http404
        try:
            event_id = uuid.UUID(str(request.data.get("event_id", "")))
            expected_epoch = int(request.data.get("expected_epoch"))
        except (TypeError, ValueError, AttributeError) as exc:
            raise ValidationError(
                {"event_id": ["Se requiere un event_id UUID y expected_epoch entero."]}
            ) from exc
        if expected_epoch != document.content_epoch:
            raise Conflict("El documento cambió; vuelve a cargar el historial.")
        result = _call_collaboration(
            f"/internal/v1/documents/{document.id}/restore",
            {
                "eventId": str(event_id),
                "snapshotId": str(snapshot.id),
                "expectedEpoch": expected_epoch,
                "actorUserId": str(request.user.id),
            },
        )
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="snapshot.restored",
            target_type="document",
            target_id=str(document.id),
            documentId=str(document.id),
        )
        return Response(result)


class SnapshotRestoreContextView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, document_id):
        if not _internal_authorized(request):
            return Response({"error": "unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            event_id = uuid.UUID(str(request.data.get("eventId", "")))
            snapshot_id = uuid.UUID(str(request.data.get("snapshotId", "")))
            expected_epoch = int(request.data.get("expectedEpoch"))
        except (TypeError, ValueError, AttributeError):
            return Response({"error": "invalid_request"}, status=status.HTTP_400_BAD_REQUEST)

        operation = DocumentRestoreOperation.objects.filter(event_id=event_id).first()
        if operation is not None:
            if operation.document_id != document_id:
                return Response({"error": "event_conflict"}, status=status.HTTP_409_CONFLICT)
            return Response({"ok": True, "alreadyRestored": True, **operation.result})

        document = Document.objects.filter(
            id=document_id,
            deleted_at__isnull=True,
            status="active",
        ).first()
        snapshot = DocumentSnapshot.objects.filter(
            id=snapshot_id,
            document_id=document_id,
        ).first()
        state = DocumentState.objects.filter(document_id=document_id).first()
        if document is None or snapshot is None or state is None:
            return Response({"error": "not_found"}, status=status.HTTP_404_NOT_FOUND)
        if document.content_epoch != expected_epoch or snapshot.content_epoch > expected_epoch:
            return Response({"error": "epoch_conflict"}, status=status.HTTP_409_CONFLICT)
        return Response(
            {
                "ok": True,
                "alreadyRestored": False,
                "snapshotState": base64.b64encode(bytes(snapshot.state)).decode("ascii"),
                "currentEpoch": document.content_epoch,
                "actorUserId": str(request.data.get("actorUserId", "")),
            }
        )


class SnapshotRestoreCommitView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, document_id):
        if not _internal_authorized(request):
            return Response({"error": "unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            event_id = uuid.UUID(str(request.data.get("eventId", "")))
            snapshot_id = uuid.UUID(str(request.data.get("snapshotId", "")))
            expected_epoch = int(request.data.get("expectedEpoch"))
            restored_state = base64.b64decode(request.data["yjsState"], validate=True)
            pre_restore_state = base64.b64decode(
                request.data["preRestoreState"],
                validate=True,
            )
            pre_restore_projection = request.data["preRestoreProjection"]
        except (KeyError, TypeError, ValueError, binascii.Error):
            return Response({"error": "invalid_request"}, status=status.HTTP_400_BAD_REQUEST)
        if (
            not restored_state
            or not pre_restore_state
            or len(restored_state) > MAX_SNAPSHOT_STATE_BYTES
            or len(pre_restore_state) > MAX_SNAPSHOT_STATE_BYTES
        ):
            return Response({"error": "invalid_state"}, status=status.HTTP_400_BAD_REQUEST)
        title = request.data.get("title")
        plain_text = request.data.get("plainText")
        data = request.data.get("data")
        if (
            not isinstance(title, str)
            or not isinstance(plain_text, str)
            or not isinstance(data, dict)
            or not isinstance(pre_restore_projection, dict)
        ):
            return Response({"error": "invalid_projection"}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            operation = DocumentRestoreOperation.objects.filter(event_id=event_id).first()
            if operation is not None:
                if operation.document_id != document_id:
                    return Response({"error": "event_conflict"}, status=409)
                return Response({"ok": True, **operation.result})
            document = (
                Document.objects.select_for_update()
                .filter(id=document_id, deleted_at__isnull=True, status="active")
                .first()
            )
            snapshot = DocumentSnapshot.objects.filter(
                id=snapshot_id,
                document_id=document_id,
            ).first()
            if document is None or snapshot is None:
                return Response({"error": "not_found"}, status=404)
            if document.content_epoch != expected_epoch:
                return Response({"error": "epoch_conflict"}, status=409)
            state = DocumentState.objects.select_for_update().filter(document=document).first()
            if state is None:
                return Response({"error": "state_not_found"}, status=409)

            pre_restore_snapshot = create_snapshot(
                document=document,
                state_bytes=pre_restore_state,
                revision=state.revision,
                content_epoch=state.content_epoch,
                reason=SnapshotReason.PRE_RESTORE,
                projection=sanitize_projection(pre_restore_projection),
            )
            new_epoch = expected_epoch + 1
            revision = state.revision + 1
            state.yjs_state = restored_state
            state.revision = revision
            state.content_epoch = new_epoch
            state.save(
                update_fields=[
                    "yjs_state",
                    "revision",
                    "content_epoch",
                    "updated_at",
                ]
            )
            document.content_epoch = new_epoch
            document.title = title[:240]
            document.save(update_fields=["content_epoch", "title", "updated_at"])
            clean_projection = sanitize_projection(data)
            DocumentProjection.objects.update_or_create(
                document=document,
                defaults={
                    "data": clean_projection,
                    "plain_text": plain_text[:50000],
                    "categories": clean_projection["categories"],
                    "source_revision": revision,
                },
            )
            result = {
                "newEpoch": new_epoch,
                "revision": revision,
                "preRestoreSnapshotId": str(pre_restore_snapshot.id),
            }
            DocumentRestoreOperation.objects.create(
                event_id=event_id,
                document=document,
                result=result,
            )
        return Response({"ok": True, **result})


class DocumentDuplicateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def post(self, request, document_id):
        document = _member_document(request.user, document_id)
        role = _effective_role(request.user.id, document)
        if role not in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR}:
            raise PermissionDenied("Solo un propietario o editor puede duplicar el documento.")
        source_state = DocumentState.objects.filter(document=document).first()
        source_projection = DocumentProjection.objects.filter(document=document).first()
        base_title = (document.title or "Sin título").strip()
        title = f"Copia de {base_title}"[:240]
        with transaction.atomic():
            copy = Document.objects.create(
                workspace=document.workspace,
                collection=document.collection,
                item_type=document.item_type,
                title=title,
                created_by=request.user,
            )
            if source_state is not None:
                DocumentState.objects.create(
                    document=copy,
                    yjs_state=bytes(source_state.yjs_state),
                    revision=source_state.revision,
                    content_schema_version=source_state.content_schema_version,
                    content_epoch=1,
                )
            if source_projection is not None:
                DocumentProjection.objects.update_or_create(
                    document=copy,
                    defaults={
                        "data": source_projection.data,
                        "plain_text": source_projection.plain_text,
                        "categories": source_projection.categories,
                        "source_revision": source_projection.source_revision,
                    },
                )
            record_activity(
                workspace=document.workspace,
                actor=request.user,
                verb="document.created",
                target_type="document",
                target_id=copy.id,
                document_title=copy.title,
                source_document_id=str(document.id),
                source_title=document.title,
            )
        return Response(
            {
                "id": str(copy.id),
                "workspace": str(copy.workspace_id),
                "collection": str(copy.collection_id),
                "title": copy.title,
                "item_type": copy.item_type,
            },
            status=status.HTTP_201_CREATED,
        )
