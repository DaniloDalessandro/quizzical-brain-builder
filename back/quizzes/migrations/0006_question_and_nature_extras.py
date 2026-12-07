from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0005_question_bank'),
    ]

    operations = [
        # ── Question extras ────────────────────────────────────────────────────
        migrations.AddField(
            model_name='question',
            name='difficulty',
            field=models.CharField(
                choices=[('easy', 'Fácil'), ('medium', 'Médio'), ('hard', 'Difícil')],
                default='medium',
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name='question',
            name='is_active',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='question',
            name='notes',
            field=models.TextField(blank=True, null=True),
        ),
        # ── QuizNature extras ──────────────────────────────────────────────────
        migrations.AddField(
            model_name='quiznature',
            name='description',
            field=models.TextField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='quiznature',
            name='color',
            field=models.CharField(default='#6366f1', max_length=7),
        ),
    ]
