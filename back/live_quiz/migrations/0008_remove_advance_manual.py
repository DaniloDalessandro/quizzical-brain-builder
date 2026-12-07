"""
Migration 0008: Remove advance_mode='manual' — converte registros existentes para 'timed'.

Não altera a estrutura do banco (CharField continua igual);
apenas migra dados e atualiza as choices no código.
"""
from django.db import migrations


def convert_manual_to_timed(apps, schema_editor):
    LiveQuiz = apps.get_model("live_quiz", "LiveQuiz")
    updated = LiveQuiz.objects.filter(advance_mode="manual").update(advance_mode="timed")
    if updated:
        print(f"\n  Migração 0008: {updated} quiz(zes) convertido(s) de 'manual' para 'timed'.")


def reverse_convert(apps, schema_editor):
    # Não há rollback seguro — 'manual' foi removido intencionalmente
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("live_quiz", "0007_creator_participates_winner_count"),
    ]

    operations = [
        migrations.RunPython(convert_manual_to_timed, reverse_convert),
    ]
