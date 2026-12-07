"""Converte nomes e títulos já cadastrados para CAIXA ALTA (decisão do Danilo, 07/12/2026).

Mesmos campos de core/caixa_alta.py. Em campo único (ex.: Discipline.name),
se a versão em caixa alta já existir em outro registro, o registro fica como
está para não quebrar a unicidade (aparece no log da migração).
"""
from django.db import migrations

CAMPOS = {
    ('quizzes', 'Discipline'):     ('name',),
    ('quizzes', 'QuizNature'):     ('name',),
    ('quizzes', 'Banca'):          ('name', 'sigla'),
    ('quizzes', 'Tag'):            ('name',),
    ('quizzes', 'Quiz'):           ('title', 'cargo', 'orgao'),
    ('quizzes', 'GlobalNotice'):   ('title',),
    ('accounts', 'Curso'):         ('nome',),
    ('accounts', 'Certification'): ('name',),
    ('study_plans', 'StudyPlan'):  ('title', 'cargo', 'orgao'),
}


def converter(apps, schema_editor):
    for (app, nome_model), campos in CAMPOS.items():
        Model = apps.get_model(app, nome_model)
        manager = getattr(Model, 'all_objects', None) or Model._base_manager
        unicos = {c for c in campos if Model._meta.get_field(c).unique}
        for obj in manager.all().only('pk', *campos).iterator():
            novos = {}
            for campo in campos:
                valor = getattr(obj, campo)
                if isinstance(valor, str) and valor.strip().upper() != valor:
                    novo = valor.strip().upper()
                    if campo in unicos and manager.filter(**{campo: novo}).exclude(pk=obj.pk).exists():
                        print(f'  caixa alta: {nome_model}.{campo} "{valor}" mantido (já existe "{novo}")')
                        continue
                    novos[campo] = novo
            if novos:
                manager.filter(pk=obj.pk).update(**novos)


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0045_opcao_imagem'),
        ('accounts', '0036_auditlog_voucher_redeemed'),
        ('study_plans', '0002_studyplan_source_quiz_id'),
    ]

    operations = [
        migrations.RunPython(converter, migrations.RunPython.noop),
    ]
