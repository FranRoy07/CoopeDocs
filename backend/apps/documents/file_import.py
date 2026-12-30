import html
import io
import re
import zipfile
from html.parser import HTMLParser
from pathlib import Path

from config.throttling import ImportRateThrottle, UploadRateThrottle
from django.conf import settings
from django.utils.html import strip_tags
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024
ALLOWED_EXTENSIONS = {".md", ".markdown", ".txt", ".html", ".htm", ".docx"}
ALLOWED_TAGS = {
    "p",
    "br",
    "h1",
    "h2",
    "h3",
    "h4",
    "ul",
    "ol",
    "li",
    "strong",
    "b",
    "em",
    "i",
    "blockquote",
    "code",
    "pre",
    "a",
}
VOID_TAGS = {"br"}


def _escape(text: str) -> str:
    return html.escape(text or "", quote=True)


def _plain_to_html(text: str) -> str:
    paragraphs = [
        line.strip() for line in (text or "").replace("\r\n", "\n").split("\n") if line.strip()
    ]
    if not paragraphs:
        return "<p></p>"
    return "".join(f"<p>{_escape(paragraph)}</p>" for paragraph in paragraphs)


def _markdown_inline(text: str) -> str:
    escaped = _escape(text)
    escaped = re.sub(r"`([^`]+)`", r"<code>\1</code>", escaped)
    escaped = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", escaped)
    escaped = re.sub(r"__([^_]+)__", r"<strong>\1</strong>", escaped)
    escaped = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", escaped)
    escaped = re.sub(r"(?<!_)_([^_\n]+)_(?!_)", r"<em>\1</em>", escaped)
    escaped = re.sub(
        r"\[([^\]]+)\]\((https?://[^)\s]+|mailto:[^)\s]+)\)",
        r'<a href="\2">\1</a>',
        escaped,
    )
    return escaped


def _markdown_to_html(text: str) -> str:
    lines = (text or "").replace("\r\n", "\n").splitlines()
    blocks: list[str] = []
    list_type: str | None = None
    list_items: list[str] = []

    def flush_list() -> None:
        nonlocal list_type, list_items
        if list_type and list_items:
            blocks.append(
                f"<{list_type}>"
                + "".join(f"<li>{item}</li>" for item in list_items)
                + f"</{list_type}>"
            )
        list_type = None
        list_items = []

    for raw_line in lines:
        line = raw_line.rstrip()
        if not line.strip():
            flush_list()
            continue
        heading = re.match(r"^(#{1,3})\s+(.*)$", line)
        if heading:
            flush_list()
            level = len(heading.group(1))
            blocks.append(f"<h{level}>{_markdown_inline(heading.group(2))}</h{level}>")
            continue
        bullet = re.match(r"^\s*[-*+]\s+(.*)$", line)
        ordered = re.match(r"^\s*\d+[.)]\s+(.*)$", line)
        if bullet or ordered:
            next_type = "ul" if bullet else "ol"
            if list_type != next_type:
                flush_list()
                list_type = next_type
            list_items.append(_markdown_inline((bullet or ordered).group(1)))
            continue
        if line.startswith("> "):
            flush_list()
            blocks.append(f"<blockquote><p>{_markdown_inline(line[2:])}</p></blockquote>")
            continue
        flush_list()
        blocks.append(f"<p>{_markdown_inline(line.strip())}</p>")
    flush_list()
    return "".join(blocks) or "<p></p>"


def _html_to_plain(html_text: str) -> str:
    text = strip_tags(html_text or "")
    return html.unescape(text).strip()


class _SanitizingHTMLParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.stack: list[str] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        tag = tag.lower()
        if tag not in ALLOWED_TAGS:
            return
        if tag == "a":
            href = ""
            for key, value in attrs:
                if key.lower() == "href":
                    href = value or ""
            if href.startswith(("http://", "https://", "mailto:")):
                self.parts.append(f'<a href="{_escape(href)}">')
                self.stack.append(tag)
            return
        if tag in VOID_TAGS:
            self.parts.append(f"<{tag}>")
            return
        # Normalize headings h4 -> h3 because editor supports h1-h3.
        if tag == "h4":
            tag = "h3"
        self.parts.append(f"<{tag}>")
        self.stack.append(tag)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag == "h4":
            tag = "h3"
        if tag not in ALLOWED_TAGS or tag in VOID_TAGS:
            return
        if tag == "a":
            if "a" in self.stack:
                self.stack.remove("a")
                self.parts.append("</a>")
            return
        if tag in self.stack:
            self.stack.remove(tag)
            self.parts.append(f"</{tag}>")

    def handle_data(self, data: str) -> None:
        self.parts.append(_escape(data))


def _sanitize_html(raw_html: str) -> str:
    parser = _SanitizingHTMLParser()
    parser.feed(raw_html or "")
    # Close any unclosed allowed tags.
    for tag in reversed(parser.stack):
        if tag != "a":
            parser.parts.append(f"</{tag}>")
        else:
            parser.parts.append("</a>")
    sanitized = "".join(parser.parts).strip()
    return sanitized or "<p></p>"


def _validate_docx_archive(raw: bytes) -> None:
    max_entries = getattr(settings, "DOCX_MAX_ENTRIES", 1500)
    max_bytes = getattr(settings, "DOCX_MAX_UNCOMPRESSED_BYTES", 25 * 1024 * 1024)
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            infos = archive.infolist()
            if len(infos) > max_entries:
                raise ValidationError({"file": ["El DOCX tiene demasiadas entradas internas."]})
            total_uncompressed = sum(max(0, int(info.file_size)) for info in infos)
            if total_uncompressed > max_bytes:
                raise ValidationError(
                    {"file": ["El DOCX descomprimido supera el límite permitido."]}
                )
            if not any(info.filename == "word/document.xml" for info in infos):
                raise ValidationError({"file": ["El DOCX no contiene un documento válido."]})
    except zipfile.BadZipFile as exc:
        raise ValidationError({"file": ["El archivo DOCX no es válido."]}) from exc


def _docx_to_html(raw: bytes) -> tuple[str, str]:
    from docx import Document as DocxDocument

    _validate_docx_archive(raw)
    try:
        document = DocxDocument(io.BytesIO(raw))
    except Exception as exc:
        raise ValidationError({"file": ["No se pudo leer el archivo DOCX."]}) from exc
    parts: list[str] = []
    plain_parts: list[str] = []
    for paragraph in document.paragraphs:
        text = (paragraph.text or "").strip()
        if not text:
            continue
        style_name = (paragraph.style.name if paragraph.style else "") or ""
        lower_style = style_name.lower()
        plain_parts.append(text)
        escaped = _escape(text)
        if lower_style.startswith("heading 1") or lower_style == "title":
            parts.append(f"<h1>{escaped}</h1>")
        elif lower_style.startswith("heading 2"):
            parts.append(f"<h2>{escaped}</h2>")
        elif lower_style.startswith("heading"):
            parts.append(f"<h3>{escaped}</h3>")
        elif "list bullet" in lower_style:
            parts.append(f"<ul><li>{escaped}</li></ul>")
        elif "list number" in lower_style:
            parts.append(f"<ol><li>{escaped}</li></ol>")
        else:
            parts.append(f"<p>{escaped}</p>")
    for table in document.tables:
        for row in table.rows:
            cells = [(cell.text or "").strip() for cell in row.cells]
            line = " | ".join(cell for cell in cells if cell)
            if line:
                plain_parts.append(line)
                parts.append(f"<p>{_escape(line)}</p>")
    return "".join(parts) or "<p></p>", "\n".join(plain_parts).strip()


class DocumentFileParseView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ImportRateThrottle, UploadRateThrottle]

    def post(self, request):
        uploaded = request.FILES.get("file")
        if uploaded is None:
            raise ValidationError({"file": ["Debes adjuntar un archivo."]})
        if uploaded.size <= 0:
            raise ValidationError({"file": ["El archivo está vacío."]})
        if uploaded.size > MAX_IMPORT_FILE_BYTES:
            raise ValidationError({"file": ["El archivo supera el máximo de 2 MB."]})
        filename = Path(uploaded.name or "documento").name
        extension = Path(filename).suffix.lower()
        if extension not in ALLOWED_EXTENSIONS:
            raise ValidationError({"file": ["Formato no admitido. Usa MD, TXT, HTML o DOCX."]})
        raw = uploaded.read()
        title = Path(filename).stem.strip()[:200] or "Documento importado"
        if extension == ".docx":
            html_content, plain_text = _docx_to_html(raw)
        else:
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                text = raw.decode("latin-1", errors="replace")
            if extension in {".md", ".markdown"}:
                html_content = _markdown_to_html(text)
            elif extension in {".html", ".htm"}:
                html_content = _sanitize_html(text)
            else:
                html_content = _plain_to_html(text)
            plain_text = _html_to_plain(html_content)
        return Response(
            {
                "title": title,
                "html": html_content,
                "plainText": plain_text[:200_000],
                "filename": filename,
            },
            status=status.HTTP_200_OK,
        )
