"""Comando criar_usuarios_teste: 2 contas gratuitas e 2 pagas, só em HML."""
import pytest
from django.core.management import CommandError, call_command

from accounts.models import Subscription, User


@pytest.fixture(autouse=True)
def frontend_hml(settings):
    settings.FRONTEND_URL = 'https://hml.nexusimulator.com'


@pytest.fixture
def hml(monkeypatch):
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'homologation')
    monkeypatch.setenv('HML_TEST_USERS_PASSWORD', 'SenhaDeTesteHml#1')


def _contas():
    """Contas de participante (o admin de teste é conferido à parte)."""
    return (User.objects.filter(email__endswith='@hml.nexusimulator.com')
            .exclude(email__startswith='teste.admin@').order_by('email'))


@pytest.mark.django_db
def test_cria_duas_gratuitas_e_duas_pagas(hml):
    call_command('criar_usuarios_teste')
    contas = {u.email.split('@')[0]: u for u in _contas()}
    assert set(contas) == {'teste.gratis1', 'teste.gratis2', 'teste.pago1', 'teste.pago2'}
    for nome, user in contas.items():
        assert user.check_password('SenhaDeTesteHml#1')
        assert user.roles.filter(role='participant').exists()
        assert user.profile.cpf is None
        assert user.can_access_simulados == nome.startswith('teste.pago')


@pytest.mark.django_db
def test_idempotente_e_atualiza_senha(hml, monkeypatch):
    call_command('criar_usuarios_teste')
    monkeypatch.setenv('HML_TEST_USERS_PASSWORD', 'OutraSenha#2')
    call_command('criar_usuarios_teste')
    assert _contas().count() == 4
    assert Subscription.objects.filter(user__email__startswith='teste.pago', status='active').count() == 2
    assert all(u.check_password('OutraSenha#2') for u in _contas())


@pytest.mark.django_db
def test_gratuita_volta_a_ser_gratuita(hml):
    call_command('criar_usuarios_teste')
    user = User.objects.get(email='teste.gratis1@hml.nexusimulator.com')
    from django.utils import timezone
    from datetime import timedelta
    Subscription.objects.create(user=user, status='active', ends_at=timezone.now() + timedelta(days=30))
    call_command('criar_usuarios_teste')
    user.refresh_from_db()
    assert not user.has_active_subscription


@pytest.mark.django_db
def test_nao_roda_fora_da_hml(monkeypatch):
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'production')
    monkeypatch.setenv('HML_TEST_USERS_PASSWORD', 'x')
    with pytest.raises(CommandError):
        call_command('criar_usuarios_teste')
    assert not _contas().exists()


@pytest.mark.django_db
def test_sem_secret_senha_aleatoria(monkeypatch):
    """Repositório público: sem o secret, nenhuma senha conhecida (a antiga vazou no histórico)."""
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'homologation')
    monkeypatch.setenv('HML_TEST_USERS_PASSWORD', 'SenhaAntiga#1')
    call_command('criar_usuarios_teste')
    monkeypatch.delenv('HML_TEST_USERS_PASSWORD', raising=False)
    call_command('criar_usuarios_teste')
    assert _contas().count() == 4
    assert not any(u.check_password('SenhaAntiga#1') for u in _contas())
    assert all(u.has_usable_password() for u in _contas())


@pytest.mark.django_db
def test_nao_roda_com_sentry_hml_mas_url_de_producao(monkeypatch, settings):
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'homologation')
    settings.FRONTEND_URL = 'https://nexusimulator.com'
    with pytest.raises(CommandError):
        call_command('criar_usuarios_teste')
    assert not _contas().exists()


@pytest.mark.django_db
def test_forcar_nao_vale_sem_debug(monkeypatch, settings):
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'production')
    settings.FRONTEND_URL = 'https://nexusimulator.com'
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command('criar_usuarios_teste', '--forcar')
    assert not _contas().exists()


def _login(email, senha):
    from rest_framework.test import APIClient
    return APIClient().post('/api/accounts/login/', {'email': email, 'password': senha}, format='json')


@pytest.mark.django_db
def test_conta_de_teste_entra_em_hml(hml):
    call_command('criar_usuarios_teste')
    assert _login('teste.pago1@hml.nexusimulator.com', 'SenhaDeTesteHml#1').status_code == 200


@pytest.mark.django_db
def test_conta_de_teste_nao_entra_em_producao(hml, monkeypatch, settings):
    call_command('criar_usuarios_teste')
    # mesmo que a conta exista e a senha esteja certa, fora da HML o login é recusado
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'production')
    settings.FRONTEND_URL = 'https://nexusimulator.com'
    res = _login('teste.pago1@hml.nexusimulator.com', 'SenhaDeTesteHml#1')
    assert res.status_code == 400
    assert 'access_token' not in res.cookies


@pytest.mark.django_db
def test_create_admin_sem_senha_no_ambiente_nao_cria(monkeypatch):
    """Sem senha padrão no código: sem ADMIN_PASSWORD o admin não é criado."""
    monkeypatch.delenv('ADMIN_PASSWORD', raising=False)
    monkeypatch.setenv('ADMIN_EMAIL', 'admin.sem.senha@exemplo.com')
    call_command('create_admin')
    assert not User.objects.filter(email='admin.sem.senha@exemplo.com').exists()


@pytest.mark.django_db
def test_admin_de_teste(hml):
    call_command('criar_usuarios_teste')
    call_command('criar_usuarios_teste')  # idempotente
    admin = User.objects.get(email='teste.admin@hml.nexusimulator.com')
    assert admin.check_password('SenhaDeTesteHml#1')
    assert admin.roles.filter(role='admin').count() == 1
    assert not admin.is_superuser
    assert _login('teste.admin@hml.nexusimulator.com', 'SenhaDeTesteHml#1').status_code == 200


@pytest.mark.django_db
def test_admin_de_teste_nao_entra_em_producao(hml, monkeypatch, settings):
    call_command('criar_usuarios_teste')
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'production')
    settings.FRONTEND_URL = 'https://nexusimulator.com'
    assert _login('teste.admin@hml.nexusimulator.com', 'SenhaDeTesteHml#1').status_code == 400
