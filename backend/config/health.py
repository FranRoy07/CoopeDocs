import logging

from django.db import connections
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

logger = logging.getLogger(__name__)


class HealthLivenessSerializer(serializers.Serializer):
    status = serializers.CharField()
    service = serializers.CharField()


class HealthReadinessSerializer(HealthLivenessSerializer):
    database = serializers.CharField()


def database_is_ready() -> bool:
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as exc:
        logger.warning("Database readiness check failed: %s", type(exc).__name__)
        return False
    return True


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@extend_schema(responses={200: HealthLivenessSerializer})
def health_liveness(request):
    return Response({"status": "ok", "service": "api"})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@extend_schema(
    responses={
        200: HealthReadinessSerializer,
        503: HealthReadinessSerializer,
    }
)
def health_readiness(request):
    if database_is_ready():
        return Response({"status": "ok", "service": "api", "database": "ok"})
    return Response(
        {"status": "unavailable", "service": "api", "database": "unavailable"},
        status=503,
    )
