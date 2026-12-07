"""
Assinatura padrao do NexusIA, aplicada em TODOS os e-mails que saem do sistema.

Um unico lugar define o rodape (marca, site, suporte e aviso legal), e os dois
caminhos de envio chamam ``apply``:

  - ``emails.services.email_service.EmailService.send_raw`` (templates,
    automacoes, campanhas e o comunicado do admin);
  - ``accounts.email_utils.send_html_email`` (boas-vindas, recuperacao de senha,
    avisos do Premium e os e-mails de teste).

``apply`` e idempotente: a marca ``SIGNATURE_MARKER`` impede assinatura dobrada
se a mensagem passar por mais de um caminho.
"""
from __future__ import annotations

import re

from django.conf import settings
from django.utils import timezone

SIGNATURE_MARKER = "<!--nexusia-assinatura-->"
TEXT_MARKER = "-- NexusIA --"

BRAND = "NexusIA"
TAGLINE = "Plataforma de simulados com inteligência artificial"
LEGAL = "Você recebeu este e-mail porque tem uma conta no NexusIA."

_BODY_CLOSE_RE = re.compile(r"</body\s*>", re.IGNORECASE)


def _site() -> str:
    return (getattr(settings, "FRONTEND_URL", "") or "https://nexusimulator.com").rstrip("/")


def _support() -> str:
    """E-mail de suporte: SUPPORT_EMAIL, ou o endereco do DEFAULT_FROM_EMAIL."""
    direct = getattr(settings, "SUPPORT_EMAIL", "")
    if direct:
        return direct
    sender = getattr(settings, "DEFAULT_FROM_EMAIL", "") or ""
    match = re.search(r"<([^>]+)>", sender)
    if match:
        return match.group(1).strip()
    return sender.strip() or "support@nexusimulator.com"


def _domain(url: str) -> str:
    return re.sub(r"^https?://", "", url).rstrip("/")


def signature_html() -> str:
    """Bloco HTML da assinatura (estilos inline: clientes de e-mail ignoram CSS)."""
    site = _site()
    support = _support()
    ano = timezone.localtime(timezone.now()).year
    fonte = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
    return f"""{SIGNATURE_MARKER}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:transparent;">
  <tr><td align="center" style="padding:24px 16px 32px;">
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:580px;border-collapse:collapse;">
      <tr><td style="border-top:1px solid #e2e8f0;padding-top:20px;text-align:center;font-family:{fonte};">
        <p style="margin:0 0 3px;font-size:15px;font-weight:700;color:#4c1d95;">{BRAND}</p>
        <p style="margin:0 0 12px;font-size:12px;color:#64748b;">{TAGLINE}</p>
        <p style="margin:0 0 12px;font-size:12px;color:#64748b;">
          <a href="{site}" style="color:#6d28d9;text-decoration:none;font-weight:600;">{_domain(site)}</a>
          &nbsp;·&nbsp;
          <a href="mailto:{support}" style="color:#6d28d9;text-decoration:none;">{support}</a>
        </p>
        <p style="margin:0;font-size:11px;line-height:1.6;color:#94a3b8;">
          {LEGAL}<br />© {ano} {BRAND}. Todos os direitos reservados.
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>"""


def signature_text() -> str:
    """Versao em texto puro, para o corpo alternativo da mensagem."""
    site = _site()
    ano = timezone.localtime(timezone.now()).year
    return (
        f"{TEXT_MARKER}\n"
        f"{BRAND} — {TAGLINE}\n"
        f"{_domain(site)} · {_support()}\n"
        f"{LEGAL}\n"
        f"© {ano} {BRAND}. Todos os direitos reservados."
    )


def apply_html(html: str) -> str:
    """Insere a assinatura antes de ``</body>`` (ou no fim, se for um fragmento)."""
    if not html or SIGNATURE_MARKER in html:
        return html
    bloco = signature_html()
    matches = list(_BODY_CLOSE_RE.finditer(html))
    if matches:
        corte = matches[-1].start()
        return f"{html[:corte]}\n{bloco}\n{html[corte:]}"
    return f"{html}\n{bloco}"


def apply_text(text: str) -> str:
    """Acrescenta a assinatura ao corpo em texto puro (se houver um)."""
    if not text or TEXT_MARKER in text:
        return text
    return f"{text.rstrip()}\n\n{signature_text()}"


def apply(html: str, text: str = "") -> tuple[str, str]:
    """Devolve (html, texto) com a assinatura aplicada nos dois."""
    return apply_html(html), apply_text(text)
