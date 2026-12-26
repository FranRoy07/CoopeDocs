from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver


@receiver(post_save, sender="documents.Document")
def ensure_document_projection(sender, instance, created, **kwargs):
    """Mantiene la proyección/indexación de búsqueda en sync básico.

    - Al crear: garantiza una proyección para que el documento sea buscable por título.
    - Al editar: si la proyección existe sin texto, siembra el título.
    No sobreescribe contenido real de colaboración.
    """
    from apps.documents.models import DocumentProjection

    projection, was_created = DocumentProjection.objects.get_or_create(
        document=instance,
        defaults={
            "plain_text": instance.title or "",
            "data": {"title": instance.title or ""},
        },
    )
    if not was_created:
        update_fields = []
        # Si el título cambió y el plain_text está vacío o era solo el título anterior,
        # refrescamos una semilla mínima para mantener buscabilidad.
        if not (projection.plain_text or "").strip():
            projection.plain_text = instance.title or ""
            update_fields.append("plain_text")
        # Mantener título en data como metadato mínimo.
        data = projection.data if isinstance(projection.data, dict) else {}
        if data.get("title") != (instance.title or ""):
            data = {**data, "title": instance.title or ""}
            projection.data = data
            update_fields.append("data")
        if update_fields:
            projection.save(update_fields=update_fields + ["updated_at"])


@receiver(post_delete, sender="documents.Document")
def cleanup_document_projection(sender, instance, **kwargs):
    """Limpieza defensiva: la FK cascade ya elimina la proyección."""
    from apps.documents.models import DocumentProjection

    DocumentProjection.objects.filter(document_id=instance.id).delete()
