from email.charset import Charset, QP

from django.core.mail import EmailMessage


class QuotedPrintableEmailMessage(EmailMessage):
    """Mensaje de texto plano con cuerpo quoted-printable.

    Django 5.2 envía cuerpos UTF-8 cortos con ``8bit``. Algunos relays SMTP sin
    SMTPUTF8 sustituyen los bytes no ASCII por ``?``; forzar quoted-printable
    conserva tildes y ñ en invitaciones sin depender del relay.
    """

    def message(self):
        message = super().message()
        charset = Charset("utf-8")
        charset.header_encoding = QP
        charset.body_encoding = QP
        if "Content-Transfer-Encoding" in message:
            del message["Content-Transfer-Encoding"]
        message.set_payload(self.body, charset=charset)
        return message
