from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import (
    User, Profile, UserRole, Permission, RolePermission, PasswordResetToken,
    UserEducation, AcademicFormation, Certification, Language, AuditLog, Course,
    Subscription,
    SubscriptionNotice,
)


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display  = ['name', 'course_type']
    list_filter   = ['course_type']
    search_fields = ['name']
    ordering      = ['name', 'course_type']


# ─── Inlines de perfil ────────────────────────────────────────────────────────

class UserEducationInline(admin.TabularInline):
    model = UserEducation
    extra = 0
    fields = ['type', 'course_name', 'institution', 'year_completed', 'status']
    verbose_name = 'Formação'
    verbose_name_plural = 'Formações'


class AcademicFormationInline(admin.TabularInline):
    model = AcademicFormation
    extra = 0
    fields = ['level', 'order']
    verbose_name = 'Formação Acadêmica'
    verbose_name_plural = 'Formações Acadêmicas'


class CertificationInline(admin.TabularInline):
    model = Certification
    extra = 0
    fields = ['name']
    verbose_name = 'Certificação'
    verbose_name_plural = 'Certificações'


class LanguageInline(admin.TabularInline):
    model = Language
    extra = 0
    fields = ['language']
    verbose_name = 'Idioma'
    verbose_name_plural = 'Idiomas'


# ─── Usuário ──────────────────────────────────────────────────────────────────

@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ["email", "first_name", "last_name", "is_active", "is_staff", "date_joined"]
    list_filter = ["is_active", "is_staff"]
    search_fields = ["email", "first_name", "last_name"]
    ordering = ["-date_joined"]
    fieldsets = (
        (None, {"fields": ("email", "username", "password")}),
        ("Dados Pessoais", {"fields": ("first_name", "last_name")}),
        ("Permissões", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Datas", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (None, {
            "classes": ("wide",),
            "fields": ("email", "username", "password1", "password2"),
        }),
    )


# ─── Perfil ───────────────────────────────────────────────────────────────────

@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ["full_name", "cpf", "phone", "user", "city", "state", "created_at"]
    search_fields = ["first_name", "last_name", "cpf", "user__email"]
    list_filter = ["state", "raca_cor", "education_level", "pcd"]
    raw_id_fields = ["user", "created_by", "updated_by"]
    inlines = [UserEducationInline, AcademicFormationInline, CertificationInline, LanguageInline]


# ─── Papel do Usuário (UserRole) ──────────────────────────────────────────────

@admin.register(UserRole)
class UserRoleAdmin(admin.ModelAdmin):
    list_display = ["user", "role", "created_at", "updated_at", "created_by", "updated_by"]
    list_filter = ["role"]
    search_fields = ["user__email"]
    raw_id_fields = ["user", "created_by", "updated_by"]


# ─── Permissão ────────────────────────────────────────────────────────────────

@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ["codename", "name", "created_at", "created_by"]
    search_fields = ["codename", "name"]
    raw_id_fields = ["created_by", "updated_by"]


# ─── Token de Recuperação de Senha ────────────────────────────────────────────

@admin.register(PasswordResetToken)
class PasswordResetTokenAdmin(admin.ModelAdmin):
    list_display = ["user", "token", "expires_at", "used", "created_at"]
    list_filter = ["used"]
    search_fields = ["user__email"]
    readonly_fields = ["token", "expires_at", "created_at"]
    raw_id_fields = ["user", "created_by", "updated_by"]


# ─── Permissão do Papel (RolePermission) ──────────────────────────────────────

@admin.register(RolePermission)
class RolePermissionAdmin(admin.ModelAdmin):
    list_display = ["role", "permission", "created_at", "created_by"]
    list_filter = ["role"]
    raw_id_fields = ["permission", "created_by", "updated_by"]


# ─── Formação (UserEducation) ─────────────────────────────────────────────────

@admin.register(UserEducation)
class UserEducationAdmin(admin.ModelAdmin):
    verbose_name = 'Formação'
    verbose_name_plural = 'Formações'
    list_display = ['profile', 'type', 'course_name', 'institution', 'year_completed', 'status']
    list_filter = ['type', 'status']
    search_fields = ['profile__first_name', 'profile__last_name', 'course_name', 'institution']
    ordering = ['-year_completed']
    raw_id_fields = ['profile']


# ─── Formação Acadêmica (AcademicFormation) ───────────────────────────────────

@admin.register(AcademicFormation)
class AcademicFormationAdmin(admin.ModelAdmin):
    verbose_name = 'Formação Acadêmica'
    verbose_name_plural = 'Formações Acadêmicas'
    list_display = ['profile', 'level', 'order']
    list_filter = ['level']
    search_fields = ['profile__first_name', 'profile__last_name']
    ordering = ['profile', 'order']
    raw_id_fields = ['profile']


# ─── Certificação ─────────────────────────────────────────────────────────────

@admin.register(Certification)
class CertificationAdmin(admin.ModelAdmin):
    verbose_name = 'Certificação'
    verbose_name_plural = 'Certificações'
    list_display = ['name', 'profile']
    search_fields = ['name', 'profile__first_name', 'profile__last_name']
    ordering = ['name']
    raw_id_fields = ['profile']


# ─── Idioma (Language) ────────────────────────────────────────────────────────

@admin.register(Language)
class LanguageAdmin(admin.ModelAdmin):
    verbose_name = 'Idioma'
    verbose_name_plural = 'Idiomas'
    list_display = ['profile', 'language']
    search_fields = ['language', 'profile__first_name', 'profile__last_name']
    ordering = ['language']
    raw_id_fields = ['profile']


# ─── Log de Auditoria (AuditLog) ──────────────────────────────────────────────

@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    verbose_name = 'Log de Auditoria'
    verbose_name_plural = 'Logs de Auditoria'
    list_display = ['timestamp', 'user_name', 'action', 'module', 'status', 'ip_address']
    list_filter = ['action', 'module', 'status']
    search_fields = ['user_name', 'details', 'ip_address']
    ordering = ['-timestamp']
    readonly_fields = ['timestamp', 'user', 'user_name', 'action', 'module', 'details', 'ip_address', 'status']
    raw_id_fields = ['user']

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display  = ['user', 'plan', 'status', 'starts_at', 'ends_at', 'gateway', 'will_renew', 'created_at']
    list_filter   = ['status', 'plan', 'gateway', 'will_renew']
    search_fields = ['user__email', 'gateway_subscription_id', 'plan']
    ordering      = ['-created_at']
    raw_id_fields = ['user']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(SubscriptionNotice)
class SubscriptionNoticeAdmin(admin.ModelAdmin):
    list_display  = ['subscription', 'kind', 'days_before', 'period_ends_at', 'email_sent', 'created_at']
    list_filter   = ['kind', 'days_before', 'email_sent']
    search_fields = ['subscription__user__email']
    ordering      = ['-created_at']
    raw_id_fields = ['subscription']
    readonly_fields = ['created_at', 'updated_at', 'created_by', 'updated_by']


from .models import Voucher  # noqa: E402


@admin.register(Voucher)
class VoucherAdmin(admin.ModelAdmin):
    list_display  = ('code', 'duration_months', 'status', 'used_by', 'used_at', 'revoked_at', 'created_at')
    list_filter   = ('duration_months',)
    search_fields = ('code', 'note', 'used_by__email')
    readonly_fields = ('code', 'used_by', 'used_at', 'subscription', 'revoked_at', 'revoked_by',
                       'created_at', 'updated_at', 'created_by', 'updated_by')
