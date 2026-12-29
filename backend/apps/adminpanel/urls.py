from django.urls import path

from apps.adminpanel.views import (
    AdminAnalyticsView,
    AdminConfigView,
    AdminHealthView,
    AdminLogsView,
    AdminUserDetailView,
    AdminUsersView,
)

urlpatterns = [
    path("users/", AdminUsersView.as_view(), name="admin-users"),
    path("users/<uuid:user_id>/", AdminUserDetailView.as_view(), name="admin-user-detail"),
    path("logs/", AdminLogsView.as_view(), name="admin-logs"),
    path("config/", AdminConfigView.as_view(), name="admin-config"),
    path("health/", AdminHealthView.as_view(), name="admin-health"),
    path("analytics/", AdminAnalyticsView.as_view(), name="admin-analytics"),
]
