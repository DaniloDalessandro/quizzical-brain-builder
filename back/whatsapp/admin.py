from django.contrib import admin
from .models import EvolutionConfig, WhatsAppTemplate, WhatsAppMessage


@admin.register(EvolutionConfig)
class EvolutionConfigAdmin(admin.ModelAdmin):
    list_display = ("instance_name", "base_url", "is_active", "updated_at")
    list_filter = ("is_active",)


@admin.register(WhatsAppTemplate)
class WhatsAppTemplateAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "is_favorite", "is_active", "created_at")
    list_filter = ("category", "is_favorite", "is_active")
    search_fields = ("name", "content")


@admin.register(WhatsAppMessage)
class WhatsAppMessageAdmin(admin.ModelAdmin):
    list_display = ("recipient_phone", "recipient_name", "message_type", "status", "attempt", "created_at")
    list_filter = ("status", "message_type")
    search_fields = ("recipient_phone", "recipient_name", "content")
    readonly_fields = ("api_response",)
