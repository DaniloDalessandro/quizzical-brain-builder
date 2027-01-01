"""Totais dos cards do painel do administrador."""
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Subscription
from accounts.tests.factories import AdminUserFactory, ParticipantUserFactory
from live_quiz.models import LiveQuiz

from .factories import QuestionFactory, QuizFactory

URL = '/api/simulados/stats/painel/'


def _assinar(user, dias, status=Subscription.STATUS_ACTIVE):
    agora = timezone.now()
    return Subscription.objects.create(
        user=user, status=status, starts_at=agora - timedelta(days=60), ends_at=agora + timedelta(days=dias),
    )


def _cliente(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


@pytest.mark.django_db
class TestPainelStats:
    def test_separa_usuarios_gratis_e_pagos(self):
        cliente = _cliente(AdminUserFactory())
        antes = cliente.get(URL).data['usuarios']

        pago, vencido, cancelado, gratis, inativo = (ParticipantUserFactory() for _ in range(5))
        _assinar(pago, 30)
        _assinar(pago, 60)  # duas assinaturas não contam a pessoa duas vezes
        _assinar(vencido, -1)
        _assinar(cancelado, 30, Subscription.STATUS_CANCELLED)
        inativo.is_active = False
        inativo.save()
        gratis.date_joined = timezone.now() - timedelta(days=90)
        gratis.save()

        depois = cliente.get(URL).data['usuarios']
        assert depois['total'] - antes['total'] == 4
        assert depois['pagos'] - antes['pagos'] == 1
        assert depois['gratis'] - antes['gratis'] == 3
        assert depois['novos'] - antes['novos'] == 3

    def test_admin_sem_assinatura_nao_conta_como_gratis(self):
        cliente = _cliente(AdminUserFactory())
        antes = cliente.get(URL).data['usuarios']
        AdminUserFactory()
        depois = cliente.get(URL).data['usuarios']
        assert depois['total'] - antes['total'] == 1
        assert depois['gratis'] == antes['gratis']

    def test_conta_simulados_quizzes_e_perguntas(self):
        admin = AdminUserFactory()
        cliente = _cliente(admin)
        antes = cliente.get(URL).data
        QuizFactory(status='published')
        QuizFactory(status='draft')
        LiveQuiz.objects.create(creator=admin, name='a', status=LiveQuiz.STATUS_FINISHED)
        LiveQuiz.objects.create(creator=admin, name='b')
        QuestionFactory(is_active=False)

        depois = cliente.get(URL).data
        assert depois['simulados']['total'] - antes['simulados']['total'] == 2
        assert depois['simulados']['publicados'] - antes['simulados']['publicados'] == 1
        assert depois['quizzes']['total'] - antes['quizzes']['total'] == 2
        assert depois['quizzes']['finalizados'] - antes['quizzes']['finalizados'] == 1
        assert depois['perguntas']['total'] - antes['perguntas']['total'] == 1
        assert depois['perguntas']['ativas'] == antes['perguntas']['ativas']

    def test_so_administrador_acessa(self):
        assert _cliente(ParticipantUserFactory()).get(URL).status_code == 403
        assert APIClient().get(URL).status_code == 401
