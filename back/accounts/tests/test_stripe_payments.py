"""Pagamentos Stripe: período da assinatura nas versões novas e antigas da API."""
import json
from datetime import timedelta
from unittest import mock

import pytest
import stripe
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription
from accounts.payment_views import _period_bounds
from .factories import UserFactory

WEBHOOK_URL = "/api/accounts/payments/webhook/"
CONFIRM_URL = "/api/accounts/payments/confirm/"


def _ts(dt):
    return int(dt.timestamp())


def _sub_novo(sub_id="sub_123", status="active", start=None, end=None):
    """Assinatura no formato da API >= 2025-03-31 (período dentro dos itens)."""
    start = start or timezone.now() - timedelta(days=1)
    end = end or timezone.now() + timedelta(days=30)
    return {
        "id": sub_id,
        "object": "subscription",
        "status": status,
        "items": {
            "object": "list",
            "data": [{
                "id": "si_1",
                "current_period_start": _ts(start),
                "current_period_end": _ts(end),
            }],
        },
    }


def _sub_antigo(sub_id="sub_123", status="active", start=None, end=None):
    """Assinatura no formato antigo (período no topo do objeto)."""
    start = start or timezone.now() - timedelta(days=1)
    end = end or timezone.now() + timedelta(days=30)
    return {
        "id": sub_id,
        "object": "subscription",
        "status": status,
        "current_period_start": _ts(start),
        "current_period_end": _ts(end),
    }


@pytest.fixture(autouse=True)
def stripe_settings(settings):
    settings.STRIPE_SECRET_KEY = "sk_test_x"
    settings.STRIPE_WEBHOOK_SECRET = ""  # sem verificação de assinatura nos testes
    return settings


@pytest.fixture
def user():
    return UserFactory()


def _post_event(etype, obj):
    return APIClient().post(
        WEBHOOK_URL,
        data=json.dumps({"type": etype, "data": {"object": obj}}),
        content_type="application/json",
    )


class TestPeriodBounds:
    def test_formato_novo_le_dos_itens(self):
        end = timezone.now() + timedelta(days=30)
        _, fim = _period_bounds(_sub_novo(end=end))
        assert fim is not None
        assert abs((fim - end).total_seconds()) < 2

    def test_formato_antigo_le_do_topo(self):
        end = timezone.now() + timedelta(days=90)
        _, fim = _period_bounds(_sub_antigo(end=end))
        assert abs((fim - end).total_seconds()) < 2

    def test_stripe_object_real(self):
        end = timezone.now() + timedelta(days=30)
        obj = stripe.Subscription.construct_from(_sub_novo(end=end), "sk_test_x")
        _, fim = _period_bounds(obj)
        assert abs((fim - end).total_seconds()) < 2

    def test_sem_periodo(self):
        assert _period_bounds({"id": "sub_x"}) == (None, None)
        assert _period_bounds(None) == (None, None)


@pytest.mark.django_db
class TestCheckoutCompleted:
    def _session(self, user, plan="monthly", sub_id="sub_123"):
        return {
            "id": "cs_1",
            "object": "checkout.session",
            "payment_status": "paid",
            "subscription": sub_id,
            "metadata": {"user_id": str(user.id), "plan": plan},
        }

    def test_ativa_com_periodo_dos_itens(self, user):
        end = timezone.now() + timedelta(days=30)
        with mock.patch("stripe.Subscription.retrieve", return_value=_sub_novo(end=end)):
            res = _post_event("checkout.session.completed", self._session(user))
        assert res.status_code == 200
        sub = Subscription.objects.get(user=user, gateway="stripe")
        assert sub.status == Subscription.STATUS_ACTIVE
        assert abs((sub.ends_at - end).total_seconds()) < 2
        user.refresh_from_db()
        assert user.has_active_subscription

    def test_falha_na_stripe_usa_duracao_do_plano(self, user):
        with mock.patch("stripe.Subscription.retrieve", side_effect=Exception("timeout")):
            _post_event("checkout.session.completed", self._session(user, plan="quarterly"))
        sub = Subscription.objects.get(user=user, gateway="stripe")
        assert sub.ends_at is not None
        assert timedelta(days=91) < (sub.ends_at - timezone.now()) < timedelta(days=93)
        assert user.has_active_subscription

    def test_confirm_ativa_assinatura(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        with mock.patch("stripe.checkout.Session.retrieve", return_value=self._session(user)), \
                mock.patch("stripe.Subscription.retrieve", return_value=_sub_novo()):
            res = client.post(CONFIRM_URL, {"session_id": "cs_1"}, format="json")
        assert res.status_code == 200
        assert user.has_active_subscription


@pytest.mark.django_db
class TestSubscriptionUpdated:
    def _local(self, user, ends_in_days=1):
        return Subscription.objects.create(
            user=user,
            gateway="stripe",
            gateway_subscription_id="sub_123",
            status=Subscription.STATUS_ACTIVE,
            plan="monthly",
            starts_at=timezone.now() - timedelta(days=29),
            ends_at=timezone.now() + timedelta(days=ends_in_days),
        )

    def test_renovacao_atualiza_fim_formato_novo(self, user):
        local = self._local(user)
        end = timezone.now() + timedelta(days=31)
        res = _post_event("customer.subscription.updated", _sub_novo(end=end))
        assert res.status_code == 200
        local.refresh_from_db()
        assert abs((local.ends_at - end).total_seconds()) < 2

    def test_renovacao_atualiza_fim_formato_antigo(self, user):
        local = self._local(user)
        end = timezone.now() + timedelta(days=31)
        _post_event("customer.subscription.updated", _sub_antigo(end=end))
        local.refresh_from_db()
        assert abs((local.ends_at - end).total_seconds()) < 2

    def test_cancelamento(self, user):
        local = self._local(user)
        _post_event("customer.subscription.deleted", _sub_novo(status="canceled"))
        local.refresh_from_db()
        assert local.status == Subscription.STATUS_CANCELLED


CHECKOUT_URL = "/api/accounts/payments/checkout/"
STATUS_URL = "/api/accounts/payments/status/"


def _pix_session(user, plan="monthly", session_id="cs_pix_1", payment_status="paid", status="complete"):
    return {
        "id": session_id,
        "object": "checkout.session",
        "mode": "payment",
        "status": status,
        "payment_status": payment_status,
        "subscription": None,
        "metadata": {"user_id": str(user.id), "plan": plan, "method": "pix"},
    }


def _authed(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def _days_left(sub):
    return (sub.ends_at - timezone.now()).total_seconds() / 86400


@pytest.mark.django_db
class TestPixCheckout:
    def test_cria_checkout_pix_pagamento_unico(self, user):
        fake = mock.Mock(url="https://checkout.stripe.com/c/pay/cs_pix")
        with mock.patch("stripe.checkout.Session.create", return_value=fake) as create:
            res = _authed(user).post(CHECKOUT_URL, {"plan": "quarterly", "method": "pix"}, format="json")
        assert res.status_code == 200
        assert res.json()["checkout_url"] == fake.url
        kwargs = create.call_args.kwargs
        assert kwargs["mode"] == "payment"
        assert kwargs["payment_method_types"] == ["pix"]
        assert kwargs["payment_method_options"]["pix"]["expires_after_seconds"] > 0
        price = kwargs["line_items"][0]["price_data"]
        assert price["currency"] == "brl"
        assert price["unit_amount"] == 7990
        assert "recurring" not in price
        assert kwargs["metadata"] == {"user_id": str(user.id), "plan": "quarterly", "method": "pix"}

    def test_cartao_continua_sendo_o_padrao(self, user):
        fake = mock.Mock(url="https://checkout.stripe.com/c/pay/cs_card")
        with mock.patch("stripe.checkout.Session.create", return_value=fake) as create:
            res = _authed(user).post(CHECKOUT_URL, {"plan": "monthly"}, format="json")
        assert res.status_code == 200
        kwargs = create.call_args.kwargs
        assert kwargs["mode"] == "subscription"
        assert kwargs["payment_method_types"] == ["card"]
        assert kwargs["line_items"][0]["price_data"]["recurring"]["interval"] == "month"

    def test_metodo_invalido(self, user):
        res = _authed(user).post(CHECKOUT_URL, {"plan": "monthly", "method": "boleto"}, format="json")
        assert res.status_code == 400

    def test_bloqueia_pix_com_renovacao_automatica_ativa(self, user):
        Subscription.objects.create(
            user=user, gateway="stripe", gateway_subscription_id="sub_card",
            status=Subscription.STATUS_ACTIVE, plan="monthly",
            starts_at=timezone.now(), ends_at=timezone.now() + timedelta(days=20),
        )
        with mock.patch("stripe.checkout.Session.create") as create:
            res = _authed(user).post(CHECKOUT_URL, {"plan": "monthly", "method": "pix"}, format="json")
        assert res.status_code == 409
        create.assert_not_called()


@pytest.mark.django_db
class TestPixActivation:
    def test_checkout_concluido_sem_pagamento_nao_libera(self, user):
        _post_event("checkout.session.completed", _pix_session(user, payment_status="unpaid"))
        assert not Subscription.objects.filter(user=user).exists()
        assert not user.has_active_subscription

    def test_pix_compensado_libera_periodo_do_plano(self, user):
        res = _post_event("checkout.session.async_payment_succeeded", _pix_session(user, plan="monthly"))
        assert res.status_code == 200
        sub = Subscription.objects.get(user=user)
        assert sub.gateway == "stripe_pix"
        assert sub.gateway_subscription_id == "cs_pix_1"
        assert 30.9 < _days_left(sub) <= 31
        assert user.has_active_subscription

    def test_evento_repetido_nao_soma_duas_vezes(self, user):
        _post_event("checkout.session.completed", _pix_session(user))
        _post_event("checkout.session.async_payment_succeeded", _pix_session(user))
        assert Subscription.objects.filter(user=user).count() == 1

    def test_renovacao_antecipada_soma_ao_fim_atual(self, user):
        _post_event("checkout.session.completed", _pix_session(user, plan="monthly", session_id="cs_a"))
        _post_event("checkout.session.completed", _pix_session(user, plan="yearly", session_id="cs_b"))
        latest = Subscription.objects.filter(user=user).order_by("-ends_at").first()
        assert latest.gateway_subscription_id == "cs_b"
        assert 396.9 < _days_left(latest) <= 397  # 31 + 366
        assert Subscription.objects.filter(user=user, status=Subscription.STATUS_ACTIVE).count() == 2

    def test_assinar_cartao_nao_apaga_dias_pagos_no_pix(self, user):
        _post_event("checkout.session.completed", _pix_session(user, session_id="cs_pix"))
        card = {
            "id": "cs_card", "object": "checkout.session", "payment_status": "paid",
            "subscription": "sub_123",
            "metadata": {"user_id": str(user.id), "plan": "monthly", "method": "card"},
        }
        with mock.patch("stripe.Subscription.retrieve", return_value=_sub_novo()):
            _post_event("checkout.session.completed", card)
        pix = Subscription.objects.get(gateway="stripe_pix")
        assert pix.status == Subscription.STATUS_ACTIVE

    def test_confirm_pix_pendente(self, user):
        with mock.patch("stripe.checkout.Session.retrieve",
                        return_value=_pix_session(user, payment_status="unpaid", status="open")):
            res = _authed(user).post(CONFIRM_URL, {"session_id": "cs_pix_1"}, format="json")
        assert res.status_code == 402
        assert res.json()["pending"] is True
        assert res.json()["method"] == "pix"

    def test_confirm_pix_expirado_nao_fica_pendente(self, user):
        with mock.patch("stripe.checkout.Session.retrieve",
                        return_value=_pix_session(user, payment_status="unpaid", status="expired")):
            res = _authed(user).post(CONFIRM_URL, {"session_id": "cs_pix_1"}, format="json")
        assert res.status_code == 402
        assert res.json()["pending"] is False

    def test_confirm_de_outro_usuario(self, user):
        other = UserFactory()
        with mock.patch("stripe.checkout.Session.retrieve", return_value=_pix_session(other)):
            res = _authed(user).post(CONFIRM_URL, {"session_id": "cs_pix_1"}, format="json")
        assert res.status_code == 403
        assert not Subscription.objects.filter(user=other).exists()

    def test_status_informa_sem_renovacao(self, user):
        _post_event("checkout.session.completed", _pix_session(user, plan="quarterly"))
        res = _authed(user).get(STATUS_URL)
        assert res.status_code == 200
        body = res.json()
        assert body["has_active_subscription"] is True
        assert body["subscription"]["gateway"] == "stripe_pix"
        assert body["subscription"]["auto_renew"] is False
