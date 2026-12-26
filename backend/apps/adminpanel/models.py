from django.db import models


class SystemConfig(models.Model):
    """Configuración simple del sistema (singleton lógico id=1)."""

    trash_retention_days = models.PositiveIntegerField(default=30)
    feature_flags = models.JSONField(default=dict, blank=True)
    anonymous_stats_enabled = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "configuración del sistema"

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
