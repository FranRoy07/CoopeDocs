from apps.documents.models import (
    Collection,
    Document,
    DocumentProjection,
    DocumentSnapshot,
    SnapshotReason,
)

AUTOMATIC_SNAPSHOT_LIMIT = 30
MANUAL_SNAPSHOT_LIMIT = 10
AUTOMATIC_SNAPSHOT_INTERVAL = 50
AUTOMATIC_SNAPSHOT_INTERVAL_SECONDS = 300


def snapshot_config_context(document: Document) -> dict:
    collection = Collection.objects.get(pk=document.collection_id)
    return {
        "collectionId": str(collection.id),
        "templateKey": collection.template_key,
        "templateVersion": collection.template_version,
        "themeKey": collection.theme_key,
        "layoutKey": collection.layout_key,
        "config": collection.config,
        "configRevision": collection.config_revision,
    }


def prune_snapshots(document: Document, reason: str) -> None:
    if reason == SnapshotReason.MANUAL:
        excess = list(
            document.snapshots.filter(reason=SnapshotReason.MANUAL)
            .order_by("-created_at", "-id")
            .values_list("id", flat=True)[MANUAL_SNAPSHOT_LIMIT:]
        )
    else:
        excess = list(
            document.snapshots.filter(
                reason__in=[SnapshotReason.AUTOMATIC, SnapshotReason.PRE_RESTORE]
            )
            .order_by("-created_at", "-id")
            .values_list("id", flat=True)[AUTOMATIC_SNAPSHOT_LIMIT:]
        )
    if excess:
        document.snapshots.filter(id__in=excess).delete()


def create_snapshot(
    *,
    document: Document,
    state_bytes: bytes,
    revision: int,
    content_epoch: int,
    reason: str,
    author_id=None,
    label: str = "",
    projection: dict | None = None,
) -> DocumentSnapshot:
    if projection is None:
        projection_record = DocumentProjection.objects.filter(document=document).first()
        projection = projection_record.data if projection_record else {}

    snapshot = DocumentSnapshot.objects.create(
        document=document,
        state=state_bytes,
        projection=projection,
        config_context=snapshot_config_context(document),
        revision=revision,
        content_epoch=content_epoch,
        reason=reason,
        author_id=author_id,
        label=label,
    )
    prune_snapshots(document, reason)
    return snapshot
