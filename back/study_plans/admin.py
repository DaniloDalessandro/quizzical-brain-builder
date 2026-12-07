from django.contrib import admin
from .models import StudyPlan, StudyPlanDiscipline, StudyPlanTopic


class StudyPlanDisciplineInline(admin.TabularInline):
    model = StudyPlanDiscipline
    extra = 0
    show_change_link = True


@admin.register(StudyPlan)
class StudyPlanAdmin(admin.ModelAdmin):
    list_display = ['title', 'user', 'cargo', 'total_hours', 'generated_at', 'is_active']
    list_filter  = ['is_active', 'generated_at']
    search_fields = ['title', 'cargo', 'user__email']
    inlines = [StudyPlanDisciplineInline]


class StudyPlanTopicInline(admin.TabularInline):
    model = StudyPlanTopic
    extra = 0


@admin.register(StudyPlanDiscipline)
class StudyPlanDisciplineAdmin(admin.ModelAdmin):
    list_display = ['name', 'plan', 'priority', 'total_hours', 'from_edital']
    inlines = [StudyPlanTopicInline]
