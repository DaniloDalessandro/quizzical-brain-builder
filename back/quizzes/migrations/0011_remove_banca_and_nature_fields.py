from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0010_audit_fields_and_tag_color'),
    ]

    operations = [
        # Remover campo banca de Discipline
        migrations.RemoveField(
            model_name='discipline',
            name='banca',
        ),
        # Remover slug e description de QuizNature
        migrations.RemoveField(
            model_name='quiznature',
            name='slug',
        ),
        migrations.RemoveField(
            model_name='quiznature',
            name='description',
        ),
    ]
