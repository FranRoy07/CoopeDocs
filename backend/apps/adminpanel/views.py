import csv
import io
from datetime import datetime

from config.collaboration import notify_collaboration
from django.conf import settings
from django.db import connection
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.activity.models import ActivityEvent
from apps.adminpanel.models import SystemConfig


def require_staff(user):
    if not user.is_authenticated or not user.is_staff:
        raise PermissionDenied("Solo un administrador puede acceder a esta sección.")


CSV_FORMULA_STARTERS = {"=", "+", "-", "@", "\t", "\r"}


def _csv_safe(value) -> str:
    """Neutraliza fórmulas al abrir el CSV en hojas de cálculo."""
    text = "" if value is None else str(value)
    stripped = text.lstrip(" \t\r\n")
    if text[:1] in CSV_FORMULA_STARTERS or stripped[:1] in {"=", "+", "-", "@"}:
        return "'" + text
    return text


class AdminUsersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_staff(request.user)
        q = (request.query_params.get("q") or "").strip()
        qs = User.objects.all().order_by("-date_joined", "id")
        if q:
            from django.db.models import Q

            qs = qs.filter(Q(email__icontains=q) | Q(name__icontains=q))
        return Response(
            {
                "results": [
                    {
                        "id": str(u.id),
                        "email": u.email,
                        "name": u.name,
                        "isActive": u.is_active,
                        "isStaff": u.is_staff,
                        "dateJoined": u.date_joined.isoformat(),
                    }
                    for u in qs[:200]
                ]
            }
        )


class AdminUserDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, user_id):
        require_staff(request.user)
        target = User.objects.filter(id=user_id).first()
        if not target:
            return Response(
                {"error": {"message": "Usuario no encontrado."}}, status=status.HTTP_404_NOT_FOUND
            )
        if "name" in request.data:
            target.name = str(request.data.get("name") or "")[:150]
        if "isActive" in request.data:
            target.is_active = bool(request.data.get("isActive"))
        if "isStaff" in request.data:
            # evitar que un admin se quite su propio acceso por accidente
            if str(target.id) == str(request.user.id) and not bool(request.data.get("isStaff")):
                return Response(
                    {"error": {"message": "No puedes quitarte tu propio acceso de administrador."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            target.is_staff = bool(request.data.get("isStaff"))
        deactivated = "isActive" in request.data and not target.is_active
        target.save()
        if deactivated:
            import uuid

            from django.db import transaction

            target_id = str(target.id)
            transaction.on_commit(
                lambda: notify_collaboration(
                    f"/internal/v1/users/{target_id}/access-changed",
                    {"eventId": str(uuid.uuid4()), "reason": "account_deactivated"},
                )
            )
        return Response(
            {
                "id": str(target.id),
                "email": target.email,
                "name": target.name,
                "isActive": target.is_active,
                "isStaff": target.is_staff,
                "dateJoined": target.date_joined.isoformat(),
            }
        )


class AdminLogsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_staff(request.user)
        qs = (
            ActivityEvent.objects.select_related("actor", "workspace")
            .all()
            .order_by("-created_at", "-id")
        )
        user = (request.query_params.get("user") or "").strip()
        verb = (request.query_params.get("verb") or "").strip()
        date_from = (request.query_params.get("date_from") or "").strip()
        date_to = (request.query_params.get("date_to") or "").strip()
        success = (request.query_params.get("success") or "").strip().lower()

        if user:
            from django.db.models import Q

            qs = qs.filter(
                Q(actor__email__icontains=user) | Q(actor__name__icontains=user) | Q(actor_id=user)
            )
        if verb:
            qs = qs.filter(verb__icontains=verb)
        if date_from:
            try:
                dt = datetime.fromisoformat(date_from)
                if timezone.is_naive(dt):
                    dt = timezone.make_aware(dt)
                qs = qs.filter(created_at__gte=dt)
            except ValueError:
                pass
        if date_to:
            try:
                dt = datetime.fromisoformat(date_to)
                if timezone.is_naive(dt):
                    dt = timezone.make_aware(dt)
                qs = qs.filter(created_at__lte=dt)
            except ValueError:
                pass
        if success in {"true", "false"}:
            qs = qs.filter(success=(success == "true"))
        qs = list(qs[:500])

        rows = [
            {
                "id": str(e.id),
                "createdAt": e.created_at.isoformat(),
                "user": e.actor.email if e.actor else None,
                "userName": e.actor.get_full_name() if e.actor else None,
                "verb": e.verb,
                "targetType": e.target_type,
                "targetId": e.target_id,
                "workspaceId": str(e.workspace_id),
                "success": bool(e.success),
            }
            for e in qs
        ]

        if (request.query_params.get("export") or "").lower() == "csv":
            buf = io.StringIO()
            writer = csv.DictWriter(
                buf,
                fieldnames=list(rows[0].keys())
                if rows
                else [
                    "id",
                    "createdAt",
                    "user",
                    "verb",
                    "targetType",
                    "targetId",
                    "workspaceId",
                    "success",
                ],
            )
            writer.writeheader()
            for row in rows:
                writer.writerow({key: _csv_safe(value) for key, value in row.items()})
            resp = HttpResponse(buf.getvalue(), content_type="text/csv; charset=utf-8")
            resp["Content-Disposition"] = 'attachment; filename="activity-logs.csv"'
            return resp

        return Response({"results": rows})


class AdminConfigView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_staff(request.user)
        cfg = SystemConfig.get_solo()
        return Response(
            {
                "trashRetentionDays": cfg.trash_retention_days,
                "featureFlags": cfg.feature_flags or {},
                "anonymousStatsEnabled": cfg.anonymous_stats_enabled,
            }
        )

    def patch(self, request):
        require_staff(request.user)
        cfg = SystemConfig.get_solo()
        if "trashRetentionDays" in request.data:
            try:
                days = int(request.data.get("trashRetentionDays"))
            except (TypeError, ValueError):
                return Response(
                    {"error": {"message": "trashRetentionDays inválido."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if days < 1 or days > 3650:
                return Response(
                    {"error": {"message": "trashRetentionDays debe estar entre 1 y 3650."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cfg.trash_retention_days = days
            # aplicar también al setting en runtime (best effort)
            settings.TRASH_RETENTION_DAYS = days
        if "featureFlags" in request.data:
            flags = request.data.get("featureFlags")
            if not isinstance(flags, dict):
                return Response(
                    {"error": {"message": "featureFlags debe ser un objeto."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cfg.feature_flags = flags
        if "anonymousStatsEnabled" in request.data:
            cfg.anonymous_stats_enabled = bool(request.data.get("anonymousStatsEnabled"))
        cfg.save()
        return self.get(request)


class AdminHealthView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_staff(request.user)
        db_ok = False
        db_error = None
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            db_ok = True
        except Exception:
            db_error = "No se pudo comprobar la base de datos."

        storage_configured = bool(
            getattr(settings, "AWS_STORAGE_BUCKET_NAME", None)
            or getattr(settings, "NEON_S3_BUCKET", None)
            or getattr(settings, "OBJECT_STORAGE_BUCKET", None)
        )
        redis_configured = bool(
            getattr(settings, "REDIS_URL", None)
            or getattr(settings, "CACHES", {}).get("default", {}).get("LOCATION")
        )

        return Response(
            {
                "database": {"ok": db_ok, "error": db_error},
                "storage": {"configured": storage_configured},
                "redis": {"configured": redis_configured, "status": "not_used"},
                "time": timezone.now().isoformat(),
            }
        )


class AdminAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_staff(request.user)
        from apps.activity.analytics import analytics_summary

        raw_days = request.query_params.get("days", "14")
        try:
            days = max(1, min(90, int(raw_days)))
        except (TypeError, ValueError):
            days = 14
        return Response(analytics_summary(days))
