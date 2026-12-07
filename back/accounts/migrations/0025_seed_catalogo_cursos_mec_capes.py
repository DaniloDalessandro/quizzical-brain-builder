"""
Data migration: importa catálogo de cursos MEC/CAPES (3444 cursos).
Idempotente — usa get_or_create, pode ser re-executada sem duplicatas.
"""
import csv
from pathlib import Path

from django.db import migrations


def importar_cursos(apps, schema_editor):
    Curso = apps.get_model('accounts', 'Curso')
    import unicodedata
    import re

    def normalize(nome):
        nome = nome.strip().lower()
        nome = unicodedata.normalize('NFKD', nome)
        nome = ''.join(c for c in nome if not unicodedata.combining(c))
        nome = re.sub(r'\s+', ' ', nome)
        return nome

    csv_path = Path(__file__).resolve().parent.parent / 'fixtures' / 'catalogo_cursos_mec_capes.csv'
    if not csv_path.exists():
        print(f'  [AVISO] Arquivo nao encontrado: {csv_path}')
        return

    criados = 0
    ignorados = 0
    with open(csv_path, encoding='utf-8') as f:
        reader = csv.DictReader(f)
        for row in reader:
            nome = row.get('nome', '').strip()
            nivel = row.get('nivel_formacao', '').strip().upper()
            grau = row.get('grau_academico', '').strip().upper()

            if not nome or not nivel:
                continue
            if nivel != 'SUPERIOR':
                grau = ''

            nome_norm = normalize(nome)
            if not nome_norm:
                continue

            _, created = Curso.objects.get_or_create(
                nome_normalizado=nome_norm,
                nivel_formacao=nivel,
                grau_academico=grau,
                defaults={'nome': nome, 'ativo': True},
            )
            if created:
                criados += 1
            else:
                ignorados += 1

    print(f'  Cursos: {criados} criados, {ignorados} ja existentes.')


def reverter(apps, schema_editor):
    pass  # Nao remove — dados podem ter sido modificados por usuarios


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0024_grau_academico_curso'),
    ]

    operations = [
        migrations.RunPython(importar_cursos, reverter),
    ]
