"""
Erros no cadastro (07/12/2026):
1. Criar disciplina dava HTTP 500: o slug (único) não era gerado e a segunda
   disciplina batia no slug vazio da primeira.
2. Questão com imagem dava HTTP 500 e ficava gravada pela metade (ENEM 2025,
   Q136/Q140): pergunta e alternativas salvas, imagem não.
"""

from unittest import mock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from quizzes.models import Discipline, Question

from .factories import BancaFactory, DisciplineFactory, QuestionFactory, QuizNatureFactory
from .test_views_catalog import _grant_perm as _grant_catalog
from .test_views_questions import admin_client  # noqa: F401  (fixture)

GIF = (b'GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00'
       b',\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;')


@pytest.mark.django_db
class TestDisciplinaSlug:
    url = '/api/simulados/catalog/disciplines/'

    def test_duas_disciplinas_seguidas(self, admin_client):  # noqa: F811
        c, user = admin_client
        _grant_catalog(user, 'manage_catalog')
        r1 = c.post(self.url, {'name': 'Matemática Financeira', 'is_active': True}, format='json')
        r2 = c.post(self.url, {'name': 'Direito Tributário', 'is_active': True}, format='json')
        assert r1.status_code == 201 and r2.status_code == 201
        assert Discipline.objects.get(name='MATEMÁTICA FINANCEIRA').slug == 'matematica-financeira'
        assert Discipline.objects.get(name='DIREITO TRIBUTÁRIO').slug == 'direito-tributario'

    def test_slug_repetido_ganha_sufixo(self):
        Discipline.objects.create(name='Português', slug='portugues')
        d = Discipline.objects.create(name='Portugues')
        assert d.slug == 'portugues-2'

    def test_disciplina_antiga_com_slug_vazio_nao_bloqueia(self):
        Discipline.objects.bulk_create([Discipline(name='Teste vazio', slug='')])
        d = Discipline.objects.create(name='Nova disciplina')
        assert d.slug == 'nova-disciplina'


@pytest.mark.django_db
class TestQuestaoComImagem:
    url = '/api/simulados/questions/'

    def _dados(self):
        return {
            'text': 'Questão 136 do ENEM 2025?',
            'type': 'multiple_choice',
            'nature': str(QuizNatureFactory().pk),
            'discipline': str(DisciplineFactory().pk),
            'banca': str(BancaFactory().pk),
            'is_active': True,
            'options': [
                {'text': 'A', 'is_correct': True, 'order_index': 0},
                {'text': 'B', 'is_correct': False, 'order_index': 1},
            ],
        }

    def test_falha_na_imagem_nao_cria_questao_pela_metade(self, admin_client):  # noqa: F811
        c, _ = admin_client
        with mock.patch('quizzes.views._salvar_imagem', side_effect=PermissionError('media')):
            res = c.post(self.url, self._dados(), format='json')
        assert res.status_code == 503
        assert 'não foi criada' in res.data['detail']
        assert not Question.objects.filter(text='Questão 136 do ENEM 2025?').exists()

    def test_patch_imagem_com_disco_sem_permissao(self, admin_client, tmp_path, settings):  # noqa: F811
        c, _ = admin_client
        settings.MEDIA_ROOT = str(tmp_path)
        q = QuestionFactory(text='Original')
        img = SimpleUploadedFile('q.gif', GIF, content_type='image/gif')
        with mock.patch('django.core.files.storage.FileSystemStorage._save',
                        side_effect=PermissionError('sem escrita')):
            res = c.patch(f'{self.url}{q.pk}/', {'image': img, 'text': 'Alterada'}, format='multipart')
        assert res.status_code == 503
        q.refresh_from_db()
        assert q.text == 'Original'
        assert not q.image

    def test_patch_imagem_ok(self, admin_client, tmp_path, settings):  # noqa: F811
        c, _ = admin_client
        settings.MEDIA_ROOT = str(tmp_path)
        q = QuestionFactory()
        img = SimpleUploadedFile('q.gif', GIF, content_type='image/gif')
        res = c.patch(f'{self.url}{q.pk}/', {'image': img}, format='multipart')
        assert res.status_code == 200
        q.refresh_from_db()
        assert q.image
