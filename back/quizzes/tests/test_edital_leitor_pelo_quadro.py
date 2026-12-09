"""
HML, 09/12/2026: com o edital da DPE/RN (12 disciplinas, 4 grupos) a leitura completa
voltou duas vezes sem disciplinas (JSON cortado pelo limite de saída do modelo) e o job
falhava com "Nenhuma disciplina identificada no edital". Agora o leitor faz uma última
leitura só do quadro de provas do cargo.
"""
from unittest.mock import MagicMock

import pytest

from agents.simulado import agents as A

QUADRO = {
    'cargo': 'Defensor Público Substituto', 'total_questoes': 100, 'trecho': '',
    'disciplinas': [{'name': n, 'question_count': 0, 'peso': 0} for n in (
        'Direito Constitucional', 'Direito Administrativo', 'Princípios Institucionais da Defensoria Pública',
        'Direito Penal', 'Direito Processual Penal', 'Execução Penal')],
    'grupos': [
        {'nome': 'Grupo I', 'total_questoes': 25, 'disciplinas': [
            'Direito Constitucional', 'Direito Administrativo', 'Princípios Institucionais da Defensoria Pública']},
        {'nome': 'Grupo II', 'total_questoes': 25, 'disciplinas': [
            'Direito Penal', 'Direito Processual Penal', 'Execução Penal']},
    ],
}


def _ctx():
    ctx = MagicMock()
    ctx.job_id, ctx.cargo_hint, ctx.edital_text = 't', 'Defensor Público Substituto', 'edital'
    ctx.disciplines = []
    return ctx


def test_leitura_vazia_usa_o_quadro(monkeypatch):
    monkeypatch.setattr(A.EditalReaderAgent, '_read', staticmethod(lambda *a: {'concurso': 'DPE/RN', 'disciplines': []}))
    monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: QUADRO))
    ctx = A.EditalReaderAgent().run(_ctx())
    assert [d['question_count'] for d in ctx.disciplines] == [9, 8, 8, 9, 8, 8]
    assert ctx.analysis['concurso'] == 'DPE/RN'
    assert ctx.analysis['total_questoes'] == 100 and len(ctx.analysis['grupos']) == 2
    assert all(d['estimada'] for d in ctx.disciplines)


def test_sem_quadro_continua_recusando(monkeypatch):
    monkeypatch.setattr(A.EditalReaderAgent, '_read', staticmethod(lambda *a: {'disciplines': []}))
    monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: None))
    with pytest.raises(ValueError, match='Nenhuma disciplina'):
        A.EditalReaderAgent().run(_ctx())


def test_leitura_com_disciplinas_nao_chama_o_quadro(monkeypatch):
    monkeypatch.setattr(A.EditalReaderAgent, '_read', staticmethod(
        lambda *a: {'disciplines': [{'name': 'Português', 'question_count': 10}]}))
    chamado = []
    monkeypatch.setattr(A.EditalCheckAgent, '_ler_quadro', staticmethod(lambda *a: chamado.append(1)))
    A.EditalReaderAgent().run(_ctx())
    assert not chamado


def test_contexto_do_quadro_pega_o_cabecalho_cebraspe_quebrado():
    texto = ('x ' * 30_000 + '\n7.1 quadro:\nNÚMERO DE\nPROVA/TIPO GRUPO ÁREA DE CONHECIMENTO CARÁTER\nQUESTÕES\n'
             'IV 25\nDireitos Humanos\nNÚMERO DE\nPROVA/TIPO GRUPO ÁREA DE CONHECIMENTO CARÁTER\nQUESTÕES\n'
             'Direito da Criança e do\nAdolescente\n' + 'y ' * 60_000)
    assert 'Direito da Criança' in A._build_quadro_context(texto, 'Defensor')
