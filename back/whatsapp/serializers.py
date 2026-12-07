from rest_framework import serializers
from .models import EvolutionConfig, WhatsAppTemplate, WhatsAppMessage


class EvolutionConfigSerializer(serializers.ModelSerializer):
    api_key = serializers.CharField(write_only=True, required=False)
    api_key_masked = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = EvolutionConfig
        fields = [
            "id", "base_url", "api_key", "api_key_masked", "instance_name",
            "is_active",
            "min_interval_seconds", "max_interval_seconds",
            "max_per_minute", "max_per_hour", "max_per_day",
            "max_retries", "timeout_seconds",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "api_key_masked"]

    def get_api_key_masked(self, obj):
        if not obj.api_key:
            return ""
        visible = min(4, len(obj.api_key))
        return obj.api_key[:visible] + "*" * (len(obj.api_key) - visible)

    def update(self, instance, validated_data):
        # Nao sobrescreve api_key se nao foi enviada
        if "api_key" not in validated_data or not validated_data["api_key"]:
            validated_data.pop("api_key", None)
        return super().update(instance, validated_data)


class WhatsAppTemplateSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = WhatsAppTemplate
        fields = [
            "id", "name", "category", "content", "is_favorite", "is_active",
            "created_by", "created_by_name", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_by_name", "created_at", "updated_at"]

    def get_created_by_name(self, obj):
        if not obj.created_by:
            return None
        profile = getattr(obj.created_by, "profile", None)
        if profile:
            return profile.full_name or obj.created_by.email
        return obj.created_by.email

    def create(self, validated_data):
        request = self.context.get("request")
        if request and request.user and request.user.is_authenticated:
            validated_data["created_by"] = request.user
        return super().create(validated_data)


class WhatsAppMessageSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    type_display = serializers.CharField(source="get_message_type_display", read_only=True)
    template_name = serializers.SerializerMethodField(read_only=True)
    operator_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = WhatsAppMessage
        fields = [
            "id", "recipient", "recipient_phone", "recipient_name",
            "content", "template", "template_name",
            "message_type", "type_display",
            "status", "status_display",
            "evolution_message_id",
            "error_message", "attempt", "max_attempts",
            "scheduled_at", "sent_at",
            "operator", "operator_name",
            "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "status", "status_display", "evolution_message_id",
            "error_message", "attempt", "sent_at", "created_at", "updated_at",
            "template_name", "operator_name", "type_display",
        ]

    def get_template_name(self, obj):
        return obj.template.name if obj.template else None


    def get_operator_name(self, obj):
        if not obj.operator:
            return None
        profile = getattr(obj.operator, "profile", None)
        if profile:
            return profile.full_name or obj.operator.email
        return obj.operator.email


class SendManualMessageSerializer(serializers.Serializer):
    """Serializer para envio manual de mensagem."""
    user_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=False,
    )
    send_to_all = serializers.BooleanField(required=False, default=False)
    content = serializers.CharField(min_length=1, max_length=4096)
    template_id = serializers.UUIDField(required=False, allow_null=True)
    # Imagens no meio do texto: {"1": "<media_id>"} para cada marcador [imagem 1].
    images = serializers.DictField(child=serializers.UUIDField(), required=False, default=dict)

    def validate(self, attrs):
        from .models import WhatsAppMedia
        from .services import IMAGE_TOKEN_RE

        used = {m.group(1) for m in IMAGE_TOKEN_RE.finditer(attrs.get("content", ""))}
        images = {k: str(v) for k, v in (attrs.get("images") or {}).items() if k in used}
        missing = sorted(used - set(images), key=int)
        if missing:
            raise serializers.ValidationError(
                f"Marcador sem imagem anexada: {', '.join(f'[imagem {n}]' for n in missing)}."
            )
        if images:
            found = set(
                str(pk) for pk in WhatsAppMedia.objects.filter(pk__in=images.values()).values_list("pk", flat=True)
            )
            if set(images.values()) - found:
                raise serializers.ValidationError("Imagem anexada nao encontrada. Anexe de novo.")
        attrs["images"] = images

        send_to_all = attrs.get("send_to_all", False)
        user_ids = attrs.get("user_ids")

        if not send_to_all and not user_ids:
            raise serializers.ValidationError(
                "Informe ao menos um destinatario ou use send_to_all=true."
            )

        if not send_to_all and user_ids:
            from django.contrib.auth import get_user_model
            User = get_user_model()
            found = User.objects.filter(pk__in=[str(uid) for uid in user_ids]).count()
            if found == 0:
                raise serializers.ValidationError("Nenhum usuario valido encontrado.")

        return attrs
