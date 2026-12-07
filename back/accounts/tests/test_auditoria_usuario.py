"""O log de auditoria deve registrar quem fez a ação, e não 'Sistema'."""
import pytest
from django.test import RequestFactory
from rest_framework.test import APIClient

from accounts.audit import CurrentRequestMiddleware, get_current_user, log_action_direct
from accounts.models import AuditLog
from accounts.tests.factories import UserFactory
from quizzes.tests.factories import QuizFactory


@pytest.mark.django_db
def test_login_registra_o_usuario():
    user = UserFactory()
    APIClient().post('/api/accounts/login/', {'email': user.email, 'password': 'testpass123'}, format='json')
    log = AuditLog.objects.filter(action='login').latest('timestamp')
    assert log.user == user
    assert log.user_name != 'Sistema'


@pytest.mark.django_db
def test_cadastro_registra_o_novo_usuario():
    from accounts.tests.test_views_auth import TestRegisterView
    data = TestRegisterView()._reg_data('auditoria@test.com')
    res = APIClient().post('/api/accounts/register/', data, format='json')
    assert res.status_code == 201
    log = AuditLog.objects.get(action='register')
    assert log.user is not None and log.user.email == 'auditoria@test.com'
    assert log.user_name != 'Sistema'


@pytest.mark.django_db
def test_middleware_expoe_usuario_da_requisicao_para_signals():
    user = UserFactory()
    request = RequestFactory().get('/')
    request.user = user
    seen = {}

    def view(req):
        seen['user'] = get_current_user()
        log_action_direct(None, 'quiz_updated', 'quizzes', 'teste')
        return None

    CurrentRequestMiddleware(view)(request)
    assert seen['user'] == user
    assert AuditLog.objects.get(details='teste').user == user
    assert get_current_user() is None  # limpo depois da requisição


@pytest.mark.django_db
def test_signal_de_quiz_sem_request_usa_o_criador():
    creator = UserFactory()
    QuizFactory(creator=creator, title='Quiz de auditoria')
    log = AuditLog.objects.get(action='quiz_created', details='"Quiz de auditoria"')
    assert log.user == creator
