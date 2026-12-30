"""Concurso NEXUS e ano 2026 onde a 0053 rodou antes de preencher esses campos.

Só HML e dev: em produção a própria 0053 já preenche, sabendo quais não tinham
banca. Aqui essa informação se perdeu, então valem todas as da banca Nexus sem
concurso e sem ano.
"""
import os
from importlib import import_module

from django.conf import settings
from django.db import migrations


def _ambiente_de_teste():
    return settings.DEBUG or os.environ.get('ENVIRONMENT', 'production').lower() == 'homologation'


def preencher(apps, schema_editor):
    if not _ambiente_de_teste():
        return
    Question = apps.get_model('quizzes', 'Question')
    alteradas, atualidades = import_module('quizzes.migrations.0053_questoes_sem_banca').preencher_concurso_e_ano(
        Question._base_manager.filter(deleted_at__isnull=True, banca__name__istartswith='nexus'))
    if alteradas:
        apps.get_model('accounts', 'AuditLog').objects.create(
            user_name='Sistema', action='question_updated', module='perguntas',
            details=f'Perguntas da Nexus sem concurso e sem ano: {alteradas - atualidades} com concurso NEXUS e '
                    f'ano 2026, {atualidades} de Atualidades só com o concurso',
        )
        print(f'\n  [0054] {alteradas} perguntas com concurso NEXUS ({atualidades} de Atualidades, sem ano)')


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0053_questoes_sem_banca'),
        ('accounts', '0038_acentos_nos_textos'),
    ]

    operations = [
        migrations.RunPython(preencher, migrations.RunPython.noop),
    ]
