import pytest
from apps.documents.models import DocumentProjection
from apps.documents.projection import sanitize_projection
from apps.documents.templates import TEMPLATES, catalog_entry, get_template_fields

pytestmark = pytest.mark.django_db


def test_catalog_has_26_templates_with_typed_fields():
    assert len(TEMPLATES) >= 26
    assert {
        "task-list",
        "assembly-minutes",
        "lesson-plan",
        "weekly-menu",
        "inventory",
        "cv",
        "video-script",
        "content-plan",
        "client-record",
        "moving-checklist",
    }.issubset(set(TEMPLATES))

    budget = catalog_entry("budget")
    assert budget["name"] == "Presupuesto"
    assert budget["sampleTitle"]
    field_keys = {field["key"] for field in budget["fields"]}
    assert {"period", "currency", "incomeTotal"}.issubset(field_keys)

    inventory = catalog_entry("inventory")
    items_field = next(field for field in inventory["fields"] if field["key"] == "items")
    assert items_field["type"] == "table"
    assert {column["key"] for column in items_field["columns"]} == {
        "product",
        "quantity",
        "unit",
        "minimum",
    }


def test_projection_sanitizes_generic_fields_and_tables():
    projection = sanitize_projection(
        {
            "schemaVersion": 1,
            "template": "budget",
            "title": "Presupuesto",
            "fields": {
                "servings": 4,
                "currency": "ARS",
                "incomeTotal": 125000.5,
                "period": "2026-01-01",
                "savingsGoal": -10,
                "items": [
                    {"product": "Harina", "quantity": "2", "unit": "kg", "minimum": "1"},
                    "invalid",
                ],
                "checklist": [{"id": "1", "text": "Comprar", "done": False}],
                "bad key": "drop",
                "flag": True,
            },
        }
    )
    fields = projection["fields"]
    assert fields["servings"] == 4
    assert fields["currency"] == "ARS"
    assert fields["incomeTotal"] == 125000.5
    assert fields["savingsGoal"] == -10
    assert fields["items"][0]["product"] == "Harina"
    assert fields["checklist"][0]["text"] == "Comprar"
    assert "bad key" not in fields
    assert fields["flag"] is True


def _create_document(client, title="Presupuesto", item_type="budget"):
    workspace = client.post("/api/v1/workspaces/", {"name": "Export"}, format="json").json()
    collection = client.get(f"/api/v1/workspaces/{workspace['id']}/collections/").json()[0]
    document = client.post(
        "/api/v1/documents/",
        {
            "workspace": workspace["id"],
            "collection": collection["id"],
            "title": title,
            "item_type": item_type,
        },
        format="json",
    ).json()
    return workspace, collection, document


def test_export_includes_structured_fields_and_tables(make_user, login_client):
    owner = make_user(email="export-rich@example.com")
    client = login_client(owner)
    workspace, _, document = _create_document(client, "Presupuesto <script>", "inventory")
    data = {
        "schemaVersion": 1,
        "template": "inventory",
        "title": "Presupuesto <script>",
        "fields": {
            "location": "Depósito central",
            "responsible": "Ana",
            "lastCount": "2026-02-01",
            "items": [
                {"product": "Harina", "quantity": "4", "unit": "kg", "minimum": "2"},
                {"product": "Azúcar", "quantity": "1", "unit": "kg", "minimum": "1"},
            ],
        },
        "bodyText": "Notas de control\nRevisar proveedores",
    }
    DocumentProjection.objects.update_or_create(
        document_id=document["id"],
        defaults={"data": data, "plain_text": "Notas de control Revisar proveedores"},
    )

    markdown = client.get(f"/api/v1/documents/{document['id']}/export/md/")
    assert markdown.status_code == 200
    content = markdown.content.decode("utf-8")
    assert "Depósito central" in content
    assert "| Producto |" in content
    assert "| Harina | 4 | kg | 2 |" in content

    html = client.get(f"/api/v1/documents/{document['id']}/export/html/")
    assert html.status_code == 200
    html_content = html.content.decode("utf-8")
    assert "Depósito central" in html_content
    assert "Harina" in html_content
    assert "<script>" not in html_content
    assert "&lt;script&gt;" in html_content

    csv_response = client.get(f"/api/v1/documents/{document['id']}/export/csv/")
    assert csv_response.status_code == 200
    csv_text = csv_response.content.decode("utf-8")
    assert "Producto" in csv_text
    assert "Harina" in csv_text

    pdf = client.get(f"/api/v1/documents/{document['id']}/export/pdf/")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")

    docx = client.get(f"/api/v1/documents/{document['id']}/export/docx/")
    assert docx.status_code == 200
    assert docx.content.startswith(b"PK")


def test_catalog_fields_helper_returns_template_schema():
    assert get_template_fields("cooking")
    assert get_template_fields("unknown-template") == []
