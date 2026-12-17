"""Textos de cadastro sempre em CAIXA ALTA (regra do Danilo, 07/12/2026).

Vale para nomes e títulos dos CRUDs. Não entra: e-mail, senha, URL, cor,
código de voucher, slug, descrições e o texto das questões/alternativas.
Aplicado no pre_save, então vale para tela, API e IA.
"""
from django.apps import apps
from django.db.models.signals import pre_save

CAMPOS_CAIXA_ALTA = {
    'quizzes.Discipline':   ('name',),
    'quizzes.QuizNature':   ('name',),
    'quizzes.Banca':        ('name', 'sigla'),
    'quizzes.Tag':          ('name',),
    'quizzes.Question':     ('concurso',),
    'quizzes.Quiz':         ('title', 'cargo', 'orgao'),
    'quizzes.GlobalNotice': ('title',),
    'accounts.Curso':       ('nome',),
    'accounts.Certification': ('name',),
    'study_plans.StudyPlan': ('title', 'cargo', 'orgao'),
}


def caixa_alta(valor):
    return valor.strip().upper() if isinstance(valor, str) else valor


def _converter(sender, instance, **kwargs):
    for campo in CAMPOS_CAIXA_ALTA.get(sender._meta.label, ()):
        setattr(instance, campo, caixa_alta(getattr(instance, campo)))


def conectar():
    for label in CAMPOS_CAIXA_ALTA:
        pre_save.connect(_converter, sender=apps.get_model(label), dispatch_uid=f'caixa_alta:{label}')
