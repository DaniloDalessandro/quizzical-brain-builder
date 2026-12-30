"""
Geração de questões e leitura de PDF do simulado com IA.

Casos reais (HML, 06/12/2026, edital de São Miguel do Araguaia/GO, Assistente Administrativo):
- Lotes de 20 questões estouravam o limite de 8192 tokens de saída do DeepSeek
  (JSON cortado) e a disciplina inteira ficava sem questões: Conhecimentos
  Específicos saiu com 0 de 25 e o simulado com 12 de 40.
- A revisão pedagógica reprovava questões sem reposição (Português: 7 de 10).
- A extração do PDF (143 páginas) chegava a ~700 MB de memória e era repetida
  em cada etapa, derrubando HML e produção (mesmo servidor).
"""

import pytest
from django.core.cache import cache

from agents.core.context import AgentContext
from agents.simulado import agents as A
from agents.simulado.schemas import GeneratedQuestion, QuestionOption, QuestionsBatch
from agents.tools import pdf as pdf_mod


class _Mem:
    def __init__(self):
        self.d = {}

    def covered_topics(self, n):
        return self.d.get(n, [])

    def add_covered_topic(self, n, t):
        self.d.setdefault(n, []).append(t)


def _q(i: int) -> GeneratedQuestion:
    return GeneratedQuestion(
        text=f'Enunciado da questão número {i} sobre administração pública?',
        options=[QuestionOption(text=f'Alternativa {L}', is_correct=(L == 'A'), letter=L) for L in 'ABCDE'],
        correct_answer='A',
        topic=f'tópico {i}',
    )


def _ctx() -> AgentContext:
    ctx = AgentContext(job_id='t', job_db_id=None, user_id=None, edital_text='',
                       cargo_hint='Assistente Administrativo', memory=_Mem())
    ctx.cargo_final = 'Assistente Administrativo'
    return ctx


@pytest.fixture
def sem_llm(monkeypatch):
    monkeypatch.setattr(A, '_make_agent', lambda *a, **k: object())


class TestGeradorEmLotes:
    def test_lote_nunca_passa_do_limite_seguro(self, sem_llm, monkeypatch):
        pedidos = []

        def fake_run(agent, prompt, schema=None):
            n = int(prompt.split('Crie exatamente ')[1].split()[0])
            pedidos.append(n)
            return QuestionsBatch(questions=[_q(len(pedidos) * 100 + i) for i in range(n)])

        monkeypatch.setattr(A, '_run_agent', fake_run)
        disc = {'name': 'Conhecimentos Específicos', 'question_count': 25, 'topics': ['Lei 14.133']}
        qs = A.QuestionGeneratorAgent()._generate_disc(disc, _ctx())

        assert len(qs) >= 25
        assert max(pedidos) <= A._BATCH_SIZE

    def test_resposta_cortada_tenta_de_novo_com_lote_menor(self, sem_llm, monkeypatch):
        chamadas = {'n': 0}

        def fake_run(agent, prompt, schema=None):
            chamadas['n'] += 1
            if chamadas['n'] == 1:
                raise ValueError('Resposta inesperada do Agno (str): {"questions": [{"text": "cortad')
            return QuestionsBatch(questions=[_q(chamadas['n'] * 100 + i) for i in range(4)])

        monkeypatch.setattr(A, '_run_agent', fake_run)
        disc = {'name': 'Conhecimentos Específicos', 'question_count': 10, 'topics': []}
        qs = A.QuestionGeneratorAgent()._generate_disc(disc, _ctx())

        assert chamadas['n'] > 1          # não desistiu na primeira falha
        assert len(qs) >= 10

    def test_repoe_questoes_invalidas(self, sem_llm, monkeypatch):
        def fake_run(agent, prompt, schema=None):
            ruim = _q(0).model_copy(update={'text': 'curta'})  # reprovada no ValidatorAgent
            return QuestionsBatch(questions=[ruim, _q(1), _q(2)])

        monkeypatch.setattr(A, '_run_agent', fake_run)
        disc = {'name': 'Língua Portuguesa', 'question_count': 4, 'topics': []}
        qs = A.QuestionGeneratorAgent()._generate_disc(disc, _ctx())
        assert len(qs) >= 4
        assert all(len(q['text']) >= 20 for q in qs)

    def test_erro_claro_quando_nada_e_gerado(self, sem_llm, monkeypatch):
        def fake_run(agent, prompt, schema=None):
            raise RuntimeError('DeepSeek API error: Rate limit')

        monkeypatch.setattr(A, '_run_agent', fake_run)
        ctx = _ctx()
        ctx.disciplines = [{'name': 'Conhecimentos Específicos', 'question_count': 5, 'topics': []}]
        ctx = A.QuestionGeneratorAgent().run(ctx)
        assert ctx.generated['Conhecimentos Específicos'] == []
        assert 'Rate limit' in ctx.generation_errors['Conhecimentos Específicos']


class TestRevisaoFechaOTotal:
    def test_corta_a_folga_no_numero_do_edital(self, sem_llm, monkeypatch):
        ctx = _ctx()
        ctx.disciplines = [{'name': 'Língua Portuguesa', 'question_count': 10, 'topics': []}]
        ctx.validated = {'Língua Portuguesa': [_q(i).model_dump() for i in range(13)]}
        # revisão reprova 2 das 13 → sobram 11 → corta para 10
        monkeypatch.setattr(A.PedagogicalReviewerAgent, '_review_batch',
                            lambda self, qs, c: qs[2:])
        ctx = A.PedagogicalReviewerAgent().run(ctx)
        assert len(ctx.validated['Língua Portuguesa']) == 10

    def test_desconta_questoes_vindas_do_banco(self, sem_llm, monkeypatch):
        ctx = _ctx()
        ctx.disciplines = [{'name': 'Raciocínio Lógico', 'question_count': 3, 'topics': []}]
        ctx.bank_found = {'Raciocínio Lógico': [object(), object()]}
        ctx.validated = {'Raciocínio Lógico': [_q(i).model_dump() for i in range(2)]}
        ctx = A.PedagogicalReviewerAgent().run(ctx)  # poucas questões: pula a revisão
        assert len(ctx.validated['Raciocínio Lógico']) == 1


class TestExtracaoDoPdf:
    def setup_method(self):
        cache.clear()

    def test_mesmo_pdf_e_extraido_uma_vez_so(self, monkeypatch):
        chamadas = []

        def fake_plumber(self, data):
            chamadas.append(1)
            return 'Texto do edital ' * 20

        monkeypatch.setattr(pdf_mod.PDFTool, '_try_pdfplumber', fake_plumber)
        pdf = b'%PDF-1.4 edital de teste'
        t1 = pdf_mod.PDFTool().extract(pdf)
        t2 = pdf_mod.PDFTool().extract(pdf)
        assert t1 == t2
        assert len(chamadas) == 1

        pdf_mod.PDFTool().extract(b'%PDF-1.4 outro edital')
        assert len(chamadas) == 2

    def test_pdfplumber_fecha_cada_pagina(self, monkeypatch):
        fechadas = []

        class Pagina:
            def __init__(self, i):
                self.i = i

            def extract_text(self):
                return f'Página {self.i} ' + 'conteúdo ' * 20

            def close(self):
                fechadas.append(self.i)

        class Doc:
            pages = [Pagina(i) for i in range(5)]

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        import pdfplumber
        monkeypatch.setattr(pdfplumber, 'open', lambda *_: Doc())
        texto = pdf_mod.PDFTool()._try_pdfplumber(b'x')
        assert 'Página 4' in texto
        assert fechadas == [0, 1, 2, 3, 4]


class TestRevisorRecebeQuestaoInteira:
    def test_enunciado_longo_chega_inteiro_e_em_blocos(self, sem_llm, monkeypatch):
        from agents.simulado.schemas import QuestionReview, ReviewBatch
        prompts = []

        def fake_run(agent, prompt, schema=None):
            prompts.append(prompt)
            return ReviewBatch(reviews=[QuestionReview(index=0, approved=False, issue='x')])

        monkeypatch.setattr(A, '_run_agent', fake_run)
        longa = _q(1).model_dump()
        longa['text'] = 'Analise as afirmativas. ' + 'I - afirmativa longa sobre a Lei 14.133. ' * 20 + 'FIM_DO_ENUNCIADO'
        qs = [longa] + [_q(i).model_dump() for i in range(2, 25)]

        ctx = _ctx()
        aprovadas = A.PedagogicalReviewerAgent()._review_batch(qs, ctx)

        assert 'FIM_DO_ENUNCIADO' in prompts[0]          # não corta em 300 caracteres
        assert len(prompts) == 3                          # 24 questões em blocos de 10
        assert len(aprovadas) == 24 - 3                   # índice 0 reprovado em cada bloco


@pytest.mark.django_db
class TestBuscaNoBancoNaoMisturaDisciplinas:
    def test_palavras_chave_nao_trazem_questao_de_outra_disciplina(self):
        from quizzes.tests.factories import DisciplineFactory, QuestionFactory

        python = DisciplineFactory(name='Programação em Python')
        logica = DisciplineFactory(name='Raciocínio Lógico')
        QuestionFactory(discipline=python,
                        text='Sobre estruturas de dados e sequências em Python, o que é list comprehension?')
        certa = QuestionFactory(discipline=logica,
                                text='Observe as sequências lógicas e numéricas abaixo e identifique o padrão.')

        found = A.BankSearchAgent()._search_disc(
            'Raciocínio Lógico-Matemático',
            ['Sequências lógicas e numéricas', 'Estruturas lógicas e argumentação'],
            None, needed=3, used_ids=set(), n_alt=4,     # as factories criam 4 alternativas
        )
        assert [q.id for q in found] == [certa.id]

    def test_so_traz_questao_com_numero_de_alternativas_do_edital(self):
        from quizzes.tests.factories import DisciplineFactory, QuestionFactory

        logica = DisciplineFactory(name='Raciocínio Lógico')
        QuestionFactory(discipline=logica,
                        text='Observe as sequências lógicas e numéricas abaixo e identifique o padrão.')
        found = A.BankSearchAgent()._search_disc(
            'Raciocínio Lógico-Matemático', ['Sequências lógicas e numéricas'],
            None, needed=3, used_ids=set(), n_alt=5,     # questão tem 4, edital pede 5
        )
        assert found == []

    def test_disciplina_generica_nao_busca_por_palavra_chave(self):
        from quizzes.tests.factories import QuestionFactory

        QuestionFactory(text='Pergunta sobre licitação de outra área qualquer do banco')
        found = A.BankSearchAgent()._search_disc(
            'Conhecimentos Específicos', ['Lei de licitação 14.133'], None, needed=5, used_ids=set(),
        )
        assert found == []


class TestSemMarkdown:
    def test_negrito_vira_aspas(self):
        q = A._limpar_questao({
            'text': 'Assinale a palavra **destacada** no texto.',
            'options': [{'letter': 'A', 'text': 'O **desmatamento** da área'}],
            'justification': '__parassintética__ porque...',
        })
        assert q['text'] == 'Assinale a palavra “destacada” no texto.'
        assert q['options'][0]['text'] == 'O “desmatamento” da área'
        assert q['justification'].startswith('“parassintética”')


@pytest.mark.django_db
class TestTotalExatoDoEdital:
    """Danilo (06/12/2026): o simulado tem que ter SEMPRE o nº de questões do edital por disciplina."""

    def _ctx_com_falta(self):
        ctx = _ctx()
        ctx.disciplines = [
            {'name': 'Realidade de Goiás', 'question_count': 2, 'topics': []},
            {'name': 'Língua Portuguesa', 'question_count': 10, 'topics': []},
        ]
        ctx.validated = {
            'Realidade de Goiás': [_q(1).model_dump()],                       # 1 de 2 (caso real em HML)
            'Língua Portuguesa': [_q(100 + i).model_dump() for i in range(10)],  # completo (textos distintos de Goiás)
        }
        return ctx

    def test_completa_o_que_falta(self, sem_llm, monkeypatch):
        monkeypatch.setattr(A.QuestionGeneratorAgent, '_generate_disc',
                            lambda self, disc, ctx, gap=None: [_q(900 + i).model_dump() for i in range(gap + 1)])
        monkeypatch.setattr(A.PedagogicalReviewerAgent, '_review_batch', lambda self, qs, c: qs)
        ctx = A.GapFillerAgent().run(self._ctx_com_falta())
        assert len(ctx.validated['Realidade de Goiás']) == 2
        assert len(ctx.validated['Língua Portuguesa']) == 10
        assert A.faltas_por_disciplina(ctx) == []

    def test_revisor_reprovando_tudo_ultima_rodada_aceita_validas(self, sem_llm, monkeypatch):
        monkeypatch.setattr(A.QuestionGeneratorAgent, '_generate_disc',
                            lambda self, disc, ctx, gap=None: [_q(900 + i).model_dump() for i in range(gap)])
        monkeypatch.setattr(A.PedagogicalReviewerAgent, '_review_batch', lambda self, qs, c: [])
        ctx = A.GapFillerAgent().run(self._ctx_com_falta())
        assert len(ctx.validated['Realidade de Goiás']) == 2

    def test_ia_fora_do_ar_falha_em_vez_de_salvar_incompleto(self, sem_llm, monkeypatch):
        def falha(self, disc, ctx, gap=None):
            raise RuntimeError('DeepSeek API error: Rate limit')
        monkeypatch.setattr(A.QuestionGeneratorAgent, '_generate_disc', falha)
        with pytest.raises(ValueError, match='Realidade de Goiás: faltam 1'):
            A.GapFillerAgent().run(self._ctx_com_falta())
