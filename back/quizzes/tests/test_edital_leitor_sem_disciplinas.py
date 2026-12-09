"""
EditalReaderAgent: quando a leitura com schema volta "disciplines": [], tenta a
leitura livre antes de desistir. Caso real (HML, 09/12/2026): edital UFF 212/2016,
cargo Técnico de Tecnologia da Informação; o job falhava com
"Nenhuma disciplina identificada no edital." e a tela voltava ao envio do edital.
"""
import json

from agents.simulado import agents as A


def _analise(**kw):
    base = {'orgao': 'Universidade Federal Fluminense', 'cargo': 'Técnico', 'disciplines': []}
    base.update(kw)
    return A.EditalAnalysis.model_validate(base)


def test_schema_vazio_usa_leitura_livre(monkeypatch):
    livre = {'disciplines': [{'name': 'Língua Portuguesa', 'question_count': 0, 'topics': ['Crase']}]}
    chamadas = []

    def fake_run(agent, prompt, schema=None):
        chamadas.append(schema)
        return _analise() if schema is not None else json.dumps(livre)

    monkeypatch.setattr(A, '_make_agent', lambda *a, **k: object())
    monkeypatch.setattr(A, '_run_agent', fake_run)
    data = A.EditalReaderAgent._read('prompt', 'job')
    assert [d['name'] for d in data['disciplines']] == ['Língua Portuguesa']
    assert data['orgao'] == 'Universidade Federal Fluminense'  # mantém o que o schema já leu
    assert len(chamadas) == 2


def test_schema_com_disciplinas_nao_faz_segunda_chamada(monkeypatch):
    chamadas = []

    def fake_run(agent, prompt, schema=None):
        chamadas.append(schema)
        return _analise(disciplines=[{'name': 'Matemática', 'question_count': 10, 'topics': []}])

    monkeypatch.setattr(A, '_make_agent', lambda *a, **k: object())
    monkeypatch.setattr(A, '_run_agent', fake_run)
    data = A.EditalReaderAgent._read('prompt', 'job')
    assert data['disciplines'][0]['name'] == 'Matemática'
    assert len(chamadas) == 1


def test_as_duas_leituras_vazias_continua_vazio(monkeypatch):
    def fake_run(agent, prompt, schema=None):
        return _analise() if schema is not None else '{"disciplines": []}'

    monkeypatch.setattr(A, '_make_agent', lambda *a, **k: object())
    monkeypatch.setattr(A, '_run_agent', fake_run)
    assert A.EditalReaderAgent._read('prompt', 'job').get('disciplines') == []
