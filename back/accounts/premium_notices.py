"""
Avisos do plano Premium: e-mail de boas-vindas ao assinar e avisos de vencimento.

- Boas-vindas: disparado quando uma assinatura nova fica ativa (cartão, Pix ou app).
- Vencimento: tarefa diária (celery beat) avisa quem NÃO vai renovar sozinho
  (Pix, ou cartão/app com a renovação cancelada) quando faltam 15, 10, 5, 2 e 1 dia.

Cada aviso sai uma vez só: fica registrado em SubscriptionNotice.
"""
import logging
import math
from datetime import timedelta
from html import escape
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from .email_utils import send_html_email
from .models import Subscription, SubscriptionNotice

logger = logging.getLogger(__name__)

EXPIRY_NOTICE_DAYS = (15, 10, 5, 2, 1)

PLAN_LABELS = {'monthly': 'Mensal', 'quarterly': 'Trimestral', 'yearly': 'Anual'}
PLAN_PRICES = {'monthly': 'R$ 29,90', 'quarterly': 'R$ 79,90', 'yearly': 'R$ 299,90'}
GATEWAY_LABELS = {
    'stripe': 'Cartão de crédito',
    'stripe_pix': 'Pix',
    'google_play': 'Google Play (app)',
    'manual': 'Liberação manual',
}
FEATURES = [
    'Simulados personalizados ilimitados',
    'Quizzes ao vivo com ranking em tempo real',
    'Geração de questões com IA',
    'Gabarito comentado e análise de desempenho',
    'Plano de estudos inteligente',
    'Convide colegas e simule em grupo',
    'Histórico completo de resultados',
]

TZ = ZoneInfo('America/Sao_Paulo')
LIFETIME_YEAR = 2090

GOLD = '#d97706'
GOLD_LIGHT = '#fbbf24'
VIOLET = '#6d28d9'
TEXT = '#0f172a'
MUTED = '#64748b'
BORDER = '#e2e8f0'


# ── Regras ──────────────────────────────────────────────────────────────────

def renews_automatically(sub: Subscription) -> bool:
    return sub.gateway != 'stripe_pix' and sub.will_renew


def days_left(ends_at, now=None) -> int:
    """Dias que faltam, arredondando para cima (23h restantes = 1 dia)."""
    now = now or timezone.now()
    return max(0, math.ceil((ends_at - now).total_seconds() / 86400))


def notice_threshold(days: int):
    """Menor marco (15, 10, 5, 2, 1) que já foi alcançado, ou None se faltar mais."""
    reached = [d for d in EXPIRY_NOTICE_DAYS if days <= d]
    return min(reached) if reached else None


def _site() -> str:
    return getattr(settings, 'FRONTEND_URL', 'https://nexusimulator.com').rstrip('/')


def _fmt_date(dt) -> str:
    if not dt:
        return '—'
    if dt.year >= LIFETIME_YEAR:
        return 'Vitalício'
    return timezone.localtime(dt, TZ).strftime('%d/%m/%Y')


def _first_name(user) -> str:
    profile = getattr(user, 'profile', None) if hasattr(user, 'profile') else None
    name = ((getattr(profile, 'first_name', '') or '').strip()
            or (user.first_name or '').strip())
    return name.split(' ')[0] if name else (user.username or 'estudante')


# ── Layout do e-mail ────────────────────────────────────────────────────────

def _layout(preview: str, hero_title: str, hero_sub: str, body_html: str, accent: str = GOLD) -> str:
    """Layout com estilos inline (Gmail/Outlook ignoram boa parte do <style>)."""
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escape(hero_title)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f3ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;">{escape(preview)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f3ff;padding:40px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid {BORDER};box-shadow:0 8px 32px rgba(76,29,149,.10);">
        <tr><td style="background:linear-gradient(135deg,#4c1d95 0%,{VIOLET} 55%,{accent} 100%);background-color:{VIOLET};padding:40px 32px;text-align:center;">
          <div style="display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.18);color:#fff;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">&#128142; NexusIA Premium</div>
          <h1 style="margin:18px 0 6px;color:#ffffff;font-size:26px;line-height:1.25;font-weight:800;">{escape(hero_title)}</h1>
          <p style="margin:0;color:rgba(255,255,255,.85);font-size:15px;line-height:1.5;">{escape(hero_sub)}</p>
        </td></tr>
        <tr><td style="padding:36px 32px 28px;">
          {body_html}
        </td></tr>
      </table>
    </td></tr>
  </table>
  <!-- O rodape vem da assinatura padrao (emails/signature.py), aplicada no envio. -->
</body>
</html>"""


def _button(href: str, label: str, color: str = VIOLET) -> str:
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px auto;">'
        f'<tr><td style="border-radius:12px;background:{color};">'
        f'<a href="{href}" style="display:inline-block;padding:14px 34px;color:#ffffff;font-size:15px;'
        f'font-weight:700;text-decoration:none;border-radius:12px;">{escape(label)}</a>'
        f'</td></tr></table>'
    )


def _details(rows: list[tuple[str, str]]) -> str:
    cells = ''.join(
        f'<tr><td style="padding:10px 0;font-size:14px;color:{MUTED};border-bottom:1px solid {BORDER};">{escape(k)}</td>'
        f'<td style="padding:10px 0;font-size:14px;color:{TEXT};font-weight:700;text-align:right;border-bottom:1px solid {BORDER};">{escape(v)}</td></tr>'
        for k, v in rows
    )
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:#fffbeb;border:1px solid #fde68a;border-radius:14px;padding:6px 20px;margin:8px 0 24px;">{cells}</table>'
    )


def _subscription_rows(sub: Subscription) -> list[tuple[str, str]]:
    renews = renews_automatically(sub)
    rows = [('Plano', f'Premium {PLAN_LABELS.get(sub.plan, sub.plan or "")}'.strip())]
    if sub.gateway in ('stripe', 'stripe_pix') and sub.plan in PLAN_PRICES:
        rows.append(('Valor', PLAN_PRICES[sub.plan]))
    rows.append(('Pagamento', GATEWAY_LABELS.get(sub.gateway, sub.gateway or '—')))
    rows.append(('Início', _fmt_date(sub.starts_at or sub.created_at)))
    if sub.ends_at and sub.ends_at.year >= LIFETIME_YEAR:
        rows.append(('Validade', 'Vitalício'))
    elif renews:
        rows.append(('Próxima renovação', _fmt_date(sub.ends_at)))
    else:
        rows.append(('Acesso até', _fmt_date(sub.ends_at)))
    rows.append(('Renovação automática', 'Sim' if renews else 'Não'))
    return rows


# ── E-mails ─────────────────────────────────────────────────────────────────

def email_premium_boas_vindas(sub: Subscription, renewal: bool = False) -> tuple[str, str, str]:
    """(subject, text, html) do e-mail de boas-vindas ao Premium."""
    user = sub.user
    nome = escape(_first_name(user))
    renews = renews_automatically(sub)
    subject = ('Seu Premium foi renovado! 💎' if renewal
               else 'Parabéns! Você agora é NexusIA Premium 💎')
    hero = 'Premium renovado!' if renewal else f'Parabéns, {_first_name(user)}!'
    hero_sub = ('Obrigado por continuar com a gente.' if renewal
                else 'Seu plano Premium está ativo. Bons estudos!')

    if sub.ends_at and sub.ends_at.year >= LIFETIME_YEAR:
        regra = 'Seu acesso Premium não tem data para acabar.'
    elif renews:
        regra = (f'A renovação é automática em <strong>{_fmt_date(sub.ends_at)}</strong>. '
                 'Você pode cancelar quando quiser e o acesso continua até o fim do período pago.')
    else:
        regra = (f'Como o pagamento foi único, o acesso vale até <strong>{_fmt_date(sub.ends_at)}</strong>. '
                 'Vamos te avisar 15, 10, 5, 2 e 1 dia antes para você renovar sem perder nada.')

    features = ''.join(
        f'<tr><td style="padding:7px 0;font-size:14px;color:{TEXT};">'
        f'<span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;'
        f'border-radius:50%;background:#ede9fe;color:{VIOLET};font-size:12px;font-weight:800;margin-right:10px;">&#10003;</span>'
        f'{escape(f)}</td></tr>'
        for f in FEATURES
    )
    body = f"""
      <p style="margin:0 0 12px;font-size:18px;font-weight:800;color:{TEXT};">Olá, {nome}! &#127881;</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:{MUTED};">
        {'Sua assinatura foi renovada e' if renewal else 'Sua assinatura foi confirmada e'} todos os recursos
        Premium da NexusIA já estão liberados na sua conta. Confira os detalhes:
      </p>
      {_details(_subscription_rows(sub))}
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:{MUTED};">{regra}</p>
      <p style="margin:0 0 8px;font-size:15px;font-weight:800;color:{TEXT};">O que você desbloqueou</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">{features}</table>
      {_button(f'{_site()}/dashboard', 'Começar a estudar agora')}
      <p style="margin:0 0 24px;font-size:12px;line-height:1.6;color:#94a3b8;text-align:center;">
        Na plataforma, sua foto de perfil ganha um anel dourado e o menu mostra &ldquo;Plano premium&rdquo;.
      </p>
    """
    text_lines = [
        f'Olá, {_first_name(user)}!',
        'Seu plano Premium NexusIA foi renovado.' if renewal else 'Parabéns! Seu plano Premium NexusIA está ativo.',
        '',
        *[f'{k}: {v}' for k, v in _subscription_rows(sub)],
        '',
        'Recursos liberados:',
        *[f'- {f}' for f in FEATURES],
        '',
        f'Acesse: {_site()}/dashboard',
    ]
    html = _layout(subject, hero, hero_sub, body)
    return subject, '\n'.join(text_lines), html


def email_premium_vencendo(sub: Subscription, days: int) -> tuple[str, str, str]:
    """(subject, text, html) do aviso de vencimento."""
    user = sub.user
    nome = escape(_first_name(user))
    quando = 'amanhã' if days <= 1 else f'em {days} dias'
    subject = (f'Seu Premium acaba amanhã ⏳' if days <= 1
               else f'Faltam {days} dias para o fim do seu Premium')
    hero = 'Seu Premium acaba amanhã' if days <= 1 else f'Faltam {days} dias'
    hero_sub = f'O acesso Premium termina em {_fmt_date(sub.ends_at)}.'
    urgent = days <= 2
    accent = '#dc2626' if urgent else GOLD

    if sub.gateway == 'stripe_pix':
        motivo = 'Seu último pagamento foi via Pix, que não renova sozinho.'
    else:
        motivo = 'A renovação automática da sua assinatura está desligada.'

    body = f"""
      <p style="margin:0 0 12px;font-size:18px;font-weight:800;color:{TEXT};">Olá, {nome}!</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:{MUTED};">
        Seu plano Premium termina <strong style="color:{accent};">{quando}</strong>
        ({_fmt_date(sub.ends_at)}). {motivo} Renove para continuar com simulados ilimitados,
        questões geradas por IA, quizzes ao vivo e análise de desempenho.
      </p>
      {_details(_subscription_rows(sub))}
      <p style="margin:0 0 4px;font-size:14px;line-height:1.7;color:{MUTED};">
        Se renovar com Pix antes do fim, os dias que faltam são somados ao novo período: você não perde nada.
      </p>
      {_button(f'{_site()}/assinar', 'Renovar meu Premium', '#dc2626' if urgent else VIOLET)}
      <p style="margin:0 0 24px;font-size:12px;line-height:1.6;color:#94a3b8;text-align:center;">
        Depois do fim, sua conta continua ativa no plano gratuito, com seu histórico guardado.
      </p>
    """
    text = (
        f'Olá, {_first_name(user)}! Seu plano Premium NexusIA termina {quando} ({_fmt_date(sub.ends_at)}). '
        f'{motivo} Renove em {_site()}/assinar'
    )
    return subject, text, _layout(subject, hero, hero_sub, body, accent=accent)


# ── Envio ───────────────────────────────────────────────────────────────────

def _notify_in_app(user, ntype: str, title: str, body: str, link: str):
    from quizzes.models import Notification
    try:
        Notification.objects.create(user=user, type=ntype, title=title, body=body, link=link)
    except Exception:  # notificação nunca pode derrubar o pagamento
        logger.exception('Falha ao criar notificação %s para user=%s', ntype, user.pk)


def _claim_notice(sub: Subscription, kind: str, days_before: int):
    """Reserva o aviso; retorna None se ele já foi enviado antes."""
    try:
        with transaction.atomic():
            notice, created = SubscriptionNotice.objects.get_or_create(
                subscription=sub, kind=kind, days_before=days_before,
                period_ends_at=sub.ends_at,
            )
    except IntegrityError:  # duas execuções ao mesmo tempo
        return None
    return notice if created else None


def _send(notice: SubscriptionNotice, user, subject: str, text: str, html: str):
    if not user.email:
        notice.email_error = 'usuário sem e-mail'
    else:
        ok, err = send_html_email(subject, text, html, [user.email])
        notice.email_sent = ok
        notice.email_error = err or ''
        if not ok:
            logger.warning('E-mail Premium (%s) falhou para user=%s: %s', notice.kind, user.pk, err)
    notice.save(update_fields=['email_sent', 'email_error', 'updated_at'])


def send_welcome(subscription_id) -> bool:
    """Envia boas-vindas ao Premium (e-mail + notificação). Idempotente."""
    sub = Subscription.objects.select_related('user').filter(pk=subscription_id).first()
    if not sub or not sub.is_active:
        return False
    notice = _claim_notice(sub, SubscriptionNotice.KIND_WELCOME, 0)
    if not notice:
        return False

    user = sub.user
    renewal = Subscription.objects.filter(user=user).exclude(pk=sub.pk).exclude(
        status=Subscription.STATUS_PENDING,
    ).exists()
    subject, text, html = email_premium_boas_vindas(sub, renewal=renewal)
    _send(notice, user, subject, text, html)

    plano = PLAN_LABELS.get(sub.plan, sub.plan or '')
    _notify_in_app(
        user,
        'premium_welcome',
        'Premium renovado! 💎' if renewal else 'Bem-vindo ao Premium! 💎',
        f'Plano {plano} ativo. ' + (
            f'Renova em {_fmt_date(sub.ends_at)}.' if renews_automatically(sub)
            else f'Acesso até {_fmt_date(sub.ends_at)}.'
        ),
        '/profile',
    )
    return True


def schedule_welcome(sub: Subscription):
    """Agenda as boas-vindas para depois do commit (não atrasa nem quebra o checkout)."""
    from .tasks import send_premium_welcome

    sub_id = str(sub.pk)

    def _dispatch():
        try:
            send_premium_welcome.delay(sub_id)
        except Exception:
            logger.exception('Não foi possível enfileirar boas-vindas Premium (sub=%s)', sub_id)

    transaction.on_commit(_dispatch)


def send_expired_notices(now=None) -> int:
    """
    Avisa quem acabou de perder o Premium. Retorna quantos avisos sairam.

    Diferente dos outros dois e-mails deste arquivo, este sai pela automacao
    `subscription_expired` do modulo de e-mails, para ficar editavel por
    template. O controle de repeticao continua sendo o SubscriptionNotice:
    um aviso por assinatura, por periodo.

    So pega quem venceu nas ultimas 48h: assim uma primeira execucao nao
    dispara e-mail para assinatura que acabou ha meses.
    """
    now = now or timezone.now()
    inicio = now - timedelta(hours=48)

    vencidas = Subscription.objects.select_related('user').filter(
        status=Subscription.STATUS_ACTIVE,
        ends_at__gt=inicio,
        ends_at__lte=now,
    )

    sent = 0
    for sub in vencidas:
        user = sub.user
        if not user or not user.is_active or not user.email:
            continue
        # Pix renovado empilha periodos: se ainda ha periodo valendo, nao acabou.
        if Subscription.objects.filter(
            user_id=user.pk, status=Subscription.STATUS_ACTIVE, ends_at__gt=now,
        ).exists():
            continue
        notice = _claim_notice(sub, SubscriptionNotice.KIND_EXPIRED, 0)
        if not notice:
            continue

        enviado = False
        try:
            from emails.services.email_service import EmailService
            primeiro = _first_name(user)
            resultado = EmailService.trigger_automation(
                'subscription_expired',
                to_email=user.email,
                to_name=primeiro,
                context={
                    'nome':         primeiro,
                    'plano':        PLAN_LABELS.get(sub.plan, sub.plan or 'Premium'),
                    'data_fim':     _fmt_date(sub.ends_at),
                    'link_assinar': f'{_site()}/assinar',
                },
            )
            enviado = bool(getattr(resultado, 'success', False))
            if not enviado:
                notice.email_error = getattr(resultado, 'error', '') or 'automacao nao enviou'
        except Exception as exc:
            notice.email_error = str(exc)
            logger.warning('E-mail de Premium expirado falhou para user=%s: %s', user.pk, exc)

        notice.email_sent = enviado
        notice.save(update_fields=['email_sent', 'email_error', 'updated_at'])

        _notify_in_app(
            user,
            'premium_expired',
            'Seu Premium terminou',
            f'O acesso Premium terminou em {_fmt_date(sub.ends_at)}. '
            'Seu histórico continua salvo.',
            '/assinar',
        )
        sent += 1
    return sent


def send_expiry_notices(now=None) -> int:
    """Avisa quem tem o Premium acabando sem renovação automática. Retorna quantos avisos saíram."""
    now = now or timezone.now()
    horizon = now + timedelta(days=max(EXPIRY_NOTICE_DAYS))
    user_ids = set(
        Subscription.objects.filter(
            status=Subscription.STATUS_ACTIVE, ends_at__gt=now, ends_at__lte=horizon,
        ).values_list('user_id', flat=True)
    )
    sent = 0
    for user_id in user_ids:
        # Vale a que acaba por último: Pix renovado antes do fim empilha períodos.
        sub = Subscription.objects.select_related('user').filter(
            user_id=user_id, status=Subscription.STATUS_ACTIVE, ends_at__gt=now,
        ).order_by('-ends_at').first()
        if not sub or sub.ends_at > horizon or renews_automatically(sub):
            continue
        if not sub.user.is_active:
            continue
        days = days_left(sub.ends_at, now)
        threshold = notice_threshold(days)
        if threshold is None:
            continue
        notice = _claim_notice(sub, SubscriptionNotice.KIND_EXPIRING, threshold)
        if not notice:
            continue
        subject, text, html = email_premium_vencendo(sub, days)
        _send(notice, sub.user, subject, text, html)
        _notify_in_app(
            sub.user,
            'premium_expiring',
            'Seu Premium acaba amanhã' if days <= 1 else f'Faltam {days} dias para o fim do Premium',
            f'O acesso Premium termina em {_fmt_date(sub.ends_at)}. Renove para não perder os recursos.',
            '/assinar',
        )
        sent += 1
    return sent
