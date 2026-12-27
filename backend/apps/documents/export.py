import io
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


def _as_pdf(title: str, plain_text: str) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    def esc(value: str) -> str:
        return (value or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    out = io.BytesIO()
    doc = SimpleDocTemplate(
        out,
        pagesize=A4,
        leftMargin=2 * cm,
        rightMargin=2 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "DocTitle", parent=styles["Title"], fontSize=18, leading=22, spaceAfter=14
    )
    body_style = ParagraphStyle(
        "DocBody", parent=styles["Normal"], fontSize=11, leading=14, spaceAfter=8
    )
    story = [Paragraph(esc(title or "Sin título"), title_style), Spacer(1, 0.2 * cm)]
    content = (plain_text or "").strip()
    if not content:
        story.append(Paragraph("(Documento vacío)", body_style))
    else:
        for para in content.split("\n\n"):
            para = para.strip()
            if not para:
                continue
            story.append(Paragraph(esc(para).replace("\n", "<br/>"), body_style))
    doc.build(story)
    return out.getvalue()


def _as_docx(title: str, plain_text: str) -> bytes:
    from docx import Document as DocxDocument

    doc = DocxDocument()
    doc.add_heading(title or "Sin título", level=1)
    lines = (plain_text or "").splitlines()
    if not any(line.strip() for line in lines):
        doc.add_paragraph("")
    else:
        buf: list[str] = []
        for line in lines:
            if line.strip() == "":
                if buf:
                    doc.add_paragraph("\n".join(buf))
                    buf = []
                else:
                    doc.add_paragraph("")
            else:
                buf.append(line)
        if buf:
            doc.add_paragraph("\n".join(buf))
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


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
                "text": plain_text,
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

        if fmt in {"md", "markdown"}:
            response = HttpResponse(
                _as_markdown(title, plain_text),
                content_type="text/markdown; charset=utf-8",
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "md")}"'
            return response

        if fmt == "html":
            response = HttpResponse(
                _as_html(title, plain_text), content_type="text/html; charset=utf-8"
            )
            # Defensa en profundidad: el HTML se descarga como adjunto, sin scripts
            # y dentro de un sandbox aun si se abre directamente en el navegador.
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "html")}"'
            response["Content-Security-Policy"] = (
                "default-src 'none'; style-src 'unsafe-inline'; sandbox"
            )
            response["X-Content-Type-Options"] = "nosniff"
            return response

        if fmt in {"txt", "text"}:
            response = HttpResponse(
                _as_text(title, plain_text), content_type="text/plain; charset=utf-8"
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "txt")}"'
            return response

        if fmt == "pdf":
            response = HttpResponse(_as_pdf(title, plain_text), content_type="application/pdf")
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "pdf")}"'
            return response

        if fmt == "docx":
            response = HttpResponse(
                _as_docx(title, plain_text),
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "docx")}"'
            return response

        return HttpResponse(
            json.dumps({"error": "Formato no soportado. Usa md, html, txt, json, pdf o docx."}),
            status=400,
            content_type="application/json; charset=utf-8",
        )
