"""
Leitura de editais grandes focada no cargo escolhido.

Caso real (HML, 06/12/2026): edital da Prefeitura de São Miguel do Araguaia/GO,
143 páginas / 384 mil caracteres. O EditalReader só lia os primeiros 65 mil
caracteres e o conteúdo programático do cargo fica no Anexo IV (~264 mil):
a geração falhava com "Nenhuma disciplina identificada no edital.".
"""

from agents.core.context import AgentContext
from agents.simulado import agents as A


def _edital_grande() -> str:
    inicio = (
        'PREFEITURA MUNICIPAL DE SÃO MIGUEL DO ARAGUAIA\nEDITAL 001/2026\n'
        'Quadro9–CargoscomníveldeescolaridadeEnsinoMédio/Técnico\n'
        'Cargos: Agente de Serviços Administrativos; Assistente Administrativo.\n'
        'LínguaPortuguesa 10 2\nConhecimentosEspecíficos 25 3\n'
    )
    enchimento = 'Disposições gerais do concurso. ' * 9_000  # ~280 mil caracteres
    anexo = (
        '\nANEXOIV–CONTEÚDOPROGRAMÁTICO\nCARGOSCOMENSINOMÉDIO\nCONHECIMENTOSGERAIS\n'
        'LÍNGUAPORTUGUESA\n1. Compreensão de textos. 2. Concordância verbal.\n'
        + 'Texto de outros cargos. ' * 500
        + '\nASSISTENTEADMINISTRATIVO\nCONHECIMENTOS NA ÁREA DE ATUAÇÃO: 1. Lei nº 14.133/2021. '
        '2. Arquivologia. 3. Redação oficial.\n'
        + 'Mais texto. ' * 2_000
    )
    return inicio + enchimento + anexo


class TestContextoDoCargo:
    def test_texto_pequeno_volta_inteiro(self):
        texto = 'edital curto ' * 100
        assert A._build_cargo_context(texto, 'Assistente Administrativo') == texto

    def test_inclui_conteudo_do_cargo_que_fica_no_anexo(self):
        texto = _edital_grande()
        assert len(texto) > 250_000
        ctx = A._build_cargo_context(texto, 'Assistente Administrativo')

        assert len(ctx) <= 120_000
        assert 'Quadro9' in ctx                       # quadro de provas (início)
        assert 'Lei nº 14.133/2021' in ctx            # conteúdo específico do cargo
        assert 'Concordância verbal' in ctx           # conhecimentos gerais do nível
        # o corte antigo (65 mil caracteres) não chegava ao anexo
        assert 'Lei nº 14.133/2021' not in texto[:65_000]

    def test_acha_cargo_com_palavras_coladas_e_hifen(self):
        pat = A._flex_pattern('Médico - Esp. Cardiologista')
        assert pat.search('MÉDICO-ESP.CARDIOLOGISTA')
        assert A._flex_pattern('Assistente Administrativo').search('ASSISTENTEADMINISTRATIVO')

    def test_orcamento_pequeno_ainda_traz_o_cargo(self):
        ctx = A._build_cargo_context(_edital_grande(), 'Assistente Administrativo', max_chars=60_000)
        assert len(ctx) <= 60_000
        assert 'Lei nº 14.133/2021' in ctx


def _ctx(cargo: str = 'Assistente Administrativo') -> AgentContext:
    return AgentContext(
        job_id='t', job_db_id=None, user_id=None, edital_text=_edital_grande(),
        cargo_hint=cargo, memory=None,
    )


class TestLeitorDoEdital:
    def test_prompt_com_cargo_usa_contexto_focado(self):
        prompt = A.EditalReaderAgent.build_prompt(_edital_grande(), 'Assistente Administrativo')
        assert 'Assistente Administrativo' in prompt
        assert 'Lei nº 14.133/2021' in prompt

    def test_tenta_de_novo_quando_vem_sem_disciplinas(self, monkeypatch):
        respostas = iter([
            {},
            {'cargo': 'Assistente Administrativo',
             'disciplines': [{'name': 'Língua Portuguesa', 'question_count': 10, 'topics': ['a', 'b', 'c']}]},
        ])
        monkeypatch.setattr(A.EditalReaderAgent, '_read', staticmethod(lambda prompt, job_id: next(respostas)))
        ctx = A.EditalReaderAgent().run(_ctx())
        assert ctx.disciplines[0]['name'] == 'Língua Portuguesa'
        assert ctx.cargo_focus_read is True

    def test_falha_clara_depois_das_tentativas(self, monkeypatch):
        chamadas = []
        monkeypatch.setattr(A.EditalReaderAgent, '_read',
                            staticmethod(lambda prompt, job_id: chamadas.append(1) or {}))
        import pytest
        with pytest.raises(ValueError, match='Nenhuma disciplina'):
            A.EditalReaderAgent().run(_ctx())
        assert len(chamadas) == A._READER_ATTEMPTS

    def test_content_extractor_respeita_leitura_focada(self, monkeypatch):
        ctx = _ctx()
        ctx.cargo_focus_read = True
        ctx.disciplines = [{'name': 'Conhecimentos Específicos', 'question_count': 25, 'topics': []}]
        ctx.analysis = {'cargo': 'Assistente Administrativo', 'disciplines': ctx.disciplines}
        monkeypatch.setattr(A, '_make_agent', lambda *a, **k: (_ for _ in ()).throw(AssertionError('não deve chamar o LLM')))
        ctx = A.ContentExtractorAgent().run(ctx)
        assert ctx.cargo_final == 'Assistente Administrativo'
        assert ctx.disciplines[0]['question_count'] == 25
