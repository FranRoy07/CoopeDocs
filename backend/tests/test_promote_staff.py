import pytest
from apps.accounts.models import User
from django.core.management import call_command
from django.core.management.base import CommandError

pytestmark = pytest.mark.django_db


def test_promote_staff_is_idempotent_and_revocable(make_user):
    user = make_user(email="staff-test@example.com", name="Staff Test")
    assert user.is_staff is False

    call_command("promote_staff", "staff-test@example.com")
    user.refresh_from_db()
    assert user.is_staff is True

    # Idempotente: no falla si ya es staff.
    call_command("promote_staff", "staff-test@example.com")
    user.refresh_from_db()
    assert user.is_staff is True

    call_command("promote_staff", "staff-test@example.com", revoke=True)
    user.refresh_from_db()
    assert user.is_staff is False


def test_promote_staff_rejects_unknown_or_inactive(make_user):
    with pytest.raises(CommandError):
        call_command("promote_staff", "no-existe@example.com")

    user = make_user(email="inactive-staff@example.com", name="Inactivo")
    User.objects.filter(pk=user.pk).update(is_active=False)
    with pytest.raises(CommandError):
        call_command("promote_staff", "inactive-staff@example.com")
