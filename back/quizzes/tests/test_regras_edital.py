"""
Simulado gerado por IA segue as regras do edital.

Caso real (edital de São Miguel do Araguaia/GO 2026, Assistente Administrativo):
prova de 100 pontos, mínimo de 50, 4 alternativas (A-D) e pesos por disciplina
(Português 10 × 2, RLM 3 × 1, Goiás 2 × 1, Específicos 25 × 3). O simulado
saía com 5 alternativas, 1 ponto por questão (total 40) e sem nota mínima.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Permission, RolePermission, Subscription
from accounts.tests.factories import ParticipantUserFactory, UserFactory
from agents.core.context import TEMPO_DO_EDITAL, AgentContext
from agents.simulado import agents as A
from quizzes.models import Participation, QuizDiscipline, QuizNature, QuizQuestion, UserAnswer
from quizzes.views import calcular_pontuacao

from .factories import DisciplineFactory, QuestionFactory, QuizFactory


def _ctx(edital_text: str = 'A prova objetiva terá duração de 4 (quatro) horas.', **analysis) -> AgentContext:
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text=edital_text,
                       cargo_hint='Assistente Administrativo', memory=None)
    ctx.analysis = analysis
    return ctx


# ── Regras lidas do edital ────────────────────────────────────────────────────

class TestRegrasDoEdital:
    def test_num_alternativas_do_edital(self):
        assert _ctx(num_alternativas=4).num_alternativas == 4
        assert _ctx().num_alternativas == 5
        assert _ctx(num_alternativas=9).num_alternativas == 5
        assert _ctx(num_alternativas='x').num_alternativas == 5

    def test_peso_valido(self):
        assert A._peso_valido(3) == 3.0
        assert A._peso_valido('2') == 2.0
        assert A._peso_valido(None) == 1.0
        assert A._peso_valido(0) == 1.0
        assert A._peso_valido(50) == 1.0

    def test_regras_sao_miguel(self):
        disc = [
            {'name': 'Português', 'peso': 2.0, 'total': 10},
            {'name': 'RLM', 'peso': 1.0, 'total': 3},
            {'name': 'Goiás', 'peso': 1.0, 'total': 2},
            {'name': 'Específicos', 'peso': 3.0, 'total': 25},
        ]
        r = A.regras_do_edital(_ctx(num_alternativas=4, duracao_minutos=240, pontuacao_minima=50), disc)
        assert r['pontuacao_total'] == 100
        assert r['pontuacao_minima'] == 50
        assert r['duracao_minutos'] == 240
        assert r['num_alternativas'] == 4
        assert r['pesos']['Específicos'] == 3.0

    def test_regras_incoerentes_sao_ignoradas(self):
        disc = [{'name': 'X', 'peso': 1.0, 'total': 40}]
        r = A.regras_do_edital(_ctx(pontuacao_minima=60, duracao_minutos=5000), disc)
        assert r['pontuacao_minima'] is None      # 60 > 40 pontos possíveis
        assert r['duracao_minutos'] is None

    def test_validador_exige_numero_de_alternativas_do_edital(self):
        v = A.ValidatorAgent()
        q = {
            'text': 'Enunciado suficientemente longo para a validação?',
            'options': [{'letter': L, 'text': f'Opção {L}', 'is_correct': L == 'A'} for L in 'ABCD'],
            'correct_answer': 'A',
        }
        assert v._validate(q, 4) is None
        assert 'o edital pede 5' in v._validate(q, 5)

    def test_prompt_pede_alternativas_do_edital(self):
        assert '{n_alt}' in A._GEN_PROMPT
        assert 'não cita a banca' in A._GEN_INSTRUCTIONS


# ── Natureza (Tipo) do simulado ───────────────────────────────────────────────

@pytest.mark.django_db
class TestNatureza:
    def test_concurso_publico_mesmo_com_nome_no_plural(self):
        QuizNature.objects.create(name='Programação', is_active=True)
        alvo = QuizNature.objects.create(name='Concursos Públicos', is_active=True)
        got = A.AssemblerAgent._get_or_create_nature('Concurso Público Prefeitura de São Miguel do Araguaia')
        assert got == alvo

    def test_sem_correspondencia_prefere_concurso_a_primeiro_tipo(self):
        QuizNature.objects.create(name='Programação', is_active=True)
        alvo = QuizNature.objects.create(name='Concurso Público', is_active=True)
        assert A.AssemblerAgent._get_or_create_nature('Edital 01/2026') == alvo


# ── Pontuação com pesos ───────────────────────────────────────────────────────

def _quiz_com_pesos(n_port=2, n_esp=2):
    quiz = QuizFactory(status='published', visibility='public')
    port, esp = DisciplineFactory(), DisciplineFactory()
    QuizDiscipline.objects.create(quiz=quiz, discipline=port, question_count=n_port, peso=2)
    QuizDiscipline.objects.create(quiz=quiz, discipline=esp, question_count=n_esp, peso=3)
    qs = []
    for i in range(n_port):
        q = QuestionFactory(discipline=port)
        QuizQuestion.objects.create(quiz=quiz, question=q, order_index=i, peso=2)
        qs.append(q)
    for i in range(n_esp):
        q = QuestionFactory(discipline=esp)
        QuizQuestion.objects.create(quiz=quiz, question=q, order_index=n_port + i, peso=3)
        qs.append(q)
    return quiz, qs


@pytest.mark.django_db
class TestPontuacaoComPesos:
    def test_total_points_soma_pesos(self):
        quiz, _ = _quiz_com_pesos()
        assert quiz.total_points == 10          # 2×2 + 2×3

    def test_sem_pesos_mantem_um_ponto_por_questao(self):
        quiz = QuizFactory()
        d = DisciplineFactory()
        QuizDiscipline.objects.create(quiz=quiz, discipline=d, question_count=3)
        for i in range(3):
            QuizQuestion.objects.create(quiz=quiz, question=QuestionFactory(discipline=d), order_index=i)
        assert quiz.total_points == 3

    def _answers(self, qs, certas, erradas):
        class _UA:
            def __init__(self, ok):
                self.is_correct = ok
        m = {str(q.id): _UA(True) for q in certas}
        m.update({str(q.id): _UA(False) for q in erradas})
        return m

    def test_padrao_soma_peso_das_certas(self):
        quiz, qs = _quiz_com_pesos()
        qqs = list(quiz.quiz_questions.all())
        # acerta 1 de Português (2) e 1 de Específicos (3), erra 1 de Específicos
        ans = self._answers(qs, [qs[0], qs[2]], [qs[3]])
        assert calcular_pontuacao(quiz, None, qqs, ans, 2, 1, 1) == 5

    def test_erro_anula_acerto_com_pesos(self):
        quiz, qs = _quiz_com_pesos()
        quiz.scoring_mode = 'negative'
        qqs = list(quiz.quiz_questions.all())
        ans = self._answers(qs, [qs[2], qs[3]], [qs[0]])
        assert calcular_pontuacao(quiz, None, qqs, ans, 2, 1, 1) == 4   # 3 + 3 − 2


@pytest.mark.django_db
def test_finalizar_usa_pesos_e_nota_minima():
    quiz, qs = _quiz_com_pesos()
    quiz.nota_minima = 6
    quiz.save(update_fields=['nota_minima'])

    user = ParticipantUserFactory()
    for code in ('participate_simulado',):
        perm, _ = Permission.objects.get_or_create(codename=code, defaults={'name': code, 'description': ''})
        for role in user.roles.values_list('role', flat=True):
            RolePermission.objects.get_or_create(role=role, permission=perm)
    Subscription.objects.create(
        user=user, status=Subscription.STATUS_ACTIVE,
        starts_at=timezone.now(), ends_at=timezone.now() + timedelta(days=30),
    )
    p = Participation.objects.create(user=user, quiz=quiz, total_points=quiz.total_points)
    for q, ok in ((qs[0], True), (qs[2], True), (qs[3], False)):
        opt = q.options.filter(is_correct=ok).first()
        UserAnswer.objects.create(participation=p, question=q, selected_option=opt, is_correct=ok)

    c = APIClient()
    c.force_authenticate(user=user)
    res = c.post(f'/api/simulados/{quiz.id}/participate/{p.id}/finish/')
    assert res.status_code == 200, res.data
    assert res.data['score'] == 5
    assert res.data['total_points'] == 10
    assert res.data['nota_minima'] == 6
    assert res.data['aprovado'] is False
    p.refresh_from_db()
    assert p.score == 5


def test_tempo_do_edital_e_sentinela():
    assert TEMPO_DO_EDITAL == -1


# ── Falta detectada antes de salvar (HML 07/12/2026: "Língua Portuguesa 9 de 10") ──

def _gerada(texto, n=4):
    return {
        'text': texto,
        'options': [{'letter': L, 'text': f'{texto} {L}', 'is_correct': L == 'A'} for L in 'ABCDE'[:n]],
        'correct_answer': 'A',
    }


@pytest.mark.django_db
class TestFaltaContaRepetidas:
    def test_gerada_igual_a_questao_do_banco_conta_como_falta(self):
        banco = QuestionFactory(text='Assinale a alternativa correta sobre crase no texto.')
        ctx = _ctx()
        ctx.disciplines = [{'name': 'Português', 'question_count': 3}]
        ctx.bank_found = {'Português': [banco]}
        ctx.validated = {'Português': [_gerada('  assinale a alternativa CORRETA sobre crase no texto. '),
                                       _gerada('Questão nova sobre concordância verbal?')]}
        faltas = A.faltas_por_disciplina(ctx)
        assert [(d['name'], n) for d, n in faltas] == [('Português', 1)]

    def test_banco_repetido_em_duas_disciplinas_conta_uma_vez(self):
        q = QuestionFactory()
        ctx = _ctx()
        ctx.disciplines = [{'name': 'A', 'question_count': 1}, {'name': 'B', 'question_count': 1}]
        ctx.bank_found = {'A': [q], 'B': [q]}
        ctx.validated = {}
        assert [(d['name'], n) for d, n in A.faltas_por_disciplina(ctx)] == [('B', 1)]

    def test_mesmo_texto_com_outro_numero_de_alternativas_conta_como_falta(self):
        """Enunciado é único no banco: a gerada igual não é salva, e outra é gerada no lugar."""
        texto = 'Enunciado repetido de um teste anterior com cinco opções?'
        antiga = QuestionFactory(text=texto)
        antiga.options.create(text='extra', is_correct=False, order_index=4)   # factory cria 4
        ctx = _ctx()
        ctx.disciplines = [{'name': 'Português', 'question_count': 1}]
        ctx.bank_found = {}
        ctx.validated = {'Português': [_gerada(texto, n=4)]}
        assert [n for _, n in A.faltas_por_disciplina(ctx)] == [1]
        assert A.AssemblerAgent._save_question(
            _gerada(texto, n=4), DisciplineFactory(), antiga.nature, None, UserFactory(),
        ) is None
        # Com o mesmo nº de alternativas, reaproveita a do banco.
        assert A.AssemblerAgent._save_question(
            _gerada(f'  {texto.upper()} ', n=5), DisciplineFactory(), antiga.nature, None, UserFactory(),
        ) == antiga
