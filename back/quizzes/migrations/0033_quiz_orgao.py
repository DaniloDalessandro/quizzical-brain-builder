from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("quizzes", "0032_quiz_edital"),
    ]

    operations = [
        migrations.AddField(
            model_name="quiz",
            name="orgao",
            field=models.CharField(
                blank=True, default='', max_length=255, verbose_name="Órgão ou instituição"
            ),
        ),
    ]
