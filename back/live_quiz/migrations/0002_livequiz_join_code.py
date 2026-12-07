import random
import string
from django.db import migrations, models


def generate_unique_codes(apps, schema_editor):
    """Popula join_code para linhas existentes antes de criar o índice único."""
    LiveQuiz = apps.get_model('live_quiz', 'LiveQuiz')
    used = set()
    for quiz in LiveQuiz.objects.filter(join_code=''):
        while True:
            code = ''.join(random.choices(string.digits, k=6))
            if code not in used:
                used.add(code)
                quiz.join_code = code
                quiz.save(update_fields=['join_code'])
                break


class Migration(migrations.Migration):

    dependencies = [
        ('live_quiz', '0001_initial'),
    ]

    operations = [
        # 1. Adiciona coluna SEM unique constraint
        migrations.AddField(
            model_name='livequiz',
            name='join_code',
            field=models.CharField(blank=True, default='', max_length=6),
            preserve_default=False,
        ),
        # 2. Popula valores únicos para linhas existentes
        migrations.RunPython(generate_unique_codes, migrations.RunPython.noop),
        # 3. Agora adiciona unique constraint com segurança
        migrations.AlterField(
            model_name='livequiz',
            name='join_code',
            field=models.CharField(blank=True, db_index=True, default='', max_length=6, unique=True),
        ),
    ]
