from config.throttling import AnalyticsRateThrottle, PublicRateThrottle
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.models import ANALYTICS_EVENTS, AnalyticsEvent

MAX_BATCH = 20
ALLOWED_META_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")


def _clean_metadata(value) -> dict:
    if not isinstance(value, dict):
        return {}
    clean: dict[str, str | int | bool] = {}
    for key, item in list(value.items())[:10]:
        if not isinstance(key, str) or not key or len(key) > 32:
            continue
        if not set(key) <= ALLOWED_META_CHARS:
            continue
        if isinstance(item, bool) or isinstance(item, int):
            clean[key] = item
        elif isinstance(item, str):
            clean[key] = item[:80]
    return clean


class AnalyticsEventsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PublicRateThrottle, AnalyticsRateThrottle]

    def post(self, request):
        payload = request.data
        if isinstance(payload, dict) and isinstance(payload.get("events"), list):
            incoming = payload["events"][:MAX_BATCH]
        elif isinstance(payload, dict):
            incoming = [payload]
        else:
            incoming = []
        rows = []
        for item in incoming:
            if not isinstance(item, dict):
                continue
            name = item.get("name")
            if not isinstance(name, str) or name not in ANALYTICS_EVENTS:
                continue
            session_id = item.get("sessionId")
            session_id = session_id[:64] if isinstance(session_id, str) else ""
            path = item.get("path")
            path = path[:200] if isinstance(path, str) else ""
            rows.append(
                AnalyticsEvent(
                    name=name,
                    session_id=session_id,
                    path=path,
                    metadata=_clean_metadata(item.get("meta") or item.get("metadata")),
                )
            )
        if not rows:
            return Response(
                {"error": {"code": "validation_error", "message": "Sin eventos válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        AnalyticsEvent.objects.bulk_create(rows)
        return Response({"ok": True, "recorded": len(rows)}, status=status.HTTP_201_CREATED)


def analytics_summary(days: int = 14) -> dict:
    since = timezone.now() - timezone.timedelta(days=days)
    queryset = AnalyticsEvent.objects.filter(created_at__gte=since)
    counts: dict[str, int] = {name: 0 for name in ANALYTICS_EVENTS}
    sessions: set[str] = set()
    daily: dict[str, int] = {}
    for event in queryset.only("name", "session_id", "created_at"):
        counts[event.name] = counts.get(event.name, 0) + 1
        if event.session_id:
            sessions.add(event.session_id)
        day = event.created_at.date().isoformat()
        daily[day] = daily.get(day, 0) + 1
    return {
        "days": days,
        "totalEvents": sum(counts.values()),
        "uniqueSessions": len(sessions),
        "funnel": [
            {"name": name, "count": counts.get(name, 0)} for name in sorted(ANALYTICS_EVENTS)
        ],
        "daily": [{"date": day, "count": daily[day]} for day in sorted(daily)],
    }
