"""
Edital que só dá o número de questões por grupo (decisão do Danilo, 09/12/2026).

Caso real: DPE/RN 2026 (Cebraspe), quadro 7.1 - prova objetiva com 4 grupos de 25
questões, cada grupo com 3 disciplinas sem número próprio. Antes o job falhava;
agora o total de cada grupo é repartido igualmente entre as disciplinas
(resto para as primeiras: 25 entre 3 -> 9, 8, 8) e o simulado avisa que a
divisão é estimada.
"""
from unittest.mock import MagicMock

from agents.simulado import agents as A

GRUPOS_DPE = [
    {'nome': 'Grupo I', 'total_questoes': 25,
     'disciplinas': ['Direito Constitucional', 'Direito Administrativo',
                     'Princípios Institucionais da Defensoria Pública']},
    {'nome': 'Grupo II', 'total_questoes': 25,
     'disciplinas': ['Direito Penal', 'Direito Processual Penal', 'Execução Penal']},
    {'nome': 'Grupo III', 'total_questoes': 25,
     'disciplinas': ['Direito Civil', 'Direito Processual Civil', 'Direito do Consumidor']},
    {'nome': 'Grupo IV', 'total_questoes': 25,
     'disciplinas': ['Direitos Humanos', 'Direitos Difusos e Coletivos',
                     'Direito da Criança e do Adolescente']},
]


def _discs_sem_numero():
    return [{'name': n, 'question_count': 0, 'topics': [f'tópico de {n}']}
            for g in GRUPOS_DPE for n in g['disciplinas']]


class TestRepartirPorGrupo:
    def test_25_entre_3_fica_9_8_8(self):
        discs = A.repartir_por_grupo(_discs_sem_numero(), GRUPOS_DPE)
        por_nome = {d['name']: d['question_count'] for d in discs}
        assert [por_nome[n] for n in GRUPOS_DPE[0]['disciplinas']] == [9, 8, 8]
        assert sum(por_nome.values()) == 100
        assert all(d['estimada'] for d in discs)
        assert {d['grupo'] for d in discs} == {'Grupo I', 'Grupo II', 'Grupo III', 'Grupo IV'}

    def test_preserva_topicos(self):
        discs = A.repartir_por_grupo(_discs_sem_numero(), GRUPOS_DPE)
        assert discs[0]['topics'] == ['tópico de Direito Constitucional']

    def test_disciplina_com_numero_fica_e_o_resto_e_repartido(self):
        grupos = [{'nome': 'Conhecimentos Básicos', 'total_questoes': 50,
                   'disciplinas': ['Língua Portuguesa', 'Raciocínio Lógico', 'Informática']}]
        discs = [{'name': 'Língua Portuguesa', 'question_count': 20},
                 {'name': 'Raciocínio Lógico', 'question_count': 0},
                 {'name': 'Informática', 'question_count': 0}]
        r = {d['name']: d for d in A.repartir_por_grupo(discs, grupos)}
        assert r['Língua Portuguesa']['question_count'] == 20
        assert not r['Língua Portuguesa'].get('estimada')
        assert (r['Raciocínio Lógico']['question_count'], r['Informática']['question_count']) == (15, 15)
        assert r['Informática']['estimada']

    def test_disciplina_do_grupo_que_faltou_na_leitura_entra(self):
        discs = [{'name': 'Direito Penal', 'question_count': 0, 'topics': ['crime']}]
        r = A.repartir_por_grupo(discs, [GRUPOS_DPE[1]])
        assert [d['name'] for d in r] == ['Direito Penal', 'Direito Processual Penal', 'Execução Penal']
        assert [d['question_count'] for d in r] == [9, 8, 8]

    def test_nome_parecido_casa_com_a_disciplina_lida(self):
        discs = [{'name': 'Direito da Criança e do Adolescente (ECA)', 'question_count': 0},
                 {'name': 'Direitos Humanos', 'question_count': 0},
                 {'name': 'Direitos Difusos e Coletivos', 'question_count': 0}]
        r = A.repartir_por_grupo(discs, [GRUPOS_DPE[3]])
        assert len(r) == 3 and sum(d['question_count'] for d in r) == 25

    def test_grupo_sem_total_ou_sem_disciplinas_nao_mexe(self):
        discs = [{'name': 'Português', 'question_count': 0}]
        assert A.repartir_por_grupo(discs, [{'nome': 'G', 'total_questoes': 0, 'disciplinas': ['Português']}])[0]['question_count'] == 0
        assert A.repartir_por_grupo(discs, [{'nome': 'G', 'total_questoes': 10, 'disciplinas': []}])[0]['question_count'] == 0

    def test_nao_altera_a_lista_original(self):
        original = _discs_sem_numero()
        A.repartir_por_grupo(original, GRUPOS_DPE)
        assert all(d['question_count'] == 0 and 'estimada' not in d for d in original)


class TestChecagemPorGrupo:
    def test_soma_do_grupo_tem_que_bater(self):
        discs = A.repartir_por_grupo(_discs_sem_numero(), GRUPOS_DPE)
        assert A.problemas_grupos(discs, GRUPOS_DPE) == []
        discs[0]['question_count'] = 10
        assert A.problemas_grupos(discs, GRUPOS_DPE) == ['o Grupo I soma 26 questões, mas o edital dá 25']

    def _ctx(self, total=0):
        ctx = MagicMock()
        ctx.job_id = 't'
        ctx.cargo_final = 'Defensor Público Substituto'
        ctx.analysis = {'total_questoes': total, 'grupos': GRUPOS_DPE, 'disciplines': _discs_sem_numero()}
        ctx.disciplines = ctx.analysis['disciplines']
        ctx.verificacao_edital = {}
        return ctx

    def test_edital_por_grupo_e_aprovado_com_aviso(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
        ctx = A.EditalCheckAgent().run(self._ctx(total=100))
        assert ctx.total_edital == 100
        v = ctx.verificacao_edital
        assert v['conferido'] and v['estimada'] and v['aviso'] == A.AVISO_DIVISAO_ESTIMADA
        assert v['disciplinas']['Direito Constitucional'] == 9
        assert len(v['grupos']) == 4

    def test_total_da_prova_vem_dos_grupos_quando_falta(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
        ctx = A.EditalCheckAgent().run(self._ctx(total=0))
        assert ctx.total_edital == 100

    def test_total_geral_diferente_dos_grupos_recusa(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
        import pytest
        with pytest.raises(ValueError):
            A.EditalCheckAgent().run(self._ctx(total=120))

    def test_edital_comum_sem_grupos_nao_ganha_aviso(self, monkeypatch):
        monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
        ctx = self._ctx(total=30)
        ctx.analysis['grupos'] = []
        ctx.disciplines = [{'name': 'Português', 'question_count': 10}, {'name': 'Matemática', 'question_count': 20}]
        A.EditalCheckAgent().run(ctx)
        assert ctx.verificacao_edital['estimada'] is False and ctx.verificacao_edital['aviso'] == ''


class TestContextoComQuadro:
    def test_quadro_cebraspe_entra_no_contexto_mesmo_longe_do_inicio(self):
        inicio = 'DEFENSORIA PÚBLICA\nEDITAL Nº 1\n' + 'Disposições gerais. ' * 4_000   # ~80 mil
        quadro = ('7.1 As etapas do concurso estão descritas no quadro a seguir:\nNÚMERO DE\n'
                  'PROVA/TIPO GRUPO ÁREA DE CONHECIMENTO CARÁTER\nQUESTÕES\nDireito Constitucional\nI 25\n')
        resto = 'Mais regras. ' * 15_000
        anexo = '\nOBJETOS DE AVALIAÇÃO\nDIREITO CONSTITUCIONAL: 1 Constituição. 2 Controle de constitucionalidade.\n'
        texto = inicio + quadro + resto + anexo + 'fim. ' * 100
        ctx = A._build_cargo_context(texto, 'Defensor Público Substituto')
        assert 'PROVA/TIPO GRUPO' in ctx
        assert 'Controle de constitucionalidade' in ctx
        assert len(ctx) <= 120_000
