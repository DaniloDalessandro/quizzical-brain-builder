from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0015_quiz_refactor'),
    ]

    operations = [
        migrations.AddField(
            model_name='quiz',
            name='tiebreak_criteria',
            field=models.JSONField(blank=True, default=list),
        ),
    ]
