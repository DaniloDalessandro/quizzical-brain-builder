"""Seletor de destinatários do WhatsApp (Comunicação): categorias admin / premium / comum."""
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription
from .factories import AdminUserFactory, UserFactory

URL = "/api/whatsapp/users/"


def _com_whats(user, numero):
    user.profile.whatsapp = numero
    user.profile.save()
    return user


def _premium(user):
    Subscription.objects.create(
        user=user, gateway="stripe", gateway_subscription_id=f"sub-{user.pk}",
        status=Subscription.STATUS_ACTIVE, plan="monthly",
        starts_at=timezone.now() - timedelta(days=1),
        ends_at=timezone.now() + timedelta(days=20),
    )
    return user


@pytest.fixture
def cenario():
    admin = _com_whats(AdminUserFactory(), "5598900000001")
    premium = _premium(_com_whats(UserFactory(), "5598900000002"))
    comum = _com_whats(UserFactory(), "5598900000003")
    expirado = _com_whats(UserFactory(), "5598900000004")
    Subscription.objects.create(
        user=expirado, gateway="stripe_pix", gateway_subscription_id="cs-old",
        status=Subscription.STATUS_ACTIVE, plan="monthly",
        starts_at=timezone.now() - timedelta(days=40),
        ends_at=timezone.now() - timedelta(days=9),
    )
    sem_whats = UserFactory()
    inativo = _com_whats(UserFactory(is_active=False), "5598900000005")
    client = APIClient()
    client.force_authenticate(user=admin)
    return {
        "client": client, "admin": admin, "premium": premium, "comum": comum,
        "expirado": expirado, "sem_whats": sem_whats, "inativo": inativo,
    }


def _emails(res):
    return {u["email"]: u for u in res.json()}


@pytest.mark.django_db
class TestDestinatariosWhatsApp:
    def test_lista_todos_com_categoria(self, cenario):
        res = cenario["client"].get(URL)
        assert res.status_code == 200
        por_email = _emails(res)
        assert por_email[cenario["admin"].email]["category"] == "admin"
        assert por_email[cenario["premium"].email]["category"] == "premium"
        assert por_email[cenario["premium"].email]["premium"] is True
        assert por_email[cenario["comum"].email]["category"] == "comum"
        assert por_email[cenario["expirado"].email]["category"] == "comum"

    def test_ignora_sem_whatsapp_e_inativos(self, cenario):
        por_email = _emails(cenario["client"].get(URL))
        assert cenario["sem_whats"].email not in por_email
        assert cenario["inativo"].email not in por_email

    @pytest.mark.parametrize("categoria,quem", [
        ("admin", "admin"), ("premium", "premium"), ("comum", "comum"),
    ])
    def test_filtro_por_categoria(self, cenario, categoria, quem):
        res = cenario["client"].get(URL, {"category": categoria})
        cats = {u["category"] for u in res.json()}
        assert cats == {categoria}
        assert cenario[quem].email in _emails(res)

    def test_busca(self, cenario):
        res = cenario["client"].get(URL, {"search": "000003"})
        assert list(_emails(res)) == [cenario["comum"].email]

    def test_somente_admin(self, cenario):
        c = APIClient()
        c.force_authenticate(user=cenario["comum"])
        assert c.get(URL).status_code == 403
