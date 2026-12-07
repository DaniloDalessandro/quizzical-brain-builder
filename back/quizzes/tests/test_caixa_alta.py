"""Nomes e títulos dos cadastros em CAIXA ALTA (07/12/2026)."""
import importlib

import pytest
from django.apps import apps as django_apps

from accounts.models import Curso
from quizzes.models import Banca, Discipline, Question, Tag

from .factories import QuestionFactory, QuizFactory
from .test_views_catalog import _grant_perm as _grant_catalog
from .test_views_questions import admin_client  # noqa: F401  (fixture)


@pytest.mark.django_db
class TestCaixaAlta:
    def test_save_converte_nomes_e_titulos(self):
        d = Discipline.objects.create(name='  Língua Portuguesa ')
        b = Banca.objects.create(name='Fundação Getulio Vargas', sigla='fgv')
        q = QuizFactory(title='Simulado de teste', cargo='Analista judiciário', orgao='Trt 1ª região')
        assert d.name == 'LÍNGUA PORTUGUESA'
        assert (b.name, b.sigla) == ('FUNDAÇÃO GETULIO VARGAS', 'FGV')
        q.refresh_from_db()
        assert (q.title, q.cargo, q.orgao) == ('SIMULADO DE TESTE', 'ANALISTA JUDICIÁRIO', 'TRT 1ª REGIÃO')

    def test_texto_da_questao_nao_muda(self):
        q = QuestionFactory(text='Qual é a capital do Brasil?')
        assert Question.objects.get(pk=q.pk).text == 'Qual é a capital do Brasil?'

    def test_api_de_catalogo(self, admin_client):  # noqa: F811
        c, user = admin_client
        _grant_catalog(user, 'manage_catalog')
        res = c.post('/api/simulados/catalog/disciplines/', {'name': 'direito tributário', 'is_active': True}, format='json')
        assert res.status_code == 201
        assert res.data['name'] == 'DIREITO TRIBUTÁRIO'

    def test_migracao_converte_antigos_sem_quebrar_unicos(self):
        Tag.objects.bulk_create([Tag(name='concurso', slug='concurso-a'), Tag(name='CONCURSO', slug='concurso-b'), Tag(name='fiscal', slug='fiscal')])
        Curso.objects.bulk_create([Curso(nome='Curso teste caixa alta', nome_normalizado='curso teste caixa alta', nivel_formacao='SUPERIOR')])
        mig = importlib.import_module('quizzes.migrations.0046_textos_caixa_alta')
        mig.converter(django_apps, None)
        nomes = sorted(Tag.objects.filter(slug__in=['concurso-a', 'concurso-b', 'fiscal']).values_list('name', flat=True))
        assert nomes == ['CONCURSO', 'FISCAL', 'concurso']  # o repetido fica como estava
        assert Curso.objects.get(nome_normalizado='curso teste caixa alta').nome == 'CURSO TESTE CAIXA ALTA'
