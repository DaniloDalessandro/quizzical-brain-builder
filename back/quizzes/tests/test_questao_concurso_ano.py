"""
Danilo (16/12/2026): cadastro de perguntas ganha os campos Concurso e Ano,
na tela, na API, nos filtros do banco e na importação por IA.
"""
import pytest
from django.utils import timezone

from quizzes.ai_views import AiQuestionConfirmView, _ano_valido, _normalize_questions
from quizzes.models import Question

from .factories import BancaFactory, DisciplineFactory, QuestionFactory, QuizNatureFactory
from .test_views_questions import admin_client  # noqa: F401  (fixture)

URL = '/api/simulados/questions/'


def _dados(**extra):
    d = {
        'text': 'Quem fundou a cidade de São Luís em 1612?',
        'type': 'multiple_choice',
        'nature': str(QuizNatureFactory().pk),
        'discipline': str(DisciplineFactory().pk),
        'banca': str(BancaFactory().pk),
        'is_active': True,
        'options': [
            {'text': 'Daniel de La Touche', 'is_correct': True},
            {'text': 'Jerônimo de Albuquerque', 'is_correct': False},
        ],
    }
    d.update(extra)
    return d


@pytest.mark.django_db
class TestCadastroConcursoAno:
    def test_cria_com_concurso_e_ano_em_caixa_alta(self, admin_client):  # noqa: F811
        c, _ = admin_client
        res = c.post(URL, _dados(concurso=' tj-ma ', ano=2024), format='json')
        assert res.status_code == 201, res.data
        q = Question.objects.get(pk=res.data['id'])
        assert q.concurso == 'TJ-MA'
        assert q.ano == 2024
        assert res.data['concurso'] == 'TJ-MA' and res.data['ano'] == 2024

    def test_campos_sao_opcionais(self, admin_client):  # noqa: F811
        c, _ = admin_client
        res = c.post(URL, _dados(), format='json')
        assert res.status_code == 201, res.data
        q = Question.objects.get(pk=res.data['id'])
        assert q.concurso == '' and q.ano is None

    def test_ano_fora_do_intervalo_e_recusado(self, admin_client):  # noqa: F811
        c, _ = admin_client
        res = c.post(URL, _dados(ano=1800), format='json')
        assert res.status_code == 400 and 'ano' in res.data
        res = c.post(URL, _dados(ano=timezone.now().year + 2), format='json')
        assert res.status_code == 400 and 'ano' in res.data

    def test_edicao_altera_e_limpa(self, admin_client):  # noqa: F811
        c, _ = admin_client
        q = QuestionFactory(concurso='TJ-MA', ano=2020)
        res = c.patch(f'{URL}{q.pk}/', {'concurso': 'Prefeitura de São Luís', 'ano': 2023}, format='json')
        assert res.status_code == 200, res.data
        q.refresh_from_db()
        assert (q.concurso, q.ano) == ('PREFEITURA DE SÃO LUÍS', 2023)
        res = c.patch(f'{URL}{q.pk}/', {'concurso': '', 'ano': None}, format='json')
        assert res.status_code == 200, res.data
        q.refresh_from_db()
        assert (q.concurso, q.ano) == ('', None)

    def test_filtros_do_banco(self, admin_client):  # noqa: F811
        c, _ = admin_client
        a = QuestionFactory(concurso='TJ-MA', ano=2024)
        QuestionFactory(concurso='TCE-MA', ano=2023)
        QuestionFactory()
        res = c.get(URL, {'page': 1, 'concurso': 'tj', 'ano': '2024'})
        assert res.status_code == 200
        assert [r['id'] for r in res.data['results']] == [str(a.pk)]


def test_ano_valido():
    assert _ano_valido('2024') == 2024
    assert _ano_valido(2019) == 2019
    assert _ano_valido('Prova de 2018/2019') == 2018
    assert _ano_valido(None) is None
    assert _ano_valido('1800') is None
    assert _ano_valido(str(timezone.now().year + 5)) is None


@pytest.mark.django_db
def test_importacao_por_ia_grava_concurso_e_ano_da_prova():
    exam_info = {'banca': 'Cebraspe', 'year': '2024', 'orgao': 'TJ-MA', 'cargo': 'Analista'}
    brutas = [{
        'number': 1, 'text': 'Enunciado da questão importada da prova do TJ-MA.',
        'options': [{'text': 'Certo', 'is_correct': True}, {'text': 'Errado', 'is_correct': False}],
        'discipline': 'Direito', 'nature': 'Concurso',
    }]
    q = _normalize_questions(brutas, exam_info)[0]
    assert q['concurso'] == 'TJ-MA' and q['ano'] == 2024

    from accounts.tests.factories import AdminUserFactory
    qid = AiQuestionConfirmView()._save_question(q, AdminUserFactory())
    salva = Question.objects.get(pk=qid)
    assert (salva.concurso, salva.ano) == ('TJ-MA', 2024)
