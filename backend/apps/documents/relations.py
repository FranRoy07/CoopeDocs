from apps.documents.models import Document, DocumentProjection
from apps.documents.views import _effective_role

UNAVAILABLE_LABEL = "No disponible"


def authorized_target_ids(collection_id, user) -> set[str]:
    """Ids de fichas activas y accesibles en una colección, para proyecciones."""
    return set(
        _authorized_documents(
            user,
            Document.objects.filter(
                collection_id=collection_id,
                deleted_at__isnull=True,
                status="active",
            ),
        )
    )


def redact_projection_relations(projection: dict, authorized_ids: set[str]) -> dict:
    """Oculta ids de destino no accesibles en proyecciones expuestas por la API."""
    if not isinstance(projection, dict):
        return {}
    relations = projection.get("relations")
    if not isinstance(relations, list):
        return dict(projection)
    clean = []
    for relation in relations:
        if not isinstance(relation, dict):
            continue
        entry = {"id": relation.get("id", ""), "type": relation.get("type", "")}
        target_id = relation.get("targetId")
        if isinstance(target_id, str) and target_id in authorized_ids:
            entry["targetId"] = target_id
            entry["available"] = True
        else:
            entry["available"] = False
        clean.append(entry)
    return {**projection, "relations": clean}


def _authorized_documents(user, documents) -> dict[str, Document]:
    return {
        str(document.id): document
        for document in documents
        if _effective_role(user.id, document) is not None
    }


def _relation_entry(relation: dict, target: Document | None) -> dict:
    if target is None:
        return {
            "id": relation.get("id", ""),
            "type": relation.get("type", ""),
            "available": False,
            "title": None,
            "label": UNAVAILABLE_LABEL,
        }
    return {
        "id": relation.get("id", ""),
        "type": relation.get("type", ""),
        "targetId": str(target.id),
        "available": True,
        "title": target.title,
    }


def resolve_relations(document: Document, user) -> dict[str, list[dict]]:
    """Resuelve relaciones salientes e inversas aplicando autorización por ficha.

    Ninguna entrada no disponible incluye el id ni el título de la ficha destino
    u origen, para no filtrar datos de fichas eliminadas o sin permiso.
    """
    projection = DocumentProjection.objects.filter(document=document).first()
    outgoing_relations = (
        projection.data.get("relations", [])
        if projection and isinstance(projection.data, dict)
        else []
    )
    if not isinstance(outgoing_relations, list):
        outgoing_relations = []

    target_ids = {
        relation.get("targetId")
        for relation in outgoing_relations
        if isinstance(relation, dict) and isinstance(relation.get("targetId"), str)
    }
    targets = _authorized_documents(
        user,
        Document.objects.filter(
            id__in=target_ids,
            collection=document.collection,
            deleted_at__isnull=True,
            status="active",
        ),
    )
    outgoing = [
        _relation_entry(relation, targets.get(relation.get("targetId")))
        for relation in outgoing_relations
        if isinstance(relation, dict)
    ]

    document_id = str(document.id)
    incoming: list[dict] = []
    related_projections = (
        DocumentProjection.objects.filter(
            document__collection=document.collection,
            document__deleted_at__isnull=True,
            document__status="active",
        )
        .select_related("document")
        .order_by("document_id")
    )
    authorized_sources: dict[str, Document | None] = {}
    for related in related_projections:
        relations = related.data.get("relations", []) if isinstance(related.data, dict) else []
        if not isinstance(relations, list):
            continue
        matching = [
            relation
            for relation in relations
            if isinstance(relation, dict) and relation.get("targetId") == document_id
        ]
        if not matching:
            continue
        source_id = str(related.document_id)
        if source_id not in authorized_sources:
            authorized_sources[source_id] = (
                related.document if _effective_role(user.id, related.document) is not None else None
            )
        source = authorized_sources[source_id]
        for relation in matching:
            incoming.append(_relation_entry(relation, source))

    return {"outgoing": outgoing, "incoming": incoming}
