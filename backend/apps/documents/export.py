import base64
import csv
import io
import json
import re
from dataclasses import dataclass, field
from html import unescape as html_unescape
from html.parser import HTMLParser

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.documents.models import Document
from apps.documents.templates import get_template, get_template_fields
from apps.workspaces.models import WorkspaceMembership

MAX_EXPORT_ROWS = 500
MAX_EXPORT_IMAGE_BYTES = 8 * 1024 * 1024
MAX_EXPORT_IMAGES = 20
BODY_FONT_SIZE_PATTERN = re.compile(r"font-size\s*:\s*(\d{1,3}(?:\.\d+)?)px", re.I)
DATA_IMAGE_PATTERN = re.compile(
    r"^data:(image/(?:png|jpeg|jpg|webp|gif));base64,(.+)$", re.I | re.S
)
ASSET_IMAGE_PATTERN = re.compile(r"/api/v1/assets/([0-9a-fA-F-]{36})/content/?")


@dataclass
class _ExportRun:
    text: str
    bold: bool = False
    italic: bool = False
    code: bool = False
    font_pt: float | None = None


@dataclass
class _ExportBlock:
    tag: str
    runs: list[_ExportRun] = field(default_factory=list)
    src: str = ""
    alt: str = ""
    width: int | None = None
    height: int | None = None


class _BodyHTMLParser(HTMLParser):
    """Extrae bloques y runs del bodyHtml sanitizado para PDF/DOCX."""

    BLOCK_TAGS = {"p", "h1", "h2", "h3", "h4", "li", "blockquote", "pre"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[_ExportBlock] = []
        self.current: _ExportBlock | None = None
        self.bold = 0
        self.italic = 0
        self.code = 0
        self.font_sizes: list[float | None] = []
        self.ignore = 0

    def _ensure_block(self) -> _ExportBlock:
        if self.current is None:
            self.current = _ExportBlock("p")
        return self.current

    def _flush(self) -> None:
        if self.current is not None:
            if any(run.text.strip() for run in self.current.runs):
                self.blocks.append(self.current)
            self.current = None

    def handle_starttag(self, tag: str, attrs) -> None:
        tag = tag.lower()
        if tag in {"script", "style"}:
            self.ignore += 1
            return
        if tag == "img":
            self._flush()
            attr_map = {key.lower(): (value or "") for key, value in attrs}
            width = int(attr_map["width"]) if attr_map.get("width", "").isdigit() else None
            height = int(attr_map["height"]) if attr_map.get("height", "").isdigit() else None
            self.blocks.append(
                _ExportBlock(
                    "img",
                    src=attr_map.get("src", ""),
                    alt=attr_map.get("alt", ""),
                    width=width,
                    height=height,
                )
            )
            return
        if tag in self.BLOCK_TAGS:
            self._flush()
            self.current = _ExportBlock("h2" if tag == "h4" else tag)
            return
        if tag == "br":
            self._ensure_block().runs.append(_ExportRun("\n"))
            return
        if tag == "hr":
            self._flush()
            self.blocks.append(_ExportBlock("hr"))
            return
        if tag in {"strong", "b"}:
            self.bold += 1
        elif tag in {"em", "i"}:
            self.italic += 1
        elif tag == "code":
            self.code += 1
        elif tag == "span":
            style = next((value or "" for key, value in attrs if key.lower() == "style"), "")
            match = BODY_FONT_SIZE_PATTERN.search(style)
            self.font_sizes.append(round(float(match.group(1)) * 0.75, 1) if match else None)

    def handle_startendtag(self, tag: str, attrs) -> None:
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in {"script", "style"}:
            self.ignore = max(0, self.ignore - 1)
            return
        if tag in self.BLOCK_TAGS:
            self._flush()
            return
        if tag in {"strong", "b"}:
            self.bold = max(0, self.bold - 1)
        elif tag in {"em", "i"}:
            self.italic = max(0, self.italic - 1)
        elif tag == "code":
            self.code = max(0, self.code - 1)
        elif tag == "span" and self.font_sizes:
            self.font_sizes.pop()

    def handle_data(self, data: str) -> None:
        if self.ignore or not data:
            return
        block = self._ensure_block()
        font_pt = next((size for size in reversed(self.font_sizes) if size is not None), None)
        block.runs.append(
            _ExportRun(
                text=data,
                bold=self.bold > 0,
                italic=self.italic > 0,
                code=self.code > 0 or block.tag == "pre",
                font_pt=font_pt,
            )
        )

    def close(self) -> None:
        super().close()
        self._flush()


def _parse_body_blocks(body_html: str) -> list[_ExportBlock]:
    if not body_html:
        return []
    parser = _BodyHTMLParser()
    try:
        parser.feed(body_html)
        parser.close()
    except Exception:  # noqa: BLE001 - HTML malformado no debe romper la exportación
        return []
    return parser.blocks


def _load_asset_image(asset_id: str, document_id: str) -> tuple[bytes, str] | None:
    import uuid

    try:
        asset_uuid = uuid.UUID(asset_id)
    except ValueError:
        return None
    from apps.documents.models import Asset, AssetStatus

    asset = Asset.objects.filter(
        id=asset_uuid, document_id=document_id, status=AssetStatus.READY
    ).first()
    if asset is None or asset.size > MAX_EXPORT_IMAGE_BYTES:
        return None
    from apps.documents.views import _storage_client, _storage_configured, _storage_settings

    if not _storage_configured():
        return None
    try:
        client = _storage_client()
        stored = client.get_object(
            Bucket=_storage_settings()["bucket"],
            Key=asset.storage_key,
        )
        body = stored.get("Body")
        data = body.read(MAX_EXPORT_IMAGE_BYTES + 1) if body is not None else b""
        if body is not None:
            body.close()
    except Exception:  # noqa: BLE001 - una imagen ilegible no debe romper la exportación
        return None
    if not data or len(data) > MAX_EXPORT_IMAGE_BYTES:
        return None
    return data, (asset.mime_type or "image/png").lower()


def _load_image(
    src: str,
    document_id: str | None,
    cache: dict[str, tuple[bytes, str] | None],
    counter: dict[str, int],
) -> tuple[bytes, str] | None:
    if not src:
        return None
    if src in cache:
        return cache[src]
    counter["count"] += 1
    loaded: tuple[bytes, str] | None = None
    if counter["count"] <= MAX_EXPORT_IMAGES:
        if src.startswith("data:"):
            match = DATA_IMAGE_PATTERN.match(src)
            if match:
                try:
                    raw = base64.b64decode(match.group(2), validate=False)
                except Exception:  # noqa: BLE001
                    raw = b""
                if raw and len(raw) <= MAX_EXPORT_IMAGE_BYTES:
                    mime = match.group(1).lower()
                    loaded = (raw, "image/jpeg" if mime == "image/jpg" else mime)
        else:
            asset_match = ASSET_IMAGE_PATTERN.search(src)
            if asset_match and document_id:
                loaded = _load_asset_image(asset_match.group(1), document_id)
    cache[src] = loaded
    return loaded


def _image_for_export(data: bytes, mime: str) -> tuple[bytes, str] | None:
    mime = (mime or "").lower()
    if mime in {"image/png", "image/jpeg"}:
        return data, mime
    try:
        from PIL import Image as PILImage

        image = PILImage.open(io.BytesIO(data))
        out = io.BytesIO()
        image.save(out, format="PNG")
        return out.getvalue(), "image/png"
    except Exception:  # noqa: BLE001 - imagen no convertible: se degrada con aviso
        return None


def _image_dimensions(data: bytes) -> tuple[int, int] | None:
    try:
        from PIL import Image as PILImage

        width, height = PILImage.open(io.BytesIO(data)).size
        if width > 0 and height > 0:
            return width, height
    except Exception:  # noqa: BLE001
        return None
    return None


def _unavailable_image_text(alt: str) -> str:
    return f"[Imagen no disponible: {alt or 'imagen'}]"


def _embed_html_images(body_html: str, document_id: str | None) -> str:
    cache: dict[str, tuple[bytes, str] | None] = {}
    counter = {"count": 0}

    def replace_image(match: re.Match[str]) -> str:
        tag = match.group(0)
        src_match = re.search(r'src="([^"]*)"', tag)
        if not src_match:
            return tag
        src = html_unescape(src_match.group(1))
        if src.startswith("data:"):
            return tag
        alt_match = re.search(r'alt="([^"]*)"', tag)
        alt = html_unescape(alt_match.group(1)) if alt_match else ""
        loaded = _load_image(src, document_id, cache, counter)
        converted = _image_for_export(*loaded) if loaded else None
        if converted is None:
            return f'<span class="image-unavailable">{_esc(_unavailable_image_text(alt))}</span>'
        payload = base64.b64encode(converted[0]).decode("ascii")
        return tag.replace(src_match.group(0), f'src="data:{converted[1]};base64,{payload}"')

    return re.sub(r"<img\b[^>]*>", replace_image, body_html)


def _can_read_document(user, document: Document) -> bool:
    if WorkspaceMembership.objects.filter(workspace_id=document.workspace_id, user=user).exists():
        return True
    return document.direct_permissions.filter(user=user).exists()


def _filename(title: str, ext: str) -> str:
    base = slugify(title or "documento") or "documento"
    return f"{base}.{ext}"


def _esc(value: object) -> str:
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def _display_value(value: object) -> str:
    if isinstance(value, bool):
        return "Sí" if value else "No"
    if isinstance(value, list):
        return ", ".join(_display_value(item) for item in value if item not in (None, ""))
    return str(value)


def _table_data(item_type: str, key: str, value: list) -> dict | None:
    if not value or not all(isinstance(row, dict) for row in value):
        return None
    schema_field = next(
        (field for field in get_template_fields(item_type) if field.get("key") == key), {}
    )
    columns = schema_field.get("columns") or [
        {"key": col_key, "label": col_key} for col_key in value[0].keys()
    ]
    rows = []
    for row in value[:MAX_EXPORT_ROWS]:
        rows.append(
            {column["key"]: _display_value(row.get(column["key"], "")) for column in columns}
        )
    return {
        "label": schema_field.get("label") or key.replace("_", " ").capitalize(),
        "columns": columns,
        "rows": rows,
    }


def _build_dataset(title: str, item_type: str, data: dict, plain_text: str) -> dict:
    fields = data.get("fields") if isinstance(data.get("fields"), dict) else {}
    schema = {field.get("key"): field for field in get_template_fields(item_type)}
    field_items: list[tuple[str, str]] = []
    tables: list[dict] = []
    for key, value in fields.items():
        if key == "cover":
            continue
        field_schema = schema.get(key, {})
        label = field_schema.get("label") or key.replace("_", " ").capitalize()
        if isinstance(value, list):
            table = _table_data(item_type, key, value)
            if table is not None:
                tables.append(table)
                continue
            display = _display_value(value)
            if display:
                field_items.append((label, display))
        elif value not in (None, ""):
            field_items.append((label, _display_value(value)))

    categories = [str(item) for item in (data.get("categories") or []) if item]
    ingredients = []
    for item in data.get("ingredients") or []:
        if not isinstance(item, dict):
            continue
        ingredients.append(
            {
                "name": str(item.get("name") or ""),
                "amount": str(item.get("amount") if item.get("amount") is not None else ""),
                "unit": str(item.get("unit") or ""),
                "note": str(item.get("note") or ""),
            }
        )
    steps = []
    for item in data.get("steps") or []:
        if not isinstance(item, dict):
            continue
        steps.append(
            {
                "body": str(item.get("bodyText") or item.get("body") or ""),
                "duration": str(item.get("duration") if item.get("duration") is not None else ""),
            }
        )
    attributes = []
    for item in data.get("attributes") or []:
        if isinstance(item, dict) and item.get("key"):
            attributes.append(
                {
                    "key": str(item.get("key")),
                    "value": _display_value(item.get("value", "")),
                }
            )
    relations = []
    for item in data.get("relations") or []:
        if isinstance(item, dict) and item.get("type"):
            relations.append(
                {
                    "type": str(item.get("type")),
                    "target": str(item.get("targetId") or ""),
                }
            )
    body_text = data.get("bodyText") or plain_text or ""
    template = get_template(item_type) or {}
    return {
        "title": title,
        "templateName": template.get("name") or item_type or "Documento",
        "fields": field_items,
        "tables": tables,
        "categories": categories,
        "ingredients": ingredients,
        "steps": steps,
        "attributes": attributes,
        "relations": relations,
        "body": str(body_text).strip(),
        "bodyHtml": str(data.get("bodyHtml") or ""),
    }


def _as_text(dataset: dict) -> str:
    lines = [dataset["title"], ""]
    if dataset["fields"]:
        lines.append("DATOS")
        lines.extend(f"- {label}: {value}" for label, value in dataset["fields"])
        lines.append("")
    for table in dataset["tables"]:
        lines.append(table["label"].upper())
        header = " | ".join(column["label"] for column in table["columns"])
        lines.append(header)
        for row in table["rows"]:
            lines.append(" | ".join(row.get(column["key"], "") for column in table["columns"]))
        lines.append("")
    if dataset["categories"]:
        lines.extend([f"Categorías: {', '.join(dataset['categories'])}", ""])
    if dataset["ingredients"]:
        lines.append("INGREDIENTES")
        for item in dataset["ingredients"]:
            amount = f"{item['amount']} {item['unit']}".strip()
            note = f" ({item['note']})" if item["note"] else ""
            lines.append(f"- {item['name']} {amount}{note}".strip())
        lines.append("")
    if dataset["steps"]:
        lines.append("PASOS")
        for index, item in enumerate(dataset["steps"], start=1):
            duration = f" ({item['duration']} min)" if item["duration"] else ""
            lines.append(f"{index}. {item['body']}{duration}")
        lines.append("")
    if dataset["attributes"]:
        lines.append("ATRIBUTOS")
        lines.extend(f"- {item['key']}: {item['value']}" for item in dataset["attributes"])
        lines.append("")
    if dataset["relations"]:
        lines.append("RELACIONES")
        lines.extend(f"- {item['type']}: {item['target']}" for item in dataset["relations"])
        lines.append("")
    if dataset["body"]:
        lines.extend([dataset["body"], ""])
    return "\n".join(lines).strip() + "\n"


def _as_markdown(dataset: dict) -> str:
    lines = [f"# {dataset['title']}", ""]
    if dataset["fields"]:
        lines.extend(["## Datos", ""])
        lines.extend(f"- **{label}:** {value}" for label, value in dataset["fields"])
        lines.append("")
    for table in dataset["tables"]:
        lines.extend([f"## {table['label']}", ""])
        lines.append("| " + " | ".join(column["label"] for column in table["columns"]) + " |")
        lines.append("| " + " | ".join("---" for _ in table["columns"]) + " |")
        for row in table["rows"]:
            lines.append(
                "| "
                + " | ".join(
                    str(row.get(column["key"], "")).replace("|", "\\|")
                    for column in table["columns"]
                )
                + " |"
            )
        lines.append("")
    if dataset["categories"]:
        lines.extend([f"**Categorías:** {', '.join(dataset['categories'])}", ""])
    if dataset["ingredients"]:
        lines.extend(["## Ingredientes", ""])
        for item in dataset["ingredients"]:
            amount = f"{item['amount']} {item['unit']}".strip()
            note = f" ({item['note']})" if item["note"] else ""
            lines.append(f"- {item['name']} {amount}{note}".strip())
        lines.append("")
    if dataset["steps"]:
        lines.extend(["## Pasos", ""])
        for index, item in enumerate(dataset["steps"], start=1):
            duration = f" ({item['duration']} min)" if item["duration"] else ""
            lines.append(f"{index}. {item['body']}{duration}")
        lines.append("")
    if dataset["attributes"]:
        lines.extend(["## Atributos", ""])
        lines.extend(f"- **{item['key']}:** {item['value']}" for item in dataset["attributes"])
        lines.append("")
    if dataset["relations"]:
        lines.extend(["## Relaciones", ""])
        lines.extend(f"- **{item['type']}:** {item['target']}" for item in dataset["relations"])
        lines.append("")
    if dataset["body"]:
        lines.extend(["## Contenido", "", dataset["body"], ""])
    return "\n".join(lines).strip() + "\n"


def _as_html(dataset: dict) -> str:
    parts = [f"<h1>{_esc(dataset['title'])}</h1>"]
    if dataset["fields"]:
        parts.append("<h2>Datos</h2><dl>")
        for label, value in dataset["fields"]:
            parts.append(f"<dt>{_esc(label)}</dt><dd>{_esc(value)}</dd>")
        parts.append("</dl>")
    for table in dataset["tables"]:
        parts.append(f"<h2>{_esc(table['label'])}</h2><table><thead><tr>")
        parts.extend(f"<th>{_esc(column['label'])}</th>" for column in table["columns"])
        parts.append("</tr></thead><tbody>")
        for row in table["rows"]:
            parts.append("<tr>")
            parts.extend(
                f"<td>{_esc(row.get(column['key'], ''))}</td>" for column in table["columns"]
            )
            parts.append("</tr>")
        parts.append("</tbody></table>")
    if dataset["categories"]:
        parts.append(
            f"<p><strong>Categorías:</strong> {_esc(', '.join(dataset['categories']))}</p>"
        )
    if dataset["ingredients"]:
        parts.append("<h2>Ingredientes</h2><ul>")
        for item in dataset["ingredients"]:
            amount = f"{item['amount']} {item['unit']}".strip()
            note = f" ({item['note']})" if item["note"] else ""
            parts.append(f"<li>{_esc(item['name'])} {_esc(amount)}{_esc(note)}</li>")
        parts.append("</ul>")
    if dataset["steps"]:
        parts.append("<h2>Pasos</h2><ol>")
        for item in dataset["steps"]:
            duration = f" ({item['duration']} min)" if item["duration"] else ""
            parts.append(f"<li>{_esc(item['body'])}{_esc(duration)}</li>")
        parts.append("</ol>")
    if dataset["attributes"]:
        parts.append("<h2>Atributos</h2><ul>")
        parts.extend(
            f"<li><strong>{_esc(item['key'])}:</strong> {_esc(item['value'])}</li>"
            for item in dataset["attributes"]
        )
        parts.append("</ul>")
    if dataset["relations"]:
        parts.append("<h2>Relaciones</h2><ul>")
        parts.extend(
            f"<li><strong>{_esc(item['type'])}:</strong> {_esc(item['target'])}</li>"
            for item in dataset["relations"]
        )
        parts.append("</ul>")
    if dataset.get("bodyHtml"):
        parts.append("<h2>Contenido</h2>")
        parts.append(_embed_html_images(dataset["bodyHtml"], dataset.get("_documentId")))
    elif dataset["body"]:
        parts.append("<h2>Contenido</h2>")
        for paragraph in dataset["body"].splitlines():
            if paragraph.strip():
                parts.append(f"<p>{_esc(paragraph)}</p>")
    body_html = "\n  ".join(parts)
    return f"""<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{_esc(dataset["title"])}</title>
  <style>
    body {{
      font-family: Georgia, 'Times New Roman', serif;
      max-width: 820px;
      margin: 2rem auto;
      padding: 0 1rem;
      line-height: 1.6;
      color: #111;
    }}
    h1 {{ font-size: 2rem; margin-bottom: .5rem; }}
    h2 {{ margin-top: 1.5rem; font-size: 1.25rem; }}
    dt {{ font-weight: 700; margin-top: .5rem; }}
    dd {{ margin: 0 0 .25rem 0; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: .5rem; }}
    th, td {{
      border: 1px solid #999;
      padding: .4rem .5rem;
      text-align: left;
      vertical-align: top;
    }}
    p {{ margin: 0 0 .8rem; white-space: pre-wrap; }}
  </style>
</head>
<body>
  {body_html}
</body>
</html>
"""


def _as_pdf(dataset: dict) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.pdfgen import canvas as pdf_canvas
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    class NumberedCanvas(pdf_canvas.Canvas):
        """Agrega «Página X de Y» al pie de cada página (requiere conocer el total)."""

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self._saved_page_states = []

        def showPage(self):
            self._saved_page_states.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total_pages = len(self._saved_page_states)
            for state in self._saved_page_states:
                self.__dict__.update(state)
                self._draw_page_number(total_pages)
                super().showPage()
            super().save()

        def _draw_page_number(self, total_pages: int) -> None:
            self.saveState()
            self.setFont("Helvetica", 8)
            self.setFillColorRGB(0.35, 0.35, 0.35)
            self.drawCentredString(
                A4[0] / 2, 1.1 * cm, f"Página {self._pageNumber} de {total_pages}"
            )
            self.restoreState()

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
        "DocTitle", parent=styles["Title"], fontSize=18, leading=22, spaceAfter=12
    )
    heading_style = ParagraphStyle(
        "DocHeading",
        parent=styles["Heading2"],
        fontSize=12,
        leading=16,
        spaceBefore=8,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "DocBody", parent=styles["Normal"], fontSize=10.5, leading=14, spaceAfter=6
    )

    def para(text: object, style=body_style):
        return Paragraph(_esc(text).replace("\n", "<br/>"), style)

    story = [para(dataset["title"], title_style)]
    if dataset["fields"]:
        story.append(para("Datos", heading_style))
        for label, value in dataset["fields"]:
            story.append(para(f"{label}: {value}"))
    for table in dataset["tables"]:
        story.append(para(table["label"], heading_style))
        for row in table["rows"]:
            line = " · ".join(
                f"{column['label']}: {row.get(column['key'], '')}" for column in table["columns"]
            )
            story.append(para(line))
    if dataset["categories"]:
        story.append(para(f"Categorías: {', '.join(dataset['categories'])}"))
    if dataset["ingredients"]:
        story.append(para("Ingredientes", heading_style))
        for item in dataset["ingredients"]:
            amount = f"{item['amount']} {item['unit']}".strip()
            note = f" ({item['note']})" if item["note"] else ""
            story.append(para(f"• {item['name']} {amount}{note}".strip()))
    if dataset["steps"]:
        story.append(para("Pasos", heading_style))
        for index, item in enumerate(dataset["steps"], start=1):
            duration = f" ({item['duration']} min)" if item["duration"] else ""
            story.append(para(f"{index}. {item['body']}{duration}"))
    if dataset["attributes"]:
        story.append(para("Atributos", heading_style))
        for item in dataset["attributes"]:
            story.append(para(f"• {item['key']}: {item['value']}"))
    if dataset["relations"]:
        story.append(para("Relaciones", heading_style))
        for item in dataset["relations"]:
            story.append(para(f"• {item['type']}: {item['target']}"))
    blocks = _parse_body_blocks(dataset.get("bodyHtml") or "")
    if blocks:
        from reportlab.platypus import Image as RLImage

        pdf_image_cache: dict[str, tuple[bytes, str] | None] = {}
        pdf_image_counter = {"count": 0}
        story.append(para("Contenido", heading_style))
        for block in blocks:
            if block.tag == "img":
                loaded = _load_image(
                    block.src, dataset.get("_documentId"), pdf_image_cache, pdf_image_counter
                )
                converted = _image_for_export(*loaded) if loaded else None
                dimensions = _image_dimensions(converted[0]) if converted else None
                if not converted or not dimensions:
                    story.append(para(_unavailable_image_text(block.alt)))
                    continue
                max_width = A4[0] - 4 * cm
                requested = block.width * 0.75 if block.width else max_width
                target_width = max(24.0, min(max_width, requested))
                natural_ratio = dimensions[1] / dimensions[0] if dimensions[0] else 1
                max_height = A4[1] - 6 * cm
                if target_width * natural_ratio > max_height:
                    target_width = max_height / natural_ratio
                story.append(
                    RLImage(
                        io.BytesIO(converted[0]),
                        width=target_width,
                        height=target_width * natural_ratio,
                    )
                )
                continue
            if block.tag == "hr" or not block.runs:
                continue
            base_size = (
                18
                if block.tag == "h1"
                else 14
                if block.tag == "h2"
                else 12.5
                if block.tag == "h3"
                else 10.5
            )
            explicit_sizes = [run.font_pt for run in block.runs if run.font_pt]
            max_size = max([base_size, *explicit_sizes])
            block_style = ParagraphStyle(
                f"DocHtml-{block.tag}-{int(max_size * 10)}",
                parent=styles["Normal"],
                fontSize=base_size,
                leading=max(14, round(max_size * 1.35, 1)),
                spaceAfter=6,
            )
            inline_parts = []
            for run in block.runs:
                text = _esc(run.text).replace("\n", "<br/>")
                if not text:
                    continue
                if run.code:
                    text = f'<font name="Courier">{text}</font>'
                if run.font_pt:
                    text = f'<font size="{run.font_pt:.1f}">{text}</font>'
                if run.bold:
                    text = f"<b>{text}</b>"
                if run.italic:
                    text = f"<i>{text}</i>"
                inline_parts.append(text)
            if inline_parts:
                story.append(Paragraph("".join(inline_parts), block_style))
    elif dataset["body"]:
        story.append(para("Contenido", heading_style))
        for paragraph in dataset["body"].split("\n\n"):
            if paragraph.strip():
                story.append(para(paragraph.strip()))
    if len(story) == 1:
        story.append(para("(Documento vacío)"))
    story.append(Spacer(1, 0.2 * cm))
    doc.build(story, canvasmaker=NumberedCanvas)
    return out.getvalue()


def _as_docx(dataset: dict) -> bytes:
    from docx import Document as DocxDocument

    doc = DocxDocument()
    doc.add_heading(dataset["title"], level=1)
    if dataset["fields"]:
        doc.add_heading("Datos", level=2)
        for label, value in dataset["fields"]:
            paragraph = doc.add_paragraph()
            paragraph.add_run(f"{label}: ").bold = True
            paragraph.add_run(value)
    for table in dataset["tables"]:
        doc.add_heading(table["label"], level=2)
        output_table = doc.add_table(rows=1, cols=len(table["columns"]))
        header_cells = output_table.rows[0].cells
        for index, column in enumerate(table["columns"]):
            header_cells[index].text = column["label"]
        for row in table["rows"]:
            cells = output_table.add_row().cells
            for index, column in enumerate(table["columns"]):
                cells[index].text = row.get(column["key"], "")
    if dataset["categories"]:
        doc.add_paragraph(f"Categorías: {', '.join(dataset['categories'])}")
    if dataset["ingredients"]:
        doc.add_heading("Ingredientes", level=2)
        for item in dataset["ingredients"]:
            amount = f"{item['amount']} {item['unit']}".strip()
            note = f" ({item['note']})" if item["note"] else ""
            doc.add_paragraph(f"{item['name']} {amount}{note}".strip(), style="List Bullet")
    if dataset["steps"]:
        doc.add_heading("Pasos", level=2)
        for index, item in enumerate(dataset["steps"], start=1):
            duration = f" ({item['duration']} min)" if item["duration"] else ""
            doc.add_paragraph(f"{index}. {item['body']}{duration}")
    if dataset["attributes"]:
        doc.add_heading("Atributos", level=2)
        for item in dataset["attributes"]:
            doc.add_paragraph(f"{item['key']}: {item['value']}", style="List Bullet")
    if dataset["relations"]:
        doc.add_heading("Relaciones", level=2)
        for item in dataset["relations"]:
            doc.add_paragraph(f"{item['type']}: {item['target']}", style="List Bullet")
    blocks = _parse_body_blocks(dataset.get("bodyHtml") or "")
    if blocks:
        from docx.shared import Inches, Pt

        docx_image_cache: dict[str, tuple[bytes, str] | None] = {}
        docx_image_counter = {"count": 0}
        doc.add_heading("Contenido", level=2)
        for block in blocks:
            if block.tag == "img":
                loaded = _load_image(
                    block.src, dataset.get("_documentId"), docx_image_cache, docx_image_counter
                )
                converted = _image_for_export(*loaded) if loaded else None
                dimensions = _image_dimensions(converted[0]) if converted else None
                if not converted or not dimensions:
                    doc.add_paragraph(_unavailable_image_text(block.alt))
                    continue
                width_px = block.width or dimensions[0] or 600
                width_inches = max(0.5, min(6.0, width_px / 96))
                try:
                    doc.add_picture(io.BytesIO(converted[0]), width=Inches(width_inches))
                except Exception:  # noqa: BLE001 - imagen corrupta: aviso sin romper export
                    doc.add_paragraph(_unavailable_image_text(block.alt))
                continue
            if block.tag == "hr" or not block.runs:
                continue
            if block.tag in {"h1", "h2", "h3"}:
                paragraph = doc.add_heading("", level=int(block.tag[1]))
            elif block.tag == "li":
                paragraph = doc.add_paragraph(style="List Bullet")
            else:
                paragraph = doc.add_paragraph()
            for run_info in block.runs:
                for index, piece in enumerate(run_info.text.split("\n")):
                    if index > 0:
                        paragraph.add_run().add_break()
                    if not piece:
                        continue
                    run = paragraph.add_run(piece)
                    run.bold = run_info.bold
                    run.italic = run_info.italic
                    if run_info.code or block.tag == "pre":
                        run.font.name = "Courier New"
                    if run_info.font_pt:
                        run.font.size = Pt(run_info.font_pt)
    elif dataset["body"]:
        doc.add_heading("Contenido", level=2)
        lines = dataset["body"].splitlines()
        if not any(line.strip() for line in lines):
            doc.add_paragraph("")
        else:
            buffer: list[str] = []
            for line in lines:
                if not line.strip():
                    if buffer:
                        doc.add_paragraph("\n".join(buffer))
                        buffer = []
                else:
                    buffer.append(line)
            if buffer:
                doc.add_paragraph("\n".join(buffer))

    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    def add_field(paragraph, field_name: str) -> None:
        run = paragraph.add_run()
        begin = OxmlElement("w:fldChar")
        begin.set(qn("w:fldCharType"), "begin")
        instruction = OxmlElement("w:instrText")
        instruction.set(qn("xml:space"), "preserve")
        instruction.text = f" {field_name} "
        end = OxmlElement("w:fldChar")
        end.set(qn("w:fldCharType"), "end")
        run._r.append(begin)
        run._r.append(instruction)
        run._r.append(end)

    footer = doc.sections[0].footer
    footer.is_linked_to_previous = False
    footer_paragraph = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    footer_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer_paragraph.add_run("Página ")
    add_field(footer_paragraph, "PAGE")
    footer_paragraph.add_run(" de ")
    add_field(footer_paragraph, "NUMPAGES")

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


CSV_FORMULA_STARTERS = ("=", "+", "-", "@", "\t", "\r")


def _csv_cell(value):
    if isinstance(value, str):
        stripped = value.lstrip(" \t\r\n")
        if value[:1] in CSV_FORMULA_STARTERS or stripped[:1] in {"=", "+", "-", "@"}:
            return "'" + value
    return value


def _as_csv(dataset: dict) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    if dataset["tables"]:
        for table in dataset["tables"]:
            if buffer.tell() > 0:
                buffer.write("\n")
            writer.writerow([_csv_cell(table["label"])])
            writer.writerow([_csv_cell(column["label"]) for column in table["columns"]])
            for row in table["rows"]:
                writer.writerow(
                    [_csv_cell(row.get(column["key"], "")) for column in table["columns"]]
                )
        return buffer.getvalue()
    writer.writerow(["Campo", "Valor"])
    writer.writerow(["Í" if False else "Título", _csv_cell(dataset["title"])])
    for label, value in dataset["fields"]:
        writer.writerow([_csv_cell(label), _csv_cell(value)])
    if dataset["categories"]:
        writer.writerow(["Categorías", _csv_cell(", ".join(dataset["categories"]))])
    for index, item in enumerate(dataset["ingredients"], start=1):
        amount = f"{item['amount']} {item['unit']}".strip()
        writer.writerow([f"Ingrediente {index}", _csv_cell(f"{item['name']} {amount}".strip())])
    for index, item in enumerate(dataset["steps"], start=1):
        writer.writerow([f"Paso {index}", _csv_cell(item["body"])])
    for item in dataset["attributes"]:
        writer.writerow([_csv_cell(item["key"]), _csv_cell(item["value"])])
    return buffer.getvalue()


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
        dataset = _build_dataset(title, document.item_type, data, plain_text)
        dataset["_documentId"] = str(document.id)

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
                _as_markdown(dataset), content_type="text/markdown; charset=utf-8"
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "md")}"'
            return response

        if fmt == "html":
            response = HttpResponse(_as_html(dataset), content_type="text/html; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "html")}"'
            response["Content-Security-Policy"] = (
                "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"
            )
            response["X-Content-Type-Options"] = "nosniff"
            return response

        if fmt in {"txt", "text"}:
            response = HttpResponse(_as_text(dataset), content_type="text/plain; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "txt")}"'
            return response

        if fmt == "pdf":
            response = HttpResponse(_as_pdf(dataset), content_type="application/pdf")
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "pdf")}"'
            return response

        if fmt == "docx":
            response = HttpResponse(
                _as_docx(dataset),
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "docx")}"'
            return response

        if fmt == "csv":
            response = HttpResponse(_as_csv(dataset), content_type="text/csv; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="{_filename(title, "csv")}"'
            return response

        return HttpResponse(
            json.dumps(
                {"error": "Formato no soportado. Usa md, html, txt, json, pdf, docx o csv."}
            ),
            status=400,
            content_type="application/json; charset=utf-8",
        )
