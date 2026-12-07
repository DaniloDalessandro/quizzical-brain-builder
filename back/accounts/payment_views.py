"""
Stripe payment views.
  POST /api/accounts/payments/checkout/   — create Checkout Session (auth required)
  POST /api/accounts/payments/confirm/    — activate subscription from session_id
  POST /api/accounts/payments/webhook/    — Stripe webhook (no auth)
  GET  /api/accounts/payments/status/     — current subscription info (auth required)
"""
import logging
from datetime import datetime, timedelta, timezone as dt_timezone

import stripe
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework import status

from .models import Subscription
from .premium_notices import schedule_welcome

logger = logging.getLogger(__name__)


PLAN_LABELS_EMAIL = {
    'monthly':   'Mensal',
    'quarterly': 'Trimestral',
    'annual':    'Anual',
    'yearly':    'Anual',
}


def _avisar_pagamento_recusado(invoice: dict) -> bool:
    """
    Dispara a automacao 'payment_declined' para o dono da assinatura.

    Recebe o objeto `invoice` do Stripe. Nunca levanta: o webhook precisa
    responder 200 mesmo que o e-mail falhe, senao o Stripe fica reenviando.
    Retorna True quando achou a assinatura e tentou enviar.
    """
    try:
        sub_id = invoice.get('subscription') or ''
        if not sub_id:
            return False
        local = (
            Subscription.objects
            .select_related('user')
            .filter(gateway='stripe', gateway_subscription_id=sub_id)
            .first()
        )
        if not local or not local.user or not local.user.email:
            return False

        user = local.user
        profile = getattr(user, 'profile', None)
        primeiro = (getattr(profile, 'first_name', '') or user.first_name
                    or user.email.split('@')[0])

        from emails.services.email_service import EmailService
        EmailService.trigger_automation(
            'payment_declined',
            to_email=user.email,
            to_name=primeiro,
            context={
                'nome':         primeiro,
                'plano':        PLAN_LABELS_EMAIL.get(local.plan, local.plan or 'Premium'),
                'link_assinar': f'{settings.FRONTEND_URL}/assinar',
            },
        )
        return True
    except Exception:
        logger.exception('Falha ao avisar pagamento recusado (invoice=%s)', invoice.get('id'))
        return False


# ── Plan catalogue ─────────────────────────────────────────────────────────────

PLAN_CONFIG = {
    'monthly': {
        'label':          'NexusAI — Mensal',
        'amount':         2990,   # BRL centavos
        'interval':       'month',
        'interval_count': 1,
    },
    'quarterly': {
        'label':          'NexusAI — Trimestral',
        'amount':         7990,
        'interval':       'month',
        'interval_count': 3,
    },
    'yearly': {
        'label':          'NexusAI — Anual',
        'amount':         29990,
        'interval':       'year',
        'interval_count': 1,
    },
}

# ── Helpers ────────────────────────────────────────────────────────────────────

def _stripe():
    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


# Duração de cada plano em dias. Usada no Pix (pagamento único) e, no cartão,
# só quando a Stripe não informa o fim do período (o webhook corrige depois).
PLAN_FALLBACK_DAYS = {'monthly': 31, 'quarterly': 92, 'yearly': 366}

PAYMENT_METHODS = ('card', 'pix')
STRIPE_PIX_GATEWAY = 'stripe_pix'
PAID_STATUSES = ('paid', 'no_payment_required')
# Tempo para pagar o QR code do Pix antes de o Checkout expirar.
PIX_EXPIRES_AFTER_SECONDS = 60 * 60


def _ts_to_dt(ts):
    if not ts:
        return None
    # django.utils.timezone.utc não existe mais no Django 5; usar o do datetime.
    return datetime.fromtimestamp(int(ts), tz=dt_timezone.utc)


def _period_bounds(sub):
    """Retorna (início, fim) do período atual de uma assinatura Stripe.

    A partir da API 2025-03-31 ("basil"), ``current_period_start`` e
    ``current_period_end`` saíram do objeto Subscription e passaram para cada
    item (``items.data[i]``). Versões antigas ainda trazem os campos no topo,
    então lemos o topo primeiro e, se faltar, o primeiro item.
    """
    if not sub:
        return None, None
    start = sub.get('current_period_start')
    end = sub.get('current_period_end')
    if start is None or end is None:
        items = sub.get('items') or {}
        data = items.get('data') if hasattr(items, 'get') else None
        if data:
            first = data[0]
            if start is None:
                start = first.get('current_period_start')
            if end is None:
                end = first.get('current_period_end')
    return _ts_to_dt(start), _ts_to_dt(end)


def _session_user_plan(session):
    """Usuário e plano gravados no metadata do Checkout Session (ou None, None)."""
    from django.contrib.auth import get_user_model
    User = get_user_model()

    metadata = session.get('metadata') or {}
    user_id = metadata.get('user_id')
    plan = metadata.get('plan')
    if not user_id or plan not in PLAN_CONFIG:
        return None, None
    try:
        return User.objects.get(id=user_id), plan
    except (User.DoesNotExist, ValueError, ValidationError):
        return None, None


def _activate_pix_from_session(session):
    """Libera o acesso de um pagamento único via Pix.

    Não há renovação automática: o período comprado (31, 92 ou 366 dias) é
    somado ao fim do acesso que o usuário já tiver, para quem renova antes de
    vencer não perder dias. O ID do Checkout Session garante que o mesmo
    pagamento não seja contado duas vezes (webhook + confirm, ou reenvio).
    """
    user, plan = _session_user_plan(session)
    session_id = session.get('id') or ''
    if not user or not session_id:
        return False

    with transaction.atomic():
        # Trava o usuário para dois eventos simultâneos não estenderem em dobro.
        type(user).objects.select_for_update().get(pk=user.pk)
        if Subscription.objects.filter(
            gateway=STRIPE_PIX_GATEWAY, gateway_subscription_id=session_id,
        ).exists():
            return True

        now = timezone.now()
        current = user.subscriptions.filter(
            status=Subscription.STATUS_ACTIVE, ends_at__gt=now,
        ).order_by('-ends_at').first()
        starts_at = max(now, current.ends_at) if current else now

        sub = Subscription.objects.create(
            user=user,
            status=Subscription.STATUS_ACTIVE,
            plan=plan,
            starts_at=starts_at,
            ends_at=starts_at + timedelta(days=PLAN_FALLBACK_DAYS[plan]),
            gateway=STRIPE_PIX_GATEWAY,
            gateway_subscription_id=session_id,
            will_renew=False,
            notes='Pagamento único via Pix (sem renovação automática).',
        )
        schedule_welcome(sub)
    return True


def _activate_from_session(session):
    """Create/update Subscription from a completed Checkout Session."""
    # Pix é confirmado depois do checkout: o checkout.session.completed chega
    # com payment_status='unpaid' e o pagamento vem no async_payment_succeeded.
    if session.get('payment_status') not in PAID_STATUSES:
        return False
    if session.get('mode') == 'payment':
        return _activate_pix_from_session(session)

    user, plan = _session_user_plan(session)
    sub_id = session.get('subscription')
    if not user:
        return False

    # Resolve period from Stripe subscription object
    starts_at = ends_at = None
    if sub_id:
        try:
            s = _stripe().Subscription.retrieve(sub_id)
            starts_at, ends_at = _period_bounds(s)
        except Exception:
            pass

    starts_at = starts_at or timezone.now()
    if ends_at is None:
        # Sem o fim do período o usuário ficaria sem acesso
        # (has_active_subscription exige ends_at > agora).
        ends_at = starts_at + timedelta(days=PLAN_FALLBACK_DAYS.get(plan, 31))

    # Cancel previous active subscriptions. Dias já pagos via Pix continuam
    # valendo (não há o que cancelar na Stripe; o acesso só termina no fim).
    user.subscriptions.filter(status=Subscription.STATUS_ACTIVE).exclude(
        gateway=STRIPE_PIX_GATEWAY,
    ).update(
        status=Subscription.STATUS_CANCELLED,
        notes='Substituída por nova assinatura Stripe.',
    )

    sub, created = Subscription.objects.update_or_create(
        gateway='stripe',
        gateway_subscription_id=sub_id or '',
        defaults=dict(
            user=user,
            status=Subscription.STATUS_ACTIVE,
            plan=plan,
            starts_at=starts_at,
            ends_at=ends_at,
        ),
    )
    if created:
        # Webhook e /confirm chegam os dois: só a primeira ativação manda boas-vindas.
        schedule_welcome(sub)
    return True


# ── Views ──────────────────────────────────────────────────────────────────────

class CreateCheckoutSessionView(APIView):
    """POST — create a Stripe Checkout Session and return its URL."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        plan = request.data.get('plan', '')
        if plan not in PLAN_CONFIG:
            return Response(
                {'error': f'Plano inválido. Opções: {list(PLAN_CONFIG)}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        method = request.data.get('method') or 'card'
        if method not in PAYMENT_METHODS:
            return Response(
                {'error': f'Forma de pagamento inválida. Opções: {list(PAYMENT_METHODS)}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if method == 'pix':
            # Quem já tem renovação automática (cartão ou Google Play) pagaria
            # em dobro; o Pix serve para quem não tem ou para renovar o Pix.
            has_auto_renew = request.user.subscriptions.filter(
                status=Subscription.STATUS_ACTIVE, ends_at__gt=timezone.now(),
            ).exclude(gateway=STRIPE_PIX_GATEWAY).exists()
            if has_auto_renew:
                return Response(
                    {'error': 'Você já tem uma assinatura com renovação automática.'},
                    status=status.HTTP_409_CONFLICT,
                )

        cfg      = PLAN_CONFIG[plan]
        base_url = settings.FRONTEND_URL.rstrip('/')
        metadata = {
            'user_id': str(request.user.id),
            'plan':    plan,
            'method':  method,
        }
        common = dict(
            success_url=(
                f"{base_url}/pagamento/sucesso"
                f"?session_id={{CHECKOUT_SESSION_ID}}"
            ),
            cancel_url=f"{base_url}/pagamento/cancelado",
            customer_email=request.user.email,
            metadata=metadata,
        )

        try:
            if method == 'pix':
                session = _stripe().checkout.Session.create(
                    mode='payment',
                    payment_method_types=['pix'],
                    payment_method_options={
                        'pix': {'expires_after_seconds': PIX_EXPIRES_AFTER_SECONDS},
                    },
                    line_items=[{
                        'price_data': {
                            'currency': 'brl',
                            'product_data': {'name': f"{cfg['label']} (Pix, sem renovação automática)"},
                            'unit_amount': cfg['amount'],
                        },
                        'quantity': 1,
                    }],
                    payment_intent_data={'metadata': metadata},
                    **common,
                )
            else:
                session = _stripe().checkout.Session.create(
                    payment_method_types=['card'],
                    line_items=[{
                        'price_data': {
                            'currency': 'brl',
                            'product_data': {'name': cfg['label']},
                            'unit_amount': cfg['amount'],
                            'recurring': {
                                'interval':       cfg['interval'],
                                'interval_count': cfg['interval_count'],
                            },
                        },
                        'quantity': 1,
                    }],
                    mode='subscription',
                    **common,
                )
        except Exception as exc:
            return Response(
                {'error': str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({'checkout_url': session.url})


class ConfirmCheckoutView(APIView):
    """POST — verify a completed Checkout Session and activate subscription.
    Called by the success page immediately after redirect.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        session_id = request.data.get('session_id', '')
        if not session_id:
            return Response(
                {'error': 'session_id obrigatório'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            session = _stripe().checkout.Session.retrieve(session_id)
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        # Security: ensure the session belongs to this user
        metadata = session.get('metadata') or {}
        if metadata.get('user_id', '') != str(request.user.id):
            return Response(
                {'error': 'Sessão não pertence a este usuário'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if session.get('payment_status') not in PAID_STATUSES:
            # Pix ainda não compensou (ou o QR code expirou): a página de
            # sucesso tenta de novo; o webhook ativa quando o pagamento chegar.
            return Response(
                {
                    'error': 'Pagamento ainda não confirmado',
                    'pending': session.get('status') != 'expired',
                    'method': metadata.get('method', 'card'),
                },
                status=status.HTTP_402_PAYMENT_REQUIRED,
            )

        _activate_from_session(session)
        return Response({
            'ok': True,
            'plan': metadata.get('plan'),
            'method': metadata.get('method', 'card'),
        })


@method_decorator(csrf_exempt, name='dispatch')
class StripeWebhookView(APIView):
    """POST — Stripe webhook (no authentication; signature verified instead)."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        payload    = request.body
        sig_header = request.META.get('HTTP_STRIPE_SIGNATURE', '')
        secret     = settings.STRIPE_WEBHOOK_SECRET

        if secret:
            try:
                event = _stripe().Webhook.construct_event(payload, sig_header, secret)
            except ValueError:
                return HttpResponse(status=400)
            except stripe.error.SignatureVerificationError:
                return HttpResponse(status=400)
        else:
            # No webhook secret configured — parse payload without verification
            # (only acceptable in dev/test)
            import json
            try:
                event = json.loads(payload)
            except Exception:
                return HttpResponse(status=400)

        etype = event.get('type', '')

        if etype in ('checkout.session.completed', 'checkout.session.async_payment_succeeded'):
            # async_payment_succeeded: Pix pago depois de o checkout ser concluído.
            _activate_from_session(event['data']['object'])

        elif etype == 'invoice.payment_failed':
            # Cobranca recusada pelo emissor. O acesso segue ativo enquanto o
            # Stripe tenta de novo; o e-mail avisa para atualizar o cartao.
            _avisar_pagamento_recusado(event['data']['object'])

        elif etype in ('customer.subscription.updated', 'customer.subscription.deleted'):
            sub = event['data']['object']
            try:
                local = Subscription.objects.get(
                    gateway='stripe',
                    gateway_subscription_id=sub['id'],
                )
                if sub['status'] in ('canceled', 'unpaid', 'incomplete_expired'):
                    local.status = Subscription.STATUS_CANCELLED
                elif sub['status'] == 'active':
                    local.status = Subscription.STATUS_ACTIVE
                    # Update period end
                    _, period_end = _period_bounds(sub)
                    if period_end:
                        local.ends_at = period_end
                # Renovação cancelada (acesso segue até o fim): passa a receber avisos.
                local.will_renew = not (sub.get('cancel_at_period_end') or sub.get('cancel_at'))
                local.save()
            except Subscription.DoesNotExist:
                pass

        return HttpResponse(status=200)


class SubscriptionStatusView(APIView):
    """GET — return the logged-in user's current subscription info."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        # A que vence por último: com Pix renovado antes do fim, é a mais nova.
        sub  = user.subscriptions.filter(
            status=Subscription.STATUS_ACTIVE, ends_at__gt=timezone.now(),
        ).order_by('-ends_at').first()

        return Response({
            'has_active_subscription': user.has_active_subscription,
            'trial_is_active':         user.trial_is_active,
            'trial_days_remaining':    user.trial_days_remaining,
            'trial_ends_at':           user.trial_ends_at,
            'has_platform_access':     user.has_platform_access,
            'subscription': {
                'plan':      sub.plan,
                'ends_at':   sub.ends_at,
                'status':    sub.status,
                'gateway':   sub.gateway,
                # Pix é pagamento único; cartão/app com renovação cancelada também acabam em ends_at.
                'auto_renew': sub.gateway != STRIPE_PIX_GATEWAY and sub.will_renew,
            } if sub else None,
        })
