import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0005_user_google_id_profile_cpf_nullable'),
    ]

    operations = [
        migrations.CreateModel(
            name='AuditLog',
            fields=[
                ('id',         models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('timestamp',  models.DateTimeField(auto_now_add=True, db_index=True)),
                ('user_name',  models.CharField(blank=True, max_length=255)),
                ('action',     models.CharField(
                    choices=[
                        ('quiz_created',           'Quiz criado'),
                        ('quiz_updated',           'Quiz editado'),
                        ('quiz_deleted',           'Quiz removido'),
                        ('quiz_published',         'Quiz publicado'),
                        ('question_created',       'Pergunta criada'),
                        ('question_updated',       'Pergunta editada'),
                        ('question_deleted',       'Pergunta excluída'),
                        ('participation_started',  'Participação iniciada'),
                        ('participation_finished', 'Participação finalizada'),
                        ('invite_sent',            'Convite enviado'),
                        ('login',                  'Login realizado'),
                        ('register',               'Cadastro efetuado'),
                        ('ranking_updated',        'Ranking atualizado'),
                    ],
                    db_index=True, max_length=50,
                )),
                ('module',     models.CharField(
                    choices=[
                        ('quizzes',      'Quizzes'),
                        ('perguntas',    'Perguntas'),
                        ('participacao', 'Participação'),
                        ('usuarios',     'Usuários'),
                        ('auth',         'Autenticação'),
                        ('ranking',      'Ranking'),
                        ('convites',     'Convites'),
                    ],
                    db_index=True, max_length=50,
                )),
                ('details',    models.TextField(blank=True)),
                ('ip_address', models.GenericIPAddressField(blank=True, null=True)),
                ('status',     models.CharField(
                    choices=[('success', 'Sucesso'), ('warning', 'Aviso'), ('error', 'Erro')],
                    db_index=True, default='success', max_length=10,
                )),
                ('user',       models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='audit_logs',
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={
                'verbose_name': 'Log de Auditoria',
                'verbose_name_plural': 'Logs de Auditoria',
                'db_table': 'accounts_audit_log',
                'ordering': ['-timestamp'],
            },
        ),
    ]
