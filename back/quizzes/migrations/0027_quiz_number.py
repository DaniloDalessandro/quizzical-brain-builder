from django.db import migrations, models


def backfill_quiz_numbers(apps, schema_editor):
    """Atribui quiz_number sequencial (pela data de criação) aos quizzes existentes."""
    Quiz = apps.get_model('quizzes', 'Quiz')
    for i, quiz in enumerate(Quiz.objects.using(schema_editor.connection.alias).order_by('created_at'), start=1):
        quiz.quiz_number = i
        quiz.save(update_fields=['quiz_number'])


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0026_ensure_participation_audit_columns'),
    ]

    operations = [
        migrations.AddField(
            model_name='quiz',
            name='quiz_number',
            field=models.PositiveIntegerField(blank=True, editable=False, null=True, unique=True),
        ),
        migrations.RunPython(backfill_quiz_numbers, migrations.RunPython.noop),
    ]
