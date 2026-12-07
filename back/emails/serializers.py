from rest_framework import serializers
from .models import EmailProvider, EmailTemplate, EmailHistory


class EmailProviderSerializer(serializers.ModelSerializer):
    smtp_password_display = serializers.SerializerMethodField()
    api_key_display       = serializers.SerializerMethodField()
    provider_type_label   = serializers.CharField(source="get_provider_type_display", read_only=True)

    class Meta:
        model  = EmailProvider
        fields = [
            "id", "name", "provider_type", "provider_type_label", "is_active",
            "smtp_host", "smtp_port", "smtp_use_tls", "smtp_username",
            "smtp_password", "smtp_password_display",
            "api_key", "api_key_display", "api_region", "webhook_secret",
            "from_email", "from_name", "reply_to",
            "max_per_minute", "max_per_day",
            "last_tested_at", "last_test_ok", "last_test_error",
            "created_at", "updated_at",
        ]
        extra_kwargs = {
            "smtp_password": {"write_only": True},
            "api_key":       {"write_only": True},
        }

    def get_smtp_password_display(self, obj):
        return "****" if obj.smtp_password else ""

    def get_api_key_display(self, obj):
        return obj.masked_api_key()


class EmailTemplateSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    status_label   = serializers.CharField(source="get_status_display",   read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = EmailTemplate
        fields = [
            "id", "name", "slug", "category", "category_label",
            "subject", "description", "html_content", "text_content",
            "variables", "language", "status", "status_label",
            "is_system", "created_at", "updated_at", "created_by_name",
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            try:
                return obj.created_by.profile.full_name or obj.created_by.email
            except Exception:
                return obj.created_by.email
        return None


class EmailTemplateListSerializer(serializers.ModelSerializer):
    """Versão leve para listagem (sem html_content)."""
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    status_label   = serializers.CharField(source="get_status_display",   read_only=True)

    class Meta:
        model  = EmailTemplate
        fields = ["id", "name", "slug", "category", "category_label", "subject",
                  "description", "variables", "language", "status", "status_label",
                  "is_system", "created_at", "updated_at"]


class EmailHistorySerializer(serializers.ModelSerializer):
    status_label  = serializers.CharField(source="get_status_display", read_only=True)
    template_name = serializers.CharField(source="template.name", read_only=True, default=None)
    delivery_time = serializers.SerializerMethodField()

    class Meta:
        model  = EmailHistory
        fields = [
            "id", "to_email", "to_name", "subject",
            "provider", "provider_message_id",
            "status", "status_label", "opens", "clicks",
            "template", "template_name",
            "sent_at", "delivered_at", "opened_at", "clicked_at", "bounced_at",
            "delivery_time", "error",
        ]

    def get_delivery_time(self, obj):
        if obj.delivered_at and obj.sent_at:
            delta = obj.delivered_at - obj.sent_at
            return int(delta.total_seconds() * 1000)
        return None


class SendEmailSerializer(serializers.Serializer):
    to           = serializers.ListField(child=serializers.EmailField(), min_length=1)
    subject      = serializers.CharField(max_length=255)
    html         = serializers.CharField(required=False, allow_blank=True)
    text         = serializers.CharField(required=False, allow_blank=True)
    template_slug = serializers.SlugField(required=False, allow_blank=True)
    context      = serializers.DictField(required=False, default=dict)
    from_email   = serializers.EmailField(required=False, allow_blank=True)
    from_name    = serializers.CharField(required=False, allow_blank=True)

    def validate(self, data):
        if not data.get("html") and not data.get("template_slug"):
            raise serializers.ValidationError("Informe 'html' ou 'template_slug'.")
        return data


class TestEmailSerializer(serializers.Serializer):
    to           = serializers.EmailField()
    template_slug = serializers.SlugField(default="boas_vindas")
    context      = serializers.DictField(required=False, default=dict)
