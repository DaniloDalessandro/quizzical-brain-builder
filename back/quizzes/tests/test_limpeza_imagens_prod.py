"""Migração 0047: em produção apaga fisicamente as questões com imagem e (soft) os simulados."""
import importlib

import pytest
from django.apps import apps as django_apps
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection

from quizzes.models import Option, Question, Quiz

from .factories import QuestionFactory, QuizFactory

mig = importlib.import_module('quizzes.migrations.0047_limpar_questoes_imagem_prod')


def _png(nome='a.png'):
    return SimpleUploadedFile(nome, b'\x89PNG\r\n\x1a\n' + b'0' * 32, content_type='image/png')


@pytest.fixture
def dados(db, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    texto = QuestionFactory()
    com_imagem = QuestionFactory()
    com_imagem.image = _png()
    com_imagem.save()
    alt_imagem = QuestionFactory()
    op = Option.objects.create(question=alt_imagem, text='', image=_png('b.png'), is_correct=True)
    QuizFactory()
    return texto, com_imagem, alt_imagem, op


@pytest.mark.django_db
def test_producao_apaga_questoes_com_imagem(dados, settings, monkeypatch):
    texto, com_imagem, alt_imagem, _ = dados
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)

    mig.limpar(django_apps, None)

    assert set(Question.objects.values_list('id', flat=True)) >= {texto.id}
    assert not Question.objects.filter(id__in=[com_imagem.id, alt_imagem.id]).exists()
    assert not Question.all_objects.filter(id__in=[com_imagem.id, alt_imagem.id]).exists()  # física
    assert not Option.all_objects.filter(question_id=alt_imagem.id).exists()
    assert not Quiz.objects.exists()  # APAGAR_SIMULADOS=True (decisão do Danilo)


@pytest.mark.django_db
def test_chave_desligada_mantem_simulados(dados, settings, monkeypatch):
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    monkeypatch.setattr(mig, 'APAGAR_SIMULADOS', False)
    mig.limpar(django_apps, None)
    assert Quiz.objects.count() == 1


@pytest.mark.django_db
def test_chave_apagar_simulados(dados, settings, monkeypatch):
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    monkeypatch.setattr(mig, 'APAGAR_SIMULADOS', True)
    mig.limpar(django_apps, None)
    assert not Quiz.objects.exists()


@pytest.mark.django_db
def test_hml_e_dev_nao_mexem(dados, settings, monkeypatch):
    settings.DEBUG = False
    monkeypatch.setenv('ENVIRONMENT', 'homologation')
    mig.limpar(django_apps, None)
    settings.DEBUG = True
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    mig.limpar(django_apps, None)

    assert Question.objects.count() >= 3
    assert Quiz.objects.count() >= 1


@pytest.mark.django_db
def test_recadastra_em_texto_quando_enunciado_e_alternativas_estao_escritos(db, settings, monkeypatch, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    enunciado = 'ENEM 2026 | Aplicação regular | Dia 1 | Questão 024 ' + 'O mundo estava mudando. ' * 5
    q = QuestionFactory(text=enunciado)
    q.image = _png()
    q.save()
    Option.objects.filter(question=q).delete()
    for i, letra in enumerate('ABCDE'):
        Option.objects.create(question=q, text=f'alternativa {letra}', is_correct=(i == 2), order_index=i)

    # Quando a 0047 roda, o enunciado único (0052) ainda não existe.
    with connection.cursor() as c:
        c.execute('DROP INDEX question_enunciado_unico')
    mig.limpar(django_apps, None)

    assert not Question.objects.filter(id=q.id).exists()
    nova = Question.objects.get(text=enunciado)
    assert not nova.image
    assert nova.discipline_id == q.discipline_id
    textos = list(nova.options.order_by('order_index').values_list('text', 'is_correct'))
    assert textos == [(f'alternativa {letra}', i == 2) for i, letra in enumerate('ABCDE')]


@pytest.mark.django_db
def test_sem_texto_suficiente_so_apaga(db, settings, monkeypatch, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    q = QuestionFactory(text='Observe a figura.')
    q.image = _png()
    q.save()

    mig.limpar(django_apps, None)

    assert not Question.objects.filter(text='Observe a figura.').exists()


@pytest.mark.django_db
def test_apaga_tambem_ja_excluidas_e_arquivos(db, settings, monkeypatch, tmp_path):
    from django.core.files.storage import default_storage
    settings.MEDIA_ROOT = str(tmp_path)
    settings.DEBUG = False
    monkeypatch.delenv('ENVIRONMENT', raising=False)
    q = QuestionFactory(text='Observe a figura.')
    q.image = _png()
    q.save()
    nome = q.image.name
    assert default_storage.exists(nome)
    q.soft_delete()

    mig.limpar(django_apps, None)

    assert not Question.all_objects.filter(id=q.id).exists()
    assert not default_storage.exists(nome)
