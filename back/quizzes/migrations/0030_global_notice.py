import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0029_notification_new_types'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='GlobalNotice',
            fields=[
                ('id',          models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('title',       models.CharField(max_length=150)),
                ('message',     models.TextField()),
                ('notice_type', models.CharField(max_length=10, choices=[('single', 'Aviso Único'), ('period', 'Aviso por Período')], default='single')),
                ('is_active',   models.BooleanField(default=True)),
                ('priority',    models.CharField(max_length=10, choices=[('low', 'Baixa'), ('medium', 'Média'), ('high', 'Alta')], default='medium')),
                ('starts_at',   models.DateTimeField(blank=True, null=True)),
                ('ends_at',     models.DateTimeField(blank=True, null=True)),
                ('created_at',  models.DateTimeField(auto_now_add=True)),
                ('updated_at',  models.DateTimeField(auto_now=True)),
                ('created_by',  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='created_notices',  to=settings.AUTH_USER_MODEL)),
                ('updated_by',  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='updated_notices',  to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['-created_at'], 'db_table': 'quizzes_globalnotice'},
        ),
        migrations.CreateModel(
            name='GlobalNoticeDismiss',
            fields=[
                ('id',           models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('dismissed_at', models.DateTimeField(auto_now_add=True)),
                ('notice',       models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='dismissals', to='quizzes.globalnotice')),
                ('user',         models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='dismissed_notices', to=settings.AUTH_USER_MODEL)),
            ],
            options={'unique_together': {('notice', 'user')}, 'db_table': 'quizzes_globalnoticedismiss'},
        ),
    ]
