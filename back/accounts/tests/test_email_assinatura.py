"""Assinatura padrão: deve sair em todos os e-mails, uma vez só."""
import pytest
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.email_utils import email_boas_vindas, send_html_email
from accounts.models import Subscription
from emails import signature
from emails.services.email_service import EmailService
from .factories import AdminUserFactory, UserFactory

URL = "/api/emails/signature/"


@pytest.fixture(autouse=True)
def site(settings):
    settings.FRONTEND_URL = "https://hml.nexusimulator.com"
    settings.DEFAULT_FROM_EMAIL = "NexusIA <support@nexusimulator.com>"
    return settings


@pytest.fixture
def template_boas_vindas(db):
    """
    O CI roda com --nomigrations, entao os templates semeados por migration
    nao existem. Recria o boas_vindas como a 0002 cria e aplica a 0012, que
    tira o rodape proprio, para o teste ver o mesmo HTML da producao.
    """
    import importlib
    from django.apps import apps as django_apps
    from emails.models import EmailTemplate

    m0002 = importlib.import_module("emails.migrations.0002_update_templates")
    EmailTemplate.objects.get_or_create(
        slug="boas_vindas",
        defaults={
            "name": "Boas-vindas",
            "category": "auth",
            "subject": "Bem-vindo ao NexusIA!",
            "html_content": m0002._make_boas_vindas(),
            "text_content": "Ola {{nome}}, seja bem-vindo ao NexusIA!",
            "status": "active",
        },
    )
    importlib.import_module(
        "emails.migrations.0012_remover_rodape_dos_templates").remover(django_apps, None)


def _html_enviado():
    return mail.outbox[-1].alternatives[0][0]


class TestConteudo:
    def test_html_tem_marca_site_suporte_e_ano(self):
        html = signature.signature_html()
        assert signature.SIGNATURE_MARKER in html
        assert "NexusIA" in html
        assert "hml.nexusimulator.com" in html
        assert "support@nexusimulator.com" in html
        assert str(timezone.localtime(timezone.now()).year) in html

    def test_texto_puro(self):
        texto = signature.signature_text()
        assert signature.TEXT_MARKER in texto
        assert "hml.nexusimulator.com" in texto

    def test_suporte_vem_do_from_quando_nao_ha_setting(self, settings):
        settings.SUPPORT_EMAIL = ""
        settings.DEFAULT_FROM_EMAIL = "Equipe <contato@exemplo.com>"
        assert signature._support() == "contato@exemplo.com"

    def test_setting_proprio_tem_prioridade(self, settings):
        settings.SUPPORT_EMAIL = "ajuda@exemplo.com"
        assert signature._support() == "ajuda@exemplo.com"


class TestAplicacao:
    def test_entra_antes_do_fechamento_do_body(self):
        html = signature.apply_html("<html><body><p>Oi</p></body></html>")
        assert html.index(signature.SIGNATURE_MARKER) < html.index("</body>")
        assert html.strip().endswith("</html>")

    def test_fragmento_sem_body_recebe_no_fim(self):
        html = signature.apply_html("<p>Oi</p>")
        assert html.startswith("<p>Oi</p>")
        assert signature.SIGNATURE_MARKER in html

    def test_nao_duplica(self):
        uma = signature.apply_html("<body>Oi</body>")
        duas = signature.apply_html(uma)
        assert uma == duas
        assert duas.count(signature.SIGNATURE_MARKER) == 1

    def test_texto_nao_duplica(self):
        um = signature.apply_text("Oi")
        assert signature.apply_text(um) == um

    def test_html_vazio_continua_vazio(self):
        assert signature.apply("", "") == ("", "")

    def test_body_maiusculo(self):
        assert signature.SIGNATURE_MARKER in signature.apply_html("<BODY>Oi</BODY>")


@pytest.mark.django_db
class TestEnvios:
    def test_send_raw_assina(self):
        """O EmailService respeita o EMAIL_BACKEND dos testes (locmem) e assina."""
        res = EmailService.send_raw(to="a@b.com", subject="Oi", html="<body><p>Oi</p></body>", text="Oi")
        assert res.success, res.error
        msg = mail.outbox[-1]
        assert signature.SIGNATURE_MARKER in _html_enviado()
        assert signature.TEXT_MARKER in msg.body

    def test_send_html_email_assina(self):
        subject, text, html = email_boas_vindas("Ana", "ana@b.com")
        send_html_email(subject, text, html, ["ana@b.com"])
        html_final = _html_enviado()
        assert html_final.count(signature.SIGNATURE_MARKER) == 1
        assert html_final.index(signature.SIGNATURE_MARKER) < html_final.index("</body>")

    def test_email_premium_assina_uma_vez(self):
        from accounts import premium_notices as pn

        user = UserFactory()
        sub = Subscription.objects.create(
            user=user, status=Subscription.STATUS_ACTIVE, plan="monthly", gateway="stripe",
            starts_at=timezone.now(), ends_at=timezone.now() + timezone.timedelta(days=30),
        )
        assert pn.send_welcome(sub.id) is True
        assert _html_enviado().count(signature.SIGNATURE_MARKER) == 1

    def test_um_rodape_so_no_template_base(self):
        """O rodapé antigo saiu: quem fecha o e-mail agora é a assinatura."""
        _, _, html = email_boas_vindas("Ana", "ana@b.com")
        assert "© 2025" not in html
        send_html_email("Oi", "Oi", html, ["ana@b.com"])
        assert _html_enviado().count("Todos os direitos reservados") == 1

    def test_endpoint_para_a_previa(self):
        client = APIClient()
        client.force_authenticate(user=AdminUserFactory())
        res = client.get(URL)
        assert res.status_code == 200
        assert signature.SIGNATURE_MARKER in res.json()["html"]

    def test_endpoint_so_para_admin(self):
        client = APIClient()
        client.force_authenticate(user=UserFactory())
        assert client.get(URL).status_code == 403

    def test_nao_usa_smtp_real_quando_o_backend_e_outro(self, settings):
        """Em dev/teste o EMAIL_BACKEND manda: nada sai para o servidor real."""
        from emails.services.smtp_provider import SMTPEmailProvider

        conexao = SMTPEmailProvider(host="smtp.hostinger.com")._get_connection()
        assert "locmem" in type(conexao).__module__

        settings.EMAIL_BACKEND = SMTPEmailProvider.SMTP_BACKEND
        conexao = SMTPEmailProvider(host="smtp.hostinger.com", port=587)._get_connection()
        assert conexao.host == "smtp.hostinger.com" and conexao.port == 587


@pytest.mark.django_db
class TestRodapeUnico:
    """
    Nenhum template semeado pode trazer rodape proprio: a assinatura padrao
    adiciona um no envio, e o e-mail sairia com dois. Isto pega qualquer
    template novo (ou migration de seed) que volte a embutir rodape.
    """

    def test_nenhum_template_tem_rodape_proprio(self):
        from emails.models import EmailTemplate

        culpados = []
        for tpl in EmailTemplate.objects.all():
            html = tpl.html_content or ""
            if 'class="footer"' in html or "&copy;" in html or "©" in html:
                culpados.append(tpl.slug)
        assert not culpados, (
            "Estes templates trazem rodape proprio e o e-mail sairia com dois "
            f"(a assinatura padrao ja adiciona um): {culpados}"
        )

    @pytest.mark.usefixtures("template_boas_vindas")
    def test_assinatura_fica_no_fim_do_corpo(self):
        """Garante que a assinatura entra uma vez, no lugar certo."""
        from emails.models import EmailTemplate

        tpl = EmailTemplate.objects.filter(slug="boas_vindas").first()
        assert tpl is not None
        html = signature.apply_html(tpl.html_content)
        assert html.count(signature.SIGNATURE_MARKER) == 1
        assert html.index(signature.SIGNATURE_MARKER) < html.rindex("</body>")
