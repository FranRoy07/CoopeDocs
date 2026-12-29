import uuid

from django.db import IntegrityError, transaction
from django.utils.text import slugify

from apps.workspaces.models import Workspace, WorkspaceMembership, WorkspaceRole

SLUG_MAX_LENGTH = 120


def _slug_with_suffix(base: str, suffix: int) -> str:
    if suffix == 1:
        return base
    tail = f"-{suffix}"
    head = base[: SLUG_MAX_LENGTH - len(tail)].rstrip("-") or "workspace"
    return f"{head}{tail}"


def create_workspace_with_owner(*, owner, name: str) -> Workspace:
    base = slugify(name)[:SLUG_MAX_LENGTH].strip("-") or "workspace"
    with transaction.atomic():
        for suffix in range(1, 101):
            slug = _slug_with_suffix(base, suffix)
            if Workspace.objects.filter(slug=slug).exists():
                continue
            try:
                with transaction.atomic():
                    workspace = Workspace.objects.create(
                        name=name,
                        slug=slug,
                        owner=owner,
                    )
            except IntegrityError:
                continue
            WorkspaceMembership.objects.create(
                workspace=workspace,
                user=owner,
                role=WorkspaceRole.OWNER,
            )
            from apps.documents.models import Collection

            Collection.objects.get_or_create(
                workspace=workspace,
                name="General",
                defaults={
                    "template_key": "free",
                    "template_version": 1,
                    "theme_key": "plain",
                    "layout_key": "document",
                },
            )
            return workspace

        slug = f"{base[:100].rstrip('-') or 'workspace'}-{uuid.uuid4().hex[:10]}"
        workspace = Workspace.objects.create(name=name, slug=slug, owner=owner)
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=owner,
            role=WorkspaceRole.OWNER,
        )
        from apps.documents.models import Collection

        Collection.objects.get_or_create(
            workspace=workspace,
            name="General",
            defaults={
                "template_key": "free",
                "template_version": 1,
                "theme_key": "plain",
                "layout_key": "document",
            },
        )
        return workspace


def delete_workspace(workspace: Workspace) -> None:
    """Elimina un workspace y sus documentos respetando las FK PROTECT de colecciones."""
    from apps.documents.models import Document

    with transaction.atomic():
        Document.objects.filter(workspace_id=workspace.pk).delete()
        workspace.delete()
