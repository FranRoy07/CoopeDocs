from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.activity.models import ActivityEvent
from apps.documents.organization import purge_expired_trash


class Command(BaseCommand):
    help = "Elimina documentos vencidos de la papelera y actividad anterior a la retención."

    def handle(self, *args, **options):
        purged_documents = purge_expired_trash()
        cutoff = timezone.now() - timedelta(days=settings.ACTIVITY_RETENTION_DAYS)
        old_events = ActivityEvent.objects.filter(created_at__lt=cutoff)
        purged_events = old_events.count()
        old_events.delete()
        self.stdout.write(
            self.style.SUCCESS(
                f"Papelera purgada: {purged_documents} documento(s); "
                f"actividad eliminada: {purged_events} evento(s)."
            )
        )
