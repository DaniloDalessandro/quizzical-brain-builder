from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0017_quiz_locality'),
    ]

    operations = [
        migrations.AlterField(
            model_name='quiz',
            name='allowed_attempts',
            field=models.PositiveIntegerField(default=1),
        ),
        migrations.AddField(
            model_name='quiz',
            name='cargo',
            field=models.CharField(blank=True, default='', max_length=255, verbose_name='Cargo a concorrer'),
        ),
    ]
