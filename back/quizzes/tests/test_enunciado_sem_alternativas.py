"""
Danilo (09/12/2026): questão do banco com "(A) ... (E) ..." dentro do enunciado
aparecia com as alternativas duas vezes. O enunciado nunca leva as alternativas.
"""
import importlib

import pytest
from django.apps import apps as django_apps

from quizzes.enunciado import remover_alternativas_do_enunciado as remover
from quizzes.models import Option, Question

ENUNCIADO = ('De acordo com a Constituição Federal, é vedada a acumulação remunerada de cargos '
             'públicos, EXCETO, entre outros casos, a de')
OPCOES = [
    'três cargos de professor, quando houver compatibilidade de horário.',
    'um cargo de defensor público com um de professor, quando houver compatibilidade de horário.',
    'um cargo de defensor público com um de oficial de justiça, quando houver compatibilidade de horário.',
    'um cargo de oficial de justiça com um emprego de auditor fiscal.',
    'um cargo de defensor público com um emprego de procurador autárquico.',
]
COLADO = ENUNCIADO + ' ' + ' '.join(f'({l}) {o}' for l, o in zip('ABCDE', OPCOES))


def test_caso_real_corta_no_marcador_da_alternativa_a():
    assert remover(COLADO, OPCOES) == ENUNCIADO


def test_formatos_a_parenteses_e_quebra_de_linha():
    t = 'Qual é a capital do Brasil?\na) Rio de Janeiro\nb) São Paulo\nc) Brasília'
    assert remover(t, ['Rio de Janeiro', 'São Paulo', 'Brasília']) == 'Qual é a capital do Brasil?'
    t = 'Assinale a correta. A. Um B. Dois'
    assert remover(t, [{'text': 'Um'}, {'text': 'Dois'}]) == 'Assinale a correta.'


def test_alternativa_cadastrada_com_a_letra_na_frente():
    com_letra = [f'({l}) {o}' for l, o in zip('ABCDE', OPCOES)]
    assert remover(COLADO, com_letra) == ENUNCIADO


def test_na_duvida_nao_mexe():
    # Alternativas diferentes das opções
    assert remover('Sobre a lei, (A) é falso que x (B) y', ['Rio', 'SP']) == 'Sobre a lei, (A) é falso que x (B) y'
    # Texto continua depois da última alternativa
    t = 'Texto (A) foo (B) bar e mais um parágrafo inteiro que não é alternativa nenhuma aqui'
    assert remover(t, ['foo', 'bar']) == t
    # Alternativa só com figura (sem texto): não dá para conferir
    assert remover('Veja (A) foo (B)', ['foo', '']) == 'Veja (A) foo (B)'
    # Enunciado normal
    assert remover(ENUNCIADO, OPCOES) == ENUNCIADO


@pytest.mark.django_db
def test_edicao_pela_tela_salva_enunciado_limpo():
    from quizzes.serializers import QuestionCreateSerializer
    q = Question.objects.create(text='Enunciado provisório da questão de teste.')
    for i, o in enumerate(OPCOES):
        Option.objects.create(question=q, text=o, is_correct=i == 0, order_index=i)
    s = QuestionCreateSerializer(instance=q, data={'text': COLADO}, partial=True)
    assert s.is_valid(), s.errors
    s.save()
    q.refresh_from_db()
    assert q.text == ENUNCIADO


@pytest.mark.django_db
def test_migracao_limpa_questoes_ja_salvas():
    q = Question.objects.create(text=COLADO)
    for i, o in enumerate(OPCOES):
        Option.objects.create(question=q, text=o, is_correct=i == 0, order_index=i)
    normal = Question.objects.create(text='Quanto é 2 + 2? Responda com atenção.')
    Option.objects.create(question=normal, text='3', order_index=0)
    Option.objects.create(question=normal, text='4', is_correct=True, order_index=1)

    mig = importlib.import_module('quizzes.migrations.0048_enunciado_sem_alternativas')
    mig.limpar(django_apps, None)

    q.refresh_from_db()
    normal.refresh_from_db()
    assert q.text == ENUNCIADO
    assert q.options.count() == 5
    assert normal.text == 'Quanto é 2 + 2? Responda com atenção.'
