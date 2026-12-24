from django.urls import path

from apps.documents.views import (
    AssetConfirmView,
    CollabTokenView,
    CollectionDesignView,
    CollectionDetailView,
    CollectionListCreateView,
    CoverReadView,
    CoverUploadView,
    DocumentDetailView,
    DocumentListCreateView,
    TemplateCatalogView,
)

urlpatterns = [
    path(
        "workspaces/<uuid:workspace_id>/collections/",
        CollectionListCreateView.as_view(),
        name="collection-list",
    ),
    path("documents/", DocumentListCreateView.as_view(), name="document-list"),
    path("documents/<uuid:document_id>/", DocumentDetailView.as_view(), name="document-detail"),
    path(
        "documents/<uuid:document_id>/collab-token/",
        CollabTokenView.as_view(),
        name="document-collab-token",
    ),
    path(
        "templates/",
        TemplateCatalogView.as_view(),
        name="template-list",
    ),
    path(
        "collections/<uuid:collection_id>/",
        CollectionDetailView.as_view(),
        name="collection-detail",
    ),
    path(
        "collections/<uuid:collection_id>/design/",
        CollectionDesignView.as_view(),
        name="collection-design",
    ),
    path(
        "documents/<uuid:document_id>/cover/upload/",
        CoverUploadView.as_view(),
        name="document-cover-upload",
    ),
    path(
        "documents/<uuid:document_id>/cover/",
        CoverReadView.as_view(),
        name="document-cover",
    ),
    path(
        "assets/<uuid:asset_id>/confirm/",
        AssetConfirmView.as_view(),
        name="asset-confirm",
    ),
]
