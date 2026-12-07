"""
Dois bugs da area de Usuarios:

1. Admin redefinia a senha de alguem e disparava a automacao `new_admin`,
   cujo template diz "voce agora e administrador" e nao renderiza
   `senha_temp`. A pessoa perdia o acesso e recebia um e-mail sem a senha.

2. Login com Google criava usuario e perfil sem papel. Como toda permissao
   vem do papel, a conta nova ficava sem o banco de questoes e sem IA.
"""
from unittest import mock

import pytest
from rest_framework.test import APIClient

from accounts.models import Permission, Profile, RolePermission, UserRole
from accounts.permissions import user_has_perm
from django.contrib.auth import get_user_model
from emails.models import EmailAutomation, EmailTemplate
from .factories import AdminUserFactory, UserFactory

U = get_user_model()
ALVO = "emails.services.email_service.EmailService.trigger_automation"

# Mesmo par ficticio que test_delete_account.py e test_views_auth.py ja usam:
# o wizard de criacao exige cpf e telefone validos.
CPF_TESTE = "529.982.247-25"
TEL_TESTE = "11999999999"


def _ok():
    return mock.Mock(success=True, error=None)


def _admin_client():
    c = APIClient()
    c.force_authenticate(user=AdminUserFactory())
    return c


# O CI roda com --nomigrations: as data migrations nao executam, entao o
# template, a automacao e a permissao que elas criam nao existem no banco de
# teste. Estas fixtures criam esses dados com o mesmo codigo da migration.
MIGRATION_SENHA_TEMPORARIA = "emails.migrations.0006_senha_temporaria"


@pytest.fixture
def template_senha_temporaria(db):
    import importlib
    from django.apps import apps as django_apps
    importlib.import_module(MIGRATION_SENHA_TEMPORARIA).criar(django_apps, None)


@pytest.fixture
def participante_ve_questoes(db):
    perm, _ = Permission.objects.get_or_create(
        codename="view_question", defaults={"name": "view_question", "description": ""})
    RolePermission.objects.get_or_create(role=UserRole.ROLE_PARTICIPANT, permission=perm)


# ── O template novo ───────────────────────────────────────────────────────────

@pytest.mark.django_db
@pytest.mark.usefixtures("template_senha_temporaria")
class TestTemplateSenhaTemporaria:
    def test_existe_e_mostra_a_senha(self):
        tpl = EmailTemplate.objects.filter(slug="senha_temporaria").first()
        assert tpl is not None, "a migration nao criou o template"
        assert tpl.status == "active"
        for var in ("{{senha_temp}}", "{{email}}", "{{link_login}}"):
            assert var in tpl.html_content, f"{var} faltando no HTML"
            assert var in tpl.text_content, f"{var} faltando no texto"

    def test_nao_se_apresenta_como_promocao_a_admin(self):
        tpl = EmailTemplate.objects.get(slug="senha_temporaria")
        assert "administrador" not in tpl.subject.lower()

    def test_automacao_ativa_e_apontada_ao_template(self):
        auto = EmailAutomation.objects.filter(event="temp_password").first()
        assert auto is not None
        assert auto.status == "active"
        assert auto.template and auto.template.slug == "senha_temporaria"

    def test_o_template_de_admin_continua_sem_senha(self):
        """
        O new_admin nao deve virar o e-mail de senha: ele e so promocao.
        Se alguem puser senha_temp nele, este teste avisa.
        """
        tpl = EmailTemplate.objects.filter(slug="novo_admin").first()
        if tpl:
            assert "{{senha_temp}}" not in (tpl.html_content or "")


# ── Redefinicao de senha pelo admin ───────────────────────────────────────────

@pytest.mark.django_db
class TestRedefinirSenha:
    def _url(self, user):
        return f"/api/accounts/users/{user.pk}/reset-password/"

    def test_usa_senha_temporaria_e_nao_new_admin(self):
        alvo = UserFactory()
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = _admin_client().post(self._url(alvo), {}, format="json")
        assert res.status_code == 200

        assert envio.call_count == 1
        args, kwargs = envio.call_args
        assert args[0] == "temp_password", "ainda esta mandando o e-mail errado"
        ctx = kwargs["context"]
        assert ctx["senha_temp"], "a senha gerada nao foi para o contexto"
        assert ctx["email"] == alvo.email
        assert ctx["link_login"].endswith("/login")

    def test_a_senha_enviada_e_a_que_passou_a_valer(self):
        alvo = UserFactory()
        with mock.patch(ALVO, return_value=_ok()) as envio:
            assert _admin_client().post(self._url(alvo), {}, format="json").status_code == 200
        enviada = envio.call_args[1]["context"]["senha_temp"]
        alvo.refresh_from_db()
        assert alvo.check_password(enviada), "o e-mail mandou uma senha diferente da gravada"

    def test_avisa_o_admin_quando_o_email_nao_sai(self):
        """
        A senha ja foi trocada. Responder 200 deixaria o admin achando que a
        pessoa recebeu, quando ela ficou sem acesso e sem e-mail.
        """
        alvo = UserFactory()
        with mock.patch(ALVO, return_value=mock.Mock(success=False, error="sem provider")):
            res = _admin_client().post(self._url(alvo), {}, format="json")
        assert res.status_code == 502
        assert "outro canal" in res.json()["detail"]

    def test_continua_recusando_admin(self):
        outro = AdminUserFactory()
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = _admin_client().post(self._url(outro), {}, format="json")
        assert res.status_code == 400
        envio.assert_not_called()


# ── Criacao de usuario pelo admin ─────────────────────────────────────────────

@pytest.mark.django_db
class TestCriarUsuario:
    URL = "/api/accounts/users/"

    def _dados(self, email, **extra):
        base = {
            "email": email,
            "first_name": "Novo",
            "last_name": "Usuario",
            "cpf": CPF_TESTE,
            "phone": TEL_TESTE,
        }
        base.update(extra)
        return base

    def test_sem_senha_recebe_a_senha_gerada(self):
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = _admin_client().post(self.URL, self._dados("sem.senha@t.com"), format="json")
        assert res.status_code == 201, res.json()

        args, kwargs = envio.call_args
        assert args[0] == "temp_password", "deveria mandar a senha, nao o e-mail de admin"
        assert kwargs["context"]["senha_temp"]
        assert kwargs["context"]["link_login"].endswith("/login")

    def test_com_senha_recebe_boas_vindas(self):
        with mock.patch(ALVO, return_value=_ok()) as envio:
            res = _admin_client().post(
                self.URL, self._dados("com.senha@t.com", password="SenhaForte1@"), format="json")
        assert res.status_code == 201, res.json()
        assert envio.call_args[0][0] == "user_registered"

    def test_o_usuario_criado_nasce_participante(self):
        res = _admin_client().post(self.URL, self._dados("papel@t.com",
                                                         password="SenhaForte1@"), format="json")
        assert res.status_code == 201, res.json()
        criado = U.objects.get(email="papel@t.com")
        assert list(criado.roles.values_list("role", flat=True)) == [UserRole.ROLE_PARTICIPANT]


# ── Papel no login com Google ─────────────────────────────────────────────────

@pytest.mark.django_db
class TestPapelNoGoogle:
    def _cria_sem_papel(self, email):
        u = U(email=email, username=email, google_id="g-" + email, is_active=True)
        u.set_unusable_password()
        u.save()
        Profile.objects.create(user=u, first_name="G", last_name="Oogle",
                               created_by=u, updated_by=u)
        return u

    def test_o_helper_atribui_participante(self):
        from accounts.views import _garante_papel_participante

        u = self._cria_sem_papel("novo@google.test")
        assert not u.roles.exists()
        _garante_papel_participante(u)
        assert list(u.roles.values_list("role", flat=True)) == [UserRole.ROLE_PARTICIPANT]

    def test_com_papel_o_helper_nao_mexe(self):
        from accounts.views import _garante_papel_participante

        u = UserFactory()
        UserRole.objects.create(user=u, role=UserRole.ROLE_ADMIN)
        _garante_papel_participante(u)
        assert list(u.roles.values_list("role", flat=True)) == [UserRole.ROLE_ADMIN]

    @pytest.mark.usefixtures("participante_ve_questoes")
    def test_sem_papel_perde_o_banco_de_questoes(self):
        """O sintoma que o bug causava, para o teste nao virar tautologia."""
        u = self._cria_sem_papel("sintoma@google.test")
        assert user_has_perm(u, "view_question") is False

        from accounts.views import _garante_papel_participante
        _garante_papel_participante(u)
        assert user_has_perm(u, "view_question") is True

    def test_a_migration_consertou_quem_estava_sem_papel(self):
        """
        A 0033 roda na criacao do banco de teste. Nenhum usuario das fixtures
        deveria sobrar sem papel depois dela — e quem for criado direto no
        model (sem passar pelas views) e caso de teste, nao de producao.
        """
        criados_pelo_fluxo = U.objects.filter(google_id__isnull=True).exclude(
            email__endswith=".test")
        sem_papel = [u.email for u in criados_pelo_fluxo if not u.roles.exists()]
        assert not sem_papel, f"usuarios sem papel: {sem_papel}"
