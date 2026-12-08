"""Limpeza pedida pelo Danilo (07/12/2026), só em PRODUÇÃO.

Questões importadas do ENEM vieram com a página inteira (enunciado e
alternativas) como imagem. Decisão: apagar todas as questões com imagem
(no enunciado ou em alguma alternativa). APAGAR_SIMULADOS liga também a
exclusão de todos os simulados.

- Exclusão lógica (deleted_at), igual ao DELETE da API: os registros e os
  arquivos de imagem continuam no banco/volume e podem ser restaurados
  filtrando por deleted_at = horário impresso no log do migrate.
- Não roda em DEBUG (dev local) nem em homologação (ENVIRONMENT=homologation).
"""
import os

from django.conf import settings
from django.db import migrations
from django.db.models import Q
from django.utils import timezone

APAGAR_SIMULADOS = False


def _ambiente_producao() -> bool:
    if settings.DEBUG:
        return False
    return os.environ.get('ENVIRONMENT', 'production').lower() not in {
        'homologation', 'hml', 'staging', 'development', 'dev', 'test',
    }


def limpar(apps, schema_editor):
    if not _ambiente_producao():
        return

    Question = apps.get_model('quizzes', 'Question')
    Option = apps.get_model('quizzes', 'Option')
    Quiz = apps.get_model('quizzes', 'Quiz')

    agora = timezone.now()

    ativas = Question.objects.filter(deleted_at__isnull=True)
    ids_opcao = (
        Option.objects.filter(deleted_at__isnull=True)
        .exclude(Q(image='') | Q(image__isnull=True))
        .values_list('question_id', flat=True)
    )
    com_imagem = ativas.filter(
        ~(Q(image='') | Q(image__isnull=True)) | Q(id__in=list(ids_opcao)),
    )
    ids_questoes = sorted(com_imagem.values_list('id', flat=True))

    ids_simulados = []
    if APAGAR_SIMULADOS:
        simulados = Quiz.objects.filter(deleted_at__isnull=True)
        ids_simulados = sorted(simulados.values_list('id', flat=True))

    total_ativas = ativas.count()
    Question.objects.filter(id__in=ids_questoes).update(deleted_at=agora)
    Quiz.objects.filter(id__in=ids_simulados).update(deleted_at=agora)

    print(
        f'\n[limpeza-imagens] deleted_at={agora.isoformat()} '
        f'questoes_ativas_antes={total_ativas} '
        f'questoes_com_imagem_apagadas={len(ids_questoes)} '
        f'simulados_apagados={len(ids_simulados)}\n'
        f'[limpeza-imagens] ids_questoes={ids_questoes}\n'
        f'[limpeza-imagens] ids_simulados={ids_simulados}',
    )


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0046_textos_caixa_alta'),
    ]

    operations = [
        migrations.RunPython(limpar, migrations.RunPython.noop),
    ]
