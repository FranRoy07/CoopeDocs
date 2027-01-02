import re
import uuid
from html import escape as html_escape
from html.parser import HTMLParser
from typing import Any

from apps.documents.templates import ATTRIBUTE_TYPES

MAX_TITLE_LENGTH = 240
MAX_PLAIN_TEXT_LENGTH = 50000
MAX_BODY_HTML_LENGTH = 200000
MAX_CATEGORIES = 50
MAX_CATEGORY_LENGTH = 80
MAX_INGREDIENTS = 500
MAX_STEPS = 500
MAX_ATTRIBUTES = 100
MAX_RELATIONS = 100
MAX_ATTRIBUTE_KEY_LENGTH = 80
MAX_ATTRIBUTE_TEXT_LENGTH = 500
MAX_RELATION_TYPE_LENGTH = 64
MAX_ID_LENGTH = 64
MAX_FIELD_KEY_LENGTH = 64
MAX_FIELD_TEXT_LENGTH = 2000
FIELD_KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")


def clean_text(value: Any, max_length: int) -> str:
    if not isinstance(value, str):
        return ""
    return value[:max_length]


def clean_integer(value: Any, minimum: int = 0, maximum: int = 100000) -> int | None:
    if isinstance(value, bool):
        return None
    if not isinstance(value, int):
        return None
    if value < minimum or value > maximum:
        return None
    return value


def clean_uuid(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError):
        return None


def clean_attribute(item: Any) -> dict[str, Any] | None:
    if not isinstance(item, dict):
        return None
    kind = item.get("type")
    if kind not in ATTRIBUTE_TYPES:
        return None
    key = clean_text(item.get("key"), MAX_ATTRIBUTE_KEY_LENGTH).strip()
    if not key:
        return None
    raw_value = item.get("value")
    if kind == "text":
        value: Any = clean_text(raw_value, MAX_ATTRIBUTE_TEXT_LENGTH)
    elif kind == "number":
        if isinstance(raw_value, bool):
            return None
        if isinstance(raw_value, int):
            value = raw_value
        elif isinstance(raw_value, float) and raw_value == raw_value and abs(raw_value) < 1e15:
            value = raw_value
        else:
            return None
    elif kind == "boolean":
        if not isinstance(raw_value, bool):
            return None
        value = raw_value
    else:
        if not isinstance(raw_value, str) or len(raw_value) != 10:
            return None
        try:
            from datetime import date

            date.fromisoformat(raw_value)
        except ValueError:
            return None
        value = raw_value
    return {
        "id": clean_text(item.get("id"), MAX_ID_LENGTH),
        "key": key,
        "type": kind,
        "value": value,
    }


def clean_relation(item: Any) -> dict[str, Any] | None:
    if not isinstance(item, dict):
        return None
    target_id = clean_uuid(item.get("targetId"))
    if target_id is None:
        return None
    relation_type = clean_text(item.get("type"), MAX_RELATION_TYPE_LENGTH).strip()
    if not relation_type:
        return None
    return {
        "id": clean_text(item.get("id"), MAX_ID_LENGTH),
        "type": relation_type,
        "targetId": target_id,
    }


def _clean_field_value(value: Any, depth: int = 0) -> Any:
    if depth > 3:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if isinstance(value, float) and (value != value or abs(value) >= 1e15):
            return None
        return value
    if isinstance(value, str):
        return clean_text(value, MAX_FIELD_TEXT_LENGTH)
    if isinstance(value, list):
        cleaned_list = []
        for item in value[:200]:
            cleaned = _clean_field_value(item, depth + 1)
            if cleaned is not None:
                cleaned_list.append(cleaned)
        return cleaned_list
    if isinstance(value, dict):
        cleaned_dict: dict[str, Any] = {}
        for key, item in list(value.items())[:50]:
            if not isinstance(key, str) or not FIELD_KEY_PATTERN.match(key):
                continue
            cleaned = _clean_field_value(item, depth + 1)
            if cleaned is not None:
                cleaned_dict[key] = cleaned
        return cleaned_dict
    return None


def _clean_fields(fields: dict[str, Any]) -> dict[str, Any]:
    clean_fields: dict[str, Any] = {
        "servings": clean_integer(fields.get("servings"), 1, 100000),
        "prepMinutes": clean_integer(fields.get("prepMinutes"), 0, 100000),
        "cookMinutes": clean_integer(fields.get("cookMinutes"), 0, 100000),
        "cover": clean_text(fields.get("cover"), 512),
    }
    known = {"servings", "prepMinutes", "cookMinutes", "cover"}
    for key, value in fields.items():
        if key in known or not isinstance(key, str) or not FIELD_KEY_PATTERN.match(key):
            continue
        cleaned = _clean_field_value(value)
        if cleaned is not None:
            clean_fields[key] = cleaned
    return clean_fields


BODY_HTML_ALLOWED_TAGS = {
    "p",
    "br",
    "hr",
    "h1",
    "h2",
    "h3",
    "ul",
    "ol",
    "li",
    "strong",
    "b",
    "em",
    "i",
    "s",
    "u",
    "code",
    "pre",
    "blockquote",
    "a",
    "span",
    "img",
}
BODY_HTML_VOID_TAGS = {"br", "hr", "img"}
BODY_FONT_SIZE_PATTERN = re.compile(r"^\s*font-size\s*:\s*(\d{1,3}(?:\.\d+)?)px\s*;?\s*$", re.I)
SAFE_IMAGE_SRC_PATTERN = re.compile(
    r"^(https?://|data:image/(png|jpeg|jpg|webp|gif);|/api/v1/assets/[0-9a-f-]{36}/content/$)",
    re.I,
)


class _BodyHTMLSanitizer(HTMLParser):
    """Sanitiza el bodyHtml que genera el servidor de colaboración (solo texto y font-size)."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.stack: list[str] = []
        self.ignore_data = 0

    def handle_starttag(self, tag: str, attrs) -> None:
        tag = tag.lower()
        if tag in {"script", "style"}:
            self.ignore_data += 1
            return
        if tag not in BODY_HTML_ALLOWED_TAGS:
            return
        if tag == "span":
            style = next((value or "" for key, value in attrs if key.lower() == "style"), "")
            match = BODY_FONT_SIZE_PATTERN.match(style)
            if not match:
                return
            size = float(match.group(1))
            if size < 6 or size > 200:
                return
            self.parts.append(f'<span style="font-size: {match.group(1)}px">')
            self.stack.append("span")
            return
        if tag == "a":
            href = next((value or "" for key, value in attrs if key.lower() == "href"), "")
            if href.startswith(("http://", "https://", "mailto:")):
                self.parts.append(f'<a href="{html_escape(href, quote=True)}">')
                self.stack.append("a")
            return
        if tag == "img":
            src = next((value or "" for key, value in attrs if key.lower() == "src"), "")
            alt = next((value or "" for key, value in attrs if key.lower() == "alt"), "")
            if SAFE_IMAGE_SRC_PATTERN.match(src):
                safe_src = html_escape(src, quote=True)
                safe_alt = html_escape(alt, quote=True)
                size = ""
                for dimension in ("width", "height"):
                    raw_value = next(
                        (value or "" for key, value in attrs if key.lower() == dimension), ""
                    )
                    if raw_value.isdigit() and 1 <= int(raw_value) <= 4000:
                        size += f' {dimension}="{int(raw_value)}"'
                self.parts.append(f'<img src="{safe_src}" alt="{safe_alt}"{size}>')
            return
        if tag == "h4":
            tag = "h3"
        if tag in BODY_HTML_VOID_TAGS:
            self.parts.append(f"<{tag}>")
            return
        self.parts.append(f"<{tag}>")
        self.stack.append(tag)

    def handle_startendtag(self, tag: str, attrs) -> None:
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in {"script", "style"}:
            self.ignore_data = max(0, self.ignore_data - 1)
            return
        if tag in BODY_HTML_VOID_TAGS:
            return
        if tag == "h4":
            tag = "h3"
        if tag in {"span", "a"}:
            if tag in self.stack:
                self.stack.remove(tag)
                self.parts.append(f"</{tag}>")
            return
        if tag in self.stack:
            self.stack.remove(tag)
            self.parts.append(f"</{tag}>")

    def handle_data(self, data: str) -> None:
        if self.ignore_data:
            return
        self.parts.append(html_escape(data, quote=False))


def sanitize_body_html(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return ""
    parser = _BodyHTMLSanitizer()
    try:
        parser.feed(raw[: MAX_BODY_HTML_LENGTH * 2])
        parser.close()
    except Exception:  # noqa: BLE001 - HTML malformado no debe romper la proyección
        return ""
    for tag in reversed(parser.stack):
        parser.parts.append(f"</{tag}>")
    return "".join(parser.parts)[:MAX_BODY_HTML_LENGTH]


def sanitize_projection(data: dict[str, Any] | None) -> dict[str, Any]:
    source = data if isinstance(data, dict) else {}
    fields = source.get("fields")
    fields = fields if isinstance(fields, dict) else {}
    categories = source.get("categories")
    categories = categories if isinstance(categories, list) else []
    ingredients = source.get("ingredients")
    ingredients = ingredients if isinstance(ingredients, list) else []
    steps = source.get("steps")
    steps = steps if isinstance(steps, list) else []
    attributes = source.get("attributes")
    attributes = attributes if isinstance(attributes, list) else []
    relations = source.get("relations")
    relations = relations if isinstance(relations, list) else []

    clean_categories = []
    for category in categories[:MAX_CATEGORIES]:
        if isinstance(category, str):
            clean_categories.append(clean_text(category, MAX_CATEGORY_LENGTH))

    clean_ingredients = []
    for item in ingredients[:MAX_INGREDIENTS]:
        if not isinstance(item, dict):
            continue
        amount = clean_integer(item.get("amount"), 0, 100000)
        clean_ingredients.append(
            {
                "id": clean_text(item.get("id"), 64),
                "order": clean_text(item.get("order"), 64),
                "amount": amount,
                "unit": clean_text(item.get("unit"), 32),
                "name": clean_text(item.get("name"), 240),
                "note": clean_text(item.get("note"), 500),
            }
        )

    clean_steps = []
    for item in steps[:MAX_STEPS]:
        if not isinstance(item, dict):
            continue
        clean_steps.append(
            {
                "id": clean_text(item.get("id"), 64),
                "order": clean_text(item.get("order"), 64),
                "duration": clean_integer(item.get("duration"), 0, 100000),
                "bodyText": clean_text(item.get("bodyText"), MAX_PLAIN_TEXT_LENGTH),
            }
        )

    clean_attributes = []
    for item in attributes[:MAX_ATTRIBUTES]:
        cleaned = clean_attribute(item)
        if cleaned is not None:
            clean_attributes.append(cleaned)

    clean_relations = []
    seen_relations: set[tuple[str, str]] = set()
    for item in relations[:MAX_RELATIONS]:
        cleaned = clean_relation(item)
        if cleaned is None:
            continue
        key = (cleaned["type"], cleaned["targetId"])
        if key in seen_relations:
            continue
        seen_relations.add(key)
        clean_relations.append(cleaned)

    return {
        "schemaVersion": clean_integer(source.get("schemaVersion"), 1, 100) or 1,
        "template": clean_text(source.get("template"), 64),
        "title": clean_text(source.get("title"), MAX_TITLE_LENGTH),
        "descriptionText": clean_text(
            source.get("descriptionText"),
            MAX_PLAIN_TEXT_LENGTH,
        ),
        "fields": _clean_fields(fields),
        "categories": clean_categories,
        "ingredients": clean_ingredients,
        "steps": clean_steps,
        "attributes": clean_attributes,
        "relations": clean_relations,
        "bodyText": clean_text(source.get("bodyText"), MAX_PLAIN_TEXT_LENGTH),
        "bodyHtml": sanitize_body_html(source.get("bodyHtml")),
    }
