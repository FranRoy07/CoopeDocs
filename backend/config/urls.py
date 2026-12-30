from apps.activity.analytics import AnalyticsEventsView
from apps.activity.notifications import (
    NotificationListView,
    NotificationReadAllView,
    NotificationReadView,
)
from apps.documents.v1 import SnapshotRestoreCommitView, SnapshotRestoreContextView
from apps.documents.views import CollabAccessResolveView, CollabPersistView
from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.permissions import AllowAny, BasePermission

from config.health import health_liveness, health_readiness


class ApiDocsEnabled(BasePermission):
    def has_permission(self, request, view):
        return bool(getattr(settings, "ENABLE_API_DOCS", False))


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/health/", health_liveness, name="health-liveness"),
    path("api/v1/health/ready/", health_readiness, name="health-readiness"),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/notifications/", NotificationListView.as_view(), name="notification-list"),
    path(
        "api/v1/notifications/read-all/",
        NotificationReadAllView.as_view(),
        name="notification-read-all",
    ),
    path(
        "api/v1/notifications/<uuid:notification_id>/read/",
        NotificationReadView.as_view(),
        name="notification-read",
    ),
    path("api/v1/analytics/events/", AnalyticsEventsView.as_view(), name="analytics-events"),
    path("api/v1/workspaces/", include("apps.workspaces.urls")),
    path("api/v1/", include("apps.documents.urls")),
    path("api/v1/admin/", include("apps.adminpanel.urls")),
    path(
        "internal/v1/collab/access/resolve",
        CollabAccessResolveView.as_view(),
        name="internal-collab-access-resolve",
    ),
    path(
        "internal/v1/documents/<uuid:document_id>/state",
        CollabPersistView.as_view(),
        name="internal-collab-persist-state",
    ),
    path(
        "internal/v1/documents/<uuid:document_id>/restore-context",
        SnapshotRestoreContextView.as_view(),
        name="internal-snapshot-restore-context",
    ),
    path(
        "internal/v1/documents/<uuid:document_id>/restore-commit",
        SnapshotRestoreCommitView.as_view(),
        name="internal-snapshot-restore-commit",
    ),
    path(
        "api/v1/schema/",
        SpectacularAPIView.as_view(
            authentication_classes=[],
            permission_classes=[AllowAny, ApiDocsEnabled],
        ),
        name="schema",
    ),
    path(
        "api/v1/docs/",
        SpectacularSwaggerView.as_view(
            url_name="schema",
            authentication_classes=[],
            permission_classes=[AllowAny, ApiDocsEnabled],
        ),
        name="swagger-ui",
    ),
]
