from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0006_question_and_nature_extras'),
    ]

    operations = [
        migrations.AddField(
            model_name='discipline',
            name='banca',
            field=models.CharField(blank=True, max_length=100, null=True),
        ),
    ]
