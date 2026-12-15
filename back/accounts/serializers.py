import logging
import re
from rest_framework import serializers

logger = logging.getLogger(__name__)
from .avatars import CATALOG_URLS, DEFAULT_AVATAR
from .models import (
    User, Profile, UserEducation, UserRole, Permission, RolePermission,
    AcademicFormation, Certification, Language, Course, Curso, NivelFormacao, GrauAcademico,
    EDUCATION_LEVELS, RACA_COR_CHOICES, NIVEL_TO_EDUCATION_LEVEL, GRAU_TO_EDUCATION_LEVEL,
    SIGNUP_PLAN_CHOICES, SIGNUP_PLAN_FREE,
)


# ── Course serializer ─────────────────────────────────────────────────────────

class CourseSerializer(serializers.ModelSerializer):
    label = serializers.SerializerMethodField()

    class Meta:
        model  = Course
        fields = ['id', 'name', 'course_type', 'label']

    def get_label(self, obj):
        return f"{obj.name} ({obj.course_type})"


# ── Curso (catálogo) serializers ───────────────────────────────────────────────

class CursoAutocompleteSerializer(serializers.ModelSerializer):
    """Serializer leve para autocomplete."""
    nivel_display = serializers.CharField(source='get_nivel_formacao_display', read_only=True)
    grau_display  = serializers.CharField(source='get_grau_academico_display', read_only=True)

    class Meta:
        model  = Curso
        fields = ['id', 'nome', 'nivel_formacao', 'nivel_display', 'grau_academico', 'grau_display']


class CursoAdminSerializer(serializers.ModelSerializer):
    """Serializer completo para CRUD admin."""
    nivel_display   = serializers.CharField(source='get_nivel_formacao_display', read_only=True)
    grau_display    = serializers.CharField(source='get_grau_academico_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = Curso
        fields = [
            'id', 'nome', 'nivel_formacao', 'nivel_display', 'grau_academico', 'grau_display', 'ativo',
            'created_at', 'updated_at', 'created_by_name', 'updated_by_name',
        ]
        read_only_fields = [
            'id', 'nivel_display', 'grau_display',
            'created_at', 'updated_at', 'created_by_name', 'updated_by_name',
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None

    def validate(self, attrs):
        from .models import _normalize_nome
        nome  = attrs.get('nome',           getattr(self.instance, 'nome', ''))
        nivel = attrs.get('nivel_formacao', getattr(self.instance, 'nivel_formacao', ''))
        grau  = attrs.get('grau_academico', getattr(self.instance, 'grau_academico', ''))
        # grau só se aplica a SUPERIOR; normaliza para string vazia nos demais
        if nivel != NivelFormacao.SUPERIOR:
            grau = ''
        nome_norm = _normalize_nome(nome)
        qs = Curso.objects.filter(nome_normalizado=nome_norm, nivel_formacao=nivel, grau_academico=grau)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            sufixo = f' ({GrauAcademico(grau).label})' if grau else ''
            raise serializers.ValidationError({
                'nome': f'Já existe um curso com este nome para "{nivel}{sufixo}".',
            })
        return attrs


# ── Academic / Profile serializers ────────────────────────────────────────────

class AcademicFormationSerializer(serializers.ModelSerializer):
    level_display  = serializers.CharField(source='get_level_display', read_only=True)
    curso_nome     = serializers.CharField(source='curso.nome', read_only=True, allow_null=True)
    curso_nivel    = serializers.CharField(source='curso.nivel_formacao', read_only=True, allow_null=True)
    nivel_display  = serializers.CharField(source='curso.get_nivel_formacao_display', read_only=True, allow_null=True)

    class Meta:
        model  = AcademicFormation
        fields = [
            'id', 'level', 'level_display', 'course_name',
            'curso', 'curso_nome', 'curso_nivel', 'nivel_display',
            'order', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'level_display', 'curso_nome', 'curso_nivel', 'nivel_display', 'created_at', 'updated_at']


class CertificationSerializer(serializers.ModelSerializer):
    class Meta:
        model  = Certification
        fields = ['id', 'name', 'created_at']
        read_only_fields = ['id', 'created_at']


class LanguageSerializer(serializers.ModelSerializer):
    class Meta:
        model  = Language
        fields = ['id', 'language', 'created_at']
        read_only_fields = ['id', 'created_at']


# ── Existing serializers ───────────────────────────────────────────────────────

class UserEducationSerializer(serializers.ModelSerializer):
    type_display   = serializers.CharField(source='get_type_display',   read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model  = UserEducation
        fields = [
            "id", "type", "type_display", "course_name", "institution",
            "year_completed", "status", "status_display", "created_at",
        ]
        read_only_fields = ["id", "type_display", "status_display", "created_at"]


class ProfileSerializer(serializers.ModelSerializer):
    full_name            = serializers.CharField(read_only=True)
    education_level_display = serializers.CharField(source='get_education_level_display', read_only=True)
    academic_formations = AcademicFormationSerializer(many=True, read_only=True)
    certifications      = CertificationSerializer(many=True, read_only=True)
    languages           = LanguageSerializer(many=True, read_only=True)
    raca_cor_display    = serializers.CharField(source='get_raca_cor_display', read_only=True)
    course              = CourseSerializer(read_only=True)
    course_id           = serializers.PrimaryKeyRelatedField(
        queryset=Course.objects.all(), source='course', write_only=True,
        required=False, allow_null=True,
    )

    class Meta:
        model  = Profile
        fields = [
            "id", "first_name", "last_name", "full_name",
            "cpf", "phone", "whatsapp", "avatar_url",
            "birth_date", "city", "state",
            "is_mesario", "is_jurado", "is_military",
            "pcd", "raca_cor", "raca_cor_display",
            "education_level", "education_level_display",
            "course", "course_id",
            "academic_formations", "certifications", "languages",
            "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "full_name", "education_level_display", "raca_cor_display",
            "course", "academic_formations", "certifications", "languages",
            "created_at", "updated_at",
        ]


class UserRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserRole
        fields = ["id", "role"]


class MeSerializer(serializers.ModelSerializer):
    profile               = serializers.SerializerMethodField()
    roles                 = serializers.SerializerMethodField()
    trial_ends_at           = serializers.DateTimeField(read_only=True)
    trial_is_active         = serializers.BooleanField(read_only=True)
    trial_days_remaining    = serializers.IntegerField(read_only=True)
    has_platform_access     = serializers.BooleanField(read_only=True)
    has_active_subscription = serializers.BooleanField(read_only=True)
    can_access_simulados    = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "email", "profile", "roles",
            "trial_ends_at", "trial_is_active", "trial_days_remaining",
            "has_platform_access", "has_active_subscription", "can_access_simulados", "signup_plan",
        ]

    def get_profile(self, obj):
        try:
            from accounts.models import Profile as ProfileModel
            # Usa o profile pré-carregado via select_related (evita query extra)
            try:
                profile = obj.profile
            except Exception:
                profile, _ = ProfileModel.objects.get_or_create(
                    user=obj,
                    defaults=dict(
                        first_name=obj.first_name or obj.email.split('@')[0],
                        last_name=obj.last_name or '',
                        # CPF é único: vazio ('') conflita entre perfis; nulo não
                        cpf=None,
                        phone='',
                    ),
                )
            return ProfileSerializer(profile).data
        except Exception:
            logger.warning("Erro ao serializar profile do usuário %s", obj.pk, exc_info=True)
            return None

    def get_roles(self, obj):
        # Usa prefetch cache quando disponível (evita query extra por request)
        roles = [r.role for r in obj.roles.all()]
        if obj.is_superuser and "admin" not in roles:
            roles.append("admin")
        if "admin" in roles:
            return ["admin"]
        if "creator" in roles:
            return ["creator"]
        return ["participant"]


# ── Registration ───────────────────────────────────────────────────────────────

class RegisterSerializer(serializers.Serializer):
    # Dados pessoais
    first_name      = serializers.CharField(max_length=150)
    last_name       = serializers.CharField(max_length=150)
    cpf             = serializers.CharField(max_length=14)
    email           = serializers.EmailField()
    phone           = serializers.CharField(max_length=20)
    password        = serializers.CharField(write_only=True, min_length=6)
    birth_date      = serializers.DateField(required=False, allow_null=True)
    state           = serializers.CharField(max_length=2, required=False, allow_blank=True)
    city            = serializers.CharField(max_length=100, required=False, allow_blank=True)

    # Formação acadêmica
    education_level     = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    academic_formations = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    certifications      = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    languages           = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    professional        = serializers.DictField(required=False, default=dict)

    # Avatar (opcional - usa padrão se não informado)
    avatar_url = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    # Critérios adicionais
    is_mesario  = serializers.BooleanField(default=False)
    is_jurado   = serializers.BooleanField(default=False)
    is_military = serializers.BooleanField(default=False)
    pcd         = serializers.BooleanField(default=False)
    raca_cor    = serializers.ChoiceField(
        choices=[c[0] for c in RACA_COR_CHOICES],
        default='nao_informado',
        required=False,
    )

    # Curso da base nacional
    course_id = serializers.PrimaryKeyRelatedField(
        queryset=Course.objects.all(), source='course', required=False, allow_null=True,
    )

    # Plano escolhido no cadastro
    signup_plan = serializers.ChoiceField(
        choices=[c[0] for c in SIGNUP_PLAN_CHOICES],
        default='',
        required=False,
        allow_blank=True,
    )

    # Backward compat com campo antigo
    education_type = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    course_name    = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Este e-mail já está em uso.")
        return value.lower()

    def validate_cpf(self, value):
        digits = re.sub(r'\D', '', value)
        if len(digits) != 11:
            raise serializers.ValidationError("CPF deve conter 11 dígitos.")
        if len(set(digits)) == 1:
            raise serializers.ValidationError("CPF inválido.")
        if Profile.objects.filter(cpf=digits).exists():
            raise serializers.ValidationError("Este CPF já está cadastrado.")
        return digits

    def validate_phone(self, value):
        digits = re.sub(r'\D', '', value)
        if len(digits) not in (10, 11):
            raise serializers.ValidationError("Telefone deve ter 10 ou 11 dígitos.")
        return digits

    def validate_avatar_url(self, value):
        if value and value not in CATALOG_URLS:
            raise serializers.ValidationError(
                "Avatar inválido. Selecione um avatar da galeria oficial."
            )
        return value or None

    def create(self, validated_data):
        education_level     = validated_data.pop('education_level', '') or ''
        academic_formations = validated_data.pop('academic_formations', [])
        certifications_data = validated_data.pop('certifications', [])
        languages_data      = validated_data.pop('languages', [])
        avatar_url          = validated_data.pop('avatar_url', None) or DEFAULT_AVATAR["url"]
        course              = validated_data.pop('course', None)
        signup_plan         = validated_data.pop('signup_plan', '') or ''
        # backward compat
        validated_data.pop('professional', None)
        validated_data.pop('education_type', None)
        validated_data.pop('course_name', None)

        user = User.objects.create_user(
            email       = validated_data['email'],
            username    = validated_data['email'],
            password    = validated_data['password'],
            first_name  = validated_data['first_name'],
            last_name   = validated_data['last_name'],
            signup_plan = signup_plan,
        )

        profile = Profile.objects.create(
            user            = user,
            first_name      = validated_data['first_name'],
            last_name       = validated_data['last_name'],
            cpf             = validated_data['cpf'],
            phone           = validated_data.get('phone', ''),
            birth_date      = validated_data.get('birth_date'),
            city            = validated_data.get('city', ''),
            state           = validated_data.get('state', ''),
            is_mesario      = validated_data.get('is_mesario', False),
            is_jurado       = validated_data.get('is_jurado', False),
            is_military     = validated_data.get('is_military', False),
            pcd             = validated_data.get('pcd', False),
            raca_cor        = validated_data.get('raca_cor', 'nao_informado'),
            education_level = education_level,
            avatar_url      = avatar_url,
            course          = course,
            created_by      = user,
            updated_by      = user,
        )

        UserRole.objects.create(
            user=user, role=UserRole.ROLE_PARTICIPANT,
            created_by=user, updated_by=user,
        )

        # Formações acadêmicas
        for i, af in enumerate(academic_formations):
            curso_id      = af.get('curso_id') or af.get('curso')
            nivel_formacao = af.get('nivel_formacao')
            level          = af.get('level', '')
            course_name    = af.get('course_name', '')

            curso_obj = None
            if curso_id:
                try:
                    curso_obj = Curso.objects.get(pk=curso_id, ativo=True)
                    # Deriva level do catálogo se não veio no payload
                    if not level:
                        grau = curso_obj.grau_academico
                        if grau:
                            level = GRAU_TO_EDUCATION_LEVEL.get(grau, '')
                        if not level:
                            level = NIVEL_TO_EDUCATION_LEVEL.get(curso_obj.nivel_formacao, '')
                    if not course_name:
                        course_name = curso_obj.nome
                except Curso.DoesNotExist:
                    pass
            elif nivel_formacao:
                level = NIVEL_TO_EDUCATION_LEVEL.get(nivel_formacao, level)

            if not level and not curso_obj:
                continue

            AcademicFormation.objects.create(
                profile     = profile,
                level       = level,
                course_name = course_name,
                curso       = curso_obj,
                order       = i,
            )

        # Certificações
        for cert in certifications_data:
            if not cert.get('name'):
                continue
            Certification.objects.create(
                profile = profile,
                name    = cert.get('name', ''),
            )

        # Idiomas
        for lang in languages_data:
            if not lang.get('language'):
                continue
            Language.objects.create(
                profile  = profile,
                language = lang.get('language', ''),
            )

        return user


class UserAdminCreateSerializer(serializers.Serializer):
    first_name      = serializers.CharField(max_length=150)
    last_name       = serializers.CharField(max_length=150)
    cpf             = serializers.CharField(max_length=14)
    email           = serializers.EmailField()
    phone           = serializers.CharField(max_length=20, required=False, allow_blank=True)
    is_active       = serializers.BooleanField(default=True)
    birth_date      = serializers.DateField(required=False, allow_null=True)
    is_mesario      = serializers.BooleanField(default=False)
    is_jurado       = serializers.BooleanField(default=False)
    is_military     = serializers.BooleanField(default=False)
    pcd             = serializers.BooleanField(default=False)
    raca_cor        = serializers.ChoiceField(
        choices=[c[0] for c in RACA_COR_CHOICES],
        default='nao_informado',
        required=False,
    )
    roles           = serializers.ListField(
        child=serializers.ChoiceField(choices=[UserRole.ROLE_ADMIN, UserRole.ROLE_PARTICIPANT]),
        required=False, allow_empty=True,
    )
    education_type  = serializers.ChoiceField(
        choices=[c[0] for c in UserEducation.EDUCATION_TYPES],
        required=False, allow_blank=True, allow_null=True,
    )
    course_name     = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Este e-mail já está em uso.")
        return value.lower()

    def validate_cpf(self, value):
        digits = re.sub(r'\D', '', value)
        if len(digits) != 11:
            raise serializers.ValidationError("CPF deve conter 11 dígitos.")
        if len(set(digits)) == 1:
            raise serializers.ValidationError("CPF inválido.")
        if Profile.objects.filter(cpf=digits).exists():
            raise serializers.ValidationError("Este CPF já está cadastrado.")
        return digits

    def validate_phone(self, value):
        if not value:
            return ""
        digits = re.sub(r'\D', '', value)
        if len(digits) not in (10, 11):
            raise serializers.ValidationError("Telefone deve ter 10 ou 11 dígitos.")
        return digits

    def validate_roles(self, value):
        roles = value or [UserRole.ROLE_PARTICIPANT]
        return [UserRole.ROLE_ADMIN] if UserRole.ROLE_ADMIN in roles else [UserRole.ROLE_PARTICIPANT]

    def create(self, validated_data):
        if 'password' not in validated_data:
            raise serializers.ValidationError({'password': 'Este campo é obrigatório.'})
        education_type = validated_data.pop("education_type", None)
        course_name    = validated_data.pop("course_name", "")
        roles          = validated_data.pop("roles", [UserRole.ROLE_PARTICIPANT])
        is_active      = validated_data.pop("is_active", True)

        user = User.objects.create_user(
            email      = validated_data["email"],
            username   = validated_data["email"],
            password   = validated_data["password"],
            first_name = validated_data["first_name"],
            last_name  = validated_data["last_name"],
            is_active  = is_active,
            is_staff   = UserRole.ROLE_ADMIN in roles,
        )

        Profile.objects.create(
            user        = user,
            first_name  = validated_data["first_name"],
            last_name   = validated_data["last_name"],
            cpf         = validated_data["cpf"],
            phone       = validated_data.get("phone", ""),
            birth_date  = validated_data.get("birth_date"),
            is_mesario  = validated_data.get("is_mesario", False),
            is_jurado   = validated_data.get("is_jurado", False),
            is_military = validated_data.get("is_military", False),
            pcd         = validated_data.get("pcd", False),
            raca_cor    = validated_data.get("raca_cor", "nao_informado"),
            created_by  = self.context.get("request").user if self.context.get("request") else None,
            updated_by  = self.context.get("request").user if self.context.get("request") else None,
        )

        actor = self.context.get("request").user if self.context.get("request") else user
        for role in roles:
            UserRole.objects.create(user=user, role=role, created_by=actor, updated_by=actor)

        if education_type:
            UserEducation.objects.create(
                profile     = user.profile,
                type        = education_type,
                course_name = course_name or "",
                institution = "",
                status      = "concluido",
            )

        return user


class ProfileUpdateSerializer(serializers.ModelSerializer):
    course_id = serializers.PrimaryKeyRelatedField(
        queryset=Course.objects.all(), source='course', required=False, allow_null=True,
    )

    class Meta:
        model  = Profile
        fields = [
            "first_name", "last_name", "phone", "whatsapp", "avatar_url",
            "birth_date", "city", "state",
            "is_mesario", "is_jurado", "is_military",
            "pcd", "raca_cor",
            "education_level",
            "course_id",
        ]

    def validate_avatar_url(self, value):
        if value and value not in CATALOG_URLS:
            raise serializers.ValidationError(
                "Avatar inválido. Selecione um avatar da galeria oficial."
            )
        return value or DEFAULT_AVATAR["url"]


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = ["id", "codename", "name", "description"]
        read_only_fields = ["id"]


class RolePermissionSerializer(serializers.ModelSerializer):
    permission = PermissionSerializer(read_only=True)
    permission_id = serializers.PrimaryKeyRelatedField(
        queryset=Permission.objects.all(), source="permission", write_only=True
    )

    class Meta:
        model = RolePermission
        fields = ["id", "role", "permission", "permission_id"]
        read_only_fields = ["id"]


def active_subscriptions_prefetch():
    """Prefetch das assinaturas que dão acesso premium agora (a que vence por último primeiro).

    Usado nas telas de administração para mostrar o badge "Premium" sem uma
    consulta por usuário. O resultado fica em ``user.active_subs``.
    """
    from django.db.models import Prefetch
    from django.utils import timezone
    from .models import Subscription

    return Prefetch(
        "subscriptions",
        queryset=Subscription.objects.filter(
            status=Subscription.STATUS_ACTIVE, ends_at__gt=timezone.now(),
        ).order_by("-ends_at"),
        to_attr="active_subs",
    )


class UserAdminSerializer(serializers.ModelSerializer):
    profile = ProfileSerializer(read_only=True)
    roles   = serializers.SerializerMethodField()
    premium = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "email", "is_active", "date_joined", "last_login", "profile", "roles", "premium"]

    def get_premium(self, obj):
        """Assinatura ativa (quem comprou) ou None. Mesma regra de has_active_subscription."""
        subs = getattr(obj, "active_subs", None)
        if subs is None:
            from django.utils import timezone
            from .models import Subscription
            subs = list(obj.subscriptions.filter(
                status=Subscription.STATUS_ACTIVE, ends_at__gt=timezone.now(),
            ).order_by("-ends_at")[:1])
        if not subs:
            return None
        sub = subs[0]
        return {
            "plan": sub.plan,
            "ends_at": sub.ends_at,
            "gateway": sub.gateway,
        }

    def get_roles(self, obj):
        roles = list(obj.roles.values_list("role", flat=True))
        if obj.is_superuser and "admin" not in roles:
            roles.append("admin")
        if "admin" in roles:
            return ["admin"]
        if "creator" in roles:
            return ["creator"]
        return ["participant"]
