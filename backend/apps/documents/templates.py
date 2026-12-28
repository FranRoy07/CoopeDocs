import json
from pathlib import Path

from rest_framework.exceptions import ValidationError

COMPONENTS: dict[str, dict] = {
    "title": {
        "key": "title",
        "name": "Título",
        "scope": "item",
        "required": True,
        "defaultEnabled": True,
        "fields": ["title"],
        "settingsSchema": {},
    },
    "body": {
        "key": "body",
        "name": "Cuerpo de texto",
        "scope": "item",
        "required": True,
        "defaultEnabled": True,
        "fields": ["bodyText"],
        "settingsSchema": {},
    },
    "cover": {
        "key": "cover",
        "name": "Imagen de portada",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["fields.cover"],
        "settingsSchema": {
            "showAltText": {"type": "boolean", "default": False},
        },
    },
    "servings": {
        "key": "servings",
        "name": "Porciones",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["fields.servings"],
        "settingsSchema": {},
    },
    "prepMinutes": {
        "key": "prepMinutes",
        "name": "Tiempo de preparación",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["fields.prepMinutes"],
        "settingsSchema": {},
    },
    "cookMinutes": {
        "key": "cookMinutes",
        "name": "Tiempo de cocción",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["fields.cookMinutes"],
        "settingsSchema": {},
    },
    "categories": {
        "key": "categories",
        "name": "Categorías",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["categories"],
        "settingsSchema": {},
    },
    "ingredients": {
        "key": "ingredients",
        "name": "Lista de ingredientes",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["ingredients"],
        "settingsSchema": {
            "scalableServings": {"type": "boolean", "default": True},
        },
    },
    "steps": {
        "key": "steps",
        "name": "Pasos de preparación",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["steps"],
        "settingsSchema": {
            "showDurations": {"type": "boolean", "default": True},
        },
    },
    "recipe-gallery": {
        "key": "recipe-gallery",
        "name": "Galería de recetas",
        "scope": "collection",
        "required": False,
        "defaultEnabled": False,
        "fields": ["cover"],
        "settingsSchema": {
            "columns": {"type": "integer", "min": 1, "max": 6, "default": 3},
        },
    },
    "category-filter": {
        "key": "category-filter",
        "name": "Filtro por categoría",
        "scope": "collection",
        "required": False,
        "defaultEnabled": False,
        "fields": ["categories"],
        "settingsSchema": {},
    },
    "character-sheet": {
        "key": "character-sheet",
        "name": "Ficha de personaje",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["attributes"],
        "settingsSchema": {
            "showTypes": {"type": "boolean", "default": True},
        },
    },
    "relation-list": {
        "key": "relation-list",
        "name": "Relaciones y referencias inversas",
        "scope": "item",
        "required": False,
        "defaultEnabled": True,
        "fields": ["relations"],
        "settingsSchema": {
            "showIncoming": {"type": "boolean", "default": True},
        },
    },
    "article-index": {
        "key": "article-index",
        "name": "Índice de artículos",
        "scope": "collection",
        "required": False,
        "defaultEnabled": False,
        "fields": ["title"],
        "settingsSchema": {
            "sort": {"type": "enum", "values": ("title", "updated"), "default": "title"},
        },
    },
}

TEMPLATES = {
    "free": {
        "key": "free",
        "name": "Documento libre",
        "description": "Un lienzo en blanco para escribir lo que necesites.",
        "icon": "📄",
        "category": "General",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": (
            "title",
            "body",
        ),
    },
    "cooking": {
        "key": "cooking",
        "name": "Receta",
        "description": "Ingredientes, pasos y tiempos para cocinar y compartir.",
        "icon": "🍳",
        "category": "Cocina",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("recipe-default", "recipe-wide"),
        "components": (
            "title",
            "body",
            "cover",
            "servings",
            "prepMinutes",
            "cookMinutes",
            "categories",
            "ingredients",
            "steps",
            "recipe-gallery",
            "category-filter",
        ),
    },
    "wiki": {
        "key": "wiki",
        "name": "Wiki / ficha",
        "description": "Artículos conectados con campos y relaciones entre fichas.",
        "icon": "🧩",
        "category": "Conocimiento",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("wiki-default", "wiki-wide"),
        "components": (
            "title",
            "body",
            "cover",
            "categories",
            "character-sheet",
            "relation-list",
            "article-index",
        ),
    },
    "meeting-notes": {
        "key": "meeting-notes",
        "name": "Notas de reunión",
        "description": "Agenda, acuerdos y pendientes en un formato claro.",
        "icon": "📝",
        "category": "Trabajo",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "categories"),
    },
    "student-notes": {
        "key": "student-notes",
        "name": "Apuntes de estudio",
        "description": "Resumen de clases, ideas clave y material de repaso.",
        "icon": "🎓",
        "category": "Estudio",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories", "character-sheet"),
    },
    "project-brief": {
        "key": "project-brief",
        "name": "Brief de proyecto",
        "description": "Objetivos, alcance y detalles para arrancar un proyecto.",
        "icon": "📌",
        "category": "Trabajo",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories", "character-sheet"),
    },
    "letter": {
        "key": "letter",
        "name": "Carta / documento formal",
        "description": "Una carta prolija para trámites, trabajo o comunicación formal.",
        "icon": "✉️",
        "category": "Documentos",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body"),
    },
    "birthday-card": {
        "key": "birthday-card",
        "name": "Tarjeta de cumpleaños",
        "description": "Un mensaje especial con portada y dedicatoria.",
        "icon": "🎂",
        "category": "Personal",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories"),
    },
    "game-guide": {
        "key": "game-guide",
        "name": "Guía de juego",
        "description": "Personajes, objetos y estrategias con fichas y relaciones.",
        "icon": "🎮",
        "category": "Gaming",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("wiki-default", "wiki-wide"),
        "components": (
            "title",
            "body",
            "cover",
            "categories",
            "character-sheet",
            "relation-list",
            "article-index",
        ),
    },
    "travel-plan": {
        "key": "travel-plan",
        "name": "Plan de viaje",
        "description": "Itinerario, lugares y datos útiles para tu próximo viaje.",
        "icon": "🧳",
        "category": "Personal",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories", "character-sheet", "steps"),
    },
    "reading-journal": {
        "key": "reading-journal",
        "name": "Diario de lectura",
        "description": "Registra libros, ideas y citas que quieres recordar.",
        "icon": "📚",
        "category": "Estudio",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories", "character-sheet"),
    },
    "fitness-log": {
        "key": "fitness-log",
        "name": "Rutina / bienestar",
        "description": "Planifica rutinas, metas y seguimiento personal.",
        "icon": "💪",
        "category": "Personal",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "categories", "character-sheet", "steps"),
    },
    "product-catalog": {
        "key": "product-catalog",
        "name": "Catálogo de productos",
        "description": "Fichas con fotos, categorías y detalles de productos.",
        "icon": "🛍️",
        "category": "Trabajo",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("wiki-default", "wiki-wide"),
        "components": (
            "title",
            "body",
            "cover",
            "categories",
            "character-sheet",
            "article-index",
            "category-filter",
        ),
    },
    "budget": {
        "key": "budget",
        "name": "Presupuesto",
        "description": "Ingresos, gastos y seguimiento para ordenar tus finanzas.",
        "icon": "💶",
        "category": "Finanzas",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "categories", "character-sheet"),
    },
    "event-plan": {
        "key": "event-plan",
        "name": "Plan de evento",
        "description": "Organiza invitados, cronograma y tareas de un evento.",
        "icon": "🎉",
        "category": "Eventos",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "cover", "categories", "steps"),
    },
    "habit-tracker": {
        "key": "habit-tracker",
        "name": "Seguimiento de hábitos",
        "description": "Metas, hábitos diarios y notas de progreso personal.",
        "icon": "🌱",
        "category": "Bienestar",
        "version": 1,
        "themes": ("plain", "warm"),
        "layouts": ("document",),
        "components": ("title", "body", "categories", "character-sheet"),
    },
}

_CATALOG_PATH = Path(__file__).with_name("templates_catalog.json")
TEMPLATE_CATALOG = json.loads(_CATALOG_PATH.read_text(encoding="utf-8"))
_DEFAULT_COMPONENTS = ("title", "body", "cover", "categories", "character-sheet")


def _apply_catalog_metadata() -> None:
    """La metadata visible de plantillas vive en templates_catalog.json (fuente única)."""
    for key, meta in TEMPLATE_CATALOG.get("templates", {}).items():
        entry = TEMPLATES.get(key)
        if entry is None:
            entry = {
                "key": key,
                "name": meta["name"],
                "description": meta.get("description", ""),
                "icon": meta.get("icon", "📄"),
                "category": meta.get("category", "General"),
                "version": 1,
                "themes": ("plain", "warm"),
                "layouts": ("document",),
                "components": list(_DEFAULT_COMPONENTS),
            }
            TEMPLATES[key] = entry
        entry["name"] = meta.get("name", entry.get("name", key))
        entry["description"] = meta.get("description", entry.get("description", ""))
        entry["icon"] = meta.get("icon", entry.get("icon", "📄"))
        entry["category"] = meta.get("category", entry.get("category", "General"))
        entry["sampleTitle"] = meta.get("sampleTitle", entry.get("name", key))
        entry["fields"] = meta.get("fields", [])


_apply_catalog_metadata()


def get_template_fields(template_key: str) -> list[dict]:
    entry = TEMPLATES.get(template_key)
    if entry is None:
        return []
    return list(entry.get("fields", []))


CONFIG_SCHEMA_VERSION = 1
ATTRIBUTE_TYPES = ("text", "number", "boolean", "date")


def get_template(template_key: str) -> dict | None:
    return TEMPLATES.get(template_key)


def validate_collection_design(template_key: str, theme_key: str, layout_key: str) -> bool:
    template = get_template(template_key)
    if template is None:
        return False
    return theme_key in template["themes"] and layout_key in template["layouts"]


def default_settings(component_key: str) -> dict:
    spec = COMPONENTS[component_key]
    return {
        key: rule["default"] for key, rule in spec["settingsSchema"].items() if "default" in rule
    }


def default_design(template_key: str) -> dict:
    template = get_template(template_key)
    if template is None:
        raise ValidationError({"template_key": ["La plantilla no existe."]})
    components = []
    for order, key in enumerate(template["components"], start=1):
        spec = COMPONENTS[key]
        components.append(
            {
                "type": key,
                "enabled": spec["defaultEnabled"] or spec["required"],
                "order": order,
                "settings": default_settings(key),
            }
        )
    return {"schemaVersion": CONFIG_SCHEMA_VERSION, "components": components}


def catalog_entry(template_key: str) -> dict:
    template = get_template(template_key)
    if template is None:
        raise ValidationError({"template_key": ["La plantilla no existe."]})
    return {
        **template,
        "fields": get_template_fields(template_key),
        "defaultTheme": template["themes"][0],
        "defaultLayout": template["layouts"][0],
        "componentSpecs": [COMPONENTS[key] for key in template["components"]],
        "defaultDesign": default_design(template_key),
    }


def _validate_settings(component_key: str, settings: object) -> dict:
    spec = COMPONENTS[component_key]
    schema = spec["settingsSchema"]
    if not isinstance(settings, dict):
        raise ValidationError({"config": [f"settings inválidos para {component_key}."]})
    unknown = set(settings) - set(schema)
    if unknown:
        raise ValidationError(
            {"config": [f"Claves de ajustes desconocidas en {component_key}: {sorted(unknown)}."]}
        )
    clean: dict = {}
    for key, rule in schema.items():
        value = settings.get(key, rule.get("default"))
        kind = rule["type"]
        if kind == "boolean":
            if not isinstance(value, bool):
                raise ValidationError({"config": [f"{component_key}.{key} debe ser booleano."]})
        elif kind == "integer":
            if isinstance(value, bool) or not isinstance(value, int):
                raise ValidationError({"config": [f"{component_key}.{key} debe ser entero."]})
            if value < rule["min"] or value > rule["max"]:
                raise ValidationError({"config": [f"{component_key}.{key} está fuera de rango."]})
        elif kind == "enum":
            if value not in rule["values"]:
                raise ValidationError({"config": [f"{component_key}.{key} no es válido."]})
        elif kind == "string":
            if not isinstance(value, str) or len(value) > rule.get("maxLength", 80):
                raise ValidationError({"config": [f"{component_key}.{key} no es válido."]})
        clean[key] = value
    return clean


def validate_collection_config(template_key: str, config: object) -> dict:
    if config in (None, {}):
        return default_design(template_key)
    template = get_template(template_key)
    if template is None:
        raise ValidationError({"template_key": ["La plantilla no existe."]})
    if not isinstance(config, dict):
        raise ValidationError({"config": ["La configuración debe ser un objeto."]})
    if set(config) != {"schemaVersion", "components"}:
        raise ValidationError({"config": ["La configuración contiene claves desconocidas."]})
    if config["schemaVersion"] != CONFIG_SCHEMA_VERSION or isinstance(
        config["schemaVersion"], bool
    ):
        raise ValidationError({"config": ["Versión de esquema no admitida."]})
    items = config["components"]
    if not isinstance(items, list) or not items:
        raise ValidationError({"config": ["La lista de componentes está vacía."]})

    allowed = set(template["components"])
    seen_types: set[str] = set()
    seen_orders: set[int] = set()
    clean_items: list[dict] = []
    for item in items:
        if not isinstance(item, dict) or set(item) != {"type", "enabled", "order", "settings"}:
            raise ValidationError({"config": ["Definición de componente inválida."]})
        component_key = item["type"]
        if component_key not in allowed or component_key not in COMPONENTS:
            raise ValidationError(
                {"config": [f"Componente desconocido o no permitido: {component_key}."]}
            )
        if component_key in seen_types:
            raise ValidationError({"config": [f"Componente duplicado: {component_key}."]})
        seen_types.add(component_key)
        enabled = item["enabled"]
        if not isinstance(enabled, bool):
            raise ValidationError({"config": ["enabled debe ser booleano."]})
        order = item["order"]
        if isinstance(order, bool) or not isinstance(order, int) or order < 1 or order > 1000:
            raise ValidationError({"config": ["order debe ser un entero positivo."]})
        if order in seen_orders:
            raise ValidationError({"config": ["No se permiten órdenes duplicados."]})
        seen_orders.add(order)
        clean_items.append(
            {
                "type": component_key,
                "enabled": enabled,
                "order": order,
                "settings": _validate_settings(component_key, item["settings"]),
            }
        )

    required = {key for key in template["components"] if COMPONENTS[key]["required"]}
    missing = required - seen_types
    if missing:
        raise ValidationError({"config": [f"Faltan componentes obligatorios: {sorted(missing)}."]})
    disabled = [
        item["type"] for item in clean_items if item["type"] in required and not item["enabled"]
    ]
    if disabled:
        raise ValidationError(
            {"config": [f"No se pueden desactivar componentes obligatorios: {sorted(disabled)}."]}
        )
    clean_items.sort(key=lambda item: item["order"])
    return {"schemaVersion": CONFIG_SCHEMA_VERSION, "components": clean_items}
