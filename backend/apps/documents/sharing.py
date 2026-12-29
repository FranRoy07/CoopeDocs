import secrets
from datetime import timedelta

from config.authentication import enforce_csrf
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.documents.models import Document, DocumentPermission, DocumentShareLink
from apps.documents.projection import sanitize_projection
from apps.documents.templates import get_template
from apps.documents.views import accessible_documents
from apps.workspaces.models import WorkspaceMembership, WorkspaceRole
from apps.workspaces.policies import effective_document_role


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
    }


class DocumentShareLinkView(APIView):
    permission_classes = [IsAuthenticated]

    def _document(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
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
        raw_days = request.data.get("expires_in_days", 30)
        try:
            days = int(raw_days) if raw_days is not None else 30
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Días de vencimiento inválidos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if days < 0 or days > 365:
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Días de vencimiento fuera de rango.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        now = timezone.now()
        document.share_links.filter(revoked_at__isnull=True).update(revoked_at=now)
        token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(days=days) if days > 0 else None
        link = DocumentShareLink.objects.create(
            document=document,
            token_hash=DocumentShareLink.hash_token(token),
            created_by=request.user,
            expires_at=expires_at,
        )
        return Response(
            {
                **_link_data(link),
                "token": token,
                "url": f"/s/{token}/",
            },
            status=status.HTTP_201_CREATED,
        )


class DocumentShareLinkRevokeView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, document_id, link_id):
        enforce_csrf(request)
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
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
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, token):
        link = (
            DocumentShareLink.objects.select_related("document", "document__projection")
            .filter(
                token_hash=DocumentShareLink.hash_token(token),
                revoked_at__isnull=True,
            )
            .first()
        )
        now = timezone.now()
        if link is None or (link.expires_at is not None and link.expires_at <= now):
            return Response(
                {"error": {"code": "not_found", "message": "El enlace no existe o venció."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        document = link.document
        if document.deleted_at is not None:
            return Response(
                {"error": {"code": "not_found", "message": "El documento no está disponible."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if link.last_viewed_at is None or (now - link.last_viewed_at).total_seconds() > 60:
            link.last_viewed_at = now
            link.save(update_fields=["last_viewed_at"])
        projection = getattr(document, "projection", None)
        raw_data = getattr(projection, "data", {}) or {}
        clean_data = sanitize_projection(raw_data)
        clean_data["relations"] = []
        template = get_template(document.item_type) or {}
        body_text = str(clean_data.get("bodyText") or "").strip()
        if not body_text and projection is not None:
            body_text = (projection.plain_text or "").strip()
        return Response(
            {
                "title": document.title or "Sin título",
                "itemType": document.item_type,
                "templateName": template.get("name") or document.item_type,
                "bodyText": body_text,
                "data": clean_data,
                "updatedAt": document.updated_at.isoformat(),
            }
        )
