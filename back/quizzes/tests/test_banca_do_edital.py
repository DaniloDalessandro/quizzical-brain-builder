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


class TestAtualidades:
    def test_reconhece_a_disciplina(self):
        assert A.disciplina_atualidades('ATUALIDADES')
        assert A.disciplina_atualidades('Conhecimentos Gerais e Atualidades')
        assert A.disciplina_atualidades('Conhecimentos Gerais', ['Atualidades do Brasil e do mundo'])
        assert not A.disciplina_atualidades('Direito Penal', ['Leis atualizadas'])

    @pytest.mark.parametrize('nome,tem_regras', [('Atualidades', True), ('Língua Portuguesa', False)])
    def test_gera_questoes_com_as_regras(self, monkeypatch, nome, tem_regras):
        from types import SimpleNamespace

        from agents.simulado.schemas import QuestionsBatch

        prompts = []

        def responder(agent, prompt, schema=None):
            prompts.append(prompt)
            base = len(prompts) * 10
            return QuestionsBatch.model_validate({'questions': [{
                'text': f'Enunciado de teste número {base + i} sobre um fato de 2025?',
                'options': [{'letter': x, 'text': f'op {x}', 'is_correct': x == 'A'} for x in 'ABCD'],
                'correct_answer': 'A', 'justification': 'j', 'topic': 't',
            } for i in range(8)]})

        monkeypatch.setattr(A, '_make_agent', lambda *a, **k: None)
        monkeypatch.setattr(A, '_run_agent', responder)
        monkeypatch.setattr(A, '_hoje', lambda: '30/12/2026')
        ctx = _ctx('FGV')
        ctx.memory = SimpleNamespace(covered_topics=lambda n: [], add_covered_topic=lambda n, t: None)
        novas = A.QuestionGeneratorAgent()._generate_disc(
            {'name': nome, 'question_count': 3, 'topics': []}, ctx)
        assert len(novas) >= 3
        assert all(('hoje é 30/12/2026' in p) == tem_regras for p in prompts)
