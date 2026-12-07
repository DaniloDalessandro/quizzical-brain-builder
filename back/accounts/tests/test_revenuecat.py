"""Assinatura comprada no app (Google Play) reconhecida pelo backend via RevenueCat."""
from datetime import timedelta
from unittest import mock

import pytest
import requests
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription
from .factories import UserFactory

VERIFY_URL = "/api/accounts/subscription/verify/"
WEBHOOK_URL = "/api/accounts/subscription/revenuecat-webhook/"
WEBHOOK_AUTH = "Bearer segredo-do-webhook"


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _subscriber(expires_in_days=30, product="nexusai_monthly", entitlement="pro_access", unsubscribed=False):
    now = timezone.now()
    entitlements = {}
    if entitlement:
        entitlements[entitlement] = {
            "product_identifier": product,
            "purchase_date": _iso(now - timedelta(days=1)),
            "expires_date": None if expires_in_days is None else _iso(now + timedelta(days=expires_in_days)),
        }
    return {
        "subscriber": {
            "entitlements": entitlements,
            "subscriptions": {
                product: {
                    "store": "play_store",
                    "unsubscribe_detected_at": _iso(now) if unsubscribed else None,
                    "billing_issues_detected_at": None,
                }
            },
        }
    }


def _rc_response(payload, status_code=200):
    res = mock.Mock()
    res.status_code = status_code
    res.json.return_value = payload
    return res


@pytest.fixture(autouse=True)
def rc_settings(settings):
    settings.REVENUECAT_API_KEY = "sk_test_chave"
    settings.REVENUECAT_WEBHOOK_AUTH = WEBHOOK_AUTH
    settings.REVENUECAT_ENTITLEMENT = "pro_access"
    return settings


@pytest.fixture
def user():
    return UserFactory()


@pytest.fixture
def client_for(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


@pytest.mark.django_db
class TestVerify:
    def test_exige_login(self):
        assert APIClient().post(VERIFY_URL).status_code == 401

    def test_compra_ativa_libera_assinatura(self, user, client_for):
        assert not user.has_active_subscription
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber())) as get:
            res = client_for.post(VERIFY_URL)
        assert res.status_code == 200
        assert res.data["has_active_subscription"] is True
        assert res.data["subscription"]["plan"] == "monthly"
        assert res.data["subscription"]["gateway"] == "google_play"
        # consulta o RevenueCat pelo id do próprio usuário, com a chave secreta
        assert str(user.id) in get.call_args.args[0]
        assert get.call_args.kwargs["headers"]["Authorization"] == "Bearer sk_test_chave"
        user.refresh_from_db()
        assert user.has_active_subscription
        assert user.can_access_simulados

    def test_ignora_o_que_o_app_manda(self, user, client_for):
        # Sem entitlement no RevenueCat, nada é liberado, mesmo que o corpo diga outra coisa.
        payload = _subscriber(entitlement=None)
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(payload)):
            res = client_for.post(VERIFY_URL, {"purchase_token": "qualquer", "has_active_subscription": True}, format="json")
        assert res.status_code == 200
        assert res.data["has_active_subscription"] is False
        assert not Subscription.objects.filter(user=user).exists()

    def test_assinatura_expirada(self, user, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(expires_in_days=-2))):
            res = client_for.post(VERIFY_URL)
        assert res.data["has_active_subscription"] is False
        assert Subscription.objects.get(user=user).status == Subscription.STATUS_EXPIRED

    def test_vitalicia(self, user, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(expires_in_days=None))):
            res = client_for.post(VERIFY_URL)
        assert res.data["has_active_subscription"] is True

    def test_atualiza_em_vez_de_duplicar(self, user, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(product="nexusai_monthly"))):
            client_for.post(VERIFY_URL)
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(product="nexusai_yearly", expires_in_days=365))):
            res = client_for.post(VERIFY_URL)
        assert Subscription.objects.filter(user=user, gateway="google_play").count() == 1
        assert res.data["subscription"]["plan"] == "yearly"

    def test_perdeu_o_entitlement_expira(self, user, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber())):
            client_for.post(VERIFY_URL)
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(entitlement=None))):
            res = client_for.post(VERIFY_URL)
        assert res.data["has_active_subscription"] is False
        assert Subscription.objects.get(user=user).status == Subscription.STATUS_EXPIRED

    def test_renovacao_cancelada_continua_valida_ate_o_fim(self, user, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(unsubscribed=True))):
            res = client_for.post(VERIFY_URL)
        assert res.data["has_active_subscription"] is True
        assert "cancelada" in Subscription.objects.get(user=user).notes

    def test_sem_chave_configurada(self, settings, client_for):
        settings.REVENUECAT_API_KEY = ""
        res = client_for.post(VERIFY_URL)
        assert res.status_code == 503

    def test_revenuecat_fora_do_ar(self, client_for):
        with mock.patch("accounts.revenuecat.requests.get", side_effect=requests.ConnectionError("down")):
            res = client_for.post(VERIFY_URL)
        assert res.status_code == 502

    def test_revenuecat_erro_http(self, client_for):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response({}, status_code=500)):
            res = client_for.post(VERIFY_URL)
        assert res.status_code == 502

    def test_nao_mexe_em_assinatura_stripe(self, user, client_for):
        Subscription.objects.create(
            user=user, gateway="stripe", status=Subscription.STATUS_ACTIVE,
            ends_at=timezone.now() + timedelta(days=30), plan="monthly",
        )
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(entitlement=None))):
            res = client_for.post(VERIFY_URL)
        assert res.data["has_active_subscription"] is True
        assert Subscription.objects.get(user=user, gateway="stripe").status == Subscription.STATUS_ACTIVE


@pytest.mark.django_db
class TestWebhook:
    def _post(self, body, auth=WEBHOOK_AUTH):
        headers = {"HTTP_AUTHORIZATION": auth} if auth is not None else {}
        return APIClient().post(WEBHOOK_URL, body, format="json", **headers)

    def test_sem_autorizacao(self, user):
        res = self._post({"event": {"app_user_id": str(user.id)}}, auth=None)
        assert res.status_code == 401

    def test_autorizacao_errada(self, user):
        res = self._post({"event": {"app_user_id": str(user.id)}}, auth="Bearer outro")
        assert res.status_code == 401

    def test_webhook_desligado_sem_segredo(self, settings, user):
        settings.REVENUECAT_WEBHOOK_AUTH = ""
        res = self._post({"event": {"app_user_id": str(user.id)}}, auth="")
        assert res.status_code == 401

    def test_renovacao_atualiza_pelo_revenuecat(self, user):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber())) as get:
            res = self._post({"event": {"type": "RENEWAL", "app_user_id": str(user.id)}})
        assert res.status_code == 200
        assert get.called  # estado relido da API, não do evento
        user.refresh_from_db()
        assert user.has_active_subscription

    def test_expiracao(self, user):
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber())):
            self._post({"event": {"type": "INITIAL_PURCHASE", "app_user_id": str(user.id)}})
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber(entitlement=None))):
            self._post({"event": {"type": "EXPIRATION", "app_user_id": str(user.id)}})
        user.refresh_from_db()
        assert not user.has_active_subscription

    def test_usuario_pelo_alias(self, user):
        body = {"event": {"type": "TRANSFER", "app_user_id": "$RCAnonymousID:abc", "aliases": ["$RCAnonymousID:abc", str(user.id)]}}
        with mock.patch("accounts.revenuecat.requests.get", return_value=_rc_response(_subscriber())):
            res = self._post(body)
        assert res.status_code == 200
        user.refresh_from_db()
        assert user.has_active_subscription

    def test_usuario_desconhecido_responde_200(self):
        with mock.patch("accounts.revenuecat.requests.get") as get:
            res = self._post({"event": {"type": "RENEWAL", "app_user_id": "nao-e-uuid"}})
        assert res.status_code == 200
        assert not get.called

    def test_revenuecat_fora_do_ar_pede_reenvio(self, user):
        with mock.patch("accounts.revenuecat.requests.get", side_effect=requests.Timeout("t")):
            res = self._post({"event": {"type": "RENEWAL", "app_user_id": str(user.id)}})
        assert res.status_code == 503
