"""
"Conhecimentos Específicos" por matéria (pedido do Danilo, 01/01/2027).

No banco a questão fica na matéria dela; o bloco existe só no simulado, montado
com as matérias do conteúdo programático do cargo.
"""

from types import SimpleNamespace

import pytest
from django.utils.text import slugify

from agents.core.context import AgentContext
from agents.simulado import agents as A
from agents.simulado.materias import MateriaAgent, materia_no_topico
from agents.simulado.schemas import MateriasDoBloco
from quizzes.disciplina_generica import nome_generico
from quizzes.models import Discipline
from quizzes.serializers import DisciplineSerializer, QuestionCreateSerializer

from .factories import DisciplineFactory, QuestionFactory

BLOCO = 'Conhecimentos Específicos'
TOPICOS = ['Contabilidade Pública: balanço orçamentário e receita orçamentária',
           'Auditoria: papéis de trabalho, amostragem e evidência']


def _ctx(topics=TOPICOS, needed=4, name=BLOCO) -> AgentContext:
    memoria = SimpleNamespace(covered_topics=lambda n: [], add_covered_topic=lambda n, t: None)
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text='',
                       cargo_hint='Contador', memory=memoria)
    ctx.disciplines = [{'name': name, 'question_count': needed, 'topics': list(topics)}]
    return ctx


def _ia(monkeypatch, *materias):
    resposta = MateriasDoBloco(materias=[{'materia': m, 'topicos': t} for m, t in materias])
    monkeypatch.setattr(A, '_make_agent', lambda *a, **k: None)
    monkeypatch.setattr(A, '_run_agent', lambda *a, **k: resposta)


def _ia_fora(monkeypatch):
    def falha(*a, **k):
        raise RuntimeError('DeepSeek API error')
    monkeypatch.setattr(A, '_make_agent', falha)


@pytest.mark.parametrize('nome, esperado', [
    ('Conhecimentos Específicos', True), ('CONHECIMENTOS ESPECÍFICOS DO CARGO', True),
    ('Conhecimentos Gerais', True), ('Conhecimentos Básicos', True), ('Conhecimentos Específicos II', True),
    ('Conhecimentos Bancários', False), ('Conhecimentos Pedagógicos', False), ('Conhecimentos Locais', False),
    ('Conhecimentos Gerais e Atualidades', False), ('Administração Geral', False),
    ('Contabilidade Geral', False), ('PMP', False), ('TI', False), ('', False),
])
def test_nome_generico(nome, esperado):
    assert nome_generico(nome) is esperado


def test_cotas():
    assert A.cotas(10, [1, 1, 2]) == [3, 2, 5]
    assert sum(A.cotas(3, [5, 1, 1, 1])) == 3
    assert A.cotas(0, [1, 2]) == [0, 0]
    assert A.cotas(4, [0, 0]) == [0, 0]
    assert A.cotas(4, [0, 2]) == [0, 4]


def test_materia_no_topico():
    catalogo = ['CONTABILIDADE GERAL', 'CONTABILIDADE PÚBLICA', 'AUDITORIA']
    assert materia_no_topico(TOPICOS[0], catalogo) == 'CONTABILIDADE PÚBLICA'
    assert materia_no_topico('Ponto eletrônico', catalogo) is None


@pytest.mark.django_db
class TestMateriaAgent:
    def test_usa_o_nome_do_catalogo(self, monkeypatch):
        DisciplineFactory(name='CONTABILIDADE PÚBLICA')
        DisciplineFactory(name='AUDITORIA')
        _ia(monkeypatch, ('contabilidade publica', [1]), ('Conhecimentos Específicos', [2]))
        ctx = MateriaAgent().run(_ctx())
        assert ctx.disciplines[0]['materias'] == [
            {'name': 'CONTABILIDADE PÚBLICA', 'topics': [TOPICOS[0]]},
            {'name': 'AUDITORIA', 'topics': [TOPICOS[1]]},        # bloco recusado: vale o nome no tópico
        ]

    def test_ia_fora_do_ar_usa_o_nome_no_topico(self, monkeypatch):
        DisciplineFactory(name='AUDITORIA')
        _ia_fora(monkeypatch)
        ctx = MateriaAgent().run(_ctx())
        assert [m['name'] for m in ctx.disciplines[0]['materias']] == ['AUDITORIA']

    def test_disciplina_com_nome_nao_muda(self, monkeypatch):
        _ia_fora(monkeypatch)
        ctx = MateriaAgent().run(_ctx(name='Língua Portuguesa'))
        assert 'materias' not in ctx.disciplines[0]


@pytest.mark.django_db
class TestBuscaPorMateria:
    def _banco(self):
        from quizzes.unicidade import banca_nexus
        nexus = banca_nexus()
        cp, aud, civil = (DisciplineFactory(name=n) for n in
                          ('CONTABILIDADE PÚBLICA', 'AUDITORIA', 'DIREITO CIVIL'))
        textos_cp = [
            'No balanço orçamentário, a receita orçamentária prevista é comparada com a arrecadada.',
            'O superávit de capital no balanço orçamentário decorre de receita orçamentária vinculada a investimentos.',
            'A reestimativa da receita orçamentária altera a coluna de previsão atualizada do balanço.',
        ]
        qs_cp = [QuestionFactory(discipline=cp, text=t, banca=nexus) for t in textos_cp]
        q_aud = QuestionFactory(discipline=aud, banca=nexus,
                                text='Os papéis de trabalho registram a evidência obtida por amostragem.')
        QuestionFactory(discipline=civil, banca=nexus,
                        text='A receita orçamentária do condomínio e o balanço orçamentário são aprovados em assembleia.')
        return qs_cp, q_aud

    def test_cada_materia_tem_a_sua_cota(self):
        qs_cp, q_aud = self._banco()
        ctx = _ctx(needed=4)
        ctx.analysis = {'num_alternativas': q_aud.options.count()}
        materias = [{'name': 'CONTABILIDADE PÚBLICA', 'topics': [TOPICOS[0]]},
                    {'name': 'AUDITORIA', 'topics': [TOPICOS[1]]}]
        ctx.disciplines[0]['materias'] = materias
        A.BankSearchAgent().run(ctx)
        achadas = ctx.bank_found[BLOCO]
        assert sorted(q.discipline.name for q in achadas) == ['AUDITORIA', 'CONTABILIDADE PÚBLICA', 'CONTABILIDADE PÚBLICA']
        assert [(m['cota'], m['achadas']) for m in materias] == [(2, 2), (2, 1)]

    def test_bloco_do_cargo_sem_materias_nao_usa_o_banco(self):
        disc = DisciplineFactory(name='CONHECIMENTOS ESPECÍFICOS DO CARGO')
        QuestionFactory(discipline=disc, text='No balanço orçamentário, a receita orçamentária é comparada.')
        ctx = _ctx(name='Conhecimentos Específicos do Cargo')
        A.BankSearchAgent().run(ctx)
        assert ctx.bank_found['Conhecimentos Específicos do Cargo'] == []


class TestGeraPorMateria:
    def test_gera_so_o_que_falta_em_cada_materia(self, monkeypatch):
        pedidos = {}
        original = A.QuestionGeneratorAgent._generate_disc

        def falso(self, disc, ctx, gap=None):
            if disc.get('materias'):
                return original(self, disc, ctx, gap)
            pedidos[disc['name']] = gap
            return [{'text': f"{disc['name']} {i}"} for i in range(gap + 1)]      # 1 de folga

        monkeypatch.setattr(A.QuestionGeneratorAgent, '_generate_disc', falso)
        ctx = _ctx(needed=6)
        ctx.disciplines[0]['materias'] = [
            {'name': 'CP', 'topics': ['a'], 'cota': 3, 'achadas': 3},
            {'name': 'AUD', 'topics': ['b'], 'cota': 2, 'achadas': 0},
            {'name': 'AFO', 'topics': ['c'], 'cota': 1, 'achadas': 0},
        ]
        ctx.bank_found[BLOCO] = [1, 2, 3]
        qs = A.QuestionGeneratorAgent()._generate_disc(ctx.disciplines[0], ctx)
        assert pedidos == {'AUD': 2, 'AFO': 1}
        assert [q['materia'] for q in qs[:3]] == ['AUD', 'AUD', 'AFO']            # cota antes da folga


@pytest.mark.django_db
class TestCadastro:
    def test_bloco_do_simulado_nasce_inativo(self):
        bloco = A.AssemblerAgent._get_or_create_discipline(BLOCO, slugify)
        assert bloco.is_active is False
        assert A.AssemblerAgent._get_or_create_discipline('Enfermagem', slugify).is_active is True
        bloco.soft_delete()
        assert A.AssemblerAgent._get_or_create_discipline(BLOCO, slugify).id == bloco.id
        assert Discipline.objects.get(pk=bloco.pk).is_active is False

    def test_questao_nova_recusa_o_bloco(self):
        bloco = DisciplineFactory(name=BLOCO)
        s = QuestionCreateSerializer(data={'discipline': str(bloco.pk)})
        assert not s.is_valid()
        assert 'matéria' in str(s.errors['discipline'])

    def test_questao_antiga_do_bloco_pode_ser_editada(self):
        q = QuestionFactory(discipline=DisciplineFactory(name=BLOCO))
        s = QuestionCreateSerializer(q, data={'discipline': str(q.discipline_id)}, partial=True)
        assert s.is_valid(), s.errors

    def test_materia_continua_aceita(self):
        disc = DisciplineFactory(name='AUDITORIA')
        s = QuestionCreateSerializer(data={'discipline': str(disc.pk)})
        s.is_valid()
        assert 'discipline' not in s.errors
        assert DisciplineSerializer(data={'name': 'Enfermagem'}).is_valid()
