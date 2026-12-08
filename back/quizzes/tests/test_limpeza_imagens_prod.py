"""Migração 0047: em produção apaga (soft delete) questões com imagem e simulados."""
import importlib

import pytest
from django.apps import apps as django_apps
from django.core.files.uploadedfile import SimpleUploadedFile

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
    assert Question.all_objects.filter(id__in=[com_imagem.id, alt_imagem.id]).count() == 2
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
