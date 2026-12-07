import uuid
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ("quizzes", "0039_alter_banca_options_alter_discipline_options_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="LiveQuiz",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=200)),
                ("question_count", models.PositiveIntegerField(default=10)),
                ("time_per_question", models.PositiveIntegerField(default=30, help_text="Segundos por pergunta")),
                ("advance_mode", models.CharField(
                    choices=[("first_to_answer", "Primeiro a responder"), ("timed", "Aguardar o tempo")],
                    default="timed", max_length=20,
                )),
                ("status", models.CharField(
                    choices=[
                        ("draft", "Rascunho"),
                        ("waiting", "Aguardando participantes"),
                        ("active", "Em andamento"),
                        ("finished", "Finalizado"),
                        ("cancelled", "Cancelado"),
                    ],
                    default="draft", max_length=15,
                )),
                ("current_question_index", models.IntegerField(default=-1)),
                ("question_started_at", models.DateTimeField(blank=True, null=True)),
                ("transition_ends_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("creator", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="live_quizzes_created",
                    to=settings.AUTH_USER_MODEL,
                )),
                ("disciplines", models.ManyToManyField(
                    blank=True, related_name="live_quizzes", to="quizzes.discipline",
                )),
            ],
            options={"verbose_name": "Quiz ao Vivo", "verbose_name_plural": "Quizzes ao Vivo", "ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="LiveQuizInvite",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("joined_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("quiz", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name="invites", to="live_quiz.livequiz",
                )),
                ("user", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="live_quiz_invites",
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={"verbose_name": "Convite Quiz ao Vivo", "unique_together": {("quiz", "user")}},
        ),
        migrations.AddField(
            model_name="livequiz",
            name="invited_users",
            field=models.ManyToManyField(
                blank=True, related_name="live_quizzes_invited",
                through="live_quiz.LiveQuizInvite", to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.CreateModel(
            name="LiveQuizQuestion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("order", models.PositiveIntegerField()),
                ("quiz", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name="live_questions", to="live_quiz.livequiz",
                )),
                ("question", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="live_quiz_questions", to="quizzes.question",
                )),
            ],
            options={
                "verbose_name": "Questão do Quiz ao Vivo",
                "ordering": ["order"],
                "unique_together": {("quiz", "order")},
            },
        ),
        migrations.AddField(
            model_name="livequiz",
            name="questions",
            field=models.ManyToManyField(
                blank=True, related_name="live_quizzes",
                through="live_quiz.LiveQuizQuestion", to="quizzes.question",
            ),
        ),
        migrations.CreateModel(
            name="LiveQuizParticipant",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("score", models.IntegerField(default=0)),
                ("correct_time_sum", models.FloatField(default=0.0, help_text="Soma dos tempos nas respostas corretas (desempate)")),
                ("is_connected", models.BooleanField(default=False)),
                ("joined_at", models.DateTimeField(auto_now_add=True)),
                ("quiz", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name="participants", to="live_quiz.livequiz",
                )),
                ("user", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="live_quiz_participations", to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={
                "verbose_name": "Participante Quiz ao Vivo",
                "ordering": ["-score", "correct_time_sum"],
                "unique_together": {("quiz", "user")},
            },
        ),
        migrations.CreateModel(
            name="LiveQuizAnswer",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("is_correct", models.BooleanField(default=False)),
                ("points_awarded", models.IntegerField(default=0)),
                ("time_taken", models.FloatField(default=0.0, help_text="Segundos para responder")),
                ("answered_at", models.DateTimeField(auto_now_add=True)),
                ("participant", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name="answers", to="live_quiz.livequizparticipant",
                )),
                ("live_question", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name="answers", to="live_quiz.livequizquestion",
                )),
                ("option", models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="live_answers", to="quizzes.option",
                )),
            ],
            options={
                "verbose_name": "Resposta Quiz ao Vivo",
                "unique_together": {("participant", "live_question")},
            },
        ),
    ]
