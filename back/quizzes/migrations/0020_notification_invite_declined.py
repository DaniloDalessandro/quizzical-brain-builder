from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0019_quiz_invite'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name='quizinvite',
            name='status',
            field=models.CharField(
                choices=[
                    ('pending',  'Pendente'),
                    ('accepted', 'Aceito'),
                    ('declined', 'Recusado'),
                    ('revoked',  'Revogado'),
                ],
                default='pending',
                max_length=10,
            ),
        ),
        migrations.CreateModel(
            name='Notification',
            fields=[
                ('id',         models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('type',       models.CharField(
                    choices=[
                        ('quiz_invite',     'Convite para quiz'),
                        ('invite_accepted', 'Convite aceito'),
                        ('invite_declined', 'Convite recusado'),
                        ('quiz_finished',   'Quiz concluído'),
                        ('quiz_status',     'Status do quiz alterado'),
                    ],
                    max_length=30,
                )),
                ('title',      models.CharField(max_length=200)),
                ('body',       models.TextField(blank=True, default='')),
                ('is_read',    models.BooleanField(default=False)),
                ('link',       models.CharField(blank=True, default='', max_length=500)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('user',       models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='quiz_notifications',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('invite',     models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='notifications',
                    to='quizzes.quizinvite',
                )),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
