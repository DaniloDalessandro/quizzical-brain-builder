from django.contrib import admin
from .models import (
    Quiz, Question, Option, QuizQuestion, QuizDiscipline, QuizLocality,
    Discipline, QuizNature, Banca, Tag, ScoringRule, ImportacaoQuestoes,
    QuizInvite, UserQuizShortcut, Participation, UserAnswer,
    Notification, GlobalNotice, GlobalNoticeDismiss,
)


# ─── Inlines ──────────────────────────────────────────────────────────────────

class OptionInline(admin.TabularInline):
    model = Option
    extra = 0
    fields = ['text', 'is_correct', 'order_index']
    ordering = ['order_index']
    verbose_name = 'Alternativa'
    verbose_name_plural = 'Alternativas'


class QuizDisciplineInline(admin.TabularInline):
    model = QuizDiscipline
    extra = 0
    fields = ['discipline', 'question_count']
    verbose_name = 'Disciplina'
    verbose_name_plural = 'Disciplinas do Simulado'


class QuizQuestionInline(admin.TabularInline):
    model = QuizQuestion
    extra = 0
    fields = ['question', 'order_index']
    ordering = ['order_index']
    verbose_name = 'Questão'
    verbose_name_plural = 'Questões do Simulado'
    raw_id_fields = ['question']


class QuizLocalityInline(admin.TabularInline):
    model = QuizLocality
    extra = 0
    fields = ['state_code', 'state_name', 'city_name', 'immediate_vacancies', 'reserve_vacancies', 'scope_type']
    verbose_name = 'Localidade'
    verbose_name_plural = 'Localidades / Vagas'


class GlobalNoticeDismissInline(admin.TabularInline):
    model = GlobalNoticeDismiss
    extra = 0
    fields = ['user', 'dismissed_at']
    readonly_fields = ['dismissed_at']
    verbose_name = 'Dispensado por'
    verbose_name_plural = 'Dispensados por'
    raw_id_fields = ['user']


# ─── Simulado (Quiz) ──────────────────────────────────────────────────────────

@admin.register(Quiz)
class SimuladoAdmin(admin.ModelAdmin):
    verbose_name = 'Simulado'
    verbose_name_plural = 'Simulados'
    list_display = ['title', 'quiz_number', 'creator', 'status', 'visibility', 'is_active', 'start_date', 'end_date', 'created_at']
    list_filter = ['status', 'visibility', 'is_active', 'scoring_mode']
    search_fields = ['title', 'creator__email', 'edital', 'orgao', 'cargo']
    ordering = ['-created_at']
    readonly_fields = ['quiz_number', 'invite_code', 'created_at', 'updated_at']
    raw_id_fields = ['creator', 'nature', 'banca', 'created_by', 'updated_by']
    inlines = [QuizDisciplineInline, QuizLocalityInline, QuizQuestionInline]
    fieldsets = (
        ('Identificação', {'fields': ('quiz_number', 'title', 'description', 'creator', 'nature', 'banca')}),
        ('Status', {'fields': ('status', 'visibility', 'is_active', 'scoring_mode')}),
        ('Concurso', {'fields': ('cargo', 'orgao', 'edital')}),
        ('Datas', {'fields': ('start_date', 'end_date', 'is_indeterminate')}),
        ('Limites', {'fields': ('time_limit_minutes', 'allowed_attempts', 'max_participants')}),
        ('Convite', {'fields': ('invite_code',)}),
        ('Auditoria', {'fields': ('created_at', 'updated_at', 'deleted_at', 'created_by', 'updated_by'), 'classes': ('collapse',)}),
    )


# ─── Questão (Question) ───────────────────────────────────────────────────────

@admin.register(Question)
class QuestaoAdmin(admin.ModelAdmin):
    verbose_name = 'Questão'
    verbose_name_plural = 'Questões'
    list_display = ['text_short', 'type', 'discipline', 'nature', 'banca', 'concurso', 'ano', 'is_active', 'created_at']
    list_filter = ['type', 'is_active', 'nature', 'discipline', 'banca', 'ano']
    search_fields = ['text', 'concurso']
    ordering = ['-created_at']
    readonly_fields = ['created_at', 'updated_at']
    raw_id_fields = ['nature', 'discipline', 'banca', 'created_by', 'updated_by']
    inlines = [OptionInline]
    fieldsets = (
        ('Conteúdo', {'fields': ('text', 'image', 'type', 'points', 'order_index')}),
        ('Classificação', {'fields': ('nature', 'discipline', 'banca', 'tags')}),
        ('Status', {'fields': ('is_active',)}),
        ('Auditoria', {'fields': ('created_at', 'updated_at', 'deleted_at', 'created_by', 'updated_by'), 'classes': ('collapse',)}),
    )

    @admin.display(description='Enunciado')
    def text_short(self, obj):
        return obj.text[:80]


# ─── Disciplina ───────────────────────────────────────────────────────────────

@admin.register(Discipline)
class DisciplinaAdmin(admin.ModelAdmin):
    verbose_name = 'Disciplina'
    verbose_name_plural = 'Disciplinas'
    list_display = ['name', 'slug', 'is_active', 'created_at']
    list_filter = ['is_active']
    search_fields = ['name', 'slug']
    ordering = ['name']
    readonly_fields = ['slug', 'created_at', 'updated_at']
    raw_id_fields = ['created_by', 'updated_by']


# ─── Natureza / Tipo (QuizNature) ─────────────────────────────────────────────

@admin.register(QuizNature)
class NaturezaAdmin(admin.ModelAdmin):
    verbose_name = 'Natureza / Tipo'
    verbose_name_plural = 'Naturezas / Tipos'
    list_display = ['name', 'color', 'is_active', 'created_at']
    list_filter = ['is_active']
    search_fields = ['name']
    ordering = ['name']
    readonly_fields = ['created_at', 'updated_at']
    raw_id_fields = ['created_by', 'updated_by']


# ─── Banca ────────────────────────────────────────────────────────────────────

@admin.register(Banca)
class BancaAdmin(admin.ModelAdmin):
    verbose_name = 'Banca'
    verbose_name_plural = 'Bancas'
    list_display = ['name', 'sigla', 'scoring_rule', 'is_active', 'created_at']
    list_filter = ['is_active']
    search_fields = ['name', 'sigla']
    ordering = ['name']
    readonly_fields = ['slug', 'created_at', 'updated_at']
    raw_id_fields = ['scoring_rule', 'created_by', 'updated_by']


# ─── Tag ──────────────────────────────────────────────────────────────────────

@admin.register(Tag)
class TagAdmin(admin.ModelAdmin):
    verbose_name = 'Tag'
    verbose_name_plural = 'Tags'
    list_display = ['name', 'slug', 'color', 'is_active', 'created_at']
    list_filter = ['is_active']
    search_fields = ['name']
    ordering = ['name']
    readonly_fields = ['slug', 'created_at', 'updated_at']
    raw_id_fields = ['created_by', 'updated_by']


# ─── Regra de Pontuação (ScoringRule) ─────────────────────────────────────────

@admin.register(ScoringRule)
class RegraAdmin(admin.ModelAdmin):
    verbose_name = 'Regra de Pontuação'
    verbose_name_plural = 'Regras de Pontuação'
    list_display = ['name', 'correct_points', 'wrong_points', 'blank_points', 'is_system', 'created_at']
    list_filter = ['is_system']
    search_fields = ['name']
    ordering = ['name']
    readonly_fields = ['created_at', 'updated_at']


# ─── Convite de Simulado (QuizInvite) ─────────────────────────────────────────

@admin.register(QuizInvite)
class ConviteAdmin(admin.ModelAdmin):
    verbose_name = 'Convite de Simulado'
    verbose_name_plural = 'Convites de Simulado'
    list_display = ['email', 'quiz', 'status', 'created_at', 'accepted_at', 'expires_at']
    list_filter = ['status']
    search_fields = ['email', 'quiz__title']
    ordering = ['-created_at']
    readonly_fields = ['token', 'created_at']
    raw_id_fields = ['quiz', 'created_by']


# ─── Atalho de Simulado (UserQuizShortcut) ────────────────────────────────────

@admin.register(UserQuizShortcut)
class AtalhoAdmin(admin.ModelAdmin):
    verbose_name = 'Atalho de Simulado'
    verbose_name_plural = 'Atalhos de Simulado (Meus Simulados)'
    list_display = ['user', 'quiz', 'created_at']
    search_fields = ['user__email', 'quiz__title']
    ordering = ['-created_at']
    raw_id_fields = ['user', 'quiz', 'created_by', 'updated_by']


# ─── Participação ─────────────────────────────────────────────────────────────

@admin.register(Participation)
class ParticipacaoAdmin(admin.ModelAdmin):
    verbose_name = 'Participação'
    verbose_name_plural = 'Participações'
    list_display = ['user', 'quiz', 'attempt_number', 'score', 'total_points', 'completed', 'start_time', 'end_time']
    list_filter = ['completed']
    search_fields = ['user__email', 'quiz__title']
    ordering = ['-start_time']
    readonly_fields = ['start_time', 'created_at', 'updated_at']
    raw_id_fields = ['user', 'quiz', 'created_by', 'updated_by']


# ─── Resposta (UserAnswer) ────────────────────────────────────────────────────

@admin.register(UserAnswer)
class RespostaAdmin(admin.ModelAdmin):
    verbose_name = 'Resposta'
    verbose_name_plural = 'Respostas'
    list_display = ['participation', 'question_short', 'selected_option', 'is_correct', 'answered_at']
    list_filter = ['is_correct']
    search_fields = ['participation__user__email']
    ordering = ['-answered_at']
    raw_id_fields = ['participation', 'question', 'selected_option']

    @admin.display(description='Questão')
    def question_short(self, obj):
        return obj.question.text[:60]


# ─── Notificação ──────────────────────────────────────────────────────────────

@admin.register(Notification)
class NotificacaoAdmin(admin.ModelAdmin):
    verbose_name = 'Notificação'
    verbose_name_plural = 'Notificações'
    list_display = ['user', 'type', 'title', 'is_read', 'created_at']
    list_filter = ['type', 'is_read']
    search_fields = ['user__email', 'title']
    ordering = ['-created_at']
    readonly_fields = ['created_at']
    raw_id_fields = ['user', 'invite']


# ─── Aviso Global (GlobalNotice) ──────────────────────────────────────────────

@admin.register(GlobalNotice)
class AvisoGlobalAdmin(admin.ModelAdmin):
    verbose_name = 'Aviso Global'
    verbose_name_plural = 'Avisos Globais'
    list_display = ['title', 'notice_type', 'priority', 'is_active', 'starts_at', 'ends_at', 'created_at']
    list_filter = ['notice_type', 'priority', 'is_active']
    search_fields = ['title', 'message']
    ordering = ['-created_at']
    readonly_fields = ['created_at', 'updated_at']
    raw_id_fields = ['created_by', 'updated_by']
    inlines = [GlobalNoticeDismissInline]


# ─── Importação de questões em lote ───────────────────────────────────────────

@admin.register(ImportacaoQuestoes)
class ImportacaoQuestoesAdmin(admin.ModelAdmin):
    list_display = ['arquivo_nome', 'status', 'total', 'total_inseridas', 'total_ignoradas', 'total_erros', 'criado_por', 'criado_em']
    list_filter = ['status']
    search_fields = ['arquivo_nome', 'criado_por__email']
    ordering = ['-criado_em']
    raw_id_fields = ['criado_por', 'atualizado_por']

    # Histórico: só leitura. Desfazer é pela tela de Perguntas.
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
