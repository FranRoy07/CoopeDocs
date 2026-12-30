import secrets
from datetime import timedelta

from config.authentication import enforce_csrf
from config.throttling import CreationRateThrottle, MutationRateThrottle, PublicRateThrottle
from django.contrib.auth.hashers import check_password, make_password
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.notifications import notify_user
from apps.documents.models import (
    Collection,
    CollectionShareLink,
    Document,
    DocumentPermission,
    DocumentShareLink,
    PublicShareComment,
)
from apps.documents.projection import sanitize_projection
from apps.documents.templates import get_template
from apps.documents.views import accessible_documents, require_member
from apps.workspaces.models import WorkspaceMembership, WorkspaceRole
from apps.workspaces.policies import effective_document_role

MAX_PUBLIC_COMMENT_LENGTH = 4000


def _document_role(user, document: Document) -> str | None:
    workspace_role = (
        WorkspaceMembership.objects.filter(
            workspace_id=document.workspace_id,
            user=user,
        )
        .values_list("role", flat=True)
        .first()
    )
    direct_role = (
        DocumentPermission.objects.filter(
            document_id=document.id,
            user=user,
        )
        .values_list("role", flat=True)
        .first()
    )
    return effective_document_role(workspace_role, direct_role)


def _active_links(document: Document):
    now = timezone.now()
    return document.share_links.filter(revoked_at__isnull=True).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now)
    )


def _link_data(link: DocumentShareLink) -> dict:
    return {
        "id": str(link.id),
        "createdAt": link.created_at.isoformat(),
        "expiresAt": link.expires_at.isoformat() if link.expires_at else None,
        "lastViewedAt": link.last_viewed_at.isoformat() if link.last_viewed_at else None,
        "hasPassword": bool(link.password_hash),
        "allowComments": link.allow_comments,
    }


def _parse_days(raw_days, default: int, minimum: int, maximum: int) -> int:
    try:
        days = int(raw_days) if raw_days is not None else default
    except (TypeError, ValueError):
        raise ValidationError({"expires_in_days": ["Días de vencimiento inválidos."]}) from None
    if days < minimum or days > maximum:
        raise ValidationError(
            {"expires_in_days": [f"Debe estar entre {minimum} y {maximum} días."]}
        )
    return days


def _public_document_payload(document: Document, link: DocumentShareLink) -> dict:
    projection = getattr(document, "projection", None)
    raw_data = getattr(projection, "data", {}) or {}
    clean_data = sanitize_projection(raw_data)
    clean_data["relations"] = []
    template = get_template(document.item_type) or {}
    body_text = str(clean_data.get("bodyText") or "").strip()
    if not body_text and projection is not None:
        body_text = (projection.plain_text or "").strip()
    return {
        "title": document.title or "Sin título",
        "itemType": document.item_type,
        "templateName": template.get("name") or document.item_type,
        "bodyText": body_text,
        "data": clean_data,
        "updatedAt": document.updated_at.isoformat(),
        "allowComments": link.allow_comments,
    }


def _resolve_document_link(token: str) -> DocumentShareLink | None:
    if not token or len(token) > 128:
        return None
    link = (
        DocumentShareLink.objects.select_related("document", "document__projection")
        .filter(token_hash=DocumentShareLink.hash_token(token), revoked_at__isnull=True)
        .first()
    )
    if link is None:
        return None
    now = timezone.now()
    if link.expires_at is not None and link.expires_at <= now:
        return None
    if link.document.deleted_at is not None:
        return None
    return link


def _password_error():
    return Response(
        {
            "error": {
                "code": "password_required",
                "message": "Este documento está protegido con contraseña.",
            }
        },
        status=status.HTTP_403_FORBIDDEN,
    )


def _invalid_password():
    return Response(
        {
            "error": {
                "code": "invalid_password",
                "message": "La contraseña no es correcta.",
            }
        },
        status=status.HTTP_403_FORBIDDEN,
    )


class DocumentShareLinkView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def _document(self, request, document_id):
        document = get_object_or_404(accessible_documents(request.user), id=document_id)
        if _document_role(request.user, document) not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Solo propietarios y editores pueden compartir públicamente.")
        return document

    def get(self, request, document_id):
        document = self._document(request, document_id)
        return Response({"results": [_link_data(link) for link in _active_links(document)]})

    def post(self, request, document_id):
        enforce_csrf(request)
        document = self._document(request, document_id)
        days = _parse_days(request.data.get("expires_in_days", 30), 30, 0, 365)
        raw_password = request.data.get("password")
        if raw_password not in (None, ""):
            if (
                not isinstance(raw_password, str)
                or len(raw_password) < 4
                or len(raw_password) > 128
            ):
                raise ValidationError(
                    {"password": ["La contraseña debe tener entre 4 y 128 caracteres."]}
                )
            password_hash = make_password(raw_password)
        else:
            password_hash = ""
        allow_comments = request.data.get("allow_comments", True)
        if not isinstance(allow_comments, bool):
            raise ValidationError({"allow_comments": ["Debe ser verdadero o falso."]})
        now = timezone.now()
        document.share_links.filter(revoked_at__isnull=True).update(revoked_at=now)
        token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(days=days) if days > 0 else None
        link = DocumentShareLink.objects.create(
            document=document,
            token_hash=DocumentShareLink.hash_token(token),
            created_by=request.user,
            password_hash=password_hash,
            allow_comments=allow_comments,
            expires_at=expires_at,
        )
        return Response(
            {**_link_data(link), "token": token, "url": f"/s/{token}/"},
            status=status.HTTP_201_CREATED,
        )


class DocumentShareLinkRevokeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def delete(self, request, document_id, link_id):
        enforce_csrf(request)
        document = get_object_or_404(accessible_documents(request.user), id=document_id)
        if _document_role(request.user, document) not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Solo propietarios y editores pueden revocar enlaces.")
        link = get_object_or_404(DocumentShareLink, id=link_id, document=document)
        if link.revoked_at is None:
            link.revoked_at = timezone.now()
            link.save(update_fields=["revoked_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicDocumentShareView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PublicRateThrottle]

    def _touch(self, link: DocumentShareLink) -> None:
        now = timezone.now()
        if link.last_viewed_at is None or (now - link.last_viewed_at).total_seconds() > 60:
            link.last_viewed_at = now
            link.save(update_fields=["last_viewed_at"])

    def get(self, request, token):
        link = _resolve_document_link(token)
        if link is None:
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if link.password_hash:
            return _password_error()
        self._touch(link)
        return Response(_public_document_payload(link.document, link))

    def post(self, request, token):
        link = _resolve_document_link(token)
        if link is None:
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not link.password_hash:
            self._touch(link)
            return Response(_public_document_payload(link.document, link))
        password = request.data.get("password")
        if not isinstance(password, str) or not check_password(password, link.password_hash):
            return _invalid_password()
        self._touch(link)
        return Response(_public_document_payload(link.document, link))


def _comment_data(comment: PublicShareComment) -> dict:
    return {
        "id": str(comment.id),
        "authorName": comment.author_name,
        "body": comment.body,
        "createdAt": comment.created_at.isoformat(),
    }


class PublicDocumentCommentsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PublicRateThrottle]

    def _link_and_unlock(self, request, token):
        link = _resolve_document_link(token)
        if link is None:
            return None, Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if link.password_hash:
            supplied = request.headers.get("X-Share-Password", "")
            if not supplied and isinstance(request.data, dict):
                supplied = request.data.get("password", "")
            if not isinstance(supplied, str) or not check_password(supplied, link.password_hash):
                return None, _invalid_password()
        if not link.allow_comments:
            return None, Response(
                {
                    "error": {
                        "code": "comments_disabled",
                        "message": "Los comentarios están desactivados para este enlace.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return link, None

    def get(self, request, token):
        link, error = self._link_and_unlock(request, token)
        if error is not None:
            return error
        comments = link.public_comments.all()[:200]
        return Response({"results": [_comment_data(item) for item in comments]})

    def post(self, request, token):
        link, error = self._link_and_unlock(request, token)
        if error is not None:
            return error
        author_name = request.data.get("authorName")
        body = request.data.get("body")
        if not isinstance(author_name, str) or not author_name.strip():
            raise ValidationError({"authorName": ["Escribe tu nombre."]})
        author_name = " ".join(author_name.split())[:80]
        if not isinstance(body, str) or not body.strip():
            raise ValidationError({"body": ["El comentario no puede estar vacío."]})
        body = body.strip()
        if len(body) > MAX_PUBLIC_COMMENT_LENGTH:
            raise ValidationError({"body": ["El comentario es demasiado largo."]})
        comment = PublicShareComment.objects.create(
            share_link=link,
            author_name=author_name,
            body=body,
        )
        document = link.document
        notify_user(
            document.created_by,
            verb="comment.public",
            message=(
                f"{author_name} comentó en «{document.title or 'Sin título'}» (enlace público)."
            ),
            workspace=document.workspace,
            url=f"/app/doc/{document.id}",
        )
        return Response(_comment_data(comment), status=status.HTTP_201_CREATED)


class CollectionShareLinkView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    def _collection(self, request, workspace_id, collection_id):
        role = require_member(request.user, workspace_id)
        if role not in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR}:
            raise PermissionDenied("Solo propietarios y editores pueden compartir colecciones.")
        return get_object_or_404(Collection, id=collection_id, workspace_id=workspace_id)

    def get(self, request, workspace_id, collection_id):
        collection = self._collection(request, workspace_id, collection_id)
        now = timezone.now()
        links = collection.share_links.filter(revoked_at__isnull=True).filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now)
        )
        return Response(
            {
                "results": [
                    {
                        "id": str(link.id),
                        "createdAt": link.created_at.isoformat(),
                        "expiresAt": link.expires_at.isoformat() if link.expires_at else None,
                    }
                    for link in links
                ]
            }
        )

    def post(self, request, workspace_id, collection_id):
        enforce_csrf(request)
        collection = self._collection(request, workspace_id, collection_id)
        days = _parse_days(request.data.get("expires_in_days", 30), 30, 0, 365)
        now = timezone.now()
        collection.share_links.filter(revoked_at__isnull=True).update(revoked_at=now)
        token = secrets.token_urlsafe(32)
        link = CollectionShareLink.objects.create(
            collection=collection,
            token_hash=CollectionShareLink.hash_token(token),
            created_by=request.user,
            expires_at=now + timedelta(days=days) if days > 0 else None,
        )
        return Response(
            {
                "id": str(link.id),
                "createdAt": link.created_at.isoformat(),
                "expiresAt": link.expires_at.isoformat() if link.expires_at else None,
                "token": token,
                "url": f"/c/{token}/",
            },
            status=status.HTTP_201_CREATED,
        )


class CollectionShareLinkRevokeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def delete(self, request, workspace_id, collection_id, link_id):
        enforce_csrf(request)
        collection = CollectionShareLinkView()._collection(request, workspace_id, collection_id)
        link = get_object_or_404(CollectionShareLink, id=link_id, collection=collection)
        if link.revoked_at is None:
            link.revoked_at = timezone.now()
            link.save(update_fields=["revoked_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicCollectionShareView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PublicRateThrottle]

    def get(self, request, token):
        if not token or len(token) > 128:
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        link = (
            CollectionShareLink.objects.select_related("collection")
            .filter(token_hash=CollectionShareLink.hash_token(token), revoked_at__isnull=True)
            .first()
        )
        now = timezone.now()
        if link is None or (link.expires_at is not None and link.expires_at <= now):
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        collection = link.collection
        template = get_template(collection.template_key) or {}
        documents = []
        for document in (
            collection.documents.filter(deleted_at__isnull=True, status="active")
            .select_related("projection")
            .order_by("-updated_at")[:100]
        ):
            projection = getattr(document, "projection", None)
            raw_data = sanitize_projection(getattr(projection, "data", {}) or {})
            body_text = str(raw_data.get("bodyText") or "").strip()
            if not body_text and projection is not None:
                body_text = (projection.plain_text or "").strip()
            documents.append(
                {
                    "title": document.title or "Sin título",
                    "templateName": (get_template(document.item_type) or {}).get("name")
                    or document.item_type,
                    "bodyText": body_text[:4000],
                    "updatedAt": document.updated_at.isoformat(),
                }
            )
        return Response(
            {
                "name": collection.name,
                "templateName": template.get("name") or collection.template_key,
                "documents": documents,
            }
        )
