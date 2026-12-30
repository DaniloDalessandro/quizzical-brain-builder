"""Questões do simulado: banca do edital + banca Nexus, e Atualidades (29/12/2026)."""

import pytest

from agents.core.context import AgentContext
from agents.simulado import agents as A
from quizzes.unicidade import bancas_do_simulado

from .factories import BancaFactory, DisciplineFactory, QuestionFactory

TOPICOS = ['Concordância verbal e nominal', 'Regência verbal']
TEXTOS = [
    'Quanto à concordância verbal, assinale a frase correta sobre pássaros migratórios.',
    'A regência verbal do verbo assistir aparece corretamente em qual período?',
    'Em qual oração a concordância nominal do adjetivo está adequada ao substantivo?',
    'Marque o trecho com erro de regência verbal no emprego da preposição exigida.',
]


def _ctx(banca='', sigla='', n=4):
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text='',
                       cargo_hint='', memory=None)
    ctx.analysis = {'banca': banca, 'banca_sigla': sigla, 'num_alternativas': 4}
    ctx.disciplines = [{'name': 'Língua Portuguesa', 'question_count': n, 'topics': TOPICOS}]
    return ctx


@pytest.mark.django_db
class TestBancasDoSimulado:
    def test_busca_so_da_banca_do_edital_e_da_nexus(self):
        disc = DisciplineFactory(name='Língua Portuguesa')
        fgv = BancaFactory(name='FUNDAÇÃO GETULIO VARGAS', sigla='FGV')
        nexus = BancaFactory(name='NEXUSAI', sigla='NEXUS')
        outra = BancaFactory(name='VUNESP', sigla='VUNESP')
        QuestionFactory(discipline=disc, text=TEXTOS[0], banca=outra)
        QuestionFactory(discipline=disc, text=TEXTOS[1], banca=None)
        q_nexus = QuestionFactory(discipline=disc, text=TEXTOS[2], banca=nexus)
        q_fgv = QuestionFactory(discipline=disc, text=TEXTOS[3], banca=fgv)

        ctx = A.BankSearchAgent().run(_ctx('Fundação Getúlio Vargas', 'FGV'))
        assert [q.id for q in ctx.bank_found['Língua Portuguesa']] == [q_fgv.id, q_nexus.id]

        # Uma vaga só: a banca do edital tem preferência.
        ctx = A.BankSearchAgent().run(_ctx('FGV', n=1))
        assert [q.id for q in ctx.bank_found['Língua Portuguesa']] == [q_fgv.id]

        # Banca não identificada ou não cadastrada: só a Nexus.
        for nome in ('Não identificado', 'Banca Que Não Existe'):
            ctx = A.BankSearchAgent().run(_ctx(nome))
            assert [q.id for q in ctx.bank_found['Língua Portuguesa']] == [q_nexus.id]

    def test_cespe_e_cebraspe_sao_a_mesma(self):
        cespe = BancaFactory(name='CESPE/UNB', sigla='CESPE')
        cebraspe = BancaFactory(name='CEBRASPE', sigla='CEBRASPE')
        BancaFactory(name='FCC', sigla='FCC')
        edital, nexus = bancas_do_simulado('Centro Brasileiro de Pesquisa em Avaliação', 'Cebraspe')
        assert edital == {cespe.id, cebraspe.id}
        assert nexus == set()

    def test_gerada_igual_a_questao_de_outra_banca_conta_como_falta(self):
        fgv = BancaFactory(name='FGV', sigla='FGV')
        QuestionFactory(text=TEXTOS[0], banca=BancaFactory(name='VUNESP', sigla='VUNESP'))
        QuestionFactory(text=TEXTOS[1], banca=fgv)
        ctx = _ctx('FGV', n=2)
        ctx.validated = {'Língua Portuguesa': [
            {'text': t, 'correct_answer': 'A',
             'options': [{'letter': x, 'text': f'op {x}', 'is_correct': x == 'A'} for x in 'ABCD']}
            for t in TEXTOS[:2]
        ]}
        assert [n for _, n in A.faltas_por_disciplina(ctx)] == [1]
        assert [q['text'] for q in ctx.validated['Língua Portuguesa']] == [TEXTOS[1]]


@pytest.mark.django_db
class TestAtualidades:
    """Só do banco (edital + Nexus), dos últimos 2 anos; a IA não cria."""

    @pytest.fixture(autouse=True)
    def _ano(self, monkeypatch):
        monkeypatch.setattr(A, '_ano_minimo_atualidades', lambda: 2024)

    def _ctx(self, n, nome='Atualidades'):
        ctx = _ctx('FGV')
        ctx.disciplines = [{'name': nome, 'question_count': n, 'topics': ['Política, economia e sociedade']}]
        return ctx

    def _questoes(self):
        disc = DisciplineFactory(name='ATUALIDADES')
        fgv, nexus = BancaFactory(name='FGV', sigla='FGV'), BancaFactory(name='NEXUSAI', sigla='NEXUS')
        outra = BancaFactory(name='CETREDE', sigla='CETREDE')
        q = lambda banca, ano, texto: QuestionFactory(discipline=disc, banca=banca, ano=ano, text=texto)  # noqa: E731
        q(fgv, 2017, 'Sobre as eleições francesas, assinale o presidente eleito.')
        q(fgv, None, 'Qual festival de cinema premiou o longa brasileiro?')
        q(outra, 2026, 'Qual vacina passou a integrar o calendário nacional?')
        return [
            q(fgv, 2024, 'Quais chuvas atingiram o Rio Grande do Sul?').id,
            q(nexus, 2025, 'Em qual capital amazônica ocorreu a conferência do clima?').id,
        ]

    @pytest.mark.parametrize('nome', ['Atualidades', 'Conhecimentos Gerais e Atualidades'])
    def test_so_recentes_e_na_ordem_das_bancas(self, nome):
        recentes = self._questoes()
        ctx = A.BankSearchAgent().run(self._ctx(2, nome))
        assert [q.id for q in ctx.bank_found[nome]] == recentes
        A.conferir_atualidades(ctx)

    def test_falta_questao_para_com_mensagem(self):
        self._questoes()
        ctx = A.BankSearchAgent().run(self._ctx(5))
        with pytest.raises(ValueError, match='pede 5 .* tem só 2 .*da banca FGV ou da NEXUS, prova de 2024 em diante.* mais 3 '):
            A.conferir_atualidades(ctx)

    def test_outras_disciplinas_nao_sao_afetadas(self):
        A.conferir_atualidades(_ctx('FGV'))


def test_ano_minimo_das_atualidades(monkeypatch):
    from datetime import date

    from django.utils import timezone
    monkeypatch.setattr(timezone, 'localdate', lambda *a: date(2027, 1, 2))
    assert A._ano_minimo_atualidades() == 2025
