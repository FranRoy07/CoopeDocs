import base64
import binascii
import hmac
import os
import uuid

import boto3
from botocore.config import Config
from config.authentication import enforce_csrf
from config.exceptions import Conflict
from config.pagination import StandardResultsSetPagination
from config.throttling import CreationRateThrottle, MutationRateThrottle, UploadRateThrottle
from django.conf import settings
from django.db import IntegrityError, connection, transaction
from django.db.models import Q
from django.http import Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.activity.services import record_activity
from apps.documents.collaboration import sign_collaboration_token
from apps.documents.models import (
    Asset,
    AssetStatus,
    Collection,
    Document,
    DocumentPermission,
    DocumentProjection,
    DocumentSnapshot,
    DocumentState,
    SnapshotReason,
)
from apps.documents.organization import notify_document_access_changed
from apps.documents.projection import sanitize_projection
from apps.documents.serializers import (
    CollectionCreateSerializer,
    CollectionDesignResetSerializer,
    CollectionDesignSerializer,
    CollectionSerializer,
    CollectionUpdateSerializer,
    CoverUploadSerializer,
    DocumentCreateSerializer,
    DocumentSerializer,
    DocumentUpdateSerializer,
    PaginatedDocumentSerializer,
)
from apps.documents.snapshots import (
    AUTOMATIC_SNAPSHOT_INTERVAL,
    AUTOMATIC_SNAPSHOT_INTERVAL_SECONDS,
    create_snapshot,
)
from apps.documents.templates import (
    TEMPLATES,
    catalog_entry,
    default_design,
    get_template,
    validate_collection_config,
    validate_collection_design,
)
from apps.workspaces.models import WorkspaceMembership, WorkspaceRole
from apps.workspaces.policies import effective_document_role


def member_role(user, workspace_id):
    return (
        WorkspaceMembership.objects.filter(
            workspace_id=workspace_id,
            user=user,
        )
        .values_list("role", flat=True)
        .first()
    )


def require_member(user, workspace_id):
    role = member_role(user, workspace_id)
    if role is None:
        raise PermissionDenied("No tienes acceso a este workspace.")
    return role


def require_editor(user, workspace_id):
    role = require_member(user, workspace_id)
    if role not in {WorkspaceRole.OWNER, WorkspaceRole.EDITOR}:
        raise PermissionDenied("Solo un propietario o editor puede realizar esta acción.")
    return role


def accessible_documents(user):
    return Document.objects.filter(
        Q(workspace__memberships__user=user) | Q(direct_permissions__user=user),
        deleted_at__isnull=True,
    ).distinct()


class CollectionListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    @extend_schema(tags=["collections"], responses={200: CollectionSerializer(many=True)})
    def get(self, request, workspace_id):
        require_member(request.user, workspace_id)
        collections = Collection.objects.filter(workspace_id=workspace_id)
        return Response(CollectionSerializer(collections, many=True).data)

    @extend_schema(
        tags=["collections"],
        request=CollectionCreateSerializer,
        responses={201: CollectionSerializer},
    )
    def post(self, request, workspace_id):
        require_editor(request.user, workspace_id)
        serializer = CollectionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        template = get_template(data["template_key"])
        if template is None:
            raise ValidationError({"template_key": ["La plantilla no existe."]})
        if not validate_collection_design(
            data["template_key"],
            data["theme_key"],
            data["layout_key"],
        ):
            raise ValidationError(
                {"layout_key": ["Tema o layout no compatibles con la plantilla."]}
            )
        data["config"] = validate_collection_config(data["template_key"], data.get("config"))
        try:
            collection = Collection.objects.create(
                workspace_id=workspace_id,
                **data,
            )
        except IntegrityError as exc:
            raise Conflict("Ya existe una colección con ese nombre.") from exc
        record_activity(
            workspace=collection.workspace,
            actor=request.user,
            verb="collection.created",
            target_type="collection",
            target_id=str(collection.id),
        )
        return Response(
            CollectionSerializer(collection).data,
            status=status.HTTP_201_CREATED,
        )


class DocumentListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle, CreationRateThrottle]

    @extend_schema(
        tags=["documents"],
        responses={200: PaginatedDocumentSerializer},
    )
    def get(self, request):
        queryset = accessible_documents(request.user)
        workspace = request.query_params.get("workspace")
        collection = request.query_params.get("collection")
        category = request.query_params.get("category", "").strip()
        search = request.query_params.get("search", "").strip()
        if workspace:
            queryset = queryset.filter(workspace_id=workspace)
        if collection:
            queryset = queryset.filter(collection_id=collection)
        if category:
            if connection.vendor == "sqlite":
                queryset = queryset.filter(projection__categories__icontains=category)
            else:
                queryset = queryset.filter(projection__categories__contains=[category])
        if search:
            queryset = queryset.filter(title__icontains=search)
        ordering = request.query_params.get("ordering", "").strip()
        if ordering in {
            "-updated_at",
            "updated_at",
            "-created_at",
            "created_at",
            "title",
            "-title",
        }:
            queryset = queryset.order_by(ordering)
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response(DocumentSerializer(page, many=True).data)

    @extend_schema(
        tags=["documents"],
        request=DocumentCreateSerializer,
        responses={200: DocumentSerializer, 201: DocumentSerializer},
    )
    def post(self, request):
        serializer = DocumentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        workspace_id = data["workspace"]
        collection_id = data["collection"]
        require_editor(request.user, workspace_id)

        collection = get_object_or_404(
            Collection,
            id=collection_id,
            workspace_id=workspace_id,
        )
        document_id = data.get("id")
        if document_id:
            existing = Document.objects.filter(
                id=document_id,
                workspace_id=workspace_id,
                collection=collection,
                deleted_at__isnull=True,
            ).first()
            if existing:
                return Response(
                    DocumentSerializer(existing).data,
                    status=status.HTTP_200_OK,
                )

        try:
            document = Document.objects.create(
                id=document_id or None,
                workspace_id=workspace_id,
                collection=collection,
                title=data.get("title", ""),
                item_type=data.get("item_type", "free"),
                origin=data.get("origin", "server"),
                created_by=request.user,
            )
        except IntegrityError as exc:
            raise Conflict("El identificador del documento ya está en uso.") from exc
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="document.created",
            target_type="document",
            target_id=str(document.id),
        )
        return Response(
            DocumentSerializer(document).data,
            status=status.HTTP_201_CREATED,
        )


class DocumentDetailView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["documents"], responses={200: DocumentSerializer})
    def get(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        return Response(DocumentSerializer(document).data)

    @extend_schema(
        tags=["documents"],
        request=DocumentUpdateSerializer,
        responses={200: DocumentSerializer},
    )
    def patch(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        if _effective_role(request.user.id, document) not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Tu rol no permite editar este documento.")
        serializer = DocumentUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        previous_title = document.title
        previous_collection_id = document.collection_id
        if "title" in serializer.validated_data:
            document.title = serializer.validated_data["title"].strip()
        if "collection" in serializer.validated_data:
            target_collection = Collection.objects.filter(
                id=serializer.validated_data["collection"],
                workspace_id=document.workspace_id,
            ).first()
            if target_collection is None:
                raise ValidationError({"collection": ["La colección no pertenece a este espacio."]})
            document.collection = target_collection
        document.save(update_fields=["title", "collection", "updated_at"])
        if document.title != previous_title:
            record_activity(
                workspace=document.workspace,
                actor=request.user,
                verb="document.renamed",
                target_type="document",
                target_id=str(document.id),
            )
        if document.collection_id != previous_collection_id:
            record_activity(
                workspace=document.workspace,
                actor=request.user,
                verb="document.moved",
                target_type="document",
                target_id=str(document.id),
                documentId=str(document.id),
                collectionId=str(document.collection_id),
            )
        return Response(DocumentSerializer(document).data)

    @extend_schema(tags=["documents"], responses={204: None})
    def delete(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        if _effective_role(request.user.id, document) not in {
            WorkspaceRole.OWNER,
            WorkspaceRole.EDITOR,
        }:
            raise PermissionDenied("Tu rol no permite enviar este documento a la papelera.")
        document.deleted_at = timezone.now()
        document.deleted_by = request.user
        document.status = "archived"
        document.save(update_fields=["deleted_at", "deleted_by", "status", "updated_at"])
        record_activity(
            workspace=document.workspace,
            actor=request.user,
            verb="document.trashed",
            target_type="document",
            target_id=str(document.id),
        )
        notify_document_access_changed(document.id, "document_deleted")
        return Response(status=status.HTTP_204_NO_CONTENT)


class TemplateCatalogView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["templates"])
    def get(self, request):
        return Response([catalog_entry(key) for key in TEMPLATES])


class CollectionDetailView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["collections"], responses={200: CollectionSerializer})
    def get(self, request, collection_id):
        collection = get_object_or_404(
            Collection,
            id=collection_id,
        )
        require_member(request.user, collection.workspace_id)
        return Response(CollectionSerializer(collection).data)

    @extend_schema(tags=["collections"], responses={200: CollectionSerializer})
    def patch(self, request, collection_id):
        collection = get_object_or_404(Collection, id=collection_id)
        require_editor(request.user, collection.workspace_id)
        role = member_role(request.user, collection.workspace_id)
        serializer = CollectionUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        design_fields = {"template_key", "theme_key", "layout_key", "config", "config_revision"}
        if role != WorkspaceRole.OWNER and design_fields & data.keys():
            raise PermissionDenied("Solo el propietario puede cambiar el diseño.")
        if "template_key" in data and data["template_key"] != collection.template_key:
            raise Conflict("No se puede cambiar la plantilla de una colección con contenido.")
        if "name" in data:
            collection.name = data["name"].strip()
        if "theme_key" in data:
            collection.theme_key = data["theme_key"]
        if "layout_key" in data:
            collection.layout_key = data["layout_key"]
        if "config" in data:
            collection.config = validate_collection_config(collection.template_key, data["config"])
        if "config_revision" in data:
            collection.config_revision = data["config_revision"]
        if not validate_collection_design(
            collection.template_key,
            collection.theme_key,
            collection.layout_key,
        ):
            raise ValidationError(
                {"layout_key": ["Tema o layout no compatibles con la plantilla."]}
            )
        try:
            collection.save()
        except IntegrityError as exc:
            raise Conflict("Ya existe una colección con ese nombre.") from exc
        if {"theme_key", "layout_key", "config"} & data.keys():
            record_activity(
                workspace=collection.workspace,
                actor=request.user,
                verb="design.changed",
                target_type="collection",
                target_id=str(collection.id),
                themeKey=collection.theme_key,
                layoutKey=collection.layout_key,
            )
        return Response(CollectionSerializer(collection).data)

    @extend_schema(tags=["collections"], responses={204: None})
    def delete(self, request, collection_id):
        collection = get_object_or_404(Collection, id=collection_id)
        role = member_role(request.user, collection.workspace_id)
        if role is None:
            raise PermissionDenied("No tienes acceso a este workspace.")
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede eliminar colecciones.")
        if Document.objects.filter(collection_id=collection.id).exists():
            raise Conflict(
                "Solo se pueden eliminar colecciones vacías. Mueve sus documentos primero."
            )
        workspace = collection.workspace
        collection_pk = str(collection.id)
        collection.delete()
        record_activity(
            workspace=workspace,
            actor=request.user,
            verb="collection.deleted",
            target_type="collection",
            target_id=collection_pk,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class CollectionDesignView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(tags=["collections"], responses={200: CollectionSerializer})
    def put(self, request, collection_id):
        collection = get_object_or_404(Collection, id=collection_id)
        role = member_role(request.user, collection.workspace_id)
        if role is None:
            raise PermissionDenied("No tienes acceso a este workspace.")
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede cambiar el diseño.")
        serializer = CollectionDesignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["config_revision"] != collection.config_revision:
            raise Conflict("La revisión de diseño cambió; vuelve a cargar la colección.")
        if not validate_collection_design(
            collection.template_key,
            data["theme_key"],
            data["layout_key"],
        ):
            raise ValidationError(
                {"layout_key": ["Tema o layout no compatibles con la plantilla."]}
            )
        clean_config = validate_collection_config(collection.template_key, data.get("config"))
        collection.theme_key = data["theme_key"]
        collection.layout_key = data["layout_key"]
        collection.config = clean_config
        collection.config_revision += 1
        collection.save(
            update_fields=[
                "theme_key",
                "layout_key",
                "config",
                "config_revision",
                "updated_at",
            ]
        )
        record_activity(
            workspace=collection.workspace,
            actor=request.user,
            verb="design.changed",
            target_type="collection",
            target_id=str(collection.id),
            themeKey=collection.theme_key,
            layoutKey=collection.layout_key,
        )
        return Response(CollectionSerializer(collection).data)


class CollectionDesignResetView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    @extend_schema(
        tags=["collections"],
        request=CollectionDesignResetSerializer,
        responses={200: CollectionSerializer},
    )
    def post(self, request, collection_id):
        collection = get_object_or_404(Collection, id=collection_id)
        role = member_role(request.user, collection.workspace_id)
        if role is None:
            raise PermissionDenied("No tienes acceso a este workspace.")
        if role != WorkspaceRole.OWNER:
            raise PermissionDenied("Solo el propietario puede cambiar el diseño.")
        serializer = CollectionDesignResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["config_revision"] != collection.config_revision:
            raise Conflict("La revisión de diseño cambió; vuelve a cargar la colección.")
        template = get_template(collection.template_key)
        collection.theme_key = template["themes"][0]
        collection.layout_key = template["layouts"][0]
        collection.config = default_design(collection.template_key)
        collection.config_revision += 1
        collection.save(
            update_fields=[
                "theme_key",
                "layout_key",
                "config",
                "config_revision",
                "updated_at",
            ]
        )
        record_activity(
            workspace=collection.workspace,
            actor=request.user,
            verb="design.reset",
            target_type="collection",
            target_id=str(collection.id),
            themeKey=collection.theme_key,
            layoutKey=collection.layout_key,
        )
        return Response(CollectionSerializer(collection).data)


def _storage_settings() -> dict:
    """Configuración S3 canónica con compatibilidad para nombres históricos S3_*."""
    return {
        "endpoint_url": os.getenv("AWS_ENDPOINT_URL_S3") or os.getenv("S3_ENDPOINT_URL") or "",
        "region": os.getenv("AWS_REGION") or os.getenv("S3_REGION") or "us-east-2",
        "access_key_id": os.getenv("AWS_ACCESS_KEY_ID") or os.getenv("S3_ACCESS_KEY_ID") or "",
        "secret_access_key": os.getenv("AWS_SECRET_ACCESS_KEY")
        or os.getenv("S3_SECRET_ACCESS_KEY")
        or "",
        "bucket": os.getenv("S3_BUCKET") or "coopedocs-covers",
    }


def _storage_configured() -> bool:
    return bool(_storage_settings()["endpoint_url"])


def _storage_client():
    storage = _storage_settings()
    return boto3.client(
        "s3",
        endpoint_url=storage["endpoint_url"] or None,
        region_name=storage["region"],
        aws_access_key_id=storage["access_key_id"] or None,
        aws_secret_access_key=storage["secret_access_key"] or None,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


class CoverUploadView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [UploadRateThrottle]

    @extend_schema(tags=["assets"], responses={200: dict})
    def post(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        require_editor(request.user, document.workspace_id)
        serializer = CoverUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        bucket = _storage_settings()["bucket"]
        extension = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
        }[data["mime_type"]]
        storage_key = f"documents/{document.id}/cover-{uuid.uuid4().hex}.{extension}"
        if not _storage_configured():
            raise ValidationError(
                {"storage": ["Neon Object Storage no está configurado en este entorno."]}
            )

        asset = Asset.objects.create(
            workspace_id=document.workspace_id,
            document=document,
            storage_key=storage_key,
            mime_type=data["mime_type"],
            size=data["size"],
            alt_text=data["alt_text"],
            status=AssetStatus.PENDING,
        )
        client = _storage_client()
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket,
                "Key": storage_key,
                "ContentType": data["mime_type"],
                "ContentLength": data["size"],
                "CacheControl": "public, max-age=31536000, immutable",
            },
            ExpiresIn=300,
        )
        return Response(
            {
                "assetId": str(asset.id),
                "uploadUrl": upload_url,
                "storageKey": storage_key,
                "expiresIn": 300,
            }
        )


class CoverReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["assets"], responses={200: dict})
    def _read(self, request, document_id):
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        cover = (
            document.assets.filter(
                status=AssetStatus.READY,
                storage_key__startswith=f"documents/{document.id}/cover-",
            )
            .order_by("-created_at")
            .first()
        )
        if cover is None:
            return Response({"coverUrl": None}, status=200)
        return Response(
            {
                "coverUrl": f"/api/v1/assets/{cover.id}/content/",
                "assetId": str(cover.id),
                "altText": cover.alt_text,
            }
        )

    def get(self, request, document_id):
        return self._read(request, document_id)

    def post(self, request, document_id):
        return self._read(request, document_id)


class DocumentImageUploadView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [UploadRateThrottle]

    @extend_schema(tags=["assets"], responses={200: dict})
    def post(self, request, document_id):
        document = get_object_or_404(accessible_documents(request.user), id=document_id)
        require_editor(request.user, document.workspace_id)
        serializer = CoverUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        bucket = _storage_settings()["bucket"]
        extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[
            data["mime_type"]
        ]
        storage_key = f"documents/{document.id}/images/{uuid.uuid4().hex}.{extension}"
        if not _storage_configured():
            raise ValidationError(
                {"storage": ["Neon Object Storage no está configurado en este entorno."]}
            )
        asset = Asset.objects.create(
            workspace_id=document.workspace_id,
            document=document,
            storage_key=storage_key,
            mime_type=data["mime_type"],
            size=data["size"],
            alt_text=data["alt_text"],
            status=AssetStatus.PENDING,
        )
        client = _storage_client()
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket,
                "Key": storage_key,
                "ContentType": data["mime_type"],
                "ContentLength": data["size"],
                "CacheControl": "public, max-age=31536000, immutable",
            },
            ExpiresIn=300,
        )
        return Response(
            {
                "assetId": str(asset.id),
                "uploadUrl": upload_url,
                "storageKey": storage_key,
                "expiresIn": 300,
            }
        )


class AssetReadUrlView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["assets"], responses={200: dict})
    def get(self, request, asset_id):
        asset = get_object_or_404(
            Asset.objects.select_related("document"),
            id=asset_id,
            status=AssetStatus.READY,
        )
        get_object_or_404(accessible_documents(request.user), id=asset.document_id)
        return Response(
            {
                "url": f"/api/v1/assets/{asset.id}/content/",
                "altText": asset.alt_text,
            }
        )


class AssetContentView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, asset_id):
        asset = get_object_or_404(
            Asset.objects.select_related("document"),
            id=asset_id,
            status=AssetStatus.READY,
        )
        get_object_or_404(accessible_documents(request.user), id=asset.document_id)
        if not _storage_configured():
            raise ValidationError(
                {"storage": ["El almacenamiento de imágenes no está configurado."]}
            )
        client = _storage_client()
        try:
            stored = client.get_object(
                Bucket=_storage_settings()["bucket"],
                Key=asset.storage_key,
            )
        except Exception as exc:
            raise Http404("Archivo no disponible.") from exc
        body = stored.get("Body")
        if body is None:
            raise Http404("Archivo no disponible.")
        response = StreamingHttpResponse(
            body.iter_chunks(chunk_size=64 * 1024),
            content_type=asset.mime_type or "application/octet-stream",
        )
        response["Content-Disposition"] = "inline"
        response["Cache-Control"] = "private, max-age=300"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class AssetConfirmView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [UploadRateThrottle]

    @extend_schema(tags=["assets"], responses={200: dict})
    def post(self, request, asset_id):
        asset = get_object_or_404(Asset, id=asset_id)
        require_editor(request.user, asset.workspace_id)
        if asset.status == AssetStatus.READY:
            return Response(
                {
                    "assetId": str(asset.id),
                    "status": "ready",
                    "size": asset.size,
                }
            )
        if not _storage_configured():
            raise ValidationError(
                {"storage": ["Neon Object Storage no está configurado en este entorno."]}
            )
        client = _storage_client()
        bucket = _storage_settings()["bucket"]
        try:
            metadata = client.head_object(Bucket=bucket, Key=asset.storage_key)
        except Exception as exc:
            raise Conflict("La portada todavía no está disponible.") from exc
        size = int(metadata.get("ContentLength", 0))
        content_type = str(metadata.get("ContentType", "")).lower()
        max_bytes = 5 * 1024 * 1024
        invalid_key = None
        if size > max_bytes or size <= 0:
            invalid_key = "size"
            invalid_message = "La portada supera los 5 MB o está vacía."
        elif content_type != asset.mime_type:
            invalid_key = "mime_type"
            invalid_message = "El tipo real no coincide con la portada declarada."
        if invalid_key is not None:
            try:
                client.delete_object(Bucket=bucket, Key=asset.storage_key)
            except Exception:
                pass
            asset.delete()
            raise ValidationError({invalid_key: [invalid_message]})
        asset.size = size
        asset.status = AssetStatus.READY
        asset.save(update_fields=["size", "status", "updated_at"])
        return Response(
            {
                "assetId": str(asset.id),
                "status": "ready",
                "size": size,
            }
        )


def _effective_role(user_id, document):
    workspace_role = (
        WorkspaceMembership.objects.filter(
            workspace_id=document.workspace_id,
            user_id=user_id,
        )
        .values_list("role", flat=True)
        .first()
    )
    direct_role = (
        DocumentPermission.objects.filter(
            document_id=document.id,
            user_id=user_id,
        )
        .values_list("role", flat=True)
        .first()
    )
    return effective_document_role(workspace_role, direct_role)


class CollabTokenView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MutationRateThrottle]

    def post(self, request, document_id):
        enforce_csrf(request)
        document = get_object_or_404(
            accessible_documents(request.user),
            id=document_id,
        )
        role = _effective_role(request.user.id, document)
        if role is None:
            raise PermissionDenied("No tienes acceso a este documento.")

        schema_version = request.data.get("contentSchemaVersion")
        try:
            requested_schema = int(schema_version)
        except (TypeError, ValueError):
            requested_schema = document.content_schema_version
        read_only = role in {"viewer", "commenter"} or (
            requested_schema != document.content_schema_version
        )
        token, expires_at, jti = sign_collaboration_token(
            user_id=request.user.id,
            document_id=document.id,
            role=role,
            read_only=read_only,
            epoch=document.content_epoch,
            schema_version=document.content_schema_version,
        )
        return Response(
            {
                "documentId": str(document.id),
                "wsUrl": os.getenv("COLLAB_PUBLIC_URL", "ws://127.0.0.1:1234"),
                "token": token,
                "expiresAt": expires_at.isoformat(),
                "role": role,
                "readOnly": read_only,
                "contentEpoch": document.content_epoch,
                "contentSchemaVersion": document.content_schema_version,
            }
        )


def _internal_authorized(request):
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "").strip()
    authorization = request.headers.get("Authorization", "")
    if not secret or not authorization.startswith("Bearer "):
        return False
    return hmac.compare_digest(authorization.removeprefix("Bearer ").strip(), secret)


class CollabAccessResolveView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        if not _internal_authorized(request):
            return Response(
                {"error": {"code": "unauthorized", "message": "No autorizado."}},
                status=401,
            )
        document_id = request.data.get("documentId")
        user_ids = request.data.get("userIds")
        if not document_id or not isinstance(user_ids, list):
            return Response(
                {"error": {"code": "validation_error", "message": "Datos inválidos."}},
                status=400,
            )
        document = (
            Document.objects.filter(
                id=document_id,
                deleted_at__isnull=True,
                status="active",
            )
            .select_related("state")
            .first()
        )
        if document is None:
            return Response(
                {
                    "documentId": str(document_id),
                    "allowed": False,
                    "documentActive": False,
                },
                status=404,
            )

        from apps.accounts.models import User

        parsed_ids = []
        for raw_user_id in user_ids:
            try:
                parsed_ids.append(uuid.UUID(str(raw_user_id)))
            except (TypeError, ValueError):
                continue
        profiles = {
            str(profile.id): profile
            for profile in User.objects.filter(id__in=parsed_ids, is_active=True).only(
                "id", "name", "email", "avatar_url"
            )
        }
        users = []
        for user_id in user_ids:
            try:
                role = _effective_role(user_id, document) if str(user_id) in profiles else None
            except (TypeError, ValueError):
                role = None
            profile = profiles.get(str(user_id))
            users.append(
                {
                    "userId": str(user_id),
                    "allowed": role is not None,
                    "role": role,
                    "readOnly": role in {"viewer", "commenter"} if role else True,
                    "name": profile.get_full_name() if profile else "Usuario",
                    "avatarUrl": (profile.avatar_url or "") if profile else "",
                }
            )

        state = getattr(document, "state", None)
        state_base64 = None
        if state is not None:
            state_base64 = base64.b64encode(bytes(state.yjs_state)).decode("ascii")
        return Response(
            {
                "documentId": str(document.id),
                "documentActive": True,
                "contentEpoch": document.content_epoch,
                "schemaVersion": document.content_schema_version,
                "yjsState": state_base64,
                "users": users,
            }
        )


class CollabPersistView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, document_id):
        if not _internal_authorized(request):
            return Response(
                {"error": {"code": "unauthorized", "message": "No autorizado."}},
                status=401,
            )
        yjs_state_value = request.data.get("yjsState")
        expected_epoch = request.data.get("contentEpoch")
        plain_text = str(request.data.get("plainText", ""))[:50000]
        title = str(request.data.get("title", ""))[:240]
        editor_user_id = request.data.get("editorUserId")
        data = request.data.get("data")
        if not isinstance(yjs_state_value, str) or not isinstance(expected_epoch, int):
            return Response(
                {"error": {"code": "validation_error", "message": "Datos inválidos."}},
                status=400,
            )
        max_yjs_bytes = getattr(settings, "COLLAB_MAX_YJS_STATE_BYTES", 8 * 1024 * 1024)
        if len(yjs_state_value) > (max_yjs_bytes * 4 // 3) + 8:
            return Response(
                {
                    "error": {
                        "code": "payload_too_large",
                        "message": "El estado Yjs supera el límite permitido.",
                    }
                },
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
        try:
            yjs_state = base64.b64decode(yjs_state_value, validate=True)
        except (ValueError, binascii.Error):
            return Response(
                {"error": {"code": "validation_error", "message": "Estado Yjs inválido."}},
                status=400,
            )
        if len(yjs_state) > max_yjs_bytes:
            return Response(
                {
                    "error": {
                        "code": "payload_too_large",
                        "message": "El estado Yjs supera el límite permitido.",
                    }
                },
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        with transaction.atomic():
            document = (
                Document.objects.select_for_update()
                .filter(id=document_id, deleted_at__isnull=True)
                .first()
            )
            if document is None:
                return Response(
                    {"error": {"code": "not_found", "message": "Documento no encontrado."}},
                    status=404,
                )
            if document.content_epoch != expected_epoch:
                return Response(
                    {"error": {"code": "epoch_conflict", "message": "El documento cambió."}},
                    status=409,
                )
            state, _ = DocumentState.objects.select_for_update().get_or_create(
                document=document,
                defaults={
                    "yjs_state": yjs_state,
                    "revision": 0,
                    "content_schema_version": document.content_schema_version,
                    "content_epoch": document.content_epoch,
                },
            )
            revision = state.revision + 1
            state.yjs_state = yjs_state
            state.revision = revision
            state.content_schema_version = document.content_schema_version
            state.content_epoch = document.content_epoch
            state.save()

            previous_title = document.title
            document.title = title or document.title
            document.save(update_fields=["title", "updated_at"])
            from apps.accounts.models import User

            actor = None
            if isinstance(editor_user_id, str):
                try:
                    actor = User.objects.filter(id=uuid.UUID(editor_user_id)).first()
                except ValueError:
                    actor = None
            if document.title != previous_title:
                record_activity(
                    workspace=document.workspace,
                    actor=actor,
                    verb="document.renamed",
                    target_type="document",
                    target_id=str(document.id),
                )
            DocumentProjection.objects.update_or_create(
                document=document,
                defaults={
                    "data": sanitize_projection(data if isinstance(data, dict) else {}),
                    "plain_text": plain_text,
                    "categories": sanitize_projection(data if isinstance(data, dict) else {})[
                        "categories"
                    ],
                    "source_revision": revision,
                },
            )
            automatic_snapshots = DocumentSnapshot.objects.filter(
                document=document,
                reason=SnapshotReason.AUTOMATIC,
            )
            latest_automatic = automatic_snapshots.order_by("-created_at", "-id").first()
            due_by_time = (
                latest_automatic is not None
                and (timezone.now() - latest_automatic.created_at).total_seconds()
                >= AUTOMATIC_SNAPSHOT_INTERVAL_SECONDS
            )
            due_by_revision = (
                revision % AUTOMATIC_SNAPSHOT_INTERVAL == 0
                and not automatic_snapshots.filter(revision=revision).exists()
            )
            if due_by_revision or due_by_time:
                create_snapshot(
                    document=document,
                    state_bytes=yjs_state,
                    revision=revision,
                    content_epoch=document.content_epoch,
                    reason=SnapshotReason.AUTOMATIC,
                    author_id=actor.id if actor else None,
                )
        return Response(
            {
                "revision": revision,
                "contentEpoch": document.content_epoch,
            }
        )
