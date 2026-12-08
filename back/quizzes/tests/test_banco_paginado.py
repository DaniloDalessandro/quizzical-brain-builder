"""Banco de perguntas paginado no servidor (?page=)."""
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from .factories import QuestionFactory
from .test_views_questions import admin_client  # noqa: F401  (fixture)

URL = '/api/simulados/questions/'


@pytest.mark.django_db
class TestBancoPaginado:
    def test_sem_page_continua_lista_inteira(self, admin_client):  # noqa: F811
        c, _ = admin_client
        QuestionFactory.create_batch(3)
        res = c.get(URL)
        assert res.status_code == 200
        assert isinstance(res.json(), list)
        assert len(res.json()) == 3

    def test_pagina_traz_so_a_pagina_e_o_total(self, admin_client):  # noqa: F811
        c, _ = admin_client
        QuestionFactory.create_batch(20)
        res = c.get(URL, {'page': 2, 'page_size': 15})
        body = res.json()
        assert res.status_code == 200
        assert body['count'] == 20
        assert body['page'] == 2
        assert len(body['results']) == 5

    def test_paginas_nao_repetem_registros(self, admin_client):  # noqa: F811
        c, _ = admin_client
        QuestionFactory.create_batch(7)
        ids = []
        for p in (1, 2, 3):
            ids += [q['id'] for q in c.get(URL, {'page': p, 'page_size': 3}).json()['results']]
        assert len(ids) == len(set(ids)) == 7

    def test_filtros_no_servidor(self, admin_client, settings, tmp_path):  # noqa: F811
        settings.MEDIA_ROOT = str(tmp_path)
        c, _ = admin_client
        QuestionFactory(text='Questão sobre frações', is_active=True)
        QuestionFactory(text='Outra questão', is_active=False)
        com_img = QuestionFactory(text='Questão com figura')
        com_img.image = SimpleUploadedFile('a.png', b'\x89PNG\r\n\x1a\n' + b'0' * 16, content_type='image/png')
        com_img.save()

        assert c.get(URL, {'page': 1, 'search': 'frações'}).json()['count'] == 1
        assert c.get(URL, {'page': 1, 'is_active': 'false'}).json()['count'] == 1
        assert c.get(URL, {'page': 1, 'has_image': 'sim'}).json()['count'] == 1
        assert c.get(URL, {'page': 1, 'has_image': 'nao'}).json()['count'] == 2

    def test_page_invalida(self, admin_client):  # noqa: F811
        c, _ = admin_client
        assert c.get(URL, {'page': 'abc'}).status_code == 400


@pytest.mark.django_db
def test_busca_ignora_acentos_e_maiusculas(admin_client):  # noqa: F811
    c, _ = admin_client
    QuestionFactory(text='Questão sobre FRAÇÕES e números')
    QuestionFactory(text='Outra coisa')
    assert c.get(URL, {'page': 1, 'search': 'questao sobre fracoes'}).json()['count'] == 1
