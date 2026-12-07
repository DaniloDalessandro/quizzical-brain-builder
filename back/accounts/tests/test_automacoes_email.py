"""
As tres automacoes de e-mail ligadas nesta leva:

  simulado_completed   -> ao finalizar um simulado
  payment_declined     -> no webhook invoice.payment_failed do Stripe
  subscription_expired -> na varredura periodica, quando o Premium acaba

E a garantia de que payment_approved e subscription_expiring continuam SEM
automacao, porque quem cuida deles e o premium_notices (senao o assinante
receberia dois e-mails de cada).
"""
import json
from datetime import timedelta
from unittest import mock

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts import premium_notices as pn
from accounts.models import Subscription, SubscriptionNotice, UserRole
from emails.models import EmailAutomation
from quizzes.models import Notification, Participation, Quiz
from .factories import UserFactory

WEBHOOK_URL = "/api/accounts/payments/webhook/"
ALVO = "emails.services.email_service.EmailService.trigger_automation"


@pytest.fixture(autouse=True)
def _settings(settings):
    settings.STRIPE_SECRET_KEY = "sk_test_x"
    settings.STRIPE_WEBHOOK_SECRET = ""
    settings.FRONTEND_URL = "https://hml.example.com"
    return settings


# O CI roda com --nomigrations: as automacoes e as permissoes semeadas por
# data migration nao existem no banco de teste. Estas fixtures criam os mesmos
# dados com o codigo da migration (ou o minimo que o teste precisa).

@pytest.fixture
def automacoes_novas(db):
    import importlib
    from django.apps import apps as django_apps
    importlib.import_module(
        "emails.migrations.0009_automacoes_resultado_pagamento_expiracao").criar(django_apps, None)


@pytest.fixture
def participante_pode_participar(db):
    from accounts.models import Permission, RolePermission
    perm, _ = Permission.objects.get_or_create(
        codename="participate_simulado",
        defaults={"name": "participate_simulado", "description": ""})
    RolePermission.objects.get_or_create(role=UserRole.ROLE_PARTICIPANT, permission=perm)


def _ok():
    """Imita o SendResult de sucesso que trigger_automation devolve."""
    return mock.Mock(success=True, error=None)


def _usuario(nome, papel=None):
    """UserFactory sempre cria o profile com 'Test'; o nome do e-mail vem dali."""
    u = UserFactory()
    u.profile.first_name = nome
    u.profile.save(update_fields=["first_name"])
    if papel:
        UserRole.objects.get_or_create(user=u, role=papel)
    u.refresh_from_db()
    return u


def _sub(user, days=30, gateway="stripe", plan="monthly", **kw):
    now = timezone.now()
    return Subscription.objects.create(
        user=user, status=Subscription.STATUS_ACTIVE, plan=plan,
        starts_at=now - timedelta(days=30), ends_at=now + timedelta(days=days),
        gateway=gateway, will_renew=kw.pop("will_renew", True), **kw,
    )


# ── O catalogo ────────────────────────────────────────────────────────────────

@pytest.mark.django_db
class TestCatalogo:
    @pytest.mark.usefixtures("automacoes_novas")
    def test_as_tres_novas_estao_ativas_com_template(self):
        for evento in ("simulado_completed", "payment_declined", "subscription_expired"):
            auto = EmailAutomation.objects.filter(event=evento).first()
            assert auto is not None, f"automacao {evento} nao foi criada"
            assert auto.status == "active"
            assert auto.template_id, f"automacao {evento} sem template"

    def test_premium_nao_tem_automacao(self):
        """
        payment_approved e subscription_expiring sao cuidados pelo
        premium_notices. Criar automacao para eles manda e-mail em dobro.
        """
        duplicadas = EmailAutomation.objects.filter(
            event__in=["payment_approved", "subscription_expiring"],
        )
        assert not duplicadas.exists(), (
            "Estes eventos ja sao enviados pelo premium_notices; uma automacao "
            "aqui faria o assinante receber dois e-mails."
        )

    def test_email_confirmation_saiu_do_catalogo(self):
        eventos = dict(EmailAutomation.EVENT_CHOICES)
        assert "email_confirmation" not in eventos


# ── simulado_completed ────────────────────────────────────────────────────────

@pytest.mark.django_db
@pytest.mark.usefixtures("participante_pode_participar")
class TestResultadoDoSimulado:
    def _montar(self):
        dono = _usuario("Ana", papel="participant")
        quiz = Quiz.objects.create(
            title="Simulado de Portugues", creator=dono, status="published",
        )
        p = Participation.objects.create(
            quiz=quiz, user=dono, start_time=timezone.now() - timedelta(minutes=5),
        )
        return dono, quiz, p

    def _finalizar(self, user, quiz, p):
        c = APIClient()
        c.force_authenticate(user=user)
        return c.post(f"/api/simulados/{quiz.id}/participate/{p.id}/finish/", {}, format="json")

    def test_dispara_com_o_contexto_certo(self):
        user, quiz, p = self._montar()
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = self._finalizar(user, quiz, p)
        assert res.status_code == 200

        assert envio.call_count == 1
        args, kwargs = envio.call_args
        assert args[0] == "simulado_completed"
        assert kwargs["to_email"] == user.email
        ctx = kwargs["context"]
        assert ctx["titulo_simulado"] == "Simulado de Portugues"
        assert ctx["nome"] == "Ana"
        assert str(quiz.id) in ctx["link_gabarito"]
        assert str(p.id) in ctx["link_gabarito"]
        for chave in ("acertos", "erros", "em_branco", "total_questoes", "percentual"):
            assert chave in ctx

    def test_falha_no_email_nao_quebra_a_finalizacao(self):
        user, quiz, p = self._montar()
        with mock.patch(ALVO, side_effect=RuntimeError("SMTP fora do ar")):
            res = self._finalizar(user, quiz, p)
        assert res.status_code == 200
        p.refresh_from_db()
        assert p.completed is True

    def test_nao_dispara_de_novo_ao_refinalizar(self):
        user, quiz, p = self._montar()
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert self._finalizar(user, quiz, p).status_code == 200
            assert self._finalizar(user, quiz, p).status_code == 400
        assert envio.call_count == 1


# ── payment_declined ──────────────────────────────────────────────────────────

@pytest.mark.django_db
class TestPagamentoRecusado:
    def _webhook(self, invoice):
        c = APIClient()
        corpo = json.dumps({"type": "invoice.payment_failed", "data": {"object": invoice}})
        return c.post(WEBHOOK_URL, corpo, content_type="application/json")

    def test_avisa_o_dono_da_assinatura(self):
        user = _usuario("Bruno")
        _sub(user, gateway="stripe", gateway_subscription_id="sub_123", plan="quarterly")

        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = self._webhook({"id": "in_1", "subscription": "sub_123"})
        assert res.status_code == 200

        assert envio.call_count == 1
        args, kwargs = envio.call_args
        assert args[0] == "payment_declined"
        assert kwargs["to_email"] == user.email
        assert kwargs["context"]["plano"] == "Trimestral"
        assert kwargs["context"]["link_assinar"].endswith("/assinar")

    def test_assinatura_desconhecida_nao_manda_nada(self):
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = self._webhook({"id": "in_2", "subscription": "sub_que_nao_existe"})
        assert res.status_code == 200
        envio.assert_not_called()

    def test_webhook_responde_200_mesmo_se_o_email_explodir(self):
        user = UserFactory()
        _sub(user, gateway="stripe", gateway_subscription_id="sub_erro")
        with mock.patch(ALVO, side_effect=RuntimeError("provedor fora")):
            res = self._webhook({"id": "in_3", "subscription": "sub_erro"})
        # Se devolvesse erro, o Stripe ficaria reenviando o evento para sempre.
        assert res.status_code == 200


# ── subscription_expired ──────────────────────────────────────────────────────

@pytest.mark.django_db
class TestPremiumExpirado:
    def _vencida(self, horas=2, **kw):
        user = kw.pop("user", None) or _usuario("Carla")
        now = timezone.now()
        sub = Subscription.objects.create(
            user=user, status=Subscription.STATUS_ACTIVE, plan="monthly",
            starts_at=now - timedelta(days=31), ends_at=now - timedelta(hours=horas),
            gateway="stripe_pix", will_renew=False, **kw,
        )
        return user, sub

    def test_avisa_quem_acabou_de_perder(self):
        user, sub = self._vencida(horas=2)
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert pn.send_expired_notices() == 1

        args, kwargs = envio.call_args
        assert args[0] == "subscription_expired"
        assert kwargs["to_email"] == user.email
        assert kwargs["context"]["nome"] == "Carla"
        assert kwargs["context"]["plano"] == "Mensal"
        assert kwargs["context"]["link_assinar"].endswith("/assinar")

        assert SubscriptionNotice.objects.filter(
            subscription=sub, kind=SubscriptionNotice.KIND_EXPIRED,
        ).count() == 1
        assert Notification.objects.filter(user=user, type="premium_expired").exists()

    def test_nao_repete_na_segunda_passada(self):
        self._vencida(horas=2)
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert pn.send_expired_notices() == 1
            assert pn.send_expired_notices() == 0
        assert envio.call_count == 1

    def test_ignora_quem_venceu_ha_muito_tempo(self):
        """Primeira execucao nao pode disparar e-mail para assinatura antiga."""
        self._vencida(horas=72)
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert pn.send_expired_notices() == 0
        envio.assert_not_called()

    def test_ignora_quem_ainda_tem_periodo_valendo(self):
        """Pix renovado antes do fim empilha periodos: nao acabou."""
        user, _ = self._vencida(horas=2)
        _sub(user, days=20, gateway="stripe_pix", will_renew=False)
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert pn.send_expired_notices() == 0
        envio.assert_not_called()

    def test_marca_falha_no_aviso_quando_o_envio_nao_sai(self):
        _, sub = self._vencida(horas=2)
        with mock.patch(ALVO, return_value=mock.Mock(success=False, error="sem provider")):
            assert pn.send_expired_notices() == 1
        aviso = SubscriptionNotice.objects.get(
            subscription=sub, kind=SubscriptionNotice.KIND_EXPIRED)
        assert aviso.email_sent is False
        assert "sem provider" in aviso.email_error
