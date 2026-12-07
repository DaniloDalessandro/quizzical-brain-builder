from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0011_remove_banca_and_nature_fields'),
    ]

    operations = [
        # Remover campos excluídos
        migrations.RemoveField(
            model_name='question',
            name='difficulty',
        ),
        migrations.RemoveField(
            model_name='question',
            name='notes',
        ),
        # Adicionar relacionamento com Banca
        migrations.AddField(
            model_name='question',
            name='banca',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='questions',
                to='quizzes.banca',
            ),
        ),
        # Adicionar relacionamento M2M com Tags
        migrations.AddField(
            model_name='question',
            name='tags',
            field=models.ManyToManyField(
                blank=True,
                related_name='questions',
                to='quizzes.tag',
            ),
        ),
    ]
