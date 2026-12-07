"""
Assinaturas compradas no app (Google Play) via RevenueCat.

O app identifica o usuário no RevenueCat com o mesmo id do backend
(Purchases.logIn(str(user.id))). O backend NUNCA confia no que o app manda:
consulta o RevenueCat pela API REST com a chave secreta (REVENUECAT_API_KEY)
e grava o resultado em Subscription(gateway='google_play').

Rotas:
  POST /api/accounts/subscription/verify/              - app chama após compra/restauração
  POST /api/accounts/subscription/revenuecat-webhook/  - eventos do RevenueCat (renovação, cancelamento...)
"""
import hmac
import logging
from datetime import datetime, timezone as dt_timezone

import requests
from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from .models import Subscription, User
from .premium_notices import schedule_welcome

logger = logging.getLogger(__name__)

GATEWAY = 'google_play'
API_URL = 'https://api.revenuecat.com/v1/subscribers/{app_user_id}'

# Produtos da Play Console -> plano interno (mesmos nomes do Stripe)
PRODUCT_PLAN = {
    'nexusai_monthly': 'monthly',
    'nexusai_quarterly': 'quarterly',
    'nexusai_yearly': 'yearly',
}

# Assinatura vitalícia (sem expires_date) é tratada como válida até esta data
LIFETIME_END = datetime(2099, 12, 31, tzinfo=dt_timezone.utc)


class RevenueCatNotConfigured(Exception):
    pass


class RevenueCatError(Exception):
    pass


def is_configured() -> bool:
    return bool(getattr(settings, 'REVENUECAT_API_KEY', ''))


def _parse_dt(value):
    if not value:
        return None
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def fetch_subscriber(app_user_id: str) -> dict:
    """Consulta o RevenueCat. Levanta RevenueCatNotConfigured / RevenueCatError."""
    if not is_configured():
        raise RevenueCatNotConfigured()
    try:
        res = requests.get(
            API_URL.format(app_user_id=app_user_id),
            headers={'Authorization': f'Bearer {settings.REVENUECAT_API_KEY}'},
            timeout=10,
        )
    except requests.RequestException as exc:
        raise RevenueCatError(f'falha de rede: {exc}') from exc
    if res.status_code != 200:
        raise RevenueCatError(f'HTTP {res.status_code}')
    return res.json().get('subscriber') or {}


def sync_user(user) -> Subscription | None:
    """
    Atualiza a assinatura Google Play do usuário a partir do RevenueCat.
    Retorna a Subscription (ativa ou não) ou None se o usuário nunca comprou pela loja.
    """
    subscriber = fetch_subscriber(str(user.id))
    entitlement_id = getattr(settings, 'REVENUECAT_ENTITLEMENT', 'pro_access')
    ent = (subscriber.get('entitlements') or {}).get(entitlement_id)

    existing = Subscription.objects.filter(user=user, gateway=GATEWAY).order_by('-created_at').first()
    if not ent:
        if existing and existing.status == Subscription.STATUS_ACTIVE:
            existing.status = Subscription.STATUS_EXPIRED
            existing.save(update_fields=['status', 'updated_at'])
        return existing

    product = ent.get('product_identifier') or ''
    ends_at = _parse_dt(ent.get('expires_date')) or LIFETIME_END
    starts_at = _parse_dt(ent.get('purchase_date'))
    active = ends_at > timezone.now()

    store_sub = (subscriber.get('subscriptions') or {}).get(product) or {}
    cancelled = bool(store_sub.get('unsubscribe_detected_at'))
    note_parts = [f'store={store_sub.get("store", "play_store")}']
    if cancelled:
        note_parts.append('renovação automática cancelada (vale até o fim do período)')
    if store_sub.get('billing_issues_detected_at'):
        note_parts.append('problema de cobrança detectado')

    values = {
        'status': Subscription.STATUS_ACTIVE if active else Subscription.STATUS_EXPIRED,
        'plan': PRODUCT_PLAN.get(product, product),
        'starts_at': starts_at,
        'ends_at': ends_at,
        'gateway_subscription_id': product,
        'notes': 'RevenueCat: ' + '; '.join(note_parts),
        'will_renew': not cancelled,
    }
    if existing:
        was_active = existing.is_active
        for k, v in values.items():
            setattr(existing, k, v)
        existing.save()
        if active and not was_active:
            # Comprou de novo depois de expirar: novo período, novas boas-vindas.
            schedule_welcome(existing)
        return existing
    sub = Subscription.objects.create(user=user, gateway=GATEWAY, **values)
    if active:
        schedule_welcome(sub)
    return sub


class SubscriptionVerifyThrottle(UserRateThrottle):
    """10 verificações por minuto por usuário (taxa definida aqui, sem depender de DEFAULT_THROTTLE_RATES)."""
    scope = 'subscription_verify'
    rate = '10/minute'


class VerifyGooglePlaySubscriptionView(APIView):
    """POST - sincroniza a assinatura do app (Google Play) do usuário logado."""
    permission_classes = [IsAuthenticated]
    throttle_classes = [SubscriptionVerifyThrottle]

    def post(self, request):
        user = request.user
        try:
            sub = sync_user(user)
        except RevenueCatNotConfigured:
            logger.error('REVENUECAT_API_KEY não configurada: compra do app não pôde ser verificada (user=%s)', user.id)
            return Response(
                {'detail': 'Verificação de compras do app indisponível no momento. '
                           'Sua compra está registrada na loja; tente restaurar mais tarde.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except RevenueCatError as exc:
            logger.warning('RevenueCat falhou ao verificar user=%s: %s', user.id, exc)
            return Response(
                {'detail': 'Não foi possível confirmar a compra agora. Tente novamente em instantes.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({
            'has_active_subscription': user.has_active_subscription,
            'subscription': {
                'plan': sub.plan,
                'status': sub.status,
                'ends_at': sub.ends_at,
                'gateway': sub.gateway,
            } if sub else None,
        })


class RevenueCatWebhookView(APIView):
    """
    POST - eventos do RevenueCat (INITIAL_PURCHASE, RENEWAL, CANCELLATION, EXPIRATION...).
    Autenticado pelo header Authorization configurado no painel do RevenueCat
    (= REVENUECAT_WEBHOOK_AUTH). O conteúdo do evento só indica QUEM mudou: o estado
    é sempre relido da API do RevenueCat.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        expected = getattr(settings, 'REVENUECAT_WEBHOOK_AUTH', '')
        received = request.headers.get('Authorization', '')
        if not expected or not hmac.compare_digest(received, expected):
            return Response({'detail': 'Não autorizado.'}, status=status.HTTP_401_UNAUTHORIZED)

        event = request.data.get('event') or {}
        ids = [event.get('app_user_id'), event.get('original_app_user_id'), *(event.get('aliases') or [])]
        user = None
        for candidate in ids:
            if not candidate or str(candidate).startswith('$RCAnonymousID'):
                continue
            try:
                user = User.objects.filter(id=candidate).first()
            except Exception:  # id que não é UUID
                user = None
            if user:
                break
        if not user:
            # Usuário desconhecido: responde 200 para o RevenueCat não reenviar para sempre.
            logger.info('Webhook RevenueCat sem usuário correspondente: %s', event.get('type'))
            return Response({'detail': 'ignorado'})

        try:
            sync_user(user)
        except (RevenueCatNotConfigured, RevenueCatError) as exc:
            # 5xx faz o RevenueCat tentar de novo mais tarde.
            logger.warning('Webhook RevenueCat não sincronizou user=%s: %s', user.id, exc)
            return Response({'detail': 'tente novamente'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({'detail': 'ok'})
