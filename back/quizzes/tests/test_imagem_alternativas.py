"""Imagem opcional no enunciado e em cada alternativa (07/12/2026)."""

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from quizzes.models import Option, Participation, Question, UserAnswer

from .factories import BancaFactory, DisciplineFactory, QuestionFactory, QuizNatureFactory
from .test_cadastro_disciplina_imagem import GIF
from .test_views_questions import admin_client  # noqa: F401  (fixture)

URL = '/api/simulados/questions/'


def _gif(nome='a.gif'):
    return SimpleUploadedFile(nome, GIF, content_type='image/gif')


def _dados(opcoes):
    return {
        'text': 'Qual figura é um triângulo?',
        'type': 'multiple_choice',
        'nature': str(QuizNatureFactory().pk),
        'discipline': str(DisciplineFactory().pk),
        'banca': str(BancaFactory().pk),
        'is_active': True,
        'options': opcoes,
    }


@pytest.fixture
def media(tmp_path, settings):
    settings.MEDIA_ROOT = str(tmp_path)


@pytest.mark.django_db
class TestImagemNasAlternativas:
    def _criar_so_figuras(self, c):
        res = c.post(URL, _dados([
            {'text': '', 'is_correct': True, 'order_index': 0, 'tem_imagem': True},
            {'text': '', 'is_correct': False, 'order_index': 1, 'tem_imagem': True},
        ]), format='json')
        assert res.status_code == 201, res.content
        return res.data

    def test_cria_alternativas_so_com_figura(self, admin_client, media):  # noqa: F811
        c, _ = admin_client
        q = self._criar_so_figuras(c)
        ids = [o['id'] for o in q['options']]
        res = c.patch(f"{URL}{q['id']}/", {
            f'option_image_{ids[0]}': _gif('a.gif'),
            f'option_image_{ids[1]}': _gif('b.gif'),
        }, format='multipart')
        assert res.status_code == 200, res.content
        imagens = [o['image'] for o in res.data['options']]
        assert all(i and '/media/questions/options/' in i for i in imagens)

    def test_alternativa_sem_texto_e_sem_figura_e_recusada(self, admin_client):  # noqa: F811
        c, _ = admin_client
        res = c.post(URL, _dados([
            {'text': '', 'is_correct': True, 'order_index': 0},
            {'text': 'B', 'is_correct': False, 'order_index': 1},
        ]), format='json')
        assert res.status_code == 400
        assert 'texto ou de uma imagem' in str(res.data['options'])

    def test_arquivo_que_nao_e_imagem_da_400(self, admin_client, media):  # noqa: F811
        c, _ = admin_client
        q = self._criar_so_figuras(c)
        oid = q['options'][0]['id']
        falso = SimpleUploadedFile('x.gif', b'nao sou imagem', content_type='image/gif')
        res = c.patch(f"{URL}{q['id']}/", {f'option_image_{oid}': falso}, format='multipart')
        assert res.status_code == 400
        assert not Option.objects.get(pk=oid).image

    def test_editar_mantem_figura_ids_e_respostas(self, admin_client, media):  # noqa: F811
        c, user = admin_client
        q = self._criar_so_figuras(c)
        ids = [o['id'] for o in q['options']]
        c.patch(f"{URL}{q['id']}/", {f'option_image_{ids[0]}': _gif()}, format='multipart')

        from .factories import QuizFactory
        part = Participation.objects.create(user=user, quiz=QuizFactory())
        UserAnswer.objects.create(
            participation=part, question_id=q['id'], selected_option_id=ids[0], is_correct=True,
        )

        res = c.patch(f"{URL}{q['id']}/", {'options': [
            {'id': ids[0], 'text': 'Triângulo', 'is_correct': True, 'order_index': 0},
            {'id': ids[1], 'text': 'Quadrado', 'is_correct': False, 'order_index': 1, 'tem_imagem': True},
            {'text': 'Círculo', 'is_correct': False, 'order_index': 2},
        ]}, format='json')
        assert res.status_code == 200, res.content
        assert [o['id'] for o in res.data['options']][:2] == ids
        assert res.data['options'][0]['image']
        assert UserAnswer.objects.filter(selected_option_id=ids[0]).exists()

    def test_remover_alternativa_preserva_resposta(self, admin_client):  # noqa: F811
        c, user = admin_client
        q = QuestionFactory()
        a = Option.objects.create(question=q, text='A', is_correct=True, order_index=0)
        b = Option.objects.create(question=q, text='B', order_index=1)
        x = Option.objects.create(question=q, text='X', order_index=2)
        from .factories import QuizFactory
        part = Participation.objects.create(user=user, quiz=QuizFactory())
        UserAnswer.objects.create(participation=part, question=q, selected_option=x, is_correct=False)

        res = c.patch(f'{URL}{q.pk}/', {'options': [
            {'id': str(a.pk), 'text': 'A', 'is_correct': True},
            {'id': str(b.pk), 'text': 'B', 'is_correct': False},
        ]}, format='json')
        assert res.status_code == 200, res.content
        assert len(res.data['options']) == 2
        assert UserAnswer.objects.filter(selected_option=x).exists()

    def test_remover_imagem_da_alternativa_e_do_enunciado(self, admin_client, media):  # noqa: F811
        c, _ = admin_client
        q = self._criar_so_figuras(c)
        ids = [o['id'] for o in q['options']]
        c.patch(f"{URL}{q['id']}/", {
            'image': _gif('e.gif'), f'option_image_{ids[0]}': _gif(),
        }, format='multipart')
        res = c.patch(f"{URL}{q['id']}/", {'remover_imagem': True, 'options': [
            {'id': ids[0], 'text': 'Agora texto', 'is_correct': True, 'remover_imagem': True},
            {'id': ids[1], 'text': 'B', 'is_correct': False},
        ]}, format='json')
        assert res.status_code == 200, res.content
        assert res.data['image'] is None
        assert res.data['options'][0]['image'] is None
        assert Question.objects.get(pk=q['id']).image.name in ('', None)
