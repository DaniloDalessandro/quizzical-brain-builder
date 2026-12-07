"""
Migration 0036 – Adiciona ScoringRule e vincula Banca.

Etapas:
  1. Cria tabela quizzes_scoringrule
  2. Insere regras de sistema (Padrão, Erro Anula Acerto)
  3. Adiciona coluna scoring_rule_id em Banca (nullable)
  4. Atribui regra Padrão a todas as bancas existentes
  5. Torna a coluna NOT NULL
"""

import uuid
import django.db.models.deletion
from django.db import migrations, models


# ── Helpers de dados ──────────────────────────────────────────────────────────

PADRAO_ID           = 'a0000000-0000-0000-0000-000000000001'
ERRO_ANULA_ID       = 'a0000000-0000-0000-0000-000000000002'

SYSTEM_RULES = [
    dict(
        id             = PADRAO_ID,
        name           = 'Padrão',
        correct_points = 1.0,
        wrong_points   = 0.0,
        blank_points   = 0.0,
        is_system      = True,
    ),
    dict(
        id             = ERRO_ANULA_ID,
        name           = 'Erro Anula Acerto',
        correct_points = 1.0,
        wrong_points   = -1.0,
        blank_points   = 0.0,
        is_system      = True,
    ),
]


def seed_rules(apps, schema_editor):
    ScoringRule = apps.get_model('quizzes', 'ScoringRule')
    for data in SYSTEM_RULES:
        ScoringRule.objects.get_or_create(id=data['id'], defaults=data)


def assign_default_rule(apps, schema_editor):
    Banca       = apps.get_model('quizzes', 'Banca')
    ScoringRule = apps.get_model('quizzes', 'ScoringRule')
    padrao = ScoringRule.objects.get(id=PADRAO_ID)
    Banca.objects.filter(scoring_rule__isnull=True).update(scoring_rule=padrao)


# ── Migration ─────────────────────────────────────────────────────────────────

class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0035_quiz_scoring_mode'),
    ]

    operations = [

        # 1. Cria tabela ScoringRule
        migrations.CreateModel(
            name='ScoringRule',
            fields=[
                ('id',             models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name',           models.CharField(max_length=100, unique=True)),
                ('correct_points', models.FloatField(default=1.0)),
                ('wrong_points',   models.FloatField(default=0.0)),
                ('blank_points',   models.FloatField(default=0.0)),
                ('is_system',      models.BooleanField(default=False)),
                ('created_at',     models.DateTimeField(auto_now_add=True)),
                ('updated_at',     models.DateTimeField(auto_now=True)),
            ],
            options={'ordering': ['name']},
        ),

        # 2. Insere regras iniciais
        migrations.RunPython(seed_rules, migrations.RunPython.noop),

        # 3. Adiciona FK nullable em Banca
        migrations.AddField(
            model_name='banca',
            name='scoring_rule',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='bancas',
                to='quizzes.scoringrule',
            ),
        ),

        # 4. Atribui Padrão a todas as bancas existentes
        migrations.RunPython(assign_default_rule, migrations.RunPython.noop),

        # 5. Torna NOT NULL
        migrations.AlterField(
            model_name='banca',
            name='scoring_rule',
            field=models.ForeignKey(
                null=False, blank=False,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='bancas',
                to='quizzes.scoringrule',
            ),
        ),
    ]
