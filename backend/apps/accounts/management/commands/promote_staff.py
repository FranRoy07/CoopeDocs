from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User


class Command(BaseCommand):
    help = "Promueve (o revoca con --revoke) el acceso staff de una cuenta por correo."

    def add_arguments(self, parser):
        parser.add_argument("email", help="Correo de la cuenta a promover.")
        parser.add_argument(
            "--revoke",
            action="store_true",
            help="Quita is_staff en lugar de otorgarlo.",
        )

    def handle(self, *args, **options):
        email = str(options["email"]).strip().lower()
        desired = not options["revoke"]
        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist as exc:
            raise CommandError(f"No existe una cuenta con el correo {email}.") from exc
        if not user.is_active:
            raise CommandError("La cuenta está inactiva; no se puede cambiar su rol staff.")
        if user.is_staff == desired:
            state = "ya es staff" if desired else "ya no es staff"
            self.stdout.write(f"{user.email}: {state} (sin cambios).")
            return
        user.is_staff = desired
        user.save(update_fields=["is_staff", "updated_at"])
        action = "promovida a staff" if desired else "revocada de staff"
        self.stdout.write(self.style.SUCCESS(f"Cuenta {user.email} {action}."))
