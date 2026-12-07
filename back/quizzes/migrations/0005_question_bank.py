"""
Migration 0005 — Question Bank

Redesigns the Question model:
  - Removes quiz FK (questions are no longer quiz-specific)
  - Adds nature FK (QuizNature) — required
  - Adds discipline FK (Discipline) — optional
  - Adds created_by FK (auth user) — optional
  - Creates QuizQuestion through model for Quiz ↔ Question M2M

Existing question/option rows are cleared because they depend on the
old quiz FK which is being removed.
"""
import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0004_discipline_quiznature'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # ── 1. Clear orphaned data (quiz FK is going away) ─────────────────
        migrations.RunSQL('DELETE FROM quizzes_option;',   migrations.RunSQL.noop),
        migrations.RunSQL('DELETE FROM quizzes_question;', migrations.RunSQL.noop),

        # ── 2. Remove old quiz FK ──────────────────────────────────────────
        migrations.RemoveField(model_name='question', name='quiz'),

        # ── 3. Add nature FK (nullable — enforced at serializer level) ─────
        migrations.AddField(
            model_name='question',
            name='nature',
            field=models.ForeignKey(
                null=True, blank=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='questions',
                to='quizzes.quiznature',
            ),
        ),

        # ── 4. Add discipline FK (optional) ───────────────────────────────
        migrations.AddField(
            model_name='question',
            name='discipline',
            field=models.ForeignKey(
                null=True, blank=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='questions',
                to='quizzes.discipline',
            ),
        ),

        # ── 5. Add created_by FK (optional) ───────────────────────────────
        migrations.AddField(
            model_name='question',
            name='created_by',
            field=models.ForeignKey(
                null=True, blank=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='created_questions',
                to=settings.AUTH_USER_MODEL,
            ),
        ),

        # ── 6. Create QuizQuestion through model ──────────────────────────
        migrations.CreateModel(
            name='QuizQuestion',
            fields=[
                ('id',          models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('order_index', models.PositiveIntegerField(default=0)),
                ('quiz',        models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='quiz_questions', to='quizzes.quiz')),
                ('question',    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='quiz_questions', to='quizzes.question')),
            ],
            options={
                'ordering':        ['order_index'],
                'unique_together': {('quiz', 'question')},
            },
        ),

        # ── 7. Add M2M field on Quiz (through QuizQuestion) ───────────────
        migrations.AddField(
            model_name='quiz',
            name='questions',
            field=models.ManyToManyField(
                blank=True,
                related_name='in_quizzes',
                through='quizzes.QuizQuestion',
                to='quizzes.question',
            ),
        ),
    ]
