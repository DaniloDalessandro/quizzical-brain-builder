"""Bancas e perguntas únicas e filtro "Sem banca" (pedido do Danilo, 29/12/2026)."""
import importlib

import pytest
from django.apps import apps
from django.db import IntegrityError, connection, transaction
from django.utils import timezone

from accounts.models import AuditLog, Permission, RolePermission, UserRole
from accounts.tests.factories import AdminUserFactory
from agents.simulado.agents import AssemblerAgent
from quizzes.ai_views import AiQuestionConfirmView
from quizzes.importacao_questoes import Catalogo, Faltante, _criar_faltantes
from quizzes.models import Banca, Question
from quizzes.unicidade import achar_banca, sigla_livre
from rest_framework.test import APIClient

from .factories import (
    BancaFactory, DisciplineFactory, QuestionFactory, QuizFactory, QuizNatureFactory,
)

pytestmark = pytest.mark.django_db

BANCAS = '/api/simulados/catalog/bancas/'
PERGUNTAS = '/api/simulados/questions/'


@pytest.fixture
def api():
    for codigo in ('manage_catalog', 'view_question', 'add_question', 'change_question', 'use_ai_questions',
                   'participate_simulado'):
        permissao, _ = Permission.objects.get_or_create(codename=codigo, defaults={'name': codigo, 'description': ''})
        RolePermission.objects.get_or_create(role=UserRole.ROLE_ADMIN, permission=permissao)
    cliente = APIClient()
    cliente.usuario = AdminUserFactory()
    cliente.force_authenticate(cliente.usuario)
    return cliente


def _pergunta(texto, **extra):
    return {
        'nature': str(QuizNatureFactory().pk), 'discipline': str(DisciplineFactory().pk),
        'banca': str(BancaFactory().pk), 'text': texto, 'type': 'multiple_choice',
        'options': [{'text': 'Certa', 'is_correct': True}, {'text': 'Errada', 'is_correct': False}],
        **extra,
    }


class TestBancaUnica:
    @pytest.mark.parametrize('nome', ['FUNDAÇÃO GETÚLIO VARGAS', 'fundação getulio vargas', ' Fundacao  Getulio Vargas '])
    def test_mesmo_nome_e_recusado(self, api, nome):
        BancaFactory(name='FUNDAÇÃO GETULIO VARGAS', sigla='FGV')
        res = api.post(BANCAS, {'name': nome, 'sigla': 'OUTRA'}, format='json')
        assert res.status_code == 400
        assert res.data['name'] == ['Já existe uma banca com este nome.']

    def test_mesma_sigla_e_recusada(self, api):
        BancaFactory(name='FUNDAÇÃO GETULIO VARGAS', sigla='FGV')
        res = api.post(BANCAS, {'name': 'FGV Concursos', 'sigla': 'fgv'}, format='json')
        assert res.status_code == 400
        assert 'FUNDAÇÃO GETULIO VARGAS' in res.data['sigla'][0]

    def test_editar_a_propria_banca_continua_valendo(self, api):
        b = BancaFactory(name='VUNESP', sigla='VUNESP')
        BancaFactory(name='CESPE', sigla='CESPE')
        url = f'{BANCAS}{b.pk}/'
        assert api.patch(url, {'name': 'Vunesp', 'sigla': 'vunesp'}, format='json').status_code == 200
        assert api.patch(url, {'name': 'cespe'}, format='json').status_code == 400
        assert api.patch(url, {'sigla': 'cespe'}, format='json').status_code == 400

    def test_recadastrar_banca_excluida_recupera_a_antiga(self, api):
        b = BancaFactory(name='IBFC', sigla='IBFC')
        b.soft_delete()
        res = api.post(BANCAS, {'name': 'ibfc', 'sigla': 'IBFC2'}, format='json')
        assert res.status_code == 201, res.data
        assert res.data['id'] == str(b.pk)
        b.refresh_from_db()
        assert (b.deleted_at, b.sigla, b.is_active) == (None, 'IBFC2', True)

    def test_renomear_para_nome_de_banca_excluida(self, api):
        BancaFactory(name='IBFC', sigla='IBFC').soft_delete()
        outra = BancaFactory(name='OUTRA', sigla='OUTRA')
        assert api.patch(f'{BANCAS}{outra.pk}/', {'name': 'ibfc'}, format='json').status_code == 400

    def test_nomes_com_o_mesmo_slug_nao_quebram(self, api):
        for i, nome in enumerate(('CEV UECE', 'CEV/UECE', 'CEV-UECE')):
            assert api.post(BANCAS, {'name': nome, 'sigla': f'S{i}'}, format='json').status_code == 201

    def test_banco_de_dados_barra_a_repetida(self):
        BancaFactory(name='ÁPICE', sigla='A')
        with pytest.raises(IntegrityError), transaction.atomic():
            Banca.objects.create(name='APICE', sigla='B')

    @pytest.mark.parametrize('nome,sigla', [
        ('FGV', ''), ('Fundação Getúlio Vargas', ''), ('Fund. Getulio Vargas (FGV)', ''),
        ('Fund. Getulio Vargas - FGV', ''), ('Getulio Vargas', 'fgv'),
    ])
    def test_criacoes_automaticas_reaproveitam(self, nome, sigla):
        from django.utils.text import slugify
        b = BancaFactory(name='FUNDAÇÃO GETULIO VARGAS', sigla='FGV')
        assert achar_banca(nome, sigla) == b
        assert AssemblerAgent._get_or_create_banca(nome, sigla, slugify) == b
        if not sigla:
            assert AiQuestionConfirmView._get_or_create_banca(nome) == b
            assert Catalogo().buscar('banca', nome) == (b, None)
        assert Banca.objects.count() == 1

    def test_ia_recupera_banca_excluida(self):
        b = BancaFactory(name='FCC', sigla='FCC')
        b.soft_delete()
        assert AiQuestionConfirmView._get_or_create_banca('fcc') == b
        assert Banca.objects.filter(pk=b.pk).exists()

    def test_siglas_automaticas_nao_se_repetem(self):
        nomes = ['FUNDAÇÃO UM', 'FUNDAÇÃO DOIS', 'FUNDAÇÃO TRÊS (F3)']
        _criar_faltantes([Faltante('banca', n) for n in nomes], AdminUserFactory())
        assert set(Banca.objects.values_list('sigla', flat=True)) == {'FUNDAÇÃO', 'FUNDAÇÃO-2', 'F3'}
        assert sigla_livre('') == ''


class TestPerguntaUnica:
    @pytest.mark.parametrize('texto', ['Qual é a capital do Maranhão?', 'QUAL É A  CAPITAL\ndo\u00a0Maranhão? '])
    def test_mesmo_enunciado_e_recusado(self, api, texto):
        QuestionFactory(text='Qual é a capital do Maranhão?')
        res = api.post(PERGUNTAS, _pergunta(texto), format='json')
        assert res.status_code == 400
        assert res.data['text'] == ['Já existe uma questão com este enunciado no banco.']

    def test_igual_depois_de_tirar_as_alternativas(self, api):
        QuestionFactory(text='Assinale a resposta do item.')
        res = api.post(PERGUNTAS, _pergunta('Assinale a resposta do item. (A) Certa (B) Errada'), format='json')
        assert res.status_code == 400

    def test_editar_para_enunciado_de_outra(self, api):
        QuestionFactory(text='Primeira pergunta?')
        q = QuestionFactory(text='Segunda pergunta?')
        url = f'{PERGUNTAS}{q.pk}/'
        assert api.patch(url, {'text': 'primeira  pergunta?'}, format='json').status_code == 400
        assert api.patch(url, {'text': 'SEGUNDA pergunta?'}, format='json').status_code == 200
        assert api.patch(url, {'is_active': False}, format='json').status_code == 200

    def test_pode_recadastrar_depois_de_excluir(self, api):
        QuestionFactory(text='Pergunta excluída?').soft_delete()
        assert api.post(PERGUNTAS, _pergunta('Pergunta excluída?'), format='json').status_code == 201

    def test_dois_cadastros_ao_mesmo_tempo(self, api, monkeypatch):
        """A conferência passa nos dois; quem barra o segundo é o banco, com 400."""
        monkeypatch.setattr('quizzes.serializers.questoes_com_enunciado', lambda *a: Question.objects.none())
        QuestionFactory(text='Corrida?')
        res = api.post(PERGUNTAS, _pergunta('corrida?'), format='json')
        assert res.status_code == 400 and 'text' in res.data

    def test_enunciado_longo_cabe_no_indice(self):
        texto = ' '.join(f'palavra{i}' for i in range(5000))
        QuestionFactory(text=texto)
        with pytest.raises(IntegrityError), transaction.atomic():
            Question.objects.create(text=texto.upper())

    def test_confirmacao_da_ia(self, api):
        QuestionFactory(text='Já existe?')
        q = {'text': 'Nova da IA?', 'options': [{'text': 'a', 'is_correct': True}, {'text': 'b'}]}
        res = api.post(f'{PERGUNTAS}ai/confirm/', {'questions': [
            {**q, 'number': 1}, {**q, 'number': 2}, {**q, 'number': 3, 'text': 'já  existe?'},
        ]}, format='json')
        assert (res.data['saved_count'], res.data['error_count']) == (1, 2)
        assert all('duplicada' in e['error'] for e in res.data['errors'])


def test_filtro_sem_banca(api):
    sem = QuestionFactory(banca=None)
    com = QuestionFactory(banca=BancaFactory())

    def ids(**params):
        return [r['id'] for r in api.get(PERGUNTAS, {'page': 1, **params}).data['results']]

    assert ids(banca='sem_banca') == [str(sem.pk)]
    assert ids(banca=str(com.banca_id)) == [str(com.pk)]
    assert len(ids()) == 2


class TestMigracao0051:
    @pytest.fixture(autouse=True)
    def sem_constraints(self):
        with connection.cursor() as c:
            c.execute('DROP INDEX IF EXISTS question_enunciado_unico')
            c.execute('DROP INDEX IF EXISTS banca_nome_unico')

    @staticmethod
    def _rodar():
        importlib.import_module('quizzes.migrations.0051_unir_bancas_e_questoes_repetidas').limpar(apps, None)

    def test_perguntas(self, api):
        from quizzes.models import QuizQuestion
        velha = QuestionFactory(text='Repetida?')
        usada = QuestionFactory(text='repetida? ')
        inativa = QuestionFactory(text='REPETIDA?', is_active=False)
        unica = QuestionFactory(text='Única?')
        excluida = QuestionFactory(text='Única?', deleted_at=timezone.now())
        QuizQuestion.objects.create(quiz=QuizFactory(), question=usada)
        QuizQuestion.objects.create(quiz=QuizFactory(), question=inativa)
        self._rodar()
        assert set(Question.objects.values_list('pk', flat=True)) == {usada.pk, unica.pk}
        assert QuizQuestion.objects.count() == 2          # os simulados não mudam
        assert Question.all_objects.count() == 5          # nada apagado fisicamente
        assert velha.options.filter(deleted_at__isnull=True).count() == 4
        assert AuditLog.objects.filter(action='question_deleted', user_name='Sistema').count() == 2
        assert Question.all_objects.get(pk=excluida.pk).deleted_at == excluida.deleted_at

    def test_bancas(self):
        a = BancaFactory(name='FUNDAÇÃO X', sigla='X')
        b = BancaFactory(name='FUNDACAO X', sigla='X')
        q = QuestionFactory(banca=a)
        for _ in range(3):
            QuestionFactory(banca=b)
        quiz = QuizFactory(banca=a)
        self._rodar()
        assert list(Banca.objects.all()) == [b]
        q.refresh_from_db(), quiz.refresh_from_db()
        assert (q.banca, quiz.banca) == (b, b)


def test_pergunta_excluida_do_banco_continua_respondivel_no_simulado(api):
    from quizzes.models import Participation, QuizQuestion
    quiz, q = QuizFactory(status='published'), QuestionFactory()
    QuizQuestion.objects.create(quiz=quiz, question=q)
    p = Participation.objects.create(quiz=quiz, user=api.usuario)
    q.soft_delete()
    res = api.post(
        f'/api/simulados/{quiz.pk}/participate/{p.pk}/answer/',
        {'question_id': str(q.pk), 'option_id': str(q.options.first().pk)}, format='json',
    )
    assert res.status_code == 200, res.data


class TestSemBancaRecebeBanca:
    @staticmethod
    def _rodar():
        importlib.import_module('quizzes.migrations.0053_questoes_sem_banca').preencher(apps, None)

    def test_banca_da_origem_ou_nexus(self):
        inep = BancaFactory(name='INSTITUTO ANÍSIO TEIXEIRA', sigla='INEP')
        fcc, fgv = BancaFactory(name='FCC', sigla='FCC'), BancaFactory(name='FGV', sigla='FGV')
        QuestionFactory(banca=fcc, concurso='TJ-MA', ano=2024)
        QuestionFactory(banca=fcc, concurso='MISTO', ano=2024)
        QuestionFactory(banca=fgv, concurso='MISTO', ano=2024)
        casos = [
            (QuestionFactory(concurso='ENEM 2025'), inep),
            (QuestionFactory(text='ENEM 2025 | Dia 1 | Questão 3 ...'), inep),
            (QuestionFactory(text='Sobre o ENEM, assinale a correta.'), None),
            (QuestionFactory(concurso='TJ-MA', ano=2024), fcc),
            (QuestionFactory(concurso='TJ-MA', ano=2019), None),
            (QuestionFactory(concurso='MISTO', ano=2024), None),
            (QuestionFactory(), None),
        ]
        excluida = QuestionFactory(deleted_at=timezone.now())
        self._rodar()
        nexus = Banca.objects.get(name='NEXUSAI')
        for q, banca in casos:
            q.refresh_from_db()
            assert q.banca == (banca or nexus), q.text
        assert not Question.objects.filter(banca__isnull=True).exists()
        excluida.refresh_from_db()
        assert excluida.banca is None
        assert 'NEXUSAI: 4' in AuditLog.objects.get(user_name='Sistema').details

    def test_usa_a_nexus_que_ja_existe(self):
        nexus = BancaFactory(name='NEXUSAI', sigla='NEXUS')
        q = QuestionFactory()
        self._rodar()
        q.refresh_from_db()
        assert q.banca == nexus

    def test_sem_banca_concurso_e_ano_recebe_nexus_2026(self):
        nexus = BancaFactory(name='NEXUSAI', sigla='NEXUS')
        inep = BancaFactory(name='INSTITUTO ANÍSIO TEIXEIRA', sigla='INEP')
        atualidades = DisciplineFactory(name='CONHECIMENTOS GERAIS E ATUALIDADES')
        casos = [
            (QuestionFactory(), (nexus, 'NEXUS', 2026)),
            (QuestionFactory(discipline=atualidades), (nexus, 'NEXUS', None)),
            (QuestionFactory(ano=2019), (nexus, '', 2019)),
            (QuestionFactory(concurso='TJ-MA'), (nexus, 'TJ-MA', None)),
            (QuestionFactory(text='ENEM 2025 | Questão 3 ...'), (inep, '', None)),
            (QuestionFactory(banca=nexus), (nexus, '', None)),
        ]
        self._rodar()
        for q, esperado in casos:
            q.refresh_from_db()
            assert (q.banca, q.concurso, q.ano) == esperado, q.text
        detalhes = AuditLog.objects.get(user_name='Sistema').details
        assert '1 com concurso NEXUS e ano 2026, 1 de Atualidades' in detalhes

    def test_0054_so_fora_de_producao(self, monkeypatch, settings):
        settings.DEBUG = False
        migracao = importlib.import_module('quizzes.migrations.0054_concurso_e_ano_nexus')
        q = QuestionFactory(banca=BancaFactory(name='NEXUSAI', sigla='NEXUS'))
        monkeypatch.delenv('ENVIRONMENT', raising=False)
        migracao.preencher(apps, None)
        q.refresh_from_db()
        assert (q.concurso, q.ano) == ('', None)
        monkeypatch.setenv('ENVIRONMENT', 'homologation')
        migracao.preencher(apps, None)
        q.refresh_from_db()
        assert (q.concurso, q.ano) == ('NEXUS', 2026)

    def test_0055_atualidades_com_2026(self):
        nexus, fcc = BancaFactory(name='NEXUSAI', sigla='NEXUS'), BancaFactory(name='FCC', sigla='FCC')
        atualidades = DisciplineFactory(name='ATUALIDADES')
        casos = [
            (QuestionFactory(banca=nexus, discipline=atualidades, concurso='NEXUS'), 2026),
            (QuestionFactory(banca=nexus, discipline=atualidades, concurso='NEXUS', ano=2020), 2020),
            (QuestionFactory(banca=nexus, discipline=atualidades), None),
            (QuestionFactory(banca=fcc, discipline=atualidades, concurso='NEXUS'), None),
            (QuestionFactory(banca=nexus, concurso='NEXUS'), None),
        ]
        importlib.import_module('quizzes.migrations.0055_atualidades_ano_nexus').preencher(apps, None)
        for q, ano in casos:
            q.refresh_from_db()
            assert q.ano == ano

    def test_ia_sem_banca_identificada(self):
        q = {'text': 'Questão sem banca?', 'banca': 'Não identificado',
             'options': [{'text': 'a', 'is_correct': True}, {'text': 'b'}]}
        pk = AiQuestionConfirmView()._save_question(q, AdminUserFactory())
        assert Question.objects.get(pk=pk).banca.name == 'NEXUSAI'
        gerada = AssemblerAgent._save_question(
            {**q, 'text': 'Outra?'}, DisciplineFactory(), QuizNatureFactory(), None, AdminUserFactory())
        assert gerada.banca.name == 'NEXUSAI'
        assert Banca.objects.count() == 1
