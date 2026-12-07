from django.contrib import admin
from django.utils.html import format_html

from .models import AgentFeedback, AgentJob, AgentRun, QuestionEmbedding


@admin.register(AgentJob)
class AgentJobAdmin(admin.ModelAdmin):
    list_display   = ('id', 'user', 'status_badge', 'progress', 'cargo_hint', 'tokens_used', 'questions_bank', 'questions_gen', 'created_at', 'completed_at')
    list_filter    = ('status', 'created_at')
    search_fields  = ('user__email', 'cargo_hint', 'edital_filename')
    readonly_fields = ('id', 'created_at', 'completed_at', 'tokens_used', 'questions_bank', 'questions_gen', 'result')
    ordering       = ('-created_at',)

    @admin.display(description='Status')
    def status_badge(self, obj):
        colors = {
            'pending': '#f59e0b',
            'running': '#3b82f6',
            'done':    '#10b981',
            'error':   '#ef4444',
        }
        color = colors.get(obj.status, '#6b7280')
        return format_html(
            '<span style="background:{};color:white;padding:2px 8px;border-radius:9999px;font-size:11px">{}</span>',
            color, obj.get_status_display(),
        )


@admin.register(AgentRun)
class AgentRunAdmin(admin.ModelAdmin):
    list_display  = ('agent_name', 'job', 'success', 'duration_ms', 'tokens_used', 'started_at')
    list_filter   = ('agent_name', 'success')
    search_fields = ('job__id',)
    ordering      = ('-started_at',)


@admin.register(AgentFeedback)
class AgentFeedbackAdmin(admin.ModelAdmin):
    list_display  = ('kind', 'question', 'user', 'processed', 'created_at')
    list_filter   = ('kind', 'processed')
    search_fields = ('user__email',)
    ordering      = ('-created_at',)
    actions       = ['mark_processed']

    @admin.action(description='Marcar como processado')
    def mark_processed(self, request, queryset):
        queryset.update(processed=True)


@admin.register(QuestionEmbedding)
class QuestionEmbeddingAdmin(admin.ModelAdmin):
    list_display  = ('question', 'model_name', 'score', 'updated_at')
    list_filter   = ('model_name',)
    ordering      = ('-score',)
    readonly_fields = ('created_at', 'updated_at')
