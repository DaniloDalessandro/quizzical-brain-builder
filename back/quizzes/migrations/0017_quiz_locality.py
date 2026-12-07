import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0016_quiz_tiebreak'),
    ]

    operations = [
        migrations.CreateModel(
            name='QuizLocality',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('state_code', models.CharField(blank=True, default='', max_length=2)),
                ('state_name', models.CharField(blank=True, default='', max_length=100)),
                ('city_name', models.CharField(blank=True, default='', max_length=200)),
                ('immediate_vacancies', models.PositiveIntegerField(default=0)),
                ('reserve_vacancies', models.PositiveIntegerField(default=0)),
                ('scope_type', models.CharField(
                    choices=[
                        ('nacional',  'Nacional'),
                        ('estadual',  'Estadual'),
                        ('municipal', 'Municipal'),
                    ],
                    default='nacional',
                    max_length=15,
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('quiz', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='localities',
                    to='quizzes.quiz',
                )),
            ],
            options={
                'db_table': 'quizzes_quiz_locality',
                'ordering': ['state_name', 'city_name'],
            },
        ),
    ]
