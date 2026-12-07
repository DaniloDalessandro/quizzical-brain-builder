"""
Migration 0003: Enhances live_quiz models for full real-time quiz feature.

Changes:
- LiveQuiz: add description, max_participants, shuffle_questions, shuffle_options,
  show_partial_ranking, allow_late_join, ADVANCE_MANUAL choice, question_ends_at,
  started_at, ended_at
- LiveQuizQuestion: add shuffled_option_ids
- LiveQuizParticipant: score IntegerField -> FloatField, add correct_count,
  wrong_count, speed_bonus_count, nickname, last_seen_at, finished_at,
  is_removed, removed_by, removed_at, removal_reason
- LiveQuizAnswer: add speed_bonus, is_fastest_correct, question_opened_at,
  time_taken_ms; points_awarded -> FloatField
"""
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("live_quiz", "0002_livequiz_join_code"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # ── LiveQuiz additions ───────────────────────────────────────────────

        migrations.AddField(
            model_name="livequiz",
            name="description",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="max_participants",
            field=models.PositiveIntegerField(default=100, help_text="Limite de participantes (0 = sem limite)"),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="shuffle_questions",
            field=models.BooleanField(default=True, help_text="Embaralhar ordem das perguntas"),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="shuffle_options",
            field=models.BooleanField(default=True, help_text="Embaralhar alternativas"),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="show_partial_ranking",
            field=models.BooleanField(default=True, help_text="Mostrar ranking após cada pergunta"),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="allow_late_join",
            field=models.BooleanField(default=False, help_text="Permitir entrada após início"),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="question_ends_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="started_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="livequiz",
            name="ended_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        # Update advance_mode choices to include manual
        migrations.AlterField(
            model_name="livequiz",
            name="advance_mode",
            field=models.CharField(
                choices=[
                    ("first_to_answer", "Avançar após o primeiro acerto"),
                    ("timed", "Aguardar todos responderem ou o tempo acabar"),
                    ("manual", "Avanço manual pelo criador"),
                ],
                default="timed",
                max_length=20,
            ),
        ),

        # ── LiveQuizQuestion additions ───────────────────────────────────────

        migrations.AddField(
            model_name="livequizquestion",
            name="shuffled_option_ids",
            field=models.JSONField(blank=True, default=list),
        ),

        # ── LiveQuizParticipant changes ──────────────────────────────────────

        migrations.AddField(
            model_name="livequizparticipant",
            name="nickname",
            field=models.CharField(blank=True, default="", max_length=50),
        ),
        # score: IntegerField -> FloatField
        migrations.AlterField(
            model_name="livequizparticipant",
            name="score",
            field=models.FloatField(default=0.0),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="correct_count",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="wrong_count",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="speed_bonus_count",
            field=models.PositiveIntegerField(default=0, help_text="Quantidade de bônus de velocidade recebidos"),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="last_seen_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="finished_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="is_removed",
            field=models.BooleanField(default=False, db_index=True),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="removed_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="live_quiz_removals",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="removed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="livequizparticipant",
            name="removal_reason",
            field=models.CharField(blank=True, default="", max_length=300),
        ),
        # Update ordering
        migrations.AlterModelOptions(
            name="livequizparticipant",
            options={
                "ordering": ["-score", "correct_time_sum", "joined_at"],
                "verbose_name": "Participante Quiz ao Vivo",
            },
        ),

        # ── LiveQuizAnswer additions ─────────────────────────────────────────

        # points_awarded: IntegerField -> FloatField
        migrations.AlterField(
            model_name="livequizanswer",
            name="points_awarded",
            field=models.FloatField(default=0.0),
        ),
        migrations.AddField(
            model_name="livequizanswer",
            name="speed_bonus",
            field=models.FloatField(default=0.0, help_text="Bônus de velocidade recebido (0.5 ou 0.0)"),
        ),
        migrations.AddField(
            model_name="livequizanswer",
            name="is_fastest_correct",
            field=models.BooleanField(default=False, help_text="Foi o acerto correto mais rápido"),
        ),
        migrations.AddField(
            model_name="livequizanswer",
            name="question_opened_at",
            field=models.DateTimeField(blank=True, null=True, help_text="Quando a pergunta foi aberta"),
        ),
        migrations.AddField(
            model_name="livequizanswer",
            name="time_taken_ms",
            field=models.PositiveIntegerField(default=0, help_text="Tempo de resposta em milissegundos"),
        ),
        # Add index for ranking queries
        migrations.AddIndex(
            model_name="livequizanswer",
            index=models.Index(
                fields=["live_question", "is_correct", "answered_at"],
                name="live_answer_q_correct_idx",
            ),
        ),
    ]
