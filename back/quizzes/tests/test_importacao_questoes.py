"""
Importação de questões em lote por planilha ou JSON (pedido do Danilo, 26/12/2026).
"""
import csv
import io
import json
import threading
import uuid
import zipfile

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections, connection
from django.test.utils import CaptureQueriesContext
from openpyxl import Workbook, load_workbook
from rest_framework.test import APIClient

from accounts.models import AuditLog
from accounts.tests.factories import AdminUserFactory, CreatorUserFactory
from live_quiz.models import LiveQuiz, LiveQuizQuestion
from quizzes import importacao_questoes
from quizzes.importacao_arquivos import COLUNAS, relatorio_csv
from quizzes.models import (
    Banca, Discipline, ImportacaoQuestoes, Option, Participation, Question, QuizQuestion, Tag, UserAnswer,
)

from .factories import BancaFactory, DisciplineFactory, QuestionFactory, QuizFactory, QuizNatureFactory, TagFactory
from .test_views_questions import _grant_perm

URL = '/api/simulados/questions/importacoes/'
PREVIA = f'{URL}previa/'


# ─── Montagem dos arquivos ────────────────────────────────────────────────────

def questao(n=1, **extra):
    q = {
        'enunciado': f'Enunciado número {n}?', 'formato': 'Múltipla Escolha', 'tipo': 'Certificação',
        'disciplina': 'Redes', 'banca': 'NexusAI', 'concurso': 'ccna', 'ano': 2026,
        'tags': ['Protocolos de rede'], 'alternativas': ['DHCP', 'DNS', 'ARP', 'NTP', 'SNMP'],
        'correta': 'B', 'ativo': True,
    }
    q.update(extra)
    return q


def _celulas(q):
    ativo = q['ativo']
    return [
        q['enunciado'], q['formato'], q['tipo'], q['disciplina'], q['banca'], q['concurso'], q['ano'],
        ';'.join(q['tags']), *q['alternativas'], q['correta'],
        ('SIM' if ativo else 'NAO') if isinstance(ativo, bool) else ativo,
    ]


def arq_json(questoes, nome='q.json'):
    return SimpleUploadedFile(nome, json.dumps({'questoes': questoes}).encode())


def arq_csv(questoes, separador=';', codificacao='utf-8-sig'):
    s = io.StringIO(newline='')
    w = csv.writer(s, delimiter=separador)
    w.writerow(COLUNAS)
    w.writerows(_celulas(q) for q in questoes)
    return SimpleUploadedFile('q.csv', s.getvalue().encode(codificacao))


def arq_xlsx(questoes, ajustar=None):
    pasta = Workbook()
    folha = pasta.active
    folha.append(COLUNAS)
    for i, q in enumerate(questoes, start=2):
        for j, v in enumerate(_celulas(q), start=1):
            celula = folha.cell(row=i, column=j, value=v)
            if isinstance(v, str):
                celula.data_type = 's'
    if ajustar:
        ajustar(folha)
    s = io.BytesIO()
    pasta.save(s)
    return SimpleUploadedFile('q.xlsx', s.getvalue())


ARQUIVOS = {'json': arq_json, 'csv': arq_csv, 'xlsx': arq_xlsx}


# ─── Fixtures ─────────────────────────────────────────────────────────────────

@pytest.fixture
def catalogo(db):
    return {
        'tipo': QuizNatureFactory(name='CERTIFICAÇÃO'),
        'disciplina': DisciplineFactory(name='REDES'),
        'banca': BancaFactory(name='NEXUSAI'),
        'tag': TagFactory(name='PROTOCOLOS DE REDE'),
    }


@pytest.fixture
def cliente(catalogo):
    user = AdminUserFactory()
    for p in ('add_question', 'manage_catalog'):
        _grant_perm(user, p)
    c = APIClient()
    c.force_authenticate(user=user)
    c.user = user
    return c


def previa(c, arquivo, **dados):
    return c.post(PREVIA, {'arquivo': arquivo, **dados}, format='multipart')


def confirmar(c, arquivo, chave=None, **dados):
    return c.post(URL, {'arquivo': arquivo, 'chave': chave or str(uuid.uuid4()), **dados}, format='multipart')


def motivos(res):
    return [m for i in res.data['itens'] for m in i['motivos']]


# ─── Fluxo completo ───────────────────────────────────────────────────────────

class TestArquivoValido:
    @pytest.mark.parametrize('formato', ['json', 'csv', 'xlsx'])
    def test_300_questoes(self, cliente, catalogo, formato):
        questoes = [questao(n) for n in range(300)]
        res = previa(cliente, ARQUIVOS[formato](questoes))
        assert res.status_code == 200, res.data
        assert res.data['totais'] == {'total': 300, 'validas': 300, 'erros': 0, 'repetidas': 0}
        assert Question.objects.count() == 0 and ImportacaoQuestoes.objects.count() == 0

        res = confirmar(cliente, ARQUIVOS[formato](questoes))
        assert res.status_code == 201, res.data
        assert res.data['total_inseridas'] == 300
        assert Question.objects.count() == 300 and Option.objects.count() == 1500

        q = Question.objects.get(text='Enunciado número 7?')
        assert (q.nature, q.discipline, q.banca) == (catalogo['tipo'], catalogo['disciplina'], catalogo['banca'])
        assert (q.concurso, q.ano, q.type, q.is_active, q.points) == ('CCNA', 2026, 'multiple_choice', True, 1)
        assert list(q.tags.all()) == [catalogo['tag']]
        assert q.created_by == cliente.user and str(q.importacao_id) == res.data['id']
        assert list(q.options.values_list('text', 'is_correct')) == [
            ('DHCP', False), ('DNS', True), ('ARP', False), ('NTP', False), ('SNMP', False),
        ]
        assert AuditLog.objects.filter(action='questions_imported', user=cliente.user).count() == 1

    def test_consultas_nao_crescem_com_as_linhas(self, cliente):
        def consultas(inicio, total):
            with CaptureQueriesContext(connection) as ctx:
                assert confirmar(cliente, arq_json([questao(n) for n in range(inicio, inicio + total)])).status_code == 201
            return len(ctx)
        # 1.000 alternativas vão em 2 lotes de 500: uma consulta a mais, e não 195.
        assert consultas(100, 200) <= consultas(0, 5) + 1

    @pytest.mark.parametrize('formato', ['json', 'csv', 'xlsx'])
    def test_preserva_o_texto(self, cliente, formato):
        enunciado = (
            'Considere "aspas", \'simples\' e ç ã é €; <script>alert(1)</script>\n'
            '{"chave": [1, 2]}\n\n    for i in range(3):\n        print(i)\nQual a saída?'
        )
        alternativas = ['=1+1', '-5', '@admin', 'a;b,c', "'; DROP TABLE x; --"]
        q = questao(enunciado=enunciado, alternativas=alternativas)
        res = confirmar(cliente, ARQUIVOS[formato]([q]))
        assert res.status_code == 201, res.data
        salva = Question.objects.get()
        assert salva.text == enunciado
        assert list(salva.options.values_list('text', flat=True)) == alternativas

    def test_csv_do_excel_em_portugues(self, cliente):
        q = questao(enunciado='Questão de ação?')
        assert confirmar(cliente, arq_csv([q], codificacao='cp1252')).status_code == 201
        assert confirmar(cliente, arq_csv([questao(2)], separador=',')).status_code == 201
        assert Question.objects.filter(text='Questão de ação?').exists()

    def test_verdadeiro_falso(self, cliente):
        q = questao(formato='Verdadeiro/Falso', alternativas=[''] * 5, correta='b')
        assert confirmar(cliente, arq_xlsx([q])).status_code == 201
        salva = Question.objects.get()
        assert salva.type == 'true_false'
        assert list(salva.options.values_list('text', 'is_correct')) == [('Verdadeiro', False), ('Falso', True)]
        res = previa(cliente, arq_json([questao(9, formato='Verdadeiro/Falso', alternativas=[], correta='C')]))
        assert motivos(res) == ['Linha 1, correta: use A ou B']

    @pytest.mark.parametrize('formato', ['json', 'csv', 'xlsx'])
    def test_4_e_5_alternativas_no_mesmo_arquivo(self, cliente, formato):
        quatro = ['DHCP', 'DNS', 'ARP', 'NTP'] + ([] if formato == 'json' else [''])
        res = confirmar(cliente, ARQUIVOS[formato]([questao(1, alternativas=quatro, correta='D'), questao(2, correta='E')]))
        assert res.status_code == 201, res.data
        salvas = [
            list(q.options.order_by('order_index').values_list('text', 'is_correct'))
            for q in Question.objects.order_by('text')
        ]
        assert [len(s) for s in salvas] == [4, 5]
        assert [[t for t, certa in s if certa] for s in salvas] == [['NTP'], ['SNMP']]

    def test_planilha_sem_a_coluna_e(self, cliente):
        def sem_coluna_e(folha):
            folha.delete_cols(COLUNAS.index('alternativa_e') + 1)
        res = previa(cliente, arq_xlsx([questao(1)], ajustar=sem_coluna_e))
        assert res.data['totais']['validas'] == 1, res.data

    def test_ativo_vazio_vale_sim(self, cliente):
        assert confirmar(cliente, arq_csv([questao(1, ativo=''), questao(2, ativo='não')])).status_code == 201
        assert dict(Question.objects.values_list('text', 'is_active')) == {
            'Enunciado número 1?': True, 'Enunciado número 2?': False,
        }

    def test_enunciado_perde_as_alternativas_coladas(self, cliente):
        q = questao(enunciado='Qual resolve nomes? (A) DHCP (B) DNS (C) ARP (D) NTP (E) SNMP')
        assert confirmar(cliente, arq_json([q])).status_code == 201
        assert Question.objects.get().text == 'Qual resolve nomes?'

    def test_modelos_baixados_podem_ser_importados(self, cliente):
        QuizNatureFactory(name='Certificacao X')
        for tipo in ('xlsx', 'json'):
            res = cliente.get(f'{URL}modelo/', {'tipo': tipo})
            assert res.status_code == 200 and f'.{tipo}' in res['Content-Disposition']
            p = previa(cliente, SimpleUploadedFile(f'm.{tipo}', res.content), criar_faltantes='true')
            assert p.data['totais']['validas'] == 2, p.data


# ─── Validação ────────────────────────────────────────────────────────────────

class TestValidacao:
    @pytest.mark.parametrize('extra, motivo', [
        ({'correta': 'F'}, 'Linha 2, correta: use A a E'),
        ({'correta': 'AB'}, 'Linha 2, correta: use A a E'),
        ({'correta': ''}, 'Linha 2, correta: use A a E'),
        ({'alternativas': ['A1', 'B1', '', 'D1', 'E1']}, 'Linha 2, alternativa_c: preencha a alternativa'),
        ({'alternativas': ['A1', 'B1', 'C1', '', 'E1']}, 'Linha 2, alternativa_d: preencha a alternativa'),
        ({'alternativas': ['A1', 'B1', 'C1', '', '']}, 'Linha 2, alternativa_d: preencha a alternativa'),
        ({'alternativas': ['A1', 'B1', 'C1', 'D1', ''], 'correta': 'E'}, 'Linha 2, correta: use A a D'),
        ({'alternativas': ['X', 'X', 'C1', 'D1', 'E1']}, 'Linha 2, alternativas: As alternativas precisam ser diferentes entre si'),
        ({'enunciado': ' '}, 'Linha 2, enunciado: preencha o campo'),
        ({'formato': 'Dissertativa'}, 'Linha 2, formato: use Múltipla Escolha ou Verdadeiro / Falso'),
        ({'tipo': 'Inexistente'}, 'Linha 2, tipo: "Inexistente" não existe no cadastro'),
        ({'disciplina': 'Física'}, 'Linha 2, disciplina: "FÍSICA" não existe no cadastro'),
        ({'disciplina': 'Conhecimentos Específicos'}, 'Linha 2, disciplina: "Conhecimentos Específicos" é um bloco do edital'),
        ({'banca': ''}, 'Linha 2, banca: preencha o campo'),
        ({'concurso': ''}, 'Linha 2, concurso: preencha o campo'),
        ({'ano': ''}, 'Linha 2, ano: preencha o campo'),
        ({'ano': 1800}, 'Linha 2, ano: Informe um ano entre 1950 e'),
        ({'ano': 'abc'}, 'Linha 2, ano: '),
        ({'tags': []}, 'Linha 2, tags: informe ao menos uma tag'),
        ({'ativo': 'talvez'}, 'Linha 2, ativo: use SIM ou NÃO'),
        ({'alternativas': ['x' * 501, 'B1', 'C1', 'D1', 'E1']}, 'Linha 2, alternativa_a: '),
        ({'concurso': 'x' * 201}, 'Linha 2, concurso: '),
    ])
    def test_erros_com_linha_e_campo(self, cliente, extra, motivo):
        res = previa(cliente, arq_csv([questao(**extra)]))
        assert res.status_code == 200, res.data
        assert res.data['totais']['erros'] == 1
        encontrados = motivos(res)
        assert len(encontrados) == 1 and encontrados[0].startswith(motivo), encontrados

    def test_json_com_quantidade_errada_de_alternativas(self, cliente):
        res = previa(cliente, arq_json([questao(1, alternativas=['A', 'B', 'C']), questao(2, alternativas=list('ABCDEF'))]))
        assert motivos(res) == [f'Linha {n}, alternativas: informe 4 ou 5 alternativas' for n in (1, 2)]

    def test_json_com_tipos_errados_nao_quebra(self, cliente):
        res = previa(cliente, arq_json([
            'texto', questao(2, tags='REDE'), questao(3, enunciado={'a': 1}), questao(4, alternativas=None),
            questao(5, enunciado='nulo \x00 e \ud800?'),
        ]))
        assert res.status_code == 200 and res.data['totais']['erros'] == 5
        res = confirmar(cliente, arq_json([questao(1), questao(5, enunciado='nulo \x00 e \ud800?')]), somente_validas='true')
        assert res.status_code == 201

    def test_repetidas_no_arquivo_e_no_banco(self, cliente):
        QuestionFactory(text='Já  existe\nno banco?')
        res = previa(cliente, arq_xlsx([
            questao(1, enunciado='JÁ EXISTE NO  BANCO?'), questao(2, enunciado='Nova?'), questao(3, enunciado=' nova? '),
        ]))
        assert [i['situacao'] for i in res.data['itens']] == ['repetida', 'valida', 'repetida']
        assert motivos(res) == [
            'Linha 2, enunciado: já existe uma questão com este enunciado no banco',
            'Linha 4, enunciado: mesmo enunciado da linha 3',
        ]

    def test_catalogo_ignora_maiusculas_e_acentos(self, cliente):
        DisciplineFactory(name='GESTÃO PÚBLICA')
        res = previa(cliente, arq_json([questao(disciplina=' gestao  publica', tipo='certificacao')]))
        assert res.data['totais']['validas'] == 1, res.data
        assert res.data['itens'][0]['disciplina'] == 'GESTÃO PÚBLICA'

    def test_item_inativo_nao_e_usado(self, cliente):
        DisciplineFactory(name='PARADA', is_active=False)
        res = previa(cliente, arq_json([questao(disciplina='parada')]), criar_faltantes='true')
        assert motivos(res) == ['Linha 1, disciplina: "PARADA" está inativo no cadastro']

    def test_linhas_com_erro_exigem_escolha(self, cliente):
        questoes = [questao(1), questao(2, correta='Z'), questao(1)]
        res = confirmar(cliente, arq_json(questoes))
        assert res.status_code == 409 and Question.objects.count() == 0
        assert res.data['previa']['totais'] == {'total': 3, 'validas': 1, 'erros': 1, 'repetidas': 1}
        res = confirmar(cliente, arq_json(questoes), somente_validas='true')
        assert res.status_code == 201
        assert (res.data['total_inseridas'], res.data['total_ignoradas'], res.data['total_erros']) == (1, 1, 1)
        assert confirmar(cliente, arq_json(questoes), somente_validas='true').status_code == 409  # nada novo


class TestCriarFaltantes:
    def _questoes(self):
        return [
            questao(1, disciplina='C++', banca='Banca Nova', tags=['C#', 'c#', 'Protocolos de rede']),
            questao(2, disciplina='c++', tags=['Protocolos de rede']),
            questao(3, disciplina='Só no erro', correta='Z'),
        ]

    def test_previa_lista_e_nao_cria(self, cliente):
        for ligado in ('false', 'true'):
            res = previa(cliente, arq_json(self._questoes()), criar_faltantes=ligado)
            assert res.data['faltantes'] == {'disciplinas': ['C++'], 'bancas': ['BANCA NOVA'], 'tags': ['C#']}
            assert res.data['totais']['validas'] == (2 if ligado == 'true' else 0)
        assert not Discipline.objects.filter(name='C++').exists()

    def test_confirma_criando(self, cliente):
        TagFactory(name='C', slug='c')
        res = confirmar(cliente, arq_json(self._questoes()), criar_faltantes='true', somente_validas='true')
        assert res.status_code == 201, res.data
        assert Discipline.objects.get(name='C++').questions.count() == 2
        assert Banca.objects.get(name='BANCA NOVA').sigla == 'BANCA'
        assert Tag.objects.get(name='C#').created_by == cliente.user
        assert not Discipline.objects.filter(name__icontains='erro').exists()

    def test_item_excluido_volta(self, cliente):
        d = DisciplineFactory(name='ANTIGA')
        d.soft_delete()
        assert confirmar(cliente, arq_json([questao(disciplina='antiga')]), criar_faltantes='true').status_code == 201
        assert Question.objects.get().discipline_id == d.pk
        assert Discipline.objects.filter(pk=d.pk).exists()

    def test_sem_permissao_de_catalogo(self, catalogo):
        user = CreatorUserFactory()
        _grant_perm(user, 'add_question')
        c = APIClient()
        c.force_authenticate(user=user)
        res = previa(c, arq_json([questao(tags=['Nova'])]))
        assert res.status_code == 200 and res.data['pode_criar_faltantes'] is False
        for chamada in (previa, confirmar):
            assert chamada(c, arq_json([questao(tags=['Nova'])]), criar_faltantes='true').status_code == 403


# ─── Gravação ─────────────────────────────────────────────────────────────────

class TestGravacao:
    def test_falha_no_meio_nao_deixa_nada(self, cliente, monkeypatch):
        def quebra(*a, **k):
            raise RuntimeError('caiu')
        monkeypatch.setattr(importacao_questoes.Question.tags.through.objects, 'bulk_create', quebra)
        chave = str(uuid.uuid4())
        res = confirmar(cliente, arq_json([questao(1, disciplina='Nova')]), chave, criar_faltantes='true')
        assert res.status_code == 500
        assert res.data['detail'] == 'Não foi possível gravar. Nenhuma questão foi importada.'
        assert Question.all_objects.count() == 0 and Option.all_objects.count() == 0
        assert not Discipline.all_objects.filter(name='NOVA').exists()
        assert ImportacaoQuestoes.objects.get().status == 'falhou'
        monkeypatch.undo()
        # A mesma tentativa pode ser repetida depois da falha.
        assert confirmar(cliente, arq_json([questao(1, disciplina='Nova')]), chave, criar_faltantes='true').status_code == 201

    def test_reenvio_devolve_a_mesma_importacao(self, cliente):
        chave = str(uuid.uuid4())
        a = confirmar(cliente, arq_json([questao()]), chave)
        b = confirmar(cliente, arq_json([questao()]), chave)
        assert (a.status_code, b.status_code) == (201, 200)
        assert a.data['id'] == b.data['id'] and Question.objects.count() == 1

    def test_chave_invalida(self, cliente):
        assert confirmar(cliente, arq_json([questao()]), 'x').status_code == 400


@pytest.mark.django_db(transaction=True)
def test_dois_cliques_ao_mesmo_tempo(cliente):
    """Mesma chave ou não, dois envios simultâneos gravam uma vez só."""
    chave, codigos = str(uuid.uuid4()), []

    def enviar(k):
        c = APIClient()
        c.force_authenticate(user=cliente.user)
        try:
            codigos.append(confirmar(c, arq_json([questao(n) for n in range(50)]), k).status_code)
        finally:
            close_old_connections()
            connection.close()

    threads = [threading.Thread(target=enviar, args=(k,)) for k in (chave, chave, str(uuid.uuid4()))]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert Question.objects.count() == 50, codigos
    assert codigos.count(201) == 1


# ─── Segurança ────────────────────────────────────────────────────────────────

class TestSeguranca:
    def test_sem_permissao_ou_sem_login(self, cliente):
        imp = confirmar(cliente, arq_json([questao()])).data['id']
        semperm = APIClient()
        semperm.force_authenticate(user=CreatorUserFactory())
        for c, codigo in ((semperm, 403), (APIClient(), 401)):
            assert previa(c, arq_json([questao()])).status_code == codigo
            assert confirmar(c, arq_json([questao()])).status_code == codigo
            assert c.get(URL).status_code == codigo
            assert c.get(f'{URL}modelo/').status_code == codigo
            assert c.get(f'{URL}{imp}/relatorio/').status_code == codigo
            assert c.post(f'{URL}{imp}/desfazer/').status_code == codigo

    def test_importacao_de_outra_pessoa(self, cliente):
        imp = confirmar(cliente, arq_json([questao()])).data['id']
        outro = CreatorUserFactory()
        _grant_perm(outro, 'add_question')
        c = APIClient()
        c.force_authenticate(user=outro)
        assert c.get(URL).data['count'] == 0
        assert c.get(f'{URL}{imp}/relatorio/').status_code == 404
        assert c.post(f'{URL}{imp}/desfazer/').status_code == 404

    def test_limites(self, cliente, settings):
        settings.IMPORTACAO_QUESTOES_MAX_QUESTOES = 2
        for montar in ARQUIVOS.values():
            res = previa(cliente, montar([questao(n) for n in range(3)]))
            assert res.status_code == 400 and '2 questões' in res.data['detail']
        settings.IMPORTACAO_QUESTOES_MAX_MB = 0
        assert 'limite' in previa(cliente, arq_json([questao()])).data['detail']

    @pytest.mark.parametrize('nome, conteudo', [
        ('q.xlsx', b'isto nao e planilha'), ('q.xlsx', b'PK\x03\x04quebrado'), ('q.csv', b'PK\x03\x04\x00\x00\x00'),
        ('q.csv', b'coluna;errada\n1;2'), ('q.csv', b'\x00\x01'), ('q.json', b'{"questoes": '), ('q.json', b'[1]'),
        ('q.json', b'{"questoes": []}'), pytest.param('q.json', b'[' * 200000, id='json-aninhado'), ('q.json', b'\xff\xff'), ('q.exe', b'MZ'), ('q.csv', b' '),
    ])
    def test_conteudo_invalido(self, cliente, nome, conteudo):
        res = previa(cliente, SimpleUploadedFile(nome, conteudo))
        assert res.status_code == 400 and res.data['detail']

    def test_planilha_com_macro_ou_dtd(self, cliente):
        original = arq_xlsx([questao()]).read()
        for nome, conteudo in (('xl/vbaProject.bin', b'x'), ('xl/extra.xml', b'<!DOCTYPE a [<!ENTITY b "c">]><a/>')):
            s = io.BytesIO(original)
            with zipfile.ZipFile(s, 'a') as z:
                z.writestr(nome, conteudo)
            assert previa(cliente, SimpleUploadedFile('q.xlsx', s.getvalue())).status_code == 400

    def test_formula_e_data_viram_erro(self, cliente):
        def ajustar(folha):
            import datetime
            folha['I2'] = '=1+1'
            folha['J2'] = datetime.date(2026, 2, 1)
        res = previa(cliente, arq_xlsx([questao()], ajustar))
        assert res.data['itens'][0]['motivos'] == [
            'Linha 2, alternativa_a: a célula tem uma fórmula; formate como texto',
            'Linha 2, alternativa_b: o Excel transformou o valor em data; formate a célula como texto',
        ]

    def test_relatorio_neutraliza_formulas(self, cliente):
        res = confirmar(cliente, arq_json([questao(1, enunciado='=HYPERLINK("x")'), questao(2, correta='Z')]), somente_validas='true')
        rel = cliente.get(f"{URL}{res.data['id']}/relatorio/")
        linhas = list(csv.reader(io.StringIO(rel.content.decode('utf-8-sig')), delimiter=';'))
        assert linhas[1] == ['1', 'Inserida', '\'=HYPERLINK("x")', '']
        assert linhas[2][1:] == ['Erro', 'Enunciado número 2?', 'Linha 2, correta: use A a E']
        for inicio in '=+-@':
            assert f"\"'{inicio}x\"".encode() in relatorio_csv([{'enunciado': f'{inicio}x'}])


# ─── Histórico e desfazer ─────────────────────────────────────────────────────

class TestDesfazer:
    def _importar(self, c):
        return confirmar(c, arq_json([questao(1), questao(2)])).data['id']

    def test_desfaz_e_permite_importar_de_novo(self, cliente):
        manual = QuestionFactory()
        imp = self._importar(cliente)
        res = cliente.get(URL)
        assert res.data['count'] == 1 and res.data['results'][0]['pode_desfazer'] is True
        res = cliente.post(f'{URL}{imp}/desfazer/')
        assert res.status_code == 200 and res.data['status'] == 'desfeita'
        assert list(Question.objects.all()) == [manual]
        assert Option.objects.exclude(question=manual).count() == 0
        assert cliente.post(f'{URL}{imp}/desfazer/').status_code == 409
        assert confirmar(cliente, arq_json([questao(1)])).status_code == 201

    @pytest.mark.parametrize('uso', ['simulado', 'resposta', 'ao_vivo'])
    def test_nao_desfaz_se_ja_foi_usada(self, cliente, uso):
        imp = self._importar(cliente)
        q = Question.objects.first()
        if uso == 'simulado':
            QuizQuestion.objects.create(quiz=QuizFactory(), question=q)
        elif uso == 'resposta':
            p = Participation.objects.create(user=cliente.user, quiz=QuizFactory())
            UserAnswer.objects.create(participation=p, question=q)
        else:
            ao_vivo = LiveQuiz.objects.create(name='X', creator=cliente.user)
            LiveQuizQuestion.objects.create(quiz=ao_vivo, question=q, order=0)
        assert cliente.get(URL).data['results'][0]['pode_desfazer'] is False
        res = cliente.post(f'{URL}{imp}/desfazer/')
        assert res.status_code == 409 and '1 questão' in res.data['detail']
        assert Question.objects.count() == 2


def test_modelo_xlsx_tem_as_colunas(cliente):
    res = cliente.get(f'{URL}modelo/')
    folha = load_workbook(io.BytesIO(res.content)).worksheets[0]
    assert [c.value for c in folha[1]] == COLUNAS
