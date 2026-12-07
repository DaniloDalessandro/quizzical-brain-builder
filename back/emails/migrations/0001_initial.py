import uuid
import django.db.models.deletion
from decouple import config
from django.conf import settings
from django.db import migrations, models

# Senha do SMTP vem do ambiente (EMAIL_HOST_PASSWORD), nunca do codigo.
SMTP_PASSWORD = config("EMAIL_HOST_PASSWORD", default="")


# ── Seed function (must be at module level, before Migration class) ────────────

def seed_email_defaults(apps, schema_editor):
    """Semeia provider SMTP padrão + templates de sistema."""
    EmailProvider   = apps.get_model("emails", "EmailProvider")
    EmailTemplate   = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")

    # Provider SMTP padrão
    EmailProvider.objects.create(
        name          = "Hostinger SMTP",
        provider_type = "smtp",
        is_active     = True,
        smtp_host     = "smtp.hostinger.com",
        smtp_port     = 587,
        smtp_use_tls  = True,
        smtp_username = "support@nexusimulator.com",
        smtp_password = SMTP_PASSWORD,
        from_email    = "support@nexusimulator.com",
        from_name     = "NexusIA",
    )

    PRIMARY      = "#6366f1"
    PRIMARY_DARK = "#4f46e5"
    BG           = "#f8fafc"
    CARD_BG      = "#ffffff"
    TEXT         = "#0f172a"
    MUTED        = "#64748b"
    BORDER       = "#e2e8f0"

    def base_html(title, preview, body):
        return (
            f'<!DOCTYPE html><html lang="pt-BR"><head>'
            f'<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>'
            f'<title>{title}</title>'
            f'<style>'
            f'body{{margin:0;padding:0;background:{BG};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}'
            f'.wrapper{{width:100%;background:{BG};padding:40px 16px;box-sizing:border-box}}'
            f'.card{{max-width:580px;margin:0 auto;background:{CARD_BG};border-radius:16px;border:1px solid {BORDER};overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)}}'
            f'.header{{background:linear-gradient(135deg,{PRIMARY} 0%,{PRIMARY_DARK} 100%);padding:32px 40px;text-align:center}}'
            f'.logo-text{{color:#fff;font-size:22px;font-weight:700;margin:0}}'
            f'.logo-sub{{color:rgba(255,255,255,.75);font-size:13px;margin:4px 0 0}}'
            f'.body{{padding:40px}}'
            f'.greeting{{font-size:20px;font-weight:700;color:{TEXT};margin:0 0 8px}}'
            f'.text{{font-size:15px;color:{MUTED};line-height:1.7;margin:0 0 24px}}'
            f'.btn{{display:inline-block;background:linear-gradient(135deg,{PRIMARY} 0%,{PRIMARY_DARK} 100%);color:#fff!important;text-decoration:none;font-size:15px;font-weight:600;padding:14px 32px;border-radius:10px}}'
            f'.btn-wrap{{text-align:center;margin:32px 0}}'
            f'.divider{{border:none;border-top:1px solid {BORDER};margin:32px 0}}'
            f'.info-box{{background:#f1f5f9;border-radius:10px;padding:20px 24px;margin:24px 0}}'
            f'.info-row{{display:flex;justify-content:space-between;font-size:14px;padding:6px 0;border-bottom:1px solid {BORDER}}}'
            f'.info-row:last-child{{border-bottom:none}}'
            f'.info-label{{color:{MUTED}}}'
            f'.info-value{{color:{TEXT};font-weight:600}}'
            f'.footer{{background:#f8fafc;border-top:1px solid {BORDER};padding:24px 40px;text-align:center}}'
            f'.footer p{{font-size:12px;color:#94a3b8;margin:4px 0}}'
            f'.footer a{{color:{PRIMARY};text-decoration:none}}'
            f'.notice{{font-size:12px;color:#94a3b8;margin-top:16px}}'
            f'</style></head><body>'
            f'<div style="display:none;max-height:0;overflow:hidden">{preview}</div>'
            f'<div class="wrapper"><div class="card">'
            f'<div class="header"><p class="logo-text">NexusIA</p><p class="logo-sub">Plataforma de Simulados com IA</p></div>'
            f'<div class="body">{body}</div>'
            f'<div class="footer"><p>© 2025 NexusIA · <a href="https://nexusimulator.com">nexusimulator.com</a></p>'
            f'<p>Dúvidas? <a href="mailto:support@nexusimulator.com">support@nexusimulator.com</a></p></div>'
            f'</div></div></body></html>'
        )

    templates = [
        {
            "name": "Boas-vindas", "slug": "boas_vindas", "category": "auth",
            "subject": "Bem-vindo ao NexusIA! 🎉",
            "description": "Enviado após o cadastro do usuário.",
            "variables": ["nome", "email"],
            "text_content": "Olá {{nome}}, seja bem-vindo ao NexusIA! Acesse: https://nexusimulator.com/login",
            "html_content": base_html(
                "Bem-vindo ao NexusIA", "Sua conta foi criada com sucesso!",
                '<p class="greeting">Olá, {{nome}}! 👋</p>'
                '<p class="text">Seja bem-vindo ao <strong>NexusIA</strong> — a plataforma de simulados mais completa para concursos públicos.</p>'
                '<p class="text">Sua conta foi criada com sucesso. Você já pode acessar:</p>'
                '<div class="btn-wrap"><a class="btn" href="https://nexusimulator.com/login">Acessar minha conta →</a></div>'
                '<div class="info-box">'
                '<div class="info-row"><span class="info-label">Email</span><span class="info-value">{{email}}</span></div>'
                '<div class="info-row"><span class="info-label">Plataforma</span><span class="info-value">nexusimulator.com</span></div>'
                '</div>'
                '<p class="text">✅ Simulados gerados por IA<br>✅ Questões de bancas reais<br>✅ Rankings e gabarito</p>'
                '<hr class="divider"/>'
                '<p class="notice">Se você não criou uma conta no NexusIA, ignore este email.</p>'
            ),
            "is_system": True,
        },
        {
            "name": "Recuperação de Senha", "slug": "recuperacao_senha", "category": "auth",
            "subject": "Recuperação de senha — NexusIA",
            "description": "Enviado quando o usuário solicita redefinição de senha.",
            "variables": ["nome", "reset_link"],
            "text_content": "Olá {{nome}}, clique para redefinir sua senha: {{reset_link}}",
            "html_content": base_html(
                "Recuperação de senha", "Redefina sua senha NexusIA",
                '<p class="greeting">Redefinição de senha</p>'
                '<p class="text">Olá, <strong>{{nome}}</strong>. Recebemos uma solicitação para redefinir sua senha.</p>'
                '<p class="text">O link é válido por <strong>1 hora</strong>.</p>'
                '<div class="btn-wrap"><a class="btn" href="{{reset_link}}">Redefinir minha senha →</a></div>'
                '<hr class="divider"/>'
                '<p class="text" style="font-size:13px">Ou copie e cole no navegador:</p>'
                '<p style="font-size:12px;color:#64748b;word-break:break-all">{{reset_link}}</p>'
                '<hr class="divider"/>'
                '<p class="notice">Se você não solicitou isso, ignore este email. Sua conta permanece segura.</p>'
            ),
            "is_system": True,
        },
        {
            "name": "Convite para Simulado", "slug": "convite_simulado", "category": "educational",
            "subject": "Convite para simulado: {{titulo_simulado}}",
            "description": "Enviado quando um usuário é convidado para um simulado.",
            "variables": ["nome_convidado", "nome_criador", "titulo_simulado", "link"],
            "text_content": "Olá! {{nome_criador}} te convidou para o simulado '{{titulo_simulado}}'. Acesse: {{link}}",
            "html_content": base_html(
                "Convite para simulado", "Você foi convidado para um simulado!",
                '<p class="greeting">Você foi convidado! 🎯</p>'
                '<p class="text"><strong>{{nome_criador}}</strong> te convidou para participar de um simulado no NexusIA.</p>'
                '<div class="info-box">'
                '<div class="info-row"><span class="info-label">Simulado</span><span class="info-value">{{titulo_simulado}}</span></div>'
                '<div class="info-row"><span class="info-label">Convidado por</span><span class="info-value">{{nome_criador}}</span></div>'
                '</div>'
                '<div class="btn-wrap"><a class="btn" href="{{link}}">Acessar simulado →</a></div>'
                '<hr class="divider"/>'
                '<p class="notice">Se você não conhece o remetente, ignore este email.</p>'
            ),
            "is_system": True,
        },
        {
            "name": "Novo Administrador", "slug": "novo_admin", "category": "system",
            "subject": "Você agora é administrador — NexusIA",
            "description": "Enviado quando uma conta é promovida a administrador.",
            "variables": ["nome", "email", "senha_temp"],
            "text_content": "Olá {{nome}}, sua conta foi promovida a administrador no NexusIA.",
            "html_content": base_html(
                "Você é administrador", "Sua conta foi promovida a administrador",
                '<p class="greeting">Parabéns, {{nome}}! 🛡️</p>'
                '<p class="text">Sua conta foi promovida a <strong>Administrador</strong> no NexusIA.</p>'
                '<div class="info-box">'
                '<div class="info-row"><span class="info-label">Email</span><span class="info-value">{{email}}</span></div>'
                '<div class="info-row"><span class="info-label">Perfil</span><span class="info-value">Administrador</span></div>'
                '</div>'
                '<div class="btn-wrap"><a class="btn" href="https://nexusimulator.com/login">Acessar painel →</a></div>'
                '<hr class="divider"/>'
                '<p class="notice">Dúvidas? <a href="mailto:support@nexusimulator.com">support@nexusimulator.com</a></p>'
            ),
            "is_system": True,
        },
    ]

    for t in templates:
        EmailTemplate.objects.get_or_create(slug=t["slug"], defaults={
            "name":         t["name"],
            "category":     t["category"],
            "subject":      t["subject"],
            "description":  t["description"],
            "html_content": t["html_content"],
            "text_content": t["text_content"],
            "variables":    t["variables"],
            "status":       "active",
            "is_system":    t["is_system"],
            "language":     "pt-BR",
        })

    # Automações padrão
    automations = [
        {"name": "Boas-vindas ao novo usuário",   "event": "user_registered", "slug": "boas_vindas"},
        {"name": "Recuperação de senha",           "event": "password_reset",  "slug": "recuperacao_senha"},
        {"name": "Convite para simulado",          "event": "invite_simulado", "slug": "convite_simulado"},
        {"name": "Promoção a administrador",       "event": "new_admin",       "slug": "novo_admin"},
    ]
    for a in automations:
        try:
            tpl = EmailTemplate.objects.get(slug=a["slug"])
            EmailAutomation.objects.get_or_create(
                event=a["event"],
                defaults={"name": a["name"], "template": tpl, "status": "active"},
            )
        except EmailTemplate.DoesNotExist:
            pass


# ── Migration ─────────────────────────────────────────────────────────────────

class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # EmailProvider
        migrations.CreateModel(
            name="EmailProvider",
            fields=[
                ("id",              models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name",            models.CharField(max_length=100, verbose_name="Nome")),
                ("provider_type",   models.CharField(choices=[("smtp","SMTP"),("resend","Resend"),("sendgrid","SendGrid"),("mailgun","Mailgun"),("amazon_ses","Amazon SES")], default="smtp", max_length=30, verbose_name="Provider")),
                ("is_active",       models.BooleanField(default=False, verbose_name="Ativo")),
                ("smtp_host",       models.CharField(blank=True, default="smtp.hostinger.com", max_length=255)),
                ("smtp_port",       models.PositiveIntegerField(default=587)),
                ("smtp_use_tls",    models.BooleanField(default=True)),
                ("smtp_username",   models.CharField(blank=True, max_length=255)),
                ("smtp_password",   models.CharField(blank=True, max_length=500)),
                ("api_key",         models.CharField(blank=True, max_length=500)),
                ("api_region",      models.CharField(blank=True, default="us-east-1", max_length=50)),
                ("webhook_secret",  models.CharField(blank=True, max_length=255)),
                ("from_email",      models.EmailField(default="support@nexusimulator.com")),
                ("from_name",       models.CharField(default="NexusIA", max_length=100)),
                ("reply_to",        models.EmailField(blank=True)),
                ("max_per_minute",  models.PositiveIntegerField(default=60)),
                ("max_per_day",     models.PositiveIntegerField(default=5000)),
                ("last_tested_at",  models.DateTimeField(blank=True, null=True)),
                ("last_test_ok",    models.BooleanField(blank=True, null=True)),
                ("last_test_error", models.TextField(blank=True)),
                ("created_at",      models.DateTimeField(auto_now_add=True)),
                ("updated_at",      models.DateTimeField(auto_now=True)),
                ("created_by",      models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
            options={"db_table": "email_provider", "verbose_name": "Provider de Email", "ordering": ["-is_active", "name"]},
        ),
        # EmailTemplate
        migrations.CreateModel(
            name="EmailTemplate",
            fields=[
                ("id",           models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name",         models.CharField(max_length=150, verbose_name="Nome")),
                ("slug",         models.SlugField(max_length=100, unique=True, verbose_name="Slug")),
                ("category",     models.CharField(choices=[("auth","Autenticação"),("system","Sistema"),("educational","Educação"),("marketing","Marketing"),("financial","Financeiro"),("notification","Notificações"),("security","Segurança")], default="system", max_length=30)),
                ("subject",      models.CharField(max_length=255, verbose_name="Assunto")),
                ("description",  models.TextField(blank=True, verbose_name="Descrição")),
                ("html_content", models.TextField(verbose_name="HTML")),
                ("text_content", models.TextField(blank=True, verbose_name="Texto puro")),
                ("variables",    models.JSONField(blank=True, default=list, verbose_name="Variáveis disponíveis")),
                ("language",     models.CharField(choices=[("pt-BR","Português (BR)"),("en","English")], default="pt-BR", max_length=10)),
                ("status",       models.CharField(choices=[("draft","Rascunho"),("active","Ativo"),("archived","Arquivado")], default="active", max_length=20)),
                ("is_system",    models.BooleanField(default=False, verbose_name="Template de sistema (não excluível)")),
                ("created_at",   models.DateTimeField(auto_now_add=True)),
                ("updated_at",   models.DateTimeField(auto_now=True)),
                ("created_by",   models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
            options={"db_table": "email_template", "verbose_name": "Template de Email", "ordering": ["category", "name"]},
        ),
        # EmailCampaign
        migrations.CreateModel(
            name="EmailCampaign",
            fields=[
                ("id",               models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name",             models.CharField(max_length=150, verbose_name="Nome")),
                ("subject",          models.CharField(max_length=255)),
                ("preview_text",     models.CharField(blank=True, max_length=255)),
                ("status",           models.CharField(choices=[("draft","Rascunho"),("scheduled","Agendada"),("processing","Processando"),("completed","Concluída"),("cancelled","Cancelada"),("error","Erro")], default="draft", max_length=20)),
                ("filter_criteria",  models.JSONField(blank=True, default=dict, verbose_name="Critérios de filtro")),
                ("recipients_count", models.PositiveIntegerField(default=0)),
                ("sent_count",       models.PositiveIntegerField(default=0)),
                ("failed_count",     models.PositiveIntegerField(default=0)),
                ("open_count",       models.PositiveIntegerField(default=0)),
                ("click_count",      models.PositiveIntegerField(default=0)),
                ("scheduled_at",     models.DateTimeField(blank=True, null=True)),
                ("started_at",       models.DateTimeField(blank=True, null=True)),
                ("completed_at",     models.DateTimeField(blank=True, null=True)),
                ("created_at",       models.DateTimeField(auto_now_add=True)),
                ("updated_at",       models.DateTimeField(auto_now=True)),
                ("template",         models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="campaigns", to="emails.emailtemplate")),
                ("created_by",       models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
            options={"db_table": "email_campaign", "verbose_name": "Campanha de Email", "ordering": ["-created_at"]},
        ),
        # EmailQueue
        migrations.CreateModel(
            name="EmailQueue",
            fields=[
                ("id",                  models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("to_email",            models.EmailField(verbose_name="Destinatário")),
                ("to_name",             models.CharField(blank=True, max_length=150)),
                ("subject",             models.CharField(max_length=255)),
                ("html_content",        models.TextField()),
                ("text_content",        models.TextField(blank=True)),
                ("from_email",          models.EmailField(blank=True)),
                ("from_name",           models.CharField(blank=True, max_length=100)),
                ("reply_to",            models.EmailField(blank=True)),
                ("status",              models.CharField(choices=[("pending","Pendente"),("processing","Processando"),("sent","Enviado"),("failed","Falhou"),("cancelled","Cancelado")], default="pending", max_length=20)),
                ("attempts",            models.PositiveIntegerField(default=0)),
                ("max_attempts",        models.PositiveIntegerField(default=3)),
                ("next_attempt_at",     models.DateTimeField(blank=True, null=True)),
                ("error",               models.TextField(blank=True)),
                ("provider_message_id", models.CharField(blank=True, max_length=255)),
                ("scheduled_at",        models.DateTimeField(blank=True, null=True)),
                ("created_at",          models.DateTimeField(auto_now_add=True)),
                ("updated_at",          models.DateTimeField(auto_now=True)),
                ("template",  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="queue_items", to="emails.emailtemplate")),
                ("campaign",  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="queue_items", to="emails.emailcampaign")),
            ],
            options={"db_table": "email_queue", "verbose_name": "Fila de Email", "ordering": ["-created_at"]},
        ),
        # EmailHistory
        migrations.CreateModel(
            name="EmailHistory",
            fields=[
                ("id",                  models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("to_email",            models.EmailField()),
                ("to_name",             models.CharField(blank=True, max_length=150)),
                ("subject",             models.CharField(max_length=255)),
                ("provider",            models.CharField(default="smtp", max_length=50)),
                ("provider_message_id", models.CharField(blank=True, max_length=255)),
                ("status",              models.CharField(choices=[("sent","Enviado"),("delivered","Entregue"),("opened","Aberto"),("clicked","Clicado"),("bounced","Rejeitado"),("failed","Falhou"),("spam","Spam")], default="sent", max_length=20)),
                ("opens",               models.PositiveIntegerField(default=0)),
                ("clicks",              models.PositiveIntegerField(default=0)),
                ("sent_at",             models.DateTimeField(auto_now_add=True)),
                ("delivered_at",        models.DateTimeField(blank=True, null=True)),
                ("opened_at",           models.DateTimeField(blank=True, null=True)),
                ("clicked_at",          models.DateTimeField(blank=True, null=True)),
                ("bounced_at",          models.DateTimeField(blank=True, null=True)),
                ("error",               models.TextField(blank=True)),
                ("queue_item",  models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="history", to="emails.emailqueue")),
                ("template",    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="history_items", to="emails.emailtemplate")),
                ("campaign",    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="history_items", to="emails.emailcampaign")),
            ],
            options={"db_table": "email_history", "verbose_name": "Histórico de Email", "ordering": ["-sent_at"]},
        ),
        # EmailLog
        migrations.CreateModel(
            name="EmailLog",
            fields=[
                ("id",               models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("event_type",       models.CharField(choices=[("send_attempt","Tentativa de envio"),("send_success","Envio com sucesso"),("send_failure","Falha no envio"),("delivery","Entregue"),("bounce","Bounce"),("open","Abertura"),("click","Clique"),("webhook","Webhook recebido")], max_length=30)),
                ("provider",         models.CharField(default="smtp", max_length=50)),
                ("request_id",       models.CharField(blank=True, max_length=100)),
                ("request_payload",  models.JSONField(blank=True, default=dict)),
                ("response_payload", models.JSONField(blank=True, default=dict)),
                ("http_status",      models.PositiveIntegerField(blank=True, null=True)),
                ("duration_ms",      models.PositiveIntegerField(default=0)),
                ("error",            models.TextField(blank=True)),
                ("stack_trace",      models.TextField(blank=True)),
                ("created_at",       models.DateTimeField(auto_now_add=True)),
                ("queue_item",    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="logs", to="emails.emailqueue")),
                ("history_item",  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="logs", to="emails.emailhistory")),
            ],
            options={"db_table": "email_log", "verbose_name": "Log de Email", "ordering": ["-created_at"]},
        ),
        # EmailDomain
        migrations.CreateModel(
            name="EmailDomain",
            fields=[
                ("id",               models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("domain",           models.CharField(max_length=255, unique=True)),
                ("spf_status",       models.CharField(default="unverified", max_length=20)),
                ("dkim_status",      models.CharField(default="unverified", max_length=20)),
                ("dmarc_status",     models.CharField(default="unverified", max_length=20)),
                ("bounce_address",   models.EmailField(blank=True)),
                ("status",           models.CharField(choices=[("unverified","Não verificado"),("pending","Verificação pendente"),("verified","Verificado"),("error","Erro")], default="unverified", max_length=20)),
                ("last_verified_at", models.DateTimeField(blank=True, null=True)),
                ("provider_data",    models.JSONField(blank=True, default=dict)),
                ("created_at",       models.DateTimeField(auto_now_add=True)),
            ],
            options={"db_table": "email_domain", "verbose_name": "Domínio de Email", "ordering": ["domain"]},
        ),
        # EmailAutomation
        migrations.CreateModel(
            name="EmailAutomation",
            fields=[
                ("id",                  models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name",                models.CharField(max_length=150)),
                ("event",               models.CharField(choices=[("user_registered","Cadastro de usuário"),("password_reset","Recuperação de senha"),("email_confirmation","Confirmação de email"),("new_admin","Novo administrador"),("simulado_completed","Simulado concluído"),("invite_simulado","Convite para simulado"),("payment_approved","Pagamento aprovado"),("payment_declined","Pagamento recusado"),("subscription_expiring","Assinatura vencendo"),("subscription_expired","Assinatura expirada")], max_length=50, unique=True)),
                ("subject_override",    models.CharField(blank=True, max_length=255)),
                ("from_email_override", models.EmailField(blank=True)),
                ("delay_minutes",       models.PositiveIntegerField(default=0)),
                ("conditions",          models.JSONField(blank=True, default=dict)),
                ("status",              models.CharField(choices=[("active","Ativo"),("inactive","Inativo")], default="active", max_length=20)),
                ("sent_count",          models.PositiveIntegerField(default=0)),
                ("last_triggered_at",   models.DateTimeField(blank=True, null=True)),
                ("created_at",          models.DateTimeField(auto_now_add=True)),
                ("updated_at",          models.DateTimeField(auto_now=True)),
                ("template",  models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="automations", to="emails.emailtemplate")),
            ],
            options={"db_table": "email_automation", "verbose_name": "Automação de Email", "ordering": ["event"]},
        ),
        # Seed defaults
        migrations.RunPython(seed_email_defaults, migrations.RunPython.noop),
    ]
