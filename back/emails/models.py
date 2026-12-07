"""
Módulo de Email — modelos de dados.
Suporta múltiplos providers (SMTP, Resend, SendGrid, Mailgun) via arquitetura desacoplada.
"""
import uuid
from django.db import models
from django.conf import settings


class EmailProvider(models.Model):
    """Configuração do provider de email ativo (singleton por provider_type ativo)."""

    PROVIDER_CHOICES = [
        ("smtp",      "SMTP"),
        ("resend",    "Resend"),
        ("sendgrid",  "SendGrid"),
        ("mailgun",   "Mailgun"),
        ("amazon_ses","Amazon SES"),
    ]

    id              = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name            = models.CharField(max_length=100, verbose_name="Nome")
    provider_type   = models.CharField(max_length=30, choices=PROVIDER_CHOICES, default="smtp", verbose_name="Provider")
    is_active       = models.BooleanField(default=False, verbose_name="Ativo")

    # SMTP
    smtp_host       = models.CharField(max_length=255, blank=True, default="smtp.hostinger.com")
    smtp_port       = models.PositiveIntegerField(default=587)
    smtp_use_tls    = models.BooleanField(default=True)
    smtp_username   = models.CharField(max_length=255, blank=True)
    smtp_password   = models.CharField(max_length=500, blank=True)  # armazenado simples; produção: criptografar

    # API providers (Resend / SendGrid / Mailgun)
    api_key         = models.CharField(max_length=500, blank=True)
    api_region      = models.CharField(max_length=50, blank=True, default="us-east-1")
    webhook_secret  = models.CharField(max_length=255, blank=True)

    # Remetente padrão
    from_email      = models.EmailField(default="support@nexusimulator.com")
    from_name       = models.CharField(max_length=100, default="NexusIA")
    reply_to        = models.EmailField(blank=True)

    # Limites
    max_per_minute  = models.PositiveIntegerField(default=60)
    max_per_day     = models.PositiveIntegerField(default=5000)

    last_tested_at  = models.DateTimeField(null=True, blank=True)
    last_test_ok    = models.BooleanField(null=True, blank=True)
    last_test_error = models.TextField(blank=True)

    created_at      = models.DateTimeField(auto_now_add=True)
    updated_at      = models.DateTimeField(auto_now=True)
    created_by      = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table     = "email_provider"
        verbose_name = "Provider de Email"
        ordering     = ["-is_active", "name"]

    def __str__(self):
        return f"{self.name} ({self.get_provider_type_display()})"

    def masked_api_key(self):
        if not self.api_key:
            return ""
        return self.api_key[:8] + "****" + self.api_key[-4:]

    def masked_password(self):
        if not self.smtp_password:
            return ""
        return "****"


class EmailTemplate(models.Model):
    """Templates de email com suporte a variáveis dinâmicas."""

    STATUS_CHOICES = [
        ("draft",    "Rascunho"),
        ("active",   "Ativo"),
        ("archived", "Arquivado"),
    ]
    CATEGORY_CHOICES = [
        ("auth",         "Autenticação"),
        ("system",       "Sistema"),
        ("educational",  "Educação"),
        ("marketing",    "Marketing"),
        ("financial",    "Financeiro"),
        ("notification", "Notificações"),
        ("security",     "Segurança"),
    ]
    LANGUAGE_CHOICES = [
        ("pt-BR", "Português (BR)"),
        ("en",    "English"),
    ]

    id           = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name         = models.CharField(max_length=150, verbose_name="Nome")
    slug         = models.SlugField(max_length=100, unique=True, verbose_name="Slug")
    category     = models.CharField(max_length=30, choices=CATEGORY_CHOICES, default="system")
    subject      = models.CharField(max_length=255, verbose_name="Assunto")
    description  = models.TextField(blank=True, verbose_name="Descrição")
    html_content = models.TextField(verbose_name="HTML")
    text_content = models.TextField(blank=True, verbose_name="Texto puro")
    variables    = models.JSONField(default=list, blank=True, verbose_name="Variáveis disponíveis")
    language     = models.CharField(max_length=10, choices=LANGUAGE_CHOICES, default="pt-BR")
    status       = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")
    is_system    = models.BooleanField(default=False, verbose_name="Template de sistema (não excluível)")

    created_at   = models.DateTimeField(auto_now_add=True)
    updated_at   = models.DateTimeField(auto_now=True)
    created_by   = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table     = "email_template"
        verbose_name = "Template de Email"
        ordering     = ["category", "name"]

    def __str__(self):
        return f"{self.name} [{self.slug}]"


class EmailHistory(models.Model):
    """Histórico de emails enviados."""

    STATUS_CHOICES = [
        ("sent",      "Enviado"),
        ("delivered", "Entregue"),
        ("opened",    "Aberto"),
        ("clicked",   "Clicado"),
        ("bounced",   "Rejeitado"),
        ("failed",    "Falhou"),
        ("spam",      "Spam"),
    ]

    id                  = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    to_email            = models.EmailField()
    to_name             = models.CharField(max_length=150, blank=True)
    subject             = models.CharField(max_length=255)
    template            = models.ForeignKey(EmailTemplate, null=True, blank=True, on_delete=models.SET_NULL, related_name="history_items")
    provider            = models.CharField(max_length=50, default="smtp")
    provider_message_id = models.CharField(max_length=255, blank=True)
    status              = models.CharField(max_length=20, choices=STATUS_CHOICES, default="sent")
    opens               = models.PositiveIntegerField(default=0)
    clicks              = models.PositiveIntegerField(default=0)
    sent_at             = models.DateTimeField(auto_now_add=True)
    delivered_at        = models.DateTimeField(null=True, blank=True)
    opened_at           = models.DateTimeField(null=True, blank=True)
    clicked_at          = models.DateTimeField(null=True, blank=True)
    bounced_at          = models.DateTimeField(null=True, blank=True)
    error               = models.TextField(blank=True)

    class Meta:
        db_table     = "email_history"
        verbose_name = "Histórico de Email"
        ordering     = ["-sent_at"]

    def __str__(self):
        return f"{self.to_email} — {self.subject}"


class EmailLog(models.Model):
    """Logs técnicos de envio (payload, resposta, tempo)."""

    EVENT_CHOICES = [
        ("send_attempt", "Tentativa de envio"),
        ("send_success", "Envio com sucesso"),
        ("send_failure", "Falha no envio"),
        ("delivery",     "Entregue"),
        ("bounce",       "Bounce"),
        ("open",         "Abertura"),
        ("click",        "Clique"),
        ("webhook",      "Webhook recebido"),
    ]

    id               = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    history_item     = models.ForeignKey(EmailHistory, null=True, blank=True, on_delete=models.SET_NULL, related_name="logs")
    event_type       = models.CharField(max_length=30, choices=EVENT_CHOICES)
    provider         = models.CharField(max_length=50, default="smtp")
    request_id       = models.CharField(max_length=100, blank=True)
    request_payload  = models.JSONField(default=dict, blank=True)
    response_payload = models.JSONField(default=dict, blank=True)
    http_status      = models.PositiveIntegerField(null=True, blank=True)
    duration_ms      = models.PositiveIntegerField(default=0)
    error            = models.TextField(blank=True)
    stack_trace      = models.TextField(blank=True)
    created_at       = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table     = "email_log"
        verbose_name = "Log de Email"
        ordering     = ["-created_at"]

    def __str__(self):
        return f"{self.event_type} [{self.provider}] {self.created_at:%Y-%m-%d %H:%M}"


class EmailAutomation(models.Model):
    """Automações — disparam envios em resposta a eventos do sistema."""

    STATUS_CHOICES = [
        ("active",   "Ativo"),
        ("inactive", "Inativo"),
    ]
    # Todo evento aqui precisa de alguem chamando
    # EmailService.trigger_automation("<evento>", ...) no fluxo correspondente.
    # Sem isso vira configuracao que nunca dispara.
    #
    # payment_approved e subscription_expiring ficam DE PROPOSITO sem
    # automacao: quem cuida dos dois e accounts/premium_notices.py (boas-vindas
    # ao assinar e avisos de 15/10/5/2/1 dias), com controle proprio para nao
    # repetir. Ligar automacao neles mandaria dois e-mails ao assinante.
    EVENT_CHOICES = [
        ("user_registered",    "Cadastro de usuário"),
        ("password_reset",     "Recuperação de senha"),
        # Admin definiu ou redefiniu a senha de alguem: o e-mail leva a senha.
        # Nao confundir com password_reset, que e o "esqueci minha senha".
        ("temp_password",      "Senha temporária"),
        ("new_admin",          "Novo administrador"),
        ("simulado_completed", "Simulado concluído"),
        ("invite_simulado",    "Convite para simulado"),
        ("payment_approved",   "Pagamento aprovado"),
        ("payment_declined",   "Pagamento recusado"),
        ("subscription_expiring", "Assinatura vencendo"),
        ("subscription_expired",  "Assinatura expirada"),
    ]

    id                   = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name                 = models.CharField(max_length=150)
    event                = models.CharField(max_length=50, choices=EVENT_CHOICES, unique=True)
    template             = models.ForeignKey(EmailTemplate, null=True, blank=True, on_delete=models.SET_NULL, related_name="automations")
    subject_override     = models.CharField(max_length=255, blank=True)
    from_email_override  = models.EmailField(blank=True)
    delay_minutes        = models.PositiveIntegerField(default=0)
    conditions           = models.JSONField(default=dict, blank=True)
    status               = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")
    sent_count           = models.PositiveIntegerField(default=0)
    last_triggered_at    = models.DateTimeField(null=True, blank=True)
    created_at           = models.DateTimeField(auto_now_add=True)
    updated_at           = models.DateTimeField(auto_now=True)

    class Meta:
        db_table     = "email_automation"
        verbose_name = "Automação de Email"
        ordering     = ["event"]

    def __str__(self):
        return f"{self.name} [{self.event}]"
