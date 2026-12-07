"""Provider Resend — usa a REST API v1 do Resend."""
import time
import requests
from .base import BaseEmailProvider, EmailMessage, SendResult

RESEND_API_URL = "https://api.resend.com/emails"


class ResendEmailProvider(BaseEmailProvider):
    """
    Provider Resend.
    Documentação: https://resend.com/docs/api-reference/emails/send-email
    """

    def __init__(
        self,
        api_key: str,
        from_email: str = "support@nexusimulator.com",
        from_name: str  = "NexusIA",
    ):
        self._api_key   = api_key
        self._from      = from_email
        self._name      = from_name

    @property
    def provider_name(self) -> str:
        return "resend"

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

    def _build_from(self, message: EmailMessage) -> str:
        name  = message.from_name  or self._name
        email = message.from_email or self._from
        return f"{name} <{email}>" if name else email

    def send(self, message: EmailMessage) -> SendResult:
        start = time.monotonic()
        payload = {
            "from":    self._build_from(message),
            "to":      message.to,
            "subject": message.subject,
            "html":    message.html,
        }
        if message.text:
            payload["text"] = message.text
        if message.reply_to:
            payload["reply_to"] = message.reply_to

        try:
            resp = requests.post(RESEND_API_URL, json=payload, headers=self._headers(), timeout=30)
            duration = int((time.monotonic() - start) * 1000)
            data = resp.json() if resp.content else {}
            if resp.status_code in (200, 201):
                return SendResult(
                    success=True,
                    message_id=data.get("id"),
                    http_status=resp.status_code,
                    duration_ms=duration,
                    raw_response=data,
                )
            return SendResult(
                success=False,
                error=data.get("message", resp.text),
                http_status=resp.status_code,
                duration_ms=duration,
                raw_response=data,
            )
        except Exception as exc:
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=False, error=str(exc), duration_ms=duration)

    def test_connection(self) -> SendResult:
        """Testa a API key verificando o endpoint de domínios."""
        start = time.monotonic()
        try:
            resp = requests.get(
                "https://api.resend.com/domains",
                headers=self._headers(),
                timeout=10,
            )
            duration = int((time.monotonic() - start) * 1000)
            if resp.status_code == 200:
                return SendResult(success=True, http_status=200, duration_ms=duration)
            return SendResult(success=False, http_status=resp.status_code, error=resp.text, duration_ms=duration)
        except Exception as exc:
            duration = int((time.monotonic() - start) * 1000)
            return SendResult(success=False, error=str(exc), duration_ms=duration)
