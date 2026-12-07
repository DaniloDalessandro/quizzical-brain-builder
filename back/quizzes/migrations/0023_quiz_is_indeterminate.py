from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0021_user_quiz_shortcut'),
    ]

    operations = [
        migrations.AddField(
            model_name='quiz',
            name='is_indeterminate',
            field=models.BooleanField(
                default=False,
                help_text='Se verdadeiro, o quiz não tem data de término definida.',
            ),
        ),
    ]
