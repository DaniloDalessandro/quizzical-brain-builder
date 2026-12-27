"""Vouchers Premium: geração/gestão pelo admin e resgate por quem está no plano gratuito."""
import re
from datetime import timedelta

import pytest
from dateutil.relativedelta import relativedelta
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription, Voucher
from accounts.vouchers import normalize_code
from .factories import AdminUserFactory, UserFactory

LIST_URL = "/api/accounts/vouchers/"
REDEEM_URL = "/api/accounts/vouchers/redeem/"
CODE_RE = re.compile(r"^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$")


def _client(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


@pytest.fixture
def admin():
    user = AdminUserFactory()
    return _client(user), user


@pytest.fixture
def free_user():
    user = UserFactory()
    return _client(user), user


def _gerar(admin_client, months=1, quantity=1, note=""):
    res = admin_client.post(LIST_URL, {"duration_months": months, "quantity": quantity, "note": note}, format="json")
    assert res.status_code == 201, res.json()
    return res.json()


@pytest.mark.django_db
class TestAdminGerencia:
    def test_gera_lote_com_codigos_unicos_e_auditoria(self, admin):
        c, user = admin
        data = _gerar(c, months=3, quantity=5, note="Campanha X")
        assert len(data) == 5
        codes = {v["code"] for v in data}
        assert len(codes) == 5
        assert all(CODE_RE.match(code) for code in codes)
        v = Voucher.objects.get(code=data[0]["code"])
        assert v.duration_months == 3 and v.note == "Campanha X"
        assert v.created_by == user and v.updated_by == user
        assert data[0]["status"] == "active" and data[0]["duration_display"] == "3 meses"

    @pytest.mark.parametrize("months", [2, 12, 0])
    def test_duracao_so_1_3_ou_6(self, admin, months):
        c, _ = admin
        res = c.post(LIST_URL, {"duration_months": months}, format="json")
        assert res.status_code == 400

    def test_quantidade_maxima(self, admin):
        c, _ = admin
        assert c.post(LIST_URL, {"duration_months": 1, "quantity": 51}, format="json").status_code == 400

    def test_lista_todos_os_status(self, admin, free_user):
        c, _ = admin
        a, b, d = (v["code"] for v in _gerar(c, quantity=3))
        fc, _ = free_user
        fc.post(REDEEM_URL, {"code": b}, format="json")
        c.post(f"{LIST_URL}{Voucher.objects.get(code=d).pk}/revoke/")
        status = {v["code"]: v["status"] for v in c.get(LIST_URL).json()}
        assert status == {a: "active", b: "used", d: "revoked"}

    def test_lista_mostra_quem_usou_o_voucher(self, admin, free_user):
        c, _ = admin
        livre, usado = (v["code"] for v in _gerar(c, quantity=2))
        fc, user = free_user
        user.profile.first_name, user.profile.last_name = "Maria", "Silva"
        user.profile.save()
        fc.post(REDEEM_URL, {"code": usado}, format="json")

        por_codigo = {v["code"]: v for v in c.get(LIST_URL).json()}
        assert por_codigo[usado]["used_by_name"].upper() == "MARIA SILVA"
        assert por_codigo[usado]["used_by_email"] == user.email
        assert por_codigo[usado]["used_at"] and por_codigo[usado]["premium_active"] is True
        assert por_codigo[livre]["used_by_name"] is None
        assert por_codigo[livre]["premium_active"] is False

        # Premium vencido: o voucher continua "usado", mas o acesso já acabou.
        Subscription.objects.filter(user=user).update(ends_at=timezone.now() - timedelta(days=1))
        vencido = next(v for v in c.get(LIST_URL).json() if v["code"] == usado)
        assert vencido["status"] == "used" and vencido["premium_active"] is False

    def test_edita_so_voucher_ativo(self, admin, free_user):
        c, _ = admin
        ativo, usado = (v["id"] for v in _gerar(c, quantity=2))
        res = c.patch(f"{LIST_URL}{ativo}/", {"duration_months": 6, "note": "nova"}, format="json")
        assert res.status_code == 200 and res.json()["duration_months"] == 6
        fc, _ = free_user
        fc.post(REDEEM_URL, {"code": Voucher.objects.get(pk=usado).code}, format="json")
        assert c.patch(f"{LIST_URL}{usado}/", {"note": "x"}, format="json").status_code == 400

    def test_usuario_comum_nao_acessa_admin(self, free_user):
        c, _ = free_user
        assert c.get(LIST_URL).status_code == 403
        assert c.post(LIST_URL, {"duration_months": 1}, format="json").status_code == 403


@pytest.mark.django_db
class TestResgate:
    def test_plano_gratuito_vira_premium_pelo_periodo(self, admin, free_user):
        c, _ = admin
        code = _gerar(c, months=3)[0]["code"]
        fc, user = free_user
        assert not user.has_active_subscription

        res = fc.post(REDEEM_URL, {"code": code}, format="json")
        assert res.status_code == 200, res.json()

        user.refresh_from_db()
        assert user.has_active_subscription
        sub = Subscription.objects.get(user=user)
        assert sub.gateway == "voucher" and sub.plan == "voucher_3m" and sub.will_renew is False
        esperado = sub.starts_at + relativedelta(months=3)
        assert abs((sub.ends_at - esperado).total_seconds()) < 1
        v = Voucher.objects.get(code=code)
        assert v.status == "used" and v.used_by == user and v.subscription == sub

    def test_voucher_perde_validade_depois_de_usado(self, admin, free_user):
        c, _ = admin
        code = _gerar(c)[0]["code"]
        fc, _ = free_user
        assert fc.post(REDEEM_URL, {"code": code}, format="json").status_code == 200
        outro = _client(UserFactory())
        res = outro.post(REDEEM_URL, {"code": code}, format="json")
        assert res.status_code == 400 and "já foi usado" in res.json()["detail"]

    def test_quem_ja_e_premium_nao_resgata(self, admin):
        c, _ = admin
        code = _gerar(c)[0]["code"]
        premium = UserFactory()
        Subscription.objects.create(
            user=premium, status=Subscription.STATUS_ACTIVE, plan="monthly", gateway="stripe",
            starts_at=timezone.now(), ends_at=timezone.now() + timedelta(days=10),
        )
        res = _client(premium).post(REDEEM_URL, {"code": code}, format="json")
        assert res.status_code == 400 and "plano gratuito" in res.json()["detail"]
        assert Voucher.objects.get(code=code).status == "active"

    def test_aceita_codigo_minusculo_sem_tracos(self, admin, free_user):
        c, _ = admin
        code = _gerar(c)[0]["code"]
        fc, _ = free_user
        res = fc.post(REDEEM_URL, {"code": f"  {code.replace('-', '').lower()} "}, format="json")
        assert res.status_code == 200, res.json()

    def test_codigo_inexistente_e_vazio(self, free_user):
        fc, _ = free_user
        assert fc.post(REDEEM_URL, {"code": "AAAA-BBBB-CCCC"}, format="json").status_code == 404
        assert fc.post(REDEEM_URL, {"code": ""}, format="json").status_code == 400

    def test_sem_login_nao_resgata(self):
        assert APIClient().post(REDEEM_URL, {"code": "AAAA-BBBB-CCCC"}, format="json").status_code in (401, 403)


@pytest.mark.django_db
class TestRevogar:
    def test_revogado_nao_pode_ser_usado(self, admin, free_user):
        c, _ = admin
        v = _gerar(c)[0]
        assert c.post(f"{LIST_URL}{v['id']}/revoke/").status_code == 200
        fc, _ = free_user
        res = fc.post(REDEEM_URL, {"code": v["code"]}, format="json")
        assert res.status_code == 400 and "revogado" in res.json()["detail"]

    def test_revogar_voucher_usado_encerra_o_premium(self, admin, free_user):
        c, admin_user = admin
        v = _gerar(c)[0]
        fc, user = free_user
        fc.post(REDEEM_URL, {"code": v["code"]}, format="json")
        assert user.has_active_subscription

        res = c.post(f"{LIST_URL}{v['id']}/revoke/")
        assert res.status_code == 200 and res.json()["status"] == "revoked"
        user.refresh_from_db()
        assert not user.has_active_subscription
        voucher = Voucher.objects.get(pk=v["id"])
        assert voucher.revoked_by == admin_user and voucher.updated_by == admin_user
        assert voucher.subscription.status == Subscription.STATUS_CANCELLED

    def test_nao_revoga_duas_vezes(self, admin):
        c, _ = admin
        v = _gerar(c)[0]
        c.post(f"{LIST_URL}{v['id']}/revoke/")
        assert c.post(f"{LIST_URL}{v['id']}/revoke/").status_code == 400


def test_normalize_code():
    assert normalize_code("abcd efgh-jkmn") == "ABCD-EFGH-JKMN"
    assert normalize_code("") == ""


@pytest.mark.django_db
class TestAuditoriaResgate:
    def test_resgate_aparece_no_log_com_o_usuario(self, admin, free_user):
        from accounts.models import AuditLog
        admin_client, _ = admin
        client, user = free_user
        code = _gerar(admin_client)[0]["code"]
        res = client.post(REDEEM_URL, {"code": code}, format="json")
        assert res.status_code == 200
        log = AuditLog.objects.get(action="voucher_redeemed", status="success")
        assert log.user == user
        assert "voucher_1m" in log.details

    def test_resgate_recusado_fica_como_aviso(self, free_user):
        from accounts.models import AuditLog
        client, user = free_user
        res = client.post(REDEEM_URL, {"code": "XXXX-XXXX-XXXX"}, format="json")
        assert res.status_code >= 400
        log = AuditLog.objects.get(action="voucher_redeemed")
        assert log.status == "warning" and log.user == user
