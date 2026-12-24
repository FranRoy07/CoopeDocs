ROLE_HIERARCHY: dict[str, int] = {
    "viewer": 1,
    "commenter": 2,
    "editor": 3,
    "owner": 4,
}


def effective_document_role(
    workspace_role: str | None,
    direct_role: str | None = None,
) -> str | None:
    candidates = [role for role in (workspace_role, direct_role) if role]
    if not candidates:
        return None
    unknown = [role for role in candidates if role not in ROLE_HIERARCHY]
    if unknown:
        raise ValueError(f"Rol desconocido: {unknown[0]}")
    return max(candidates, key=lambda role: ROLE_HIERARCHY[role])


def can_administer_workspace(role: str | None) -> bool:
    return role == "owner"


def can_manage_members(role: str | None) -> bool:
    return role == "owner"
