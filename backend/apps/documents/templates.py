TEMPLATES = {
    "free": {
        "key": "free",
        "name": "Documento libre",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("body", "title"),
    },
    "cooking": {
        "key": "cooking",
        "name": "Receta",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("recipe-default", "recipe-wide"),
        "components": (
            "body",
            "title",
            "cover",
            "servings",
            "prepMinutes",
            "cookMinutes",
            "categories",
            "ingredients",
            "steps",
        ),
    },
}


def get_template(template_key: str) -> dict | None:
    return TEMPLATES.get(template_key)


def validate_collection_design(template_key: str, theme_key: str, layout_key: str) -> bool:
    template = get_template(template_key)
    if template is None:
        return False
    return theme_key in template["themes"] and layout_key in template["layouts"]
