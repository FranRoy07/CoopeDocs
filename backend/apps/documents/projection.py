from typing import Any

MAX_TITLE_LENGTH = 240
MAX_PLAIN_TEXT_LENGTH = 50000
MAX_CATEGORIES = 50
MAX_CATEGORY_LENGTH = 80
MAX_INGREDIENTS = 500
MAX_STEPS = 500


def clean_text(value: Any, max_length: int) -> str:
    if not isinstance(value, str):
        return ""
    return value[:max_length]


def clean_integer(value: Any, minimum: int = 0, maximum: int = 100000) -> int | None:
    if isinstance(value, bool):
        return None
    if not isinstance(value, int):
        return None
    if value < minimum or value > maximum:
        return None
    return value


def sanitize_projection(data: dict[str, Any] | None) -> dict[str, Any]:
    source = data if isinstance(data, dict) else {}
    fields = source.get("fields")
    fields = fields if isinstance(fields, dict) else {}
    categories = source.get("categories")
    categories = categories if isinstance(categories, list) else []
    ingredients = source.get("ingredients")
    ingredients = ingredients if isinstance(ingredients, list) else []
    steps = source.get("steps")
    steps = steps if isinstance(steps, list) else []

    clean_categories = []
    for category in categories[:MAX_CATEGORIES]:
        if isinstance(category, str):
            clean_categories.append(clean_text(category, MAX_CATEGORY_LENGTH))

    clean_ingredients = []
    for item in ingredients[:MAX_INGREDIENTS]:
        if not isinstance(item, dict):
            continue
        amount = clean_integer(item.get("amount"), 0, 100000)
        clean_ingredients.append(
            {
                "id": clean_text(item.get("id"), 64),
                "order": clean_text(item.get("order"), 64),
                "amount": amount,
                "unit": clean_text(item.get("unit"), 32),
                "name": clean_text(item.get("name"), 240),
                "note": clean_text(item.get("note"), 500),
            }
        )

    clean_steps = []
    for item in steps[:MAX_STEPS]:
        if not isinstance(item, dict):
            continue
        clean_steps.append(
            {
                "id": clean_text(item.get("id"), 64),
                "order": clean_text(item.get("order"), 64),
                "duration": clean_integer(item.get("duration"), 0, 100000),
                "bodyText": clean_text(item.get("bodyText"), MAX_PLAIN_TEXT_LENGTH),
            }
        )

    return {
        "schemaVersion": clean_integer(source.get("schemaVersion"), 1, 100) or 1,
        "template": clean_text(source.get("template"), 64),
        "title": clean_text(source.get("title"), MAX_TITLE_LENGTH),
        "descriptionText": clean_text(
            source.get("descriptionText"),
            MAX_PLAIN_TEXT_LENGTH,
        ),
        "fields": {
            "servings": clean_integer(fields.get("servings"), 1, 100000),
            "prepMinutes": clean_integer(fields.get("prepMinutes"), 0, 100000),
            "cookMinutes": clean_integer(fields.get("cookMinutes"), 0, 100000),
            "cover": clean_text(fields.get("cover"), 512),
        },
        "categories": clean_categories,
        "ingredients": clean_ingredients,
        "steps": clean_steps,
        "bodyText": clean_text(source.get("bodyText"), MAX_PLAIN_TEXT_LENGTH),
    }
