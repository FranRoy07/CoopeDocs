from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from apps.activity.models import ACTIVITY_TARGET_TYPES, ACTIVITY_VERBS, ActivityEvent

METADATA_KEYS = frozenset({"role", "themeKey", "layoutKey", "documentId", "collectionId", "reason"})


def sanitize_activity_metadata(metadata: dict | None) -> dict:
    """Conserva solo etiquetas cortas; nunca texto libre, correos ni secretos."""
    if not isinstance(metadata, dict):
        return {}
    cleaned: dict[str, str] = {}
    for key, value in metadata.items():
        if key not in METADATA_KEYS or value is None:
            continue
        text = str(value).strip()[:64]
        if text:
            cleaned[key] = text
    return cleaned


def record_activity(
    *,
    workspace,
    actor,
    verb: str,
    target_type: str,
    target_id: str | None = None,
    success: bool = True,
    **metadata,
) -> ActivityEvent | None:
    """Registra un evento de actividad sin contenido sensible.

    Solo se aceptan verbos y tipos de objetivo del registro cerrado; si llega
    un valor desconocido se ignora en lugar de fallar la operación principal.
    """
    if verb not in ACTIVITY_VERBS or target_type not in ACTIVITY_TARGET_TYPES:
        return None
    if not hasattr(workspace, "id"):
        return None
    cutoff = timezone.now() - timedelta(days=settings.ACTIVITY_RETENTION_DAYS)
    ActivityEvent.objects.filter(workspace=workspace, created_at__lt=cutoff).delete()
    return ActivityEvent.objects.create(
        workspace=workspace,
        actor=actor if actor is not None and getattr(actor, "is_authenticated", False) else None,
        verb=verb,
        target_type=target_type,
        target_id=str(target_id or "")[:64],
        success=bool(success),
        metadata=sanitize_activity_metadata(metadata),
    )
