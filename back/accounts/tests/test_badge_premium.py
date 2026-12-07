"""Badge "Premium" na administração de usuários: quem tem assinatura ativa (comprou)."""
from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription
from .factories import AdminUserFactory, UserFactory

LIST_URL = "/api/accounts/users/"


@pytest.fixture
def admin_client():
    user = AdminUserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


def _sub(user, gateway="stripe", days=20, status=Subscription.STATUS_ACTIVE, plan="monthly"):
    return Subscription.objects.create(
        user=user, gateway=gateway, gateway_subscription_id=f"{gateway}-{user.pk}-{days}",
        status=status, plan=plan,
        starts_at=timezone.now() - timedelta(days=1),
        ends_at=timezone.now() + timedelta(days=days),
    )


def _by_email(data):
    return {u["email"]: u for u in data}


@pytest.mark.django_db
class TestPremiumNaListaDeUsuarios:
    def test_quem_comprou_vem_com_premium(self, admin_client):
        c, _ = admin_client
        comprador = UserFactory()
        _sub(comprador, gateway="stripe", plan="quarterly")
        res = c.get(LIST_URL)
        assert res.status_code == 200
        premium = _by_email(res.json())[comprador.email]["premium"]
        assert premium["plan"] == "quarterly"
        assert premium["gateway"] == "stripe"
        assert premium["ends_at"]

    def test_usuario_comum_sem_premium(self, admin_client):
        c, _ = admin_client
        comum = UserFactory()
        res = c.get(LIST_URL)
        assert _by_email(res.json())[comum.email]["premium"] is None

    def test_assinatura_vencida_ou_cancelada_nao_conta(self, admin_client):
        c, _ = admin_client
        vencida = UserFactory()
        _sub(vencida, days=-1)
        cancelada = UserFactory()
        _sub(cancelada, status=Subscription.STATUS_CANCELLED)
        data = _by_email(c.get(LIST_URL).json())
        assert data[vencida.email]["premium"] is None
        assert data[cancelada.email]["premium"] is None

    def test_mostra_a_que_vence_por_ultimo(self, admin_client):
        c, _ = admin_client
        u = UserFactory()
        _sub(u, gateway="stripe_pix", days=10)
        _sub(u, gateway="google_play", days=40, plan="yearly")
        premium = _by_email(c.get(LIST_URL).json())[u.email]["premium"]
        assert premium["gateway"] == "google_play"
        assert premium["plan"] == "yearly"

    def test_premium_nao_acrescenta_consulta_por_usuario(self, admin_client):
        """Os mesmos usuários, sem e depois com assinatura: o número de consultas não muda."""
        c, _ = admin_client
        usuarios = [UserFactory() for _ in range(5)]
        with CaptureQueriesContext(connection) as sem_assinatura:
            c.get(LIST_URL)
        for u in usuarios:
            _sub(u)
        with CaptureQueriesContext(connection) as com_assinatura:
            res = c.get(LIST_URL)
        assert sum(1 for u in res.json() if u["premium"]) == 5
        assert len(com_assinatura) == len(sem_assinatura)

    def test_detalhe_do_usuario_tem_premium(self, admin_client):
        c, _ = admin_client
        u = UserFactory()
        _sub(u, gateway="google_play")
        res = c.get(f"{LIST_URL}{u.pk}/")
        assert res.status_code == 200
        assert res.json()["premium"]["gateway"] == "google_play"
