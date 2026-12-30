"""Atualidades que não tinham banca, concurso nem ano também ficam com 2026 (Danilo, 30/12/2026).

A 0053/0054 deixou nelas só o concurso NEXUS, com o ano vazio, até ele confirmar.
"""
from django.db import migrations


def preencher(apps, schema_editor):
    total = apps.get_model('quizzes', 'Question')._base_manager.filter(
        deleted_at__isnull=True, banca__name__istartswith='nexus', concurso='NEXUS', ano__isnull=True,
        discipline__name__icontains='atualidade',
    ).update(ano=2026)
    if total:
        apps.get_model('accounts', 'AuditLog').objects.create(
            user_name='Sistema', action='question_updated', module='perguntas',
            details=f'Perguntas de Atualidades da Nexus sem ano: {total} com ano 2026',
        )
    print(f'\n  [0055] {total} perguntas de Atualidades com ano 2026')


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0054_concurso_e_ano_nexus'),
        ('accounts', '0038_acentos_nos_textos'),
    ]

    operations = [
        migrations.RunPython(preencher, migrations.RunPython.noop),
    ]
