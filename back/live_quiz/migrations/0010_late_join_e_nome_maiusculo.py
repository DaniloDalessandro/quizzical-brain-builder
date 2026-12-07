from django.db import migrations, models


def liberar_entrada_e_maiusculas(apps, schema_editor):
    LiveQuiz = apps.get_model("live_quiz", "LiveQuiz")
    LiveQuiz.objects.update(allow_late_join=True)
    for quiz in LiveQuiz.objects.only("id", "name").iterator():
        novo = (quiz.name or "").strip().upper()
        if novo != quiz.name:
            LiveQuiz.objects.filter(pk=quiz.pk).update(name=novo)


class Migration(migrations.Migration):

    dependencies = [
        ("live_quiz", "0009_alter_livequiz_advance_mode"),
    ]

    operations = [
        migrations.AlterField(
            model_name="livequiz",
            name="allow_late_join",
            field=models.BooleanField(default=True, help_text="Permitir entrada após início (sempre liberada)"),
        ),
        migrations.RunPython(liberar_entrada_e_maiusculas, migrations.RunPython.noop),
    ]
