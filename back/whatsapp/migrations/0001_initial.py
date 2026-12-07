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
            name="EvolutionConfig",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("base_url", models.URLField(verbose_name="URL base")),
                ("api_key", models.CharField(max_length=255, verbose_name="API Key")),
                ("instance_name", models.CharField(max_length=100, verbose_name="Nome da instancia")),
                ("is_active", models.BooleanField(default=True, verbose_name="Ativo")),
                ("min_interval_seconds", models.PositiveIntegerField(default=8, verbose_name="Intervalo minimo (seg)")),
                ("max_interval_seconds", models.PositiveIntegerField(default=25, verbose_name="Intervalo maximo (seg)")),
                ("max_per_minute", models.PositiveIntegerField(default=6, verbose_name="Max por minuto")),
                ("max_per_hour", models.PositiveIntegerField(default=100, verbose_name="Max por hora")),
                ("max_per_day", models.PositiveIntegerField(default=500, verbose_name="Max por dia")),
                ("max_retries", models.PositiveIntegerField(default=3, verbose_name="Max retries")),
                ("timeout_seconds", models.PositiveIntegerField(default=30, verbose_name="Timeout (seg)")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"db_table": "whatsapp_evolution_config", "verbose_name": "Configuracao Evolution API"},
        ),
        migrations.CreateModel(
            name="WhatsAppTemplate",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=150, verbose_name="Nome")),
                ("category", models.CharField(choices=[("geral","Geral"),("boas_vindas","Boas-vindas"),("simulado","Simulado"),("pagamento","Pagamento"),("lembrete","Lembrete"),("resultado","Resultado")], default="geral", max_length=30, verbose_name="Categoria")),
                ("content", models.TextField(verbose_name="Conteudo")),
                ("is_favorite", models.BooleanField(default=False, verbose_name="Favorito")),
                ("is_active", models.BooleanField(default=True, verbose_name="Ativo")),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL, verbose_name="Criado por")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"db_table": "whatsapp_template", "ordering": ["-is_favorite", "category", "name"]},
        ),
        migrations.CreateModel(
            name="WhatsAppAutomation",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("trigger", models.CharField(choices=[("welcome","Boas-vindas - Cadastro realizado"),("password_reset","Recuperacao de senha"),("quiz_invite","Convite para simulado"),("quiz_reminder","Lembrete de simulado"),("quiz_result","Resultado disponivel"),("quiz_certificate","Certificado disponivel"),("user_inactive","Usuario inativo"),("plan_renewal","Renovacao do plano"),("payment_approved","Pagamento aprovado"),("payment_declined","Pagamento recusado"),("payment_pending","Pagamento pendente")], max_length=50, unique=True, verbose_name="Gatilho")),
                ("custom_message", models.TextField(blank=True, verbose_name="Mensagem customizada")),
                ("is_active", models.BooleanField(default=False, verbose_name="Ativo")),
                ("last_run_at", models.DateTimeField(blank=True, null=True, verbose_name="Ultima execucao")),
                ("run_count", models.PositiveIntegerField(default=0, verbose_name="Execucoes")),
                ("template", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="automations", to="whatsapp.whatsapptemplate", verbose_name="Template")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"db_table": "whatsapp_automation", "ordering": ["trigger"]},
        ),
        migrations.CreateModel(
            name="WhatsAppMessage",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("recipient_phone", models.CharField(max_length=30, verbose_name="Telefone/WhatsApp")),
                ("recipient_name", models.CharField(blank=True, max_length=200, verbose_name="Nome destinatario")),
                ("content", models.TextField(verbose_name="Conteudo enviado")),
                ("message_type", models.CharField(choices=[("manual","Manual"),("automation","Automatico"),("bulk","Envio em lote")], default="manual", max_length=20, verbose_name="Tipo")),
                ("status", models.CharField(choices=[("pending","Pendente"),("queued","Na fila"),("sending","Enviando"),("sent","Enviado"),("failed","Erro"),("cancelled","Cancelado")], db_index=True, default="pending", max_length=20, verbose_name="Status")),
                ("evolution_message_id", models.CharField(blank=True, max_length=255, verbose_name="ID Evolution API")),
                ("api_response", models.JSONField(blank=True, null=True, verbose_name="Resposta API")),
                ("error_message", models.TextField(blank=True, verbose_name="Mensagem de erro")),
                ("attempt", models.PositiveSmallIntegerField(default=0, verbose_name="Tentativa")),
                ("max_attempts", models.PositiveSmallIntegerField(default=3, verbose_name="Max tentativas")),
                ("scheduled_at", models.DateTimeField(blank=True, null=True, verbose_name="Agendado para")),
                ("sent_at", models.DateTimeField(blank=True, null=True, verbose_name="Enviado em")),
                ("automation", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="messages", to="whatsapp.whatsappautomation", verbose_name="Automacao")),
                ("operator", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="whatsapp_sent", to=settings.AUTH_USER_MODEL, verbose_name="Operador")),
                ("recipient", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="whatsapp_messages", to=settings.AUTH_USER_MODEL, verbose_name="Destinatario")),
                ("template", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="messages", to="whatsapp.whatsapptemplate", verbose_name="Template usado")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"db_table": "whatsapp_message", "ordering": ["-created_at"]},
        ),
        migrations.AddIndex(
            model_name="whatsappmessage",
            index=models.Index(fields=["status", "scheduled_at"], name="whatsapp_msg_status_idx"),
        ),
        migrations.AddIndex(
            model_name="whatsappmessage",
            index=models.Index(fields=["recipient_phone"], name="whatsapp_msg_phone_idx"),
        ),
    ]
