"""Provider SMTP — usa Django EmailMultiAlternatives ou config manual."""
import time
import smtplib
from django.core.mail import EmailMultiAlternatives
from django.conf import settings
from .base import BaseEmailProvider, EmailMessage, SendResult


class SMTPEmailProvider(BaseEmailProvider):
    """
    Provider SMTP.
    Se config explícita for passada, usa ela; caso contrário, usa as
    variáveis EMAIL_* do settings.py (Hostinger configurado no docker-compose).
    """

    def __init__(
        self,
        host: str | None = None,
        port: int | None = None,
        use_tls: bool | None = None,
        username: str | None = None,
        password: str | None = None,
        from_email: str | None = None,
        from_name: str | None = None,
    ):
        self._host     = host     or getattr(settings, "EMAIL_HOST",     "smtp.hostinger.com")
        self._port     = port     or getattr(settings, "EMAIL_PORT",     587)
        self._use_tls  = use_tls  if use_tls is not None else getattr(settings, "EMAIL_USE_TLS", True)
        self._username = username or getattr(settings, "EMAIL_HOST_USER",     "")
        self._password = password or getattr(settings, "EMAIL_HOST_PASSWORD", "")
        self._from     = from_email or getattr(settings, "DEFAULT_FROM_EMAIL", "NexusIA <support@nexusimulator.com>")
        self._name     = from_name or ""

    @property
    def provider_name(self) -> str:
        return "smtp"

    def _build_from(self, message: EmailMessage) -> str:
        name  = message.from_name  or self._name
        email = message.from_email or self._from
        if name:
            return f"{name} <{email}>"
        return email

    def send(self, message: EmailMessage) -> SendResult:
        start = time.monotonic()
        try:
            from_addr = self._build_from(message)
            msg = EmailMultiAlternatives(
                subject    = message.subject,
                body       = message.text or "",
                from_email = from_addr,
                to         = message.to,
                connection = self._get_connection(),
            )
            if message.reply_to:
                msg.extra_headers["Reply-To"] = message.reply_to
            msg.attach_alternative(message.html, "text/html")
            msg.send()
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=True, message_id=None, duration_ms=duration, http_status=250)
        except Exception as exc:
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=False, error=str(exc), duration_ms=duration)

    def test_connection(self) -> SendResult:
        start = time.monotonic()
        try:
            conn = self._get_connection()
            conn.open()
            conn.close()
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=True, duration_ms=duration, http_status=250)
        except Exception as exc:
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=False, error=str(exc), duration_ms=duration)

    SMTP_BACKEND = "django.core.mail.backends.smtp.EmailBackend"

    def _get_connection(self):
        from django.core.mail import get_connection

        # Respeita o EMAIL_BACKEND quando ele nao e SMTP (console em dev, locmem
        # nos testes): sem isso, rodar local ou testar mandaria e-mail de verdade.
        backend = getattr(settings, "EMAIL_BACKEND", self.SMTP_BACKEND)
        if backend != self.SMTP_BACKEND:
            return get_connection(backend=backend)

        return get_connection(
            backend  = self.SMTP_BACKEND,
            host     = self._host,
            port     = self._port,
            username = self._username,
            password = self._password,
            use_tls  = self._use_tls,
        )
