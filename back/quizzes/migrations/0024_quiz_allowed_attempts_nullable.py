from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0023_quiz_is_indeterminate'),
    ]

    operations = [
        migrations.AlterField(
            model_name='quiz',
            name='allowed_attempts',
            field=models.PositiveIntegerField(
                null=True,
                blank=True,
                default=1,
                help_text='Número máximo de tentativas. Null = ilimitado.',
            ),
        ),
    ]
