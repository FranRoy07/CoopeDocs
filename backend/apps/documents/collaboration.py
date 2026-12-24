import os
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

ISSUER = "coope-docs-api"
AUDIENCE = "coope-docs-collab"


def normalize_pem(value: str) -> str:
    return value.replace("\\n", "\n").strip()


def get_ttl_seconds() -> int:
    try:
        ttl = int(os.getenv("COLLAB_TOKEN_TTL_SECONDS", "120"))
    except ValueError:
        ttl = 120
    return min(300, max(60, ttl))


def generate_development_keypair() -> tuple[str, str]:
    private_key = Ed25519PrivateKey.generate()
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode("ascii")
    )
    return private_pem, public_pem


def sign_collaboration_token(
    *,
    user_id: uuid.UUID,
    document_id: uuid.UUID,
    role: str,
    read_only: bool,
    epoch: int,
    schema_version: int,
) -> tuple[str, datetime, str]:
    private_key_value = os.getenv("COLLAB_JWT_PRIVATE_KEY", "").strip()
    if not private_key_value:
        raise RuntimeError("COLLAB_JWT_PRIVATE_KEY no está configurada.")
    private_key = normalize_pem(private_key_value)
    now = datetime.now(UTC)
    ttl = get_ttl_seconds()
    jti = str(uuid.uuid4())
    payload = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": str(user_id),
        "documentId": str(document_id),
        "role": role,
        "readOnly": read_only,
        "epoch": epoch,
        "schemaVersion": schema_version,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl)).timestamp()),
        "jti": jti,
    }
    token = jwt.encode(payload, private_key, algorithm="EdDSA", headers={"kid": "stage4-1"})
    return token, now + timedelta(seconds=ttl), jti
