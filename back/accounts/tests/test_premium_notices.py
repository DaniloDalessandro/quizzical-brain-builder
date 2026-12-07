"""Boas-vindas ao Premium e avisos de vencimento (15, 10, 5, 2 e 1 dia)."""
import json
from datetime import timedelta
from unittest import mock

import pytest
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from accounts import premium_notices as pn
from accounts.models import Subscription, SubscriptionNotice
from quizzes.models import Notification
from .factories import UserFactory

WEBHOOK_URL = "/api/accounts/payments/webhook/"


@pytest.fixture(autouse=True)
def stripe_settings(settings):
    settings.STRIPE_SECRET_KEY = "sk_test_x"
    settings.STRIPE_WEBHOOK_SECRET = ""
    settings.FRONTEND_URL = "https://hml.example.com"
    return settings


@pytest.fixture
def user():
    return UserFactory(first_name="Ana")


def _sub(user, days=30, gateway="stripe_pix", will_renew=None, plan="monthly", **kw):
    now = timezone.now()
    if will_renew is None:
        will_renew = gateway != "stripe_pix"
    return Subscription.objects.create(
        user=user, status=Subscription.STATUS_ACTIVE, plan=plan,
        starts_at=now - timedelta(days=1), ends_at=now + timedelta(days=days),
        gateway=gateway, will_renew=will_renew, **kw,
    )


class TestRegras:
    @pytest.mark.parametrize("days,esperado", [
        # O marco é o menor já alcançado: com 12 dias, já passou do de 15 e ainda não chegou no de 10.
        (30, None), (16, None), (15, 15), (12, 15), (10, 10), (7, 10), (5, 5),
        (3, 5), (2, 2), (1, 1), (0, 1),
    ])
    def test_marco(self, days, esperado):
        assert pn.notice_threshold(days) == esperado

    def test_dias_arredonda_para_cima(self):
        now = timezone.now()
        assert pn.days_left(now + timedelta(hours=23), now) == 1
        assert pn.days_left(now + timedelta(days=4, hours=1), now) == 5


@pytest.mark.django_db
class TestBoasVindas:
    def test_envia_email_e_notificacao(self, user):
        sub = _sub(user, gateway="stripe", days=30)
        assert pn.send_welcome(sub.id) is True
        assert len(mail.outbox) == 1
        msg = mail.outbox[0]
        assert msg.to == [user.email]
        assert "Premium" in msg.subject
        html = msg.alternatives[0][0]
        assert "Próxima renovação" in html
        assert "R$ 29,90" in html
        assert "https://hml.example.com/dashboard" in html
        assert Notification.objects.filter(user=user, type="premium_welcome").count() == 1
        notice = SubscriptionNotice.objects.get(subscription=sub)
        assert notice.email_sent and notice.kind == "welcome"

    def test_idempotente(self, user):
        sub = _sub(user)
        assert pn.send_welcome(sub.id) is True
        assert pn.send_welcome(sub.id) is False
        assert len(mail.outbox) == 1

    def test_pix_mostra_acesso_ate(self, user):
        sub = _sub(user, gateway="stripe_pix")
        pn.send_welcome(sub.id)
        html = mail.outbox[0].alternatives[0][0]
        assert "Acesso até" in html
        assert "15, 10, 5, 2 e 1 dia" in html

    def test_renovacao_muda_assunto(self, user):
        antiga = _sub(user, days=5)
        nova = _sub(user, days=36, gateway_subscription_id="cs_2")
        assert antiga.pk != nova.pk
        pn.send_welcome(nova.id)
        assert "renovado" in mail.outbox[0].subject

    def test_nome_escapado(self):
        u = UserFactory()
        u.profile.first_name = "<b>x</b>"
        u.profile.save()
        sub = _sub(u)
        pn.send_welcome(sub.id)
        assert "<b>x</b>" not in mail.outbox[0].alternatives[0][0]

    def test_inativa_nao_envia(self, user):
        sub = _sub(user, days=-1)
        assert pn.send_welcome(sub.id) is False
        assert mail.outbox == []

    def test_checkout_cartao_dispara_uma_vez(self, user, django_capture_on_commit_callbacks):
        session = {
            "id": "cs_1", "object": "checkout.session", "payment_status": "paid",
            "subscription": "sub_1", "metadata": {"user_id": str(user.id), "plan": "monthly"},
        }
        body = json.dumps({"type": "checkout.session.completed", "data": {"object": session}})
        with mock.patch("stripe.Subscription.retrieve", side_effect=Exception("x")):
            for _ in range(2):  # webhook reenviado
                with django_capture_on_commit_callbacks(execute=True):
                    APIClient().post(WEBHOOK_URL, data=body, content_type="application/json")
        assert len(mail.outbox) == 1

    def test_pix_pago_dispara(self, user, django_capture_on_commit_callbacks):
        session = {
            "id": "cs_pix", "object": "checkout.session", "mode": "payment",
            "payment_status": "paid", "metadata": {"user_id": str(user.id), "plan": "monthly"},
        }
        body = json.dumps({"type": "checkout.session.async_payment_succeeded", "data": {"object": session}})
        with django_capture_on_commit_callbacks(execute=True):
            APIClient().post(WEBHOOK_URL, data=body, content_type="application/json")
        sub = Subscription.objects.get(user=user)
        assert sub.will_renew is False
        assert len(mail.outbox) == 1


@pytest.mark.django_db
class TestVencimento:
    def test_pix_recebe_aviso_no_marco(self, user):
        _sub(user, days=10)
        assert pn.send_expiry_notices() == 1
        assert "10 dias" in mail.outbox[0].subject
        n = Notification.objects.get(user=user, type="premium_expiring")
        assert n.link == "/assinar"

    def test_nao_repete_no_mesmo_marco(self, user):
        sub = _sub(user, days=10)
        pn.send_expiry_notices()
        pn.send_expiry_notices(now=timezone.now() + timedelta(days=1))  # 9 dias: ainda marco 10
        assert len(mail.outbox) == 1
        assert sub.notices.filter(kind="expiring").count() == 1

    def test_sequencia_completa(self, user):
        sub = _sub(user, days=20)
        base = timezone.now()
        for dia in range(0, 21):
            pn.send_expiry_notices(now=base + timedelta(days=dia, minutes=1))
        marcos = sorted(sub.notices.filter(kind="expiring").values_list("days_before", flat=True))
        assert marcos == [1, 2, 5, 10, 15]
        assert len(mail.outbox) == 5

    def test_cartao_com_renovacao_nao_recebe(self, user):
        _sub(user, days=5, gateway="stripe", will_renew=True)
        assert pn.send_expiry_notices() == 0

    def test_cartao_com_renovacao_cancelada_recebe(self, user):
        _sub(user, days=5, gateway="stripe", will_renew=False)
        assert pn.send_expiry_notices() == 1
        assert "renovação automática" in mail.outbox[0].alternatives[0][0]

    def test_app_com_renovacao_cancelada_recebe(self, user):
        _sub(user, days=2, gateway="google_play", will_renew=False)
        assert pn.send_expiry_notices() == 1

    def test_pix_empilhado_vale_o_ultimo(self, user):
        _sub(user, days=3)
        _sub(user, days=34, gateway_subscription_id="cs_2")
        assert pn.send_expiry_notices() == 0

    def test_ultimo_dia(self, user):
        _sub(user, days=0.5)
        pn.send_expiry_notices()
        assert "amanhã" in mail.outbox[0].subject

    def test_falha_no_email_nao_impede_notificacao(self, user):
        _sub(user, days=5)
        with mock.patch("accounts.premium_notices.send_html_email", return_value=(False, "smtp off")):
            assert pn.send_expiry_notices() == 1
        notice = SubscriptionNotice.objects.get(kind="expiring")
        assert notice.email_sent is False and notice.email_error == "smtp off"
        assert Notification.objects.filter(user=user, type="premium_expiring").exists()

    def test_renovou_e_cancelou_de_novo_recebe_outra_vez(self, user):
        sub = _sub(user, days=5, gateway="stripe", will_renew=False)
        pn.send_expiry_notices()
        sub.ends_at = sub.ends_at + timedelta(days=30)  # novo período
        sub.save()
        pn.send_expiry_notices(now=timezone.now() + timedelta(days=30))
        assert len(mail.outbox) == 2


@pytest.mark.django_db
class TestWebhookRenovacao:
    def test_cancel_at_period_end_desliga_renovacao(self, user):
        sub = _sub(user, gateway="stripe", gateway_subscription_id="sub_9")
        end = timezone.now() + timedelta(days=30)
        obj = {
            "id": "sub_9", "object": "subscription", "status": "active",
            "cancel_at_period_end": True,
            "items": {"object": "list", "data": [{
                "current_period_start": int(timezone.now().timestamp()),
                "current_period_end": int(end.timestamp()),
            }]},
        }
        APIClient().post(
            WEBHOOK_URL, content_type="application/json",
            data=json.dumps({"type": "customer.subscription.updated", "data": {"object": obj}}),
        )
        sub.refresh_from_db()
        assert sub.will_renew is False

        obj["cancel_at_period_end"] = False
        APIClient().post(
            WEBHOOK_URL, content_type="application/json",
            data=json.dumps({"type": "customer.subscription.updated", "data": {"object": obj}}),
        )
        sub.refresh_from_db()
        assert sub.will_renew is True

    def test_status_informa_auto_renew_falso_quando_cancelado(self, user):
        _sub(user, gateway="stripe", will_renew=False)
        client = APIClient()
        client.force_authenticate(user=user)
        res = client.get("/api/accounts/payments/status/")
        assert res.json()["subscription"]["auto_renew"] is False
