"""
EmailService — ponto central de envio de emails no NexusIA.

Uso básico:
    from emails.services.email_service import EmailService

    EmailService.send_raw(to='user@email.com', subject='Olá', html='<p>Olá!</p>')
    EmailService.send_template('boas_vindas', to='user@email.com', context={'nome': 'João', 'email': 'user@email.com'})
    EmailService.trigger_automation('user_registered', user=user, context={...})
"""
from __future__ import annotations
import logging
import traceback
from typing import Optional
from django.utils import timezone
from .. import signature
from .base import BaseEmailProvider, EmailMessage, SendResult
from .smtp_provider import SMTPEmailProvider

logger = logging.getLogger("emails")


class EmailService:
    """
    Serviço centralizado de email.
    Seleciona automaticamente o provider ativo no banco de dados.
    Fallback: SMTP via settings.py (Hostinger).
    """

    # ── Provider resolution ───────────────────────────────────────────────────

    @classmethod
    def _get_provider(cls) -> BaseEmailProvider:
        """Retorna o provider ativo configurado no banco, ou SMTP padrão."""
        try:
            from emails.models import EmailProvider as ProviderModel
            cfg = ProviderModel.objects.filter(is_active=True).first()
            if cfg:
                return cls._build_provider(cfg)
        except Exception:
            pass
        return SMTPEmailProvider()  # fallback — usa settings.py

    @classmethod
    def _build_provider(cls, cfg) -> BaseEmailProvider:
        if cfg.provider_type == "smtp":
            return SMTPEmailProvider(
                host      = cfg.smtp_host or None,
                port      = cfg.smtp_port or None,
                use_tls   = cfg.smtp_use_tls,
                username  = cfg.smtp_username or None,
                password  = cfg.smtp_password or None,
                from_email = cfg.from_email or None,
                from_name  = cfg.from_name or None,
            )
        if cfg.provider_type == "resend":
            from .resend_provider import ResendEmailProvider
            return ResendEmailProvider(
                api_key    = cfg.api_key,
                from_email = cfg.from_email,
                from_name  = cfg.from_name,
            )
        # Outros providers: fallback para SMTP
        return SMTPEmailProvider()

    # ── Core send ─────────────────────────────────────────────────────────────

    @classmethod
    def send_raw(
        cls,
        to: str | list[str],
        subject: str,
        html: str,
        text: str = "",
        from_email: Optional[str] = None,
        from_name:  Optional[str] = None,
        reply_to:   Optional[str] = None,
        template=None,
    ) -> SendResult:
        """
        Envia um email imediatamente e registra histórico + log.
        Retorna SendResult com success=True/False.
        """
        if isinstance(to, str):
            to = [to]

        # Assinatura padrao do NexusIA em todo e-mail que sai daqui.
        html, text = signature.apply(html, text)

        provider = cls._get_provider()
        message  = EmailMessage(
            to         = to,
            subject    = subject,
            html       = html,
            text       = text,
            from_email = from_email,
            from_name  = from_name,
            reply_to   = reply_to,
        )

        result = provider.send(message)
        cls._record(provider, message, result, template=template)
        return result

    # ── Template-based send ───────────────────────────────────────────────────

    @classmethod
    def send_template(
        cls,
        template_slug: str,
        to: str | list[str],
        context: dict | None = None,
        subject_override: Optional[str] = None,
    ) -> SendResult:
        """
        Envia email usando um template cadastrado no banco ou built-in.
        As variáveis em {{ nome }} são substituídas pelo context.
        """
        context = context or {}
        template = cls._load_template(template_slug)

        if template:
            html    = cls._render(template.html_content, context)
            text    = cls._render(template.text_content, context) if template.text_content else ""
            subject = subject_override or cls._render(template.subject, context)
            return cls.send_raw(to=to, subject=subject, html=html, text=text, template=template)

        # Fallback: built-in (para não quebrar accounts/ durante transição)
        try:
            from accounts.email_utils import (
                email_boas_vindas, email_recuperacao_senha,
                email_convite_simulado, email_novo_admin, send_html_email,
            )
            _builtins = {
                "boas_vindas": lambda ctx: email_boas_vindas(ctx.get("nome",""), ctx.get("email","")),
                "recuperacao_senha": lambda ctx: email_recuperacao_senha(ctx.get("nome",""), ctx.get("reset_link","")),
                "convite_simulado": lambda ctx: email_convite_simulado(
                    ctx.get("nome_convidado",""), ctx.get("nome_criador",""),
                    ctx.get("titulo_simulado",""), ctx.get("link",""),
                ),
                "novo_admin": lambda ctx: email_novo_admin(ctx.get("nome",""), ctx.get("email",""), ctx.get("senha_temp")),
            }
            if template_slug in _builtins:
                subj, txt, htm = _builtins[template_slug](context)
                if isinstance(to, str):
                    to = [to]
                ok, err = send_html_email(subj, txt, htm, to)
                return SendResult(success=ok, error=err or None)
        except Exception as exc:
            logger.warning("EmailService: built-in fallback falhou: %s", exc)

        return SendResult(success=False, error=f"Template '{template_slug}' não encontrado")

    # ── Automation trigger ────────────────────────────────────────────────────

    @classmethod
    def trigger_automation(
        cls,
        event: str,
        to_email: str,
        to_name: str = "",
        context: dict | None = None,
    ) -> SendResult:
        """
        Dispara a automação configurada para o evento, se ativa.
        """
        context = context or {}
        try:
            from emails.models import EmailAutomation
            auto = EmailAutomation.objects.filter(event=event, status="active").select_related("template").first()
            if not auto or not auto.template:
                return SendResult(success=False, error=f"Automação '{event}' não configurada ou sem template")

            subject = auto.subject_override or auto.template.subject
            subject = cls._render(subject, context)
            html    = cls._render(auto.template.html_content, context)
            text    = cls._render(auto.template.text_content, context) if auto.template.text_content else ""

            result = cls.send_raw(
                to         = to_email,
                subject    = subject,
                html       = html,
                text       = text,
                from_email = auto.from_email_override or None,
                template   = auto.template,
            )
            # Atualiza contagem
            EmailAutomation.objects.filter(pk=auto.pk).update(
                sent_count=auto.sent_count + 1,
                last_triggered_at=timezone.now(),
            )
            return result
        except Exception as exc:
            logger.error("EmailService.trigger_automation error: %s\n%s", exc, traceback.format_exc())
            return SendResult(success=False, error=str(exc))

    # ── Test connection ───────────────────────────────────────────────────────

    @classmethod
    def test_provider(cls, provider_config=None) -> SendResult:
        """Testa a conexão do provider (objeto EmailProvider ou config ativa)."""
        if provider_config:
            provider = cls._build_provider(provider_config)
        else:
            provider = cls._get_provider()
        return provider.test_connection()

    # ── Helpers ───────────────────────────────────────────────────────────────

    @classmethod
    def _load_template(cls, slug: str):
        try:
            from emails.models import EmailTemplate
            return EmailTemplate.objects.filter(slug=slug, status="active").first()
        except Exception:
            return None

    @staticmethod
    def _render(template_str: str, context: dict) -> str:
        """Substitui {{variavel}} e {{variavel.campo}} por valores do context."""
        import re
        def replace(match):
            key = match.group(1).strip()
            parts = key.split(".")
            val = context
            for p in parts:
                if isinstance(val, dict):
                    val = val.get(p, "")
                else:
                    val = getattr(val, p, "")
            return str(val) if val is not None else ""
        return re.sub(r"\{\{(.+?)\}\}", replace, template_str)

    @classmethod
    def _record(
        cls,
        provider: BaseEmailProvider,
        message:  EmailMessage,
        result:   SendResult,
        template=None,
    ):
        """Persiste histórico + log de forma silenciosa (não quebra o fluxo)."""
        try:
            from emails.models import EmailHistory, EmailLog
            event_type = "send_success" if result.success else "send_failure"

            for addr in message.to:
                hist = EmailHistory.objects.create(
                    to_email            = addr,
                    subject             = message.subject,
                    provider            = provider.provider_name,
                    provider_message_id = result.message_id or "",
                    status              = "sent" if result.success else "failed",
                    template            = template,
                    error               = result.error or "",
                )
                EmailLog.objects.create(
                    history_item     = hist,
                    event_type       = event_type,
                    provider         = provider.provider_name,
                    request_id       = result.message_id or "",
                    request_payload  = {"to": addr, "subject": message.subject},
                    response_payload = result.raw_response or {},
                    http_status      = result.http_status,
                    duration_ms      = result.duration_ms,
                    error            = result.error or "",
                )
        except Exception as exc:
            logger.warning("EmailService._record falhou silenciosamente: %s", exc)
