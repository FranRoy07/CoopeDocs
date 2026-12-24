from django.contrib import admin
from django.urls import path

from config.health import health_liveness, health_readiness

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/health/", health_liveness, name="health-liveness"),
    path("api/v1/health/ready/", health_readiness, name="health-readiness"),
]
