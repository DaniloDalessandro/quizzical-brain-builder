from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0034_quiz_question_indexes')]

    operations = [
        migrations.AddField(
            model_name='quiz',
            name='scoring_mode',
            field=models.CharField(
                choices=[
                    ('standard', 'Padrão (1 ponto por acerto)'),
                    ('negative', 'Anulação (errada cancela uma certa)'),
                ],
                default='standard',
                max_length=20,
            ),
        ),
    ]
