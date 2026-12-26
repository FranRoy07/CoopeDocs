import json

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.documents.models import Document
from apps.workspaces.models import WorkspaceMembership


def _can_read_document(user, document: Document) -> bool:
    if WorkspaceMembership.objects.filter(workspace_id=document.workspace_id, user=user).exists():
        return True
    return document.direct_permissions.filter(user=user).exists()


def _filename(title: str, ext: str) -> str:
    base = slugify(title or "documento") or "documento"
    return f"{base}.{ext}"


def _as_text(title: str, plain_text: str) -> str:
    heading = title or "Sin título"
    body = plain_text or ""
    return f"{heading}\n\n{body}".strip() + "\n"


def _as_markdown(title: str, plain_text: str) -> str:
    heading = title or "Sin título"
    body = plain_text or ""
    return f"# {heading}\n\n{body}".strip() + "\n"


def _as_html(title: str, plain_text: str) -> str:
    heading = title or "Sin título"
    body = plain_text or ""

    def esc(s: str) -> str:
        return (
            s.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace('"', "&quot;")
            .replace("'", "&#39;")
        )

    paragraphs = (
        "".join(f"<p>{esc(line)}</p>" for line in body.splitlines() if line.strip()) or "<p></p>"
    )
    return f"""<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{esc(heading)}</title>
  <style>
    body {{
      font-family: Georgia, 'Times New Roman', serif;
      max-width: 800px;
      margin: 2rem auto;
      padding: 0 1rem;
      line-height: 1.6;
      color: #111;
    }}
    h1 {{ font-size: 2rem; margin-bottom: 1rem; }}
    p {{ margin: 0 0 0.9rem; white-space: pre-wrap; }}
  </style>
</head>
<body>
  <h1>{esc(heading)}</h1>
  {paragraphs}
</body>
</html>
"""


class DocumentExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, document_id, fmt=None):
        document = get_object_or_404(
            Document.objects.select_related("collection", "workspace"),
            id=document_id,
            deleted_at__isnull=True,
        )
        if not _can_read_document(request.user, document):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("No tienes acceso a este documento.")

        fmt = (
            (fmt or request.query_params.get("format") or request.query_params.get("fmt") or "md")
            .lower()
            .strip()
        )
        projection = getattr(document, "projection", None)
        plain_text = getattr(projection, "plain_text", "") or ""
        data = getattr(projection, "data", {}) or {}
        title = document.title or "Sin título"

        if fmt == "json":
            payload = {
                "id": str(document.id),
                "title": title,
                "workspaceId": str(document.workspace_id),
                "collectionId": str(document.collection_id),
                "collection": document.collection.name if document.collection else None,
                "itemType": document.item_type,
                "plainText": plain_text,
                "data": data,
                "updatedAt": document.updated_at.isoformat(),
                "createdAt": document.created_at.isoformat(),
            }
            response = HttpResponse(
                json.dumps(payload, ensure_ascii=False, indent=2),
                content_type="application/json; charset=utf-8",
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "json")}"'
            return response

        if fmt == "html":
            response = HttpResponse(
                _as_html(title, plain_text), content_type="text/html; charset=utf-8"
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "html")}"'
            return response

        if fmt in {"txt", "text"}:
            response = HttpResponse(
                _as_text(title, plain_text), content_type="text/plain; charset=utf-8"
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "txt")}"'
            return response

        # default: markdown
        response = HttpResponse(
            _as_markdown(title, plain_text), content_type="text/markdown; charset=utf-8"
        )
        response["Content-Disposition"] = f'attachment; filename="{_filename(title, "md")}"'
        return response
