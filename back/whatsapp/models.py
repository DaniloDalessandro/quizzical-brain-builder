import uuid
from django.db import models
from django.conf import settings


class EvolutionConfig(models.Model):
    """Configuracao da Evolution API (singleton por instancia)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    base_url = models.URLField(verbose_name="URL base", help_text="Ex: http://evolution-api:8080")
    api_key = models.CharField(max_length=255, verbose_name="API Key")
    instance_name = models.CharField(max_length=100, verbose_name="Nome da instancia")
    is_active = models.BooleanField(default=True, verbose_name="Ativo")
    # Limites de envio
    min_interval_seconds = models.PositiveIntegerField(default=8, verbose_name="Intervalo minimo (seg)")
    max_interval_seconds = models.PositiveIntegerField(default=25, verbose_name="Intervalo maximo (seg)")
    max_per_minute = models.PositiveIntegerField(default=6, verbose_name="Max por minuto")
    max_per_hour = models.PositiveIntegerField(default=100, verbose_name="Max por hora")
    max_per_day = models.PositiveIntegerField(default=500, verbose_name="Max por dia")
    max_retries = models.PositiveIntegerField(default=3, verbose_name="Max retries")
    timeout_seconds = models.PositiveIntegerField(default=30, verbose_name="Timeout (seg)")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "whatsapp_evolution_config"
        verbose_name = "Configuracao Evolution API"
        verbose_name_plural = "Configuracoes Evolution API"

    def __str__(self):
        return f"{self.instance_name} ({self.base_url})"


class WhatsAppTemplate(models.Model):
    """Templates de mensagem reutilizaveis com suporte a variaveis dinamicas."""

    CATEGORY_CHOICES = [
        ("geral", "Geral"),
        ("boas_vindas", "Boas-vindas"),
        ("simulado", "Simulado"),
        ("pagamento", "Pagamento"),
        ("lembrete", "Lembrete"),
        ("resultado", "Resultado"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150, verbose_name="Nome")
    category = models.CharField(
        max_length=30, choices=CATEGORY_CHOICES, default="geral", verbose_name="Categoria"
    )
    content = models.TextField(verbose_name="Conteudo")
    is_favorite = models.BooleanField(default=False, verbose_name="Favorito")
    is_active = models.BooleanField(default=True, verbose_name="Ativo")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Criado por",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "whatsapp_template"
        ordering = ["-is_favorite", "category", "name"]
        verbose_name = "Template de Mensagem"
        verbose_name_plural = "Templates de Mensagem"

    def __str__(self):
        return self.name


class WhatsAppMessage(models.Model):
    """Registro de todas as mensagens enviadas / na fila."""

    STATUS_PENDING = "pending"
    STATUS_QUEUED = "queued"
    STATUS_SENDING = "sending"
    STATUS_SENT = "sent"
    STATUS_FAILED = "failed"
    STATUS_CANCELLED = "cancelled"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pendente"),
        (STATUS_QUEUED, "Na fila"),
        (STATUS_SENDING, "Enviando"),
        (STATUS_SENT, "Enviado"),
        (STATUS_FAILED, "Erro"),
        (STATUS_CANCELLED, "Cancelado"),
    ]

    TYPE_MANUAL = "manual"
    TYPE_AUTOMATION = "automation"
    TYPE_BULK = "bulk"

    TYPE_CHOICES = [
        (TYPE_MANUAL, "Manual"),
        (TYPE_AUTOMATION, "Automatico"),
        (TYPE_BULK, "Envio em lote"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="whatsapp_messages",
        verbose_name="Destinatario",
    )
    recipient_phone = models.CharField(max_length=30, verbose_name="Telefone/WhatsApp")
    recipient_name = models.CharField(max_length=200, blank=True, verbose_name="Nome destinatario")
    content = models.TextField(verbose_name="Conteudo enviado")
    template = models.ForeignKey(
        WhatsAppTemplate,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="messages",
        verbose_name="Template usado",
    )
    message_type = models.CharField(
        max_length=20, choices=TYPE_CHOICES, default=TYPE_MANUAL, verbose_name="Tipo"
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING, db_index=True, verbose_name="Status"
    )
    # Evolution API response
    evolution_message_id = models.CharField(max_length=255, blank=True, verbose_name="ID Evolution API")
    api_response = models.JSONField(null=True, blank=True, verbose_name="Resposta API")
    error_message = models.TextField(blank=True, verbose_name="Mensagem de erro")
    # Mensagem com imagens no meio do texto: enviada em partes, na ordem.
    # Cada item: {"type": "text", "text": "..."} ou
    # {"type": "image", "media_id": "<uuid>", "caption": "..."}. Vazio = texto simples.
    parts = models.JSONField(default=list, blank=True, verbose_name="Partes da mensagem")
    parts_sent = models.PositiveSmallIntegerField(
        default=0, verbose_name="Partes ja enviadas",
        help_text="Numa nova tentativa, o envio continua da proxima parte (nao repete o que ja foi).",
    )
    # Retry control
    attempt = models.PositiveSmallIntegerField(default=0, verbose_name="Tentativa")
    max_attempts = models.PositiveSmallIntegerField(default=3, verbose_name="Max tentativas")
    scheduled_at = models.DateTimeField(null=True, blank=True, verbose_name="Agendado para")
    sent_at = models.DateTimeField(null=True, blank=True, verbose_name="Enviado em")
    # Audit
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="whatsapp_sent",
        verbose_name="Operador",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "whatsapp_message"
        ordering = ["-created_at"]
        verbose_name = "Mensagem WhatsApp"
        verbose_name_plural = "Mensagens WhatsApp"
        indexes = [
            models.Index(fields=["status", "scheduled_at"]),
            models.Index(fields=["recipient_phone"]),
        ]

    def __str__(self):
        return f"{self.recipient_phone} | {self.get_status_display()} | {self.created_at:%Y-%m-%d %H:%M}"


class WhatsAppMedia(models.Model):
    """Imagem anexada a uma mensagem manual (marcador [imagem N] no texto).

    O arquivo fica no banco e vai em base64 para a Evolution API, sem depender
    de URL pública nem do volume /media.
    """

    ALLOWED_TYPES = ("image/jpeg", "image/png", "image/webp", "image/gif")
    MAX_SIZE = 5 * 1024 * 1024  # 5 MB (limite do WhatsApp para imagem)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    file_name = models.CharField(max_length=255, verbose_name="Nome do arquivo")
    content_type = models.CharField(max_length=100, verbose_name="Tipo")
    size = models.PositiveIntegerField(verbose_name="Tamanho (bytes)")
    data = models.BinaryField(verbose_name="Conteudo")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado em")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+", verbose_name="Criado por",
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+", verbose_name="Atualizado por",
    )

    class Meta:
        db_table = "whatsapp_media"
        ordering = ["-created_at"]
        verbose_name = "Midia WhatsApp"
        verbose_name_plural = "Midias WhatsApp"

    def __str__(self):
        return f"{self.file_name} ({self.size} bytes)"
