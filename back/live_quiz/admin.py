from django.contrib import admin
from .models import LiveQuiz, LiveQuizInvite, LiveQuizQuestion, LiveQuizParticipant, LiveQuizAnswer


@admin.register(LiveQuiz)
class LiveQuizAdmin(admin.ModelAdmin):
    list_display = ["name", "creator", "status", "question_count", "advance_mode", "join_code", "created_at"]
    list_filter = ["status", "advance_mode"]
    search_fields = ["name", "creator__email"]
    readonly_fields = [
        "join_code", "current_question_index", "question_started_at",
        "question_ends_at", "started_at", "ended_at", "created_at", "updated_at",
    ]


@admin.register(LiveQuizParticipant)
class LiveQuizParticipantAdmin(admin.ModelAdmin):
    list_display = ["user", "quiz", "score", "correct_count", "speed_bonus_count",
                    "correct_time_sum", "is_connected", "is_removed", "joined_at"]
    list_filter = ["is_connected", "is_removed"]
    search_fields = ["user__email", "quiz__name"]
    readonly_fields = ["joined_at", "removed_at"]


@admin.register(LiveQuizAnswer)
class LiveQuizAnswerAdmin(admin.ModelAdmin):
    list_display = ["participant", "live_question", "is_correct", "points_awarded",
                    "speed_bonus", "is_fastest_correct", "time_taken_ms"]
    list_filter = ["is_correct", "is_fastest_correct"]


@admin.register(LiveQuizQuestion)
class LiveQuizQuestionAdmin(admin.ModelAdmin):
    list_display = ["quiz", "order", "question"]
    ordering = ["quiz", "order"]


@admin.register(LiveQuizInvite)
class LiveQuizInviteAdmin(admin.ModelAdmin):
    list_display = ["quiz", "user", "joined_at", "created_at"]
