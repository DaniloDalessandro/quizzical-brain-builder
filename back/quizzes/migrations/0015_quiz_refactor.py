"""
Refactor Quiz model:
- Remove old CharField nature, discipline_distribution, custom_nature, question_count
- Add FK nature -> QuizNature, FK banca -> Banca, is_active, created_by, updated_by
- Create QuizDiscipline model
"""
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0014_alter_question_options_discipline_created_by_and_more'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Remove old Quiz fields
        migrations.RemoveField(model_name='quiz', name='nature'),
        migrations.RemoveField(model_name='quiz', name='discipline_distribution'),
        migrations.RemoveField(model_name='quiz', name='custom_nature'),
        migrations.RemoveField(model_name='quiz', name='question_count'),

        # Add new Quiz fields
        migrations.AddField(
            model_name='quiz',
            name='nature',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='quizzes',
                to='quizzes.quiznature',
            ),
        ),
        migrations.AddField(
            model_name='quiz',
            name='banca',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='quizzes',
                to='quizzes.banca',
            ),
        ),
        migrations.AddField(
            model_name='quiz',
            name='is_active',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='quiz',
            name='created_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='quiz_created',
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name='quiz',
            name='updated_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='quiz_updated',
                to=settings.AUTH_USER_MODEL,
            ),
        ),

        # Create QuizDiscipline
        migrations.CreateModel(
            name='QuizDiscipline',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('question_count', models.PositiveIntegerField(default=1)),
                ('quiz', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='quiz_disciplines',
                    to='quizzes.quiz',
                )),
                ('discipline', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='quiz_disciplines',
                    to='quizzes.discipline',
                )),
            ],
            options={
                'ordering': ['discipline__name'],
                'unique_together': {('quiz', 'discipline')},
            },
        ),
    ]
