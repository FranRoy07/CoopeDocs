import base64
import binascii
import difflib
import re
import unicodedata

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError

PASSWORD_SIMILARITY_MESSAGE = (
    "La contraseña no puede contener ni parecerse demasiado a tu nombre o correo electrónico."
)
AVATAR_INVALID_MESSAGE = (
    "La foto de perfil debe ser una imagen local válida (JPG, PNG o WebP)."
)
AVATAR_TOO_LARGE_MESSAGE = "La foto de perfil es demasiado grande (máximo 1,5 MB)."
AVATAR_MAX_BYTES = int(1.5 * 1024 * 1024)
AVATAR_DATA_URL_PATTERN = re.compile(
    r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$"
)


def _normalize(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value or "")
    return decomposed.encode("ascii", "ignore").decode("ascii").lower()


def _compact_tokens(value: str) -> list[str]:
    normalized = _normalize(value)
    return [
        token
        for token in re.split(r"[^a-z0-9]+", normalized)
        if len(token) >= 3
    ]


def password_resembles_user(password: str, *, name: str = "", email: str = "") -> bool:
    password_normalized = _normalize(password)
    password_compact = re.sub(r"[^a-z0-9]+", "", password_normalized)
    if len(password_compact) < 3:
        return False

    attributes: list[str] = []
    attributes.extend(_compact_tokens(name))
    name_compact = re.sub(r"[^a-z0-9]+", "", _normalize(name))
    if len(name_compact) >= 4:
        attributes.append(name_compact)
    email_local = (email or "").split("@", 1)[0]
    attributes.extend(_compact_tokens(email_local))
    email_local_compact = re.sub(r"[^a-z0-9]+", "", _normalize(email_local))
    if len(email_local_compact) >= 4:
        attributes.append(email_local_compact)

    seen: set[str] = set()
    for attribute in attributes:
        attribute = re.sub(r"[^a-z0-9]+", "", attribute)
        if len(attribute) < 3 or attribute in seen:
            continue
        seen.add(attribute)
        if len(attribute) >= 4:
            if attribute in password_compact:
                return True
            if difflib.SequenceMatcher(None, password_compact, attribute).ratio() >= 0.65:
                return True
        else:
            if password_compact.startswith(attribute) or password_compact.endswith(attribute):
                return True
            if difflib.SequenceMatcher(None, password_compact, attribute).ratio() >= 0.75:
                return True
    return False


def validate_account_password(password: str, *, name: str = "", email: str = "", user=None):
    candidate = user or type("Candidate", (), {"email": email, "name": name})()
    validate_password(password, user=candidate)
    if password_resembles_user(password, name=name, email=email):
        raise DjangoValidationError(PASSWORD_SIMILARITY_MESSAGE, code="password_too_similar")
    return password


def validate_avatar_data_url(value: str) -> str:
    value = (value or "").strip()
    if not value:
        return ""
    match = AVATAR_DATA_URL_PATTERN.match(value)
    if not match:
        raise ValueError(AVATAR_INVALID_MESSAGE)
    mime = match.group(1)
    payload = re.sub(r"\s+", "", match.group(2))
    try:
        raw = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError(AVATAR_INVALID_MESSAGE) from exc
    if not raw:
        raise ValueError(AVATAR_INVALID_MESSAGE)
    if len(raw) > AVATAR_MAX_BYTES:
        raise ValueError(AVATAR_TOO_LARGE_MESSAGE)
    signatures = {
        "png": raw.startswith(b"\x89PNG\r\n\x1a\n"),
        "jpeg": raw.startswith(b"\xff\xd8\xff"),
        "webp": len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP",
    }
    if not signatures.get(mime, False):
        raise ValueError(AVATAR_INVALID_MESSAGE)
    return f"data:image/{mime};base64,{payload}"
