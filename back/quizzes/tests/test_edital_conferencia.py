"""
Conferência do quadro de provas antes de montar o simulado com IA.

Regra (Danilo, 07/12/2026): todo edital é conferido; o simulado segue o
número de questões do edital para o cargo e nunca é criado com menos questões.
Caso real: São Miguel do Araguaia/GO, Assistente Administrativo, 40 questões
(Português 10, RLM 3, Realidade de Goiás 2, Conhecimentos Específicos 25).
"""

import pytest

from agents.core.context import AgentContext
from agents.simulado import agents as A


class _Mem:
    def covered_topics(self, n):
        return []

    def add_covered_topic(self, n, t):
        pass


def _ctx(disciplines, total=0) -> AgentContext:
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text='edital',
                       cargo_hint='Assistente Administrativo', memory=_Mem())
    ctx.cargo_final = 'Assistente Administrativo'
    ctx.disciplines = disciplines
    ctx.analysis = {'total_questoes': total, 'disciplines': disciplines}
    return ctx


def _discs(**counts):
    nomes = {
        'pt': 'Língua Portuguesa',
        'rlm': 'Raciocínio Lógico-Matemático',
        'go': 'Realidade Étnica, Social, Histórica, Geográfica, Cultural, Política e Econômica do Estado de Goiás',
        'ce': 'Conhecimentos Específicos',
    }
    return [{'name': nomes[k], 'question_count': v, 'topics': [f'tópico {k}']} for k, v in counts.items()]


def _quadro(total, **counts):
    nomes = {'pt': 'Língua Portuguesa', 'rlm': 'Raciocínio Lógico-Matemático',
             'go': 'Realidade de Goiás e de São Miguel do Araguaia', 'ce': 'Conhecimentos Específicos'}
    return {'cargo': 'Assistente Administrativo', 'total_questoes': total, 'trecho': 'Quadro de provas',
            'disciplinas': [{'name': nomes[k], 'question_count': v} for k, v in counts.items()]}


class TestProblemasEstrutura:
    def test_estrutura_certa_passa(self):
        assert A.problemas_estrutura(_discs(pt=10, rlm=3, go=2, ce=25), 40) == []

    def test_soma_diferente_do_total(self):
        p = A.problemas_estrutura(_discs(pt=10, rlm=3, go=1, ce=25), 40)
        assert p == ['a soma das disciplinas (39) não bate com o total da prova (40)']

    def test_disciplina_sem_numero_e_total_ausente(self):
        p = A.problemas_estrutura(_discs(pt=10, rlm=0), 0)
        assert any('Raciocínio' in x and 'sem o número' in x for x in p)
        assert any('total de questões' in x for x in p)


class TestEditalCheckAgent:
    def test_leitura_consistente_nao_chama_ia(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro',
                            staticmethod(lambda *a: pytest.fail('não devia reler o quadro')))
        ctx = A.EditalCheckAgent().run(_ctx(_discs(pt=10, rlm=3, go=2, ce=25), total=40))
        assert ctx.total_edital == 40
        assert ctx.verificacao_edital['conferido'] is True

    def test_numeros_estimados_sao_corrigidos_pelo_quadro(self, monkeypatch):
        # Leitura estimou 5 por disciplina e não achou o total; o quadro diz 10/3/2/25 = 40
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro',
                            staticmethod(lambda *a: _quadro(40, pt=10, rlm=3, go=2, ce=25)))
        ctx = A.EditalCheckAgent().run(_ctx(_discs(pt=5, rlm=5, go=5, ce=5)))
        assert ctx.total_edital == 40
        assert [d['question_count'] for d in ctx.disciplines] == [10, 3, 2, 25]
        # Tópicos extraídos antes são preservados (nome do quadro casa com o já lido)
        assert ctx.disciplines[2]['topics'] == ['tópico go']
        assert sum(d['question_count'] for d in ctx.disciplines) == 40

    def test_disciplina_fora_do_quadro_sai_e_a_que_falta_entra(self, monkeypatch):
        lidas = _discs(pt=10, ce=25) + [{'name': 'Redação', 'question_count': 1, 'topics': []}]
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro',
                            staticmethod(lambda *a: _quadro(40, pt=10, rlm=3, go=2, ce=25)))
        ctx = A.EditalCheckAgent().run(_ctx(lidas, total=40))   # soma lida: 36
        nomes = [d['name'] for d in ctx.disciplines]
        assert 'Redação' not in nomes
        assert 'Raciocínio Lógico-Matemático' in nomes
        assert ctx.total_edital == 40

    def test_edital_que_nao_fecha_a_conta_nao_vira_simulado(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro',
                            staticmethod(lambda *a: _quadro(40, pt=10, rlm=3, go=1, ce=25)))
        with pytest.raises(ValueError, match=r'não bate com o total da prova \(40\)'):
            A.EditalCheckAgent().run(_ctx(_discs(pt=10, rlm=3, go=1, ce=25)))

    def test_ia_fora_do_ar_falha_com_motivo(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
        with pytest.raises(ValueError, match='total de questões da prova objetiva não foi encontrado'):
            A.EditalCheckAgent().run(_ctx(_discs(pt=10, rlm=3, go=2, ce=25)))


class TestNomesDeDisciplina:
    @pytest.mark.parametrize('a,b', [
        ('Língua Portuguesa', 'LINGUA PORTUGUESA'),
        ('Raciocínio Lógico-Matemático', 'Raciocínio Lógico e Matemático'),
        ('Realidade Étnica, Social, Histórica, Geográfica, Cultural, Política e Econômica do Estado de Goiás',
         'Realidade do Estado de Goiás'),
    ])
    def test_mesma(self, a, b):
        assert A._mesma_disciplina(a, b)

    @pytest.mark.parametrize('a,b', [
        ('Conhecimentos Gerais', 'Conhecimentos Específicos'),
        ('Língua Portuguesa', 'Língua Inglesa'),
    ])
    def test_diferente(self, a, b):
        assert not A._mesma_disciplina(a, b)


class TestContextoDoQuadro:
    def test_quadro_no_fim_de_edital_grande_entra_no_contexto(self):
        texto = ('Cláusula qualquer do edital. ' * 6000) + \
            '\nQUADRO DE PROVAS Assistente Administrativo Língua Portuguesa 10 ... Total 40 questões\n' + \
            ('Anexo sem relação. ' * 3000)
        assert len(texto) > 100_000
        ctx = A._build_quadro_context(texto, 'Assistente Administrativo')
        assert 'Total 40 questões' in ctx
        assert len(ctx) <= 100_000


@pytest.mark.django_db
class TestTipoDoSimulado:
    def test_nao_usa_tipo_sem_relacao_com_concurso(self):
        from quizzes.models import QuizNature
        QuizNature.objects.create(name='Programação')
        nature = A.AssemblerAgent._get_or_create_nature(
            'Edital de Abertura nº 01/2026 Prefeitura Municipal de São Miguel do Araguaia')
        assert nature.name == 'CONCURSO PÚBLICO'

    def test_usa_tipo_cadastrado_que_combina(self):
        from quizzes.models import QuizNature
        QuizNature.objects.create(name='Programação')
        concurso = QuizNature.objects.create(name='Concurso Público')
        assert A.AssemblerAgent._get_or_create_nature('Prefeitura Municipal de X') == concurso
