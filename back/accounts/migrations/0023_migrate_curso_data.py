"""
Data migration: converte course_name (texto livre) em Curso (catálogo).
Itera AcademicFormation com course_name preenchido, encontra/cria o Curso
correspondente e associa via FK.
"""
import unicodedata
import re
from django.db import migrations

LEVEL_TO_NIVEL = {
    'medio_tecnico':    'TECNICO',
    'profissionalizante': 'TECNICO',
    'tecnologo':        'SUPERIOR',
    'graduacao_bach':   'SUPERIOR',
    'graduacao_lic':    'SUPERIOR',
    'segunda_graduacao': 'SUPERIOR',
    'mba':              'MBA',
    'especializacao':   'ESPECIALIZACAO',
    'residencia':       'ESPECIALIZACAO',
    'mestrado':         'MESTRADO',
    'doutorado':        'DOUTORADO',
    'pos_doutorado':    'POS_DOUTORADO',
}


def normalize_nome(nome):
    nome = nome.strip().lower()
    nome = unicodedata.normalize('NFKD', nome)
    nome = ''.join(c for c in nome if not unicodedata.combining(c))
    nome = re.sub(r'\s+', ' ', nome)
    return nome


def migrate_forward(apps, schema_editor):
    AcademicFormation = apps.get_model('accounts', 'AcademicFormation')
    Curso = apps.get_model('accounts', 'Curso')

    for af in AcademicFormation.objects.filter(
        course_name__isnull=False,
        curso__isnull=True,
    ).exclude(course_name=''):
        nivel = LEVEL_TO_NIVEL.get(af.level)
        if not nivel:
            continue

        nome_norm = normalize_nome(af.course_name)
        if not nome_norm:
            continue

        curso, _ = Curso.objects.get_or_create(
            nome_normalizado=nome_norm,
            nivel_formacao=nivel,
            defaults={
                'nome': af.course_name.strip(),
                'ativo': True,
            },
        )
        af.curso = curso
        af.save(update_fields=['curso'])


def migrate_backward(apps, schema_editor):
    # Desfaz apenas a FK (não apaga os Curso criados)
    AcademicFormation = apps.get_model('accounts', 'AcademicFormation')
    AcademicFormation.objects.filter(curso__isnull=False).update(curso=None)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0022_academicformation_curso_fk'),
    ]

    operations = [
        migrations.RunPython(migrate_forward, migrate_backward),
    ]
