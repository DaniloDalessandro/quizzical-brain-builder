import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models
import uuid


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('quizzes', '0030_global_notice'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='AgentJob',
            fields=[
                ('id',              models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('user',            models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='agent_jobs', to=settings.AUTH_USER_MODEL)),
                ('status',          models.CharField(choices=[('pending','Aguardando'),('running','Executando'),('done','Concluído'),('error','Erro')], db_index=True, default='pending', max_length=20)),
                ('phase',           models.CharField(default='starting', max_length=100)),
                ('progress',        models.PositiveSmallIntegerField(default=0)),
                ('message',         models.TextField(default='')),
                ('error',           models.TextField(blank=True)),
                ('result',          models.JSONField(blank=True, null=True)),
                ('edital_filename', models.CharField(blank=True, max_length=255)),
                ('cargo_hint',      models.CharField(blank=True, max_length=255)),
                ('tokens_used',     models.PositiveIntegerField(default=0)),
                ('questions_bank',  models.PositiveSmallIntegerField(default=0)),
                ('questions_gen',   models.PositiveSmallIntegerField(default=0)),
                ('created_at',      models.DateTimeField(auto_now_add=True, db_index=True)),
                ('completed_at',    models.DateTimeField(blank=True, null=True)),
            ],
            options={'ordering': ['-created_at']},
        ),
        migrations.CreateModel(
            name='AgentRun',
            fields=[
                ('id',          models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('job',         models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='runs', to='agents.agentjob')),
                ('agent_name',  models.CharField(db_index=True, max_length=100)),
                ('started_at',  models.DateTimeField()),
                ('ended_at',    models.DateTimeField(blank=True, null=True)),
                ('success',     models.BooleanField(default=False)),
                ('tokens_used', models.PositiveIntegerField(default=0)),
                ('duration_ms', models.PositiveIntegerField(default=0)),
                ('error',       models.TextField(blank=True)),
                ('context_out', models.JSONField(blank=True, default=dict)),
            ],
            options={'ordering': ['started_at']},
        ),
        migrations.CreateModel(
            name='AgentFeedback',
            fields=[
                ('id',           models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('job',          models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='feedbacks', to='agents.agentjob')),
                ('question',     models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='agent_feedbacks', to='quizzes.question')),
                ('user',         models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
                ('kind',         models.CharField(choices=[('thumbs_up','Aprovado'),('thumbs_down','Reprovado'),('reported','Reportado')], db_index=True, max_length=20)),
                ('comment',      models.TextField(blank=True)),
                ('processed',    models.BooleanField(db_index=True, default=False)),
                ('created_at',   models.DateTimeField(auto_now_add=True)),
            ],
            options={'ordering': ['-created_at']},
        ),
        migrations.CreateModel(
            name='QuestionEmbedding',
            fields=[
                ('id',          models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('question',    models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='embedding_record', to='quizzes.question')),
                ('vector_json', models.JSONField(default=list, help_text='Embedding como lista de floats')),
                ('model_name',  models.CharField(default='', max_length=200)),
                ('score',       models.FloatField(db_index=True, default=1.0)),
                ('created_at',  models.DateTimeField(auto_now_add=True)),
                ('updated_at',  models.DateTimeField(auto_now=True)),
            ],
        ),
        # Índices
        migrations.AddIndex(
            model_name='agentjob',
            index=models.Index(fields=['user', 'status'], name='agents_job_user_status_idx'),
        ),
        migrations.AddIndex(
            model_name='agentrun',
            index=models.Index(fields=['job', 'agent_name'], name='agents_run_job_name_idx'),
        ),
        migrations.AddIndex(
            model_name='agentfeedback',
            index=models.Index(fields=['question', 'kind'], name='agents_fb_question_kind_idx'),
        ),
        migrations.AddIndex(
            model_name='questionembedding',
            index=models.Index(fields=['score', 'model_name'], name='agents_emb_score_model_idx'),
        ),
    ]
