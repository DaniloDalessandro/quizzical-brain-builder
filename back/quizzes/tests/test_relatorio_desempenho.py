from datetime import timedelta
from unittest import mock

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.tests.factories import ParticipantUserFactory
from quizzes.models import Participation, QuizDiscipline, UserAnswer
from quizzes.relatorio_desempenho import aplicar_ia, casar_disciplina, situacao

from .factories import DisciplineFactory, QuestionFactory, QuizFactory
from .test_views_quizzes import _grant_perm


def test_casar_disciplina_junta_nomes_parecidos():
    nomes = ['Matemática e Raciocínio Lógico', 'Língua Portuguesa']
    assert casar_disciplina('Raciocínio Lógico Matemático', nomes) == 'Matemática e Raciocínio Lógico'
    assert casar_disciplina('LÍNGUA PORTUGUESA', nomes) == 'Língua Portuguesa'
    assert casar_disciplina('Informática', nomes) == 'Informática'
    assert casar_disciplina('', nomes) == 'Sem disciplina'


def test_situacao_usa_corte_de_75():
    assert situacao(80) == 'Domina'
    assert situacao(75) == 'Domina'
    assert situacao(70) == 'Revisar'
    assert situacao(50) == 'Prioridade'


def _dados():
    return {
        'resumo': {'acertos_ultima': 6, 'questoes': 10, 'nota_ultima': 60},
        'disciplinas': [
            {'nome': 'Português', 'acertos': 4, 'total': 5, 'pct': 80, 'situacao': 'Domina'},
            {'nome': 'Matemática', 'acertos': 2, 'total': 5, 'pct': 40, 'situacao': 'Prioridade'},
        ],
        '_erradas': [
            {'disciplina': 'Português', 'enunciado': 'crase'},
            {'disciplina': 'Matemática', 'enunciado': 'regra de três'},
            {'disciplina': 'Matemática', 'enunciado': 'regra de três'},
            {'disciplina': 'Matemática', 'enunciado': 'porcentagem'},
        ],
    }


def test_aplicar_ia_conta_erros_por_topico_e_ordena_por_prioridade():
    ia = {
        'diagnostico': 'Bom avanço 💪',
        'pontos_fortes': ['Português forte'],
        'pontos_criticos': ['Matemática fraca', 'b', 'c', 'd'],
        'topicos': [
            {'n': 1, 'topico': 'crase'}, {'n': 2, 'topico': 'Regra de três'},
            {'n': 3, 'topico': 'Regra de três'}, {'n': 4, 'topico': 'Porcentagem'},
        ],
    }
    dados = aplicar_ia(_dados(), ia)
    assert '_erradas' not in dados
    assert dados['diagnostico'] == 'Bom avanço'
    assert len(dados['pontos_criticos']) == 3
    assert [(t['topico'], t['erros']) for t in dados['o_que_estudar']] == [
        ('Regra de três', 2), ('Porcentagem', 1), ('Crase', 1),
    ]
    hoje = dados['proximos_passos'][0]
    assert hoje['quando'] == 'Hoje'
    assert 'Matemática' in hoje['texto'] and 'regra de três' in hoje['texto']
    assert all('NexusIA' in p['texto'] for p in dados['proximos_passos'] if p['quando'] != 'Em 24 h')


def test_aplicar_ia_sem_resposta_da_ia_ainda_gera_relatorio():
    dados = aplicar_ia(_dados(), None)
    assert 'Você acertou 6 de 10' in dados['diagnostico']
    assert dados['o_que_estudar'][0] == {
        'disciplina': 'Matemática', 'topico': 'Revisar as questões erradas', 'erros': 3, 'situacao': 'Prioridade',
    }


@pytest.mark.django_db
def test_view_relatorio_desempenho():
    cache.clear()
    user = ParticipantUserFactory()
    _grant_perm(user, 'view_own_reports')
    client = APIClient()
    client.force_authenticate(user=user)

    mat = DisciplineFactory(name='Matemática e Raciocínio Lógico')
    outra = DisciplineFactory(name='Raciocínio Lógico Matemático')
    quiz = QuizFactory()
    QuizDiscipline.objects.create(quiz=quiz, discipline=mat, question_count=2)
    q1 = QuestionFactory(discipline=mat)
    q2 = QuestionFactory(discipline=outra)
    agora = timezone.now()
    for n, (score, acerto2) in enumerate([(1, False), (2, True)], start=1):
        p = Participation.objects.create(
            user=user, quiz=quiz, attempt_number=n, completed=True,
            score=score, total_points=2, end_time=agora,
        )
        Participation.objects.filter(pk=p.pk).update(start_time=agora - timedelta(minutes=30))
        UserAnswer.objects.create(participation=p, question=q1, is_correct=True)
        UserAnswer.objects.create(participation=p, question=q2, is_correct=acerto2)

    with mock.patch('quizzes.relatorio_desempenho._chamar_ia', return_value=None):
        resp = client.get(f'/api/simulados/{quiz.id}/relatorio-desempenho/')
    assert resp.status_code == 200, resp.content
    data = resp.json()
    assert data['resumo']['nota_ultima'] == 100
    assert data['resumo']['evolucao'] == 50
    assert data['resumo']['media'] == 75
    assert [d['nome'] for d in data['disciplinas']] == ['MATEMÁTICA E RACIOCÍNIO LÓGICO']
    assert data['tentativas'][0]['tempo_segundos'] == 1800


@pytest.mark.django_db
def test_view_sem_tentativa_da_403():
    user = ParticipantUserFactory()
    _grant_perm(user, 'view_own_reports')
    client = APIClient()
    client.force_authenticate(user=user)
    quiz = QuizFactory()
    resp = client.get(f'/api/simulados/{quiz.id}/relatorio-desempenho/')
    assert resp.status_code == 403


def test_nome_legivel_tira_caixa_alta_e_mantem_siglas():
    from quizzes.relatorio_desempenho import nome_legivel
    assert nome_legivel('MATEMÁTICA E RACIOCÍNIO LÓGICO') == 'Matemática e Raciocínio Lógico'
    assert nome_legivel('LEGISLAÇÃO DO TRT') == 'Legislação do TRT'
    assert nome_legivel('Português') == 'Português'
