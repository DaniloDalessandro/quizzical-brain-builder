"""
Achados do teste com 3 editais em HML (07/12/2026).

- Vunesp/Paulínia: nota mínima "50% de acertos" não virava pontos; questão
  do banco citava a Lei Orgânica de São Miguel do Araguaia.
- FGV/São José dos Campos (Analista Contábil): "Conhecimentos Específicos"
  puxava do banco questões de outro cargo; duração de 240 min sem fonte no edital.
- Cebraspe/FUB: edital sem número de itens por disciplina recebia a mensagem
  "envie o edital completo", que não resolve nada.
"""

from types import SimpleNamespace

import pytest

from agents.core.context import AgentContext
from agents.simulado import agents as A

from .factories import DisciplineFactory, QuestionFactory


def _ctx(edital_text: str = '', **analysis) -> AgentContext:
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text=edital_text,
                       cargo_hint='Agente Administrativo', memory=None)
    ctx.analysis = analysis
    return ctx


DISC = [{'name': 'X', 'peso': 1.0, 'total': 40}]


class TestNotaMinimaPercentual:
    def test_percentual_vira_pontos(self):
        r = A.regras_do_edital(_ctx(pontuacao_minima_percentual=50), DISC)
        assert r['pontuacao_minima'] == 20

    def test_pontos_tem_prioridade(self):
        r = A.regras_do_edital(_ctx(pontuacao_minima=25, pontuacao_minima_percentual=50), DISC)
        assert r['pontuacao_minima'] == 25

    def test_percentual_invalido(self):
        r = A.regras_do_edital(_ctx(pontuacao_minima_percentual=150), DISC)
        assert r['pontuacao_minima'] is None

    def test_regras_eliminatorias(self):
        r = A.regras_do_edital(_ctx(regras_eliminatorias=['Zerar qualquer disciplina elimina', ' ']), DISC)
        assert r['regras_eliminatorias'] == ['Zerar qualquer disciplina elimina']


class TestDuracaoComFonte:
    def test_sem_fonte_no_edital_fica_sem_tempo(self):
        r = A.regras_do_edital(_ctx('As provas serão aplicadas em 10/05/2026.', duracao_minutos=240), DISC)
        assert r['duracao_minutos'] is None

    def test_trecho_citado_que_existe(self):
        texto = 'A Prova Objetiva terá duração de 3h30min, incluído o tempo do cartão.'
        r = A.regras_do_edital(_ctx(texto, duracao_minutos=210,
                                    duracao_trecho='terá duração de 3h30min'), DISC)
        assert r['duracao_minutos'] == 210

    def test_trecho_inventado_nao_vale_mas_texto_confirma(self):
        texto = 'A prova objetiva terá a duração de 3 (três) horas.'
        assert A.duracao_tem_fonte('duração de 180 minutos', texto, 180)
        assert not A.duracao_tem_fonte('duração de 4 horas', texto, 240)

    def test_formatos(self):
        assert A.duracao_tem_fonte('', 'Duração da prova: 4h', 240)
        assert A.duracao_tem_fonte('', 'com duração máxima de 150 minutos', 150)
        assert A.duracao_tem_fonte('', 'duração de 2 horas e 30 minutos', 150)
        assert not A.duracao_tem_fonte('', 'carga horária de 40 horas semanais', 40 * 60 // 10)


class TestMensagemCebraspe:
    def test_sem_numero_por_disciplina(self):
        problemas = [
            'a disciplina "Língua Portuguesa" está sem o número de questões',
            'a disciplina "Administração" está sem o número de questões',
            'o total de questões da prova objetiva não foi encontrado',
        ]
        msg = A.mensagem_estrutura_nao_conferida('Administrador', problemas, 120, 2)
        assert 'por bloco' in msg
        assert '120 questões' in msg
        assert 'edital completo' not in msg

    def test_outros_problemas_mantem_mensagem(self):
        msg = A.mensagem_estrutura_nao_conferida(
            'X', ['a soma das disciplinas (38) não bate com o total da prova (40)'], 40, 3)
        assert 'edital completo' in msg


class TestRelevanciaDoBanco:
    TOPICOS_CONTABEIS = [
        'Contabilidade Pública: conceito, objeto e campo de aplicação',
        'Plano de Contas Aplicado ao Setor Público (PCASP)',
        'Demonstrações contábeis: balanço patrimonial, balanço orçamentário',
        'Receita e despesa orçamentária: estágios',
    ]

    def test_questao_de_outro_cargo_fica_fora(self):
        texto = 'Segundo a Lei nº 8.666/1993, a modalidade de licitação pregão aplica-se a bens comuns.'
        assert not A.questao_relevante(texto, 'Conhecimentos Específicos', self.TOPICOS_CONTABEIS)

    def test_questao_do_conteudo_entra(self):
        texto = 'No balanço orçamentário, a receita orçamentária prevista é comparada com a realizada.'
        assert A.questao_relevante(texto, 'Conhecimentos Específicos', self.TOPICOS_CONTABEIS)

    def test_generica_sem_topicos(self):
        assert A.disciplina_generica('Conhecimentos Específicos')
        assert not A.disciplina_generica('Língua Portuguesa')
        assert not A.questao_relevante('qualquer coisa', 'Conhecimentos Específicos', [])
        assert A.questao_relevante('qualquer coisa', 'Língua Portuguesa', [])

    def test_disciplina_local(self):
        lugares = 'Prefeitura Municipal de Paulínia Concurso 01/2026 Paulínia/SP'
        assert A.disciplina_local('Legislação Municipal', lugares)
        assert A.disciplina_local('Conhecimentos sobre Paulínia', lugares)
        assert A.disciplina_local('Realidade Étnica, Social e Econômica de Goiás', lugares)
        assert not A.disciplina_local('Língua Portuguesa', lugares)
        assert not A.disciplina_local('Noções de Direito Administrativo', lugares)

    def test_cita_outro_municipio(self):
        lugares = 'Prefeitura Municipal de Paulínia'
        q = 'De acordo com a Lei Orgânica do Município de São Miguel do Araguaia, compete ao Prefeito...'
        assert A.cita_outro_lugar(q, lugares)
        assert not A.cita_outro_lugar('A Lei Orgânica do Município de Paulínia determina...', lugares)
        assert not A.cita_outro_lugar('Um servidor do município de forma geral...', lugares)
        assert A.cita_outro_lugar('A Câmara Municipal de São José dos Campos aprovou...', lugares)


@pytest.mark.django_db
class TestBankSearchFiltra:
    def _q(self, disc, texto):
        q = QuestionFactory(discipline=disc, text=texto)
        return q

    def test_especificos_nao_traz_outro_cargo_nem_outro_municipio(self):
        disc = DisciplineFactory(name='Conhecimentos Específicos')
        bom = self._q(disc, 'No balanço orçamentário, a receita orçamentária prevista é comparada com a realizada.')
        self._q(disc, 'Segundo a Lei de Licitações, o pregão aplica-se a bens e serviços comuns.')
        self._q(disc, 'Pela Lei Orgânica do Município de São Miguel do Araguaia, a receita orçamentária e o balanço orçamentário...')
        n_alt = bom.options.count()
        topicos = TestRelevanciaDoBanco.TOPICOS_CONTABEIS
        achadas = A.BankSearchAgent()._search_disc(
            'Conhecimentos Específicos', topicos, None, 5, set(), n_alt=n_alt,
            lugares='Prefeitura de São José dos Campos')
        assert [q.id for q in achadas] == [bom.id]

    def test_disciplina_local_pula_o_banco(self):
        disc = DisciplineFactory(name='Legislação Municipal')
        self._q(disc, 'Lei Orgânica: competências do Prefeito e da Câmara.')
        ctx = _ctx(orgao='Prefeitura Municipal de Paulínia')
        ctx.disciplines = [{'name': 'Legislação Municipal', 'question_count': 5,
                            'topics': ['Lei Orgânica do Município']}]
        A.BankSearchAgent().run(ctx)
        assert ctx.bank_found['Legislação Municipal'] == []


class TestReteste:
    """Reteste em HML (07/12/2026, 5263f46)."""

    def test_disciplina_da_questao_do_banco(self):
        f = A.mesma_disciplina_do_banco
        assert f('Conhecimentos Específicos', 'Conhecimentos Específicos')
        assert not f('Conhecimentos Específicos', 'Raciocínio Lógico')
        assert not f('Conhecimentos Específicos', 'Realidade do Estado de Goiás')
        assert not f('Conhecimentos Específicos', 'Atualidades')
        assert f('Raciocínio Lógico-Matemático', 'Raciocínio Lógico Matemático')
        assert f('Matemática e Raciocínio Lógico', 'Raciocínio Lógico')
        assert not f('Língua Portuguesa', 'Informática')
        assert not f('Noções de Informática', 'Atualidades')

    def test_nome_banca_curto(self):
        longo = ('Fundação para o Vestibular da Universidade Estadual Paulista '
                 '"Júlio de Mesquita Filho" - Fundação VUNESP (organizadora do concurso público)')
        assert len(longo) > 100
        curto = A.nome_banca_curto(longo, 'VUNESP')
        assert curto == 'Fundação VUNESP'
        assert A.nome_banca_curto('Fundação Getulio Vargas', 'FGV') == 'Fundação Getulio Vargas'
        sem_sigla = A.nome_banca_curto('x ' * 80, '')
        assert len(sem_sigla) <= 100 and sem_sigla.endswith('…')

    def test_regras_de_conduta_ficam_fora(self):
        assert A.regra_de_pontuacao('Será eliminado o candidato que zerar qualquer disciplina')
        assert A.regra_de_pontuacao('Mínimo de 30% de acertos em cada disciplina')
        assert not A.regra_de_pontuacao('Será eliminado quem não comparecer à prova')
        assert not A.regra_de_pontuacao('Eliminado quem portar celular ou aparelho eletrônico')
        assert not A.regra_de_pontuacao('Não apresentar documento de identificação')

    def test_fgv_sem_duracao_no_edital(self):
        edital = ('As provas objetivas serão aplicadas no dia 10/05/2026, com início às 8h. '
                  'Os portões serão abertos às 7h30. Duração do contrato: 4 anos. '
                  'A carga horária é de 40 horas semanais.')
        assert not A.duracao_tem_fonte('início às 8h', edital, 240)
        assert not A.duracao_tem_fonte('', edital, 240)
        # trecho que existe mas não fala da duração
        assert not A.duracao_tem_fonte('carga horária é de 40 horas semanais', edital, 240)

    def test_trecho_com_outra_duracao(self):
        edital = 'A prova objetiva terá duração de 3 horas. A prova discursiva terá duração de 4 horas.'
        assert A.duracao_tem_fonte('A prova objetiva terá duração de 3 horas', edital, 180)
        assert not A.duracao_tem_fonte('A prova objetiva terá duração de 3 horas', 'outro texto', 240)


@pytest.mark.django_db
class TestRetesteBanco:
    def test_especificos_nao_pega_questao_de_rlm(self):
        ce  = DisciplineFactory(name='Conhecimentos Específicos')
        rlm = DisciplineFactory(name='Raciocínio Lógico')
        topicos = ['Atendimento ao público e qualidade no atendimento',
                   'Redação oficial: ofício, memorando e requerimento',
                   'Arquivologia: gestão de documentos e protocolo']
        bom = QuestionFactory(discipline=ce, text='Na redação oficial, o ofício e o memorando seguem o padrão do atendimento ao público e do protocolo.')
        QuestionFactory(discipline=rlm, text='Na redação oficial, o ofício e o memorando têm sequência lógica de protocolo e atendimento ao público.')
        achadas = A.BankSearchAgent()._search_disc(
            'Conhecimentos Específicos', topicos, None, 5, set(), n_alt=bom.options.count())
        assert [q.id for q in achadas] == [bom.id]

    def test_disciplina_com_hifen_reaproveita(self):
        d = DisciplineFactory(name='Raciocínio Lógico Matemático')
        from django.utils.text import slugify
        assert A.AssemblerAgent._get_or_create_discipline('Raciocínio Lógico-Matemático', slugify).id == d.id


class TestReteste2:
    """Reteste 2 (07/12/2026, f907157)."""

    def test_normas_citadas(self):
        assert A.normas_citadas('Segundo a Lei nº 4.320/1964 e a NBC T 11') == {'lei 4320', 'nbc t 11'}
        assert A.normas_citadas('A Lei 4.320 dispõe...') == {'lei 4320'}

    def test_tema_repetido(self):
        a = A._radicais('A Lei 4.320 classifica a receita orçamentária em corrente e de capital')
        b = A._radicais('Pela Lei 4.320, a receita orçamentária classifica-se em corrente e de capital')
        c = A._radicais('No custeio por absorção, os custos fixos são apropriados aos produtos')
        assert A.tema_repetido(a, b)
        assert not A.tema_repetido(a, c)


@pytest.mark.django_db
class TestReteste2Banco:
    def test_especificos_sempre_gerado(self):
        disc = DisciplineFactory(name='Conhecimentos Específicos')
        QuestionFactory(discipline=disc, text='No balanço orçamentário, a receita orçamentária prevista é comparada.')
        ctx = _ctx(orgao='Prefeitura de São José dos Campos')
        ctx.disciplines = [{'name': 'Conhecimentos Específicos', 'question_count': 5,
                            'topics': ['Balanço orçamentário', 'Receita orçamentária']}]
        A.BankSearchAgent().run(ctx)
        assert ctx.bank_found['Conhecimentos Específicos'] == []

    def test_limite_por_norma(self):
        disc = DisciplineFactory(name='Contabilidade Pública')
        textos = [
            'A Lei 4.320 trata da receita orçamentária corrente.',
            'Conforme a Lei nº 4.320/1964, o empenho da despesa orçamentária precede a liquidação.',
            'Segundo a Lei 4.320, os restos a pagar processados correspondem à despesa liquidada.',
            'O balanço patrimonial do setor público evidencia o ativo circulante e o passivo.',
        ]
        qs = [QuestionFactory(discipline=disc, text=t) for t in textos]
        topicos = ['Lei 4.320: receita e despesa orçamentária, empenho, liquidação, restos a pagar',
                   'Balanço patrimonial do setor público: ativo e passivo circulante']
        achadas = A.BankSearchAgent()._search_disc(
            'Contabilidade Pública', topicos, None, 4, set(), n_alt=qs[0].options.count())
        com_lei = [q for q in achadas if '4.320' in q.text]
        assert len(com_lei) == 2
        assert qs[3] in achadas
