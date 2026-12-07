"""
Migration 0037 – Torna Banca.sigla obrigatória (NOT NULL, não vazio).

1. Preenche siglas nulas com valor derivado do nome (abreviação das iniciais).
2. Altera o campo para NOT NULL.
"""
from django.db import migrations, models


def fill_null_siglas(apps, schema_editor):
    Banca = apps.get_model('quizzes', 'Banca')
    for banca in Banca.objects.filter(sigla__isnull=True):
        # Gera sigla das iniciais (máx 10 chars)
        words = banca.name.replace('-', ' ').replace('(', '').replace(')', '').split()
        initials = ''.join(w[0].upper() for w in words if w)[:10]
        banca.sigla = initials or 'N/D'
        banca.save(update_fields=['sigla'])


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0036_scoringrule_banca_fk'),
    ]

    operations = [
        migrations.RunPython(fill_null_siglas, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='banca',
            name='sigla',
            field=models.CharField(max_length=20),
        ),
    ]
