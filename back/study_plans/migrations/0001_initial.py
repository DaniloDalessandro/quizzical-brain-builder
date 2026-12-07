import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='StudyPlan',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('title', models.CharField(max_length=512)),
                ('concurso', models.CharField(blank=True, max_length=512)),
                ('orgao', models.CharField(blank=True, max_length=256)),
                ('cargo', models.CharField(max_length=512)),
                ('edital_name', models.CharField(blank=True, max_length=256)),
                ('strategy', models.TextField(blank=True)),
                ('total_hours', models.DecimalField(decimal_places=1, default=0, max_digits=8)),
                ('daily_hours', models.DecimalField(decimal_places=1, default=2, max_digits=5)),
                ('weekly_hours', models.DecimalField(decimal_places=1, default=10, max_digits=6)),
                ('generated_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_active', models.BooleanField(default=True)),
                ('user', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='study_plans',
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={'ordering': ['-generated_at']},
        ),
        migrations.CreateModel(
            name='StudyPlanDiscipline',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=256)),
                ('priority', models.IntegerField(choices=[(1, 'Alta'), (2, 'Media'), (3, 'Baixa')], default=2)),
                ('order', models.IntegerField(default=0)),
                ('total_hours', models.DecimalField(decimal_places=1, default=0, max_digits=6)),
                ('weekly_hours', models.DecimalField(decimal_places=1, default=0, max_digits=5)),
                ('from_edital', models.BooleanField(default=True)),
                ('recommendation', models.TextField(blank=True)),
                ('plan', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='disciplines',
                    to='study_plans.studyplan',
                )),
            ],
            options={'ordering': ['order', 'priority']},
        ),
        migrations.CreateModel(
            name='StudyPlanTopic',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=512)),
                ('order', models.IntegerField(default=0)),
                ('from_edital', models.BooleanField(default=True)),
                ('is_done', models.BooleanField(default=False)),
                ('toggled_at', models.DateTimeField(blank=True, null=True)),
                ('discipline', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='topics',
                    to='study_plans.studyplandiscipline',
                )),
            ],
            options={'ordering': ['order']},
        ),
    ]
