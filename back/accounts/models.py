import uuid
import re
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone


class AuditModel(models.Model):
    """Base abstrata com os 4 campos de auditoria."""
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Criado em")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Atualizado em")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Criado por",
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Atualizado por",
    )

    class Meta:
        abstract = True


def validate_cpf(value):
    digits = re.sub(r'\D', '', value)
    if len(digits) != 11:
        raise ValidationError("CPF deve conter 11 dígitos.")
    if len(set(digits)) == 1:
        raise ValidationError("CPF inválido.")


def validate_phone(value):
    digits = re.sub(r'\D', '', value)
    if len(digits) not in (10, 11):
        raise ValidationError("Telefone deve ter 10 ou 11 dígitos.")


# ── Constantes compartilhadas ─────────────────────────────────────────────────

RACA_COR_CHOICES = [
    ('nao_informado', 'Não Informado'),
    ('branca',        'Branca'),
    ('preta',         'Preta'),
    ('parda',         'Parda'),
    ('amarela',       'Amarela'),
    ('indigena',      'Indígena'),
]

EDUCATION_LEVELS = [
    ('fund_incompleto',    'Ensino Fundamental Incompleto'),
    ('fund_completo',      'Ensino Fundamental Completo'),
    ('medio_incompleto',   'Ensino Médio Incompleto'),
    ('medio_completo',     'Ensino Médio Completo'),
    ('medio_tecnico',      'Ensino Médio Técnico'),
    ('profissionalizante', 'Curso Profissionalizante'),
    ('tecnologo',          'Tecnólogo'),
    ('graduacao_bach',     'Graduação (Bacharelado)'),
    ('graduacao_lic',      'Graduação (Licenciatura)'),
    ('segunda_graduacao',  'Segunda Graduação'),
    ('mba',                'MBA'),
    ('especializacao',     'Pós-Graduação (Especialização)'),
    ('residencia',         'Residência'),
    ('mestrado',           'Mestrado'),
    ('doutorado',          'Doutorado'),
    ('pos_doutorado',      'Pós-Doutorado'),
]


class Course(models.Model):
    """Base nacional de cursos (MEC/e-MEC/CNCT). Mantido para compatibilidade."""
    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name        = models.CharField(max_length=200, verbose_name="Nome do curso", db_index=True)
    course_type = models.CharField(max_length=80, verbose_name="Tipo do curso")

    class Meta:
        db_table      = 'accounts_course'
        unique_together = [('name', 'course_type')]
        ordering      = ['name', 'course_type']
        verbose_name  = 'Curso (legado)'
        verbose_name_plural = 'Cursos (legado)'

    def __str__(self):
        return f"{self.name} ({self.course_type})"


# ── Catálogo de Cursos ────────────────────────────────────────────────────────

import unicodedata as _unicodedata


def _normalize_nome(nome: str) -> str:
    """Normaliza nome para comparação de duplicidade (sem acento, lowercase, sem espaços extras)."""
    nome = nome.strip().lower()
    nome = _unicodedata.normalize('NFKD', nome)
    nome = ''.join(c for c in nome if not _unicodedata.combining(c))
    import re as _re
    nome = _re.sub(r'\s+', ' ', nome)
    return nome


class NivelFormacao(models.TextChoices):
    TECNICO       = "TECNICO",       "Técnico"
    SUPERIOR      = "SUPERIOR",      "Superior"
    ESPECIALIZACAO = "ESPECIALIZACAO", "Especialização"
    MBA           = "MBA",           "MBA"
    MESTRADO      = "MESTRADO",      "Mestrado"
    DOUTORADO     = "DOUTORADO",     "Doutorado"
    POS_DOUTORADO = "POS_DOUTORADO", "Pós-Doutorado"


class GrauAcademico(models.TextChoices):
    BACHARELADO  = "BACHARELADO",  "Bacharelado"
    LICENCIATURA = "LICENCIATURA", "Licenciatura"
    TECNOLOGO    = "TECNOLOGO",    "Tecnólogo"


# Mapeamento NivelFormacao → EDUCATION_LEVELS (valor primário)
NIVEL_TO_EDUCATION_LEVEL = {
    'TECNICO':        'medio_tecnico',
    'SUPERIOR':       'graduacao_bach',
    'ESPECIALIZACAO': 'especializacao',
    'MBA':            'mba',
    'MESTRADO':       'mestrado',
    'DOUTORADO':      'doutorado',
    'POS_DOUTORADO':  'pos_doutorado',
}

# Mapeamento GrauAcademico → EDUCATION_LEVELS (sobrepõe NIVEL_TO_EDUCATION_LEVEL para SUPERIOR)
GRAU_TO_EDUCATION_LEVEL = {
    'BACHARELADO':  'graduacao_bach',
    'LICENCIATURA': 'graduacao_lic',
    'TECNOLOGO':    'tecnologo',
}

# Mapeamento inverso EDUCATION_LEVELS → NivelFormacao
EDUCATION_LEVEL_TO_NIVEL = {
    'medio_tecnico':    'TECNICO',
    'profissionalizante': 'TECNICO',
    'tecnologo':        'SUPERIOR',
    'graduacao_bach':   'SUPERIOR',
    'graduacao_lic':    'SUPERIOR',
    'segunda_graduacao': 'SUPERIOR',
    'mba':              'MBA',
    'especializacao':   'ESPECIALIZACAO',
    'residencia':       'ESPECIALIZACAO',
    'mestrado':         'MESTRADO',
    'doutorado':        'DOUTORADO',
    'pos_doutorado':    'POS_DOUTORADO',
}


class Curso(AuditModel):
    """Catálogo centralizado de cursos com deduplicação por nome normalizado + nível + grau."""
    id               = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    nome             = models.CharField(max_length=200, verbose_name="Nome do curso")
    nome_normalizado = models.CharField(max_length=200, editable=False, db_index=True, verbose_name="Nome normalizado")
    nivel_formacao   = models.CharField(
        max_length=20,
        choices=NivelFormacao.choices,
        verbose_name="Nível de formação",
    )
    grau_academico = models.CharField(
        max_length=20,
        choices=GrauAcademico.choices,
        blank=True,
        default='',
        verbose_name="Grau acadêmico",
        help_text="Apenas para nível Superior: Bacharelado, Licenciatura ou Tecnólogo",
    )
    ativo = models.BooleanField(default=True, verbose_name="Ativo")

    class Meta:
        db_table        = 'accounts_curso'
        unique_together = [('nome_normalizado', 'nivel_formacao', 'grau_academico')]
        ordering        = ['nome']
        indexes         = [
            models.Index(fields=['ativo', 'nivel_formacao', 'grau_academico', 'nome_normalizado']),
        ]
        verbose_name        = 'Curso'
        verbose_name_plural = 'Cursos'

    def save(self, *args, **kwargs):
        self.nome_normalizado = _normalize_nome(self.nome)
        # grau_academico só faz sentido para SUPERIOR; limpa para outros níveis
        if self.nivel_formacao != NivelFormacao.SUPERIOR:
            self.grau_academico = ''
        super().save(*args, **kwargs)

    def __str__(self):
        partes = [self.nome, self.get_nivel_formacao_display()]
        if self.grau_academico:
            partes.append(self.get_grau_academico_display())
        return ' | '.join(partes)


DELETION_REASON_CHOICES = [
    ('NOT_USING',             'Não estou mais usando o NexusAI'),
    ('NOT_SATISFIED',         'Não estou satisfeito com o aplicativo'),
    ('PROBLEMS',              'Encontrei problemas ou dificuldades no aplicativo'),
    ('DOES_NOT_MEET_NEEDS',   'O aplicativo não atende às minhas necessidades'),
    ('OTHER',                 'Outro motivo'),
]


SIGNUP_PLAN_FREE      = 'free'
SIGNUP_PLAN_MONTHLY   = 'monthly'
SIGNUP_PLAN_QUARTERLY = 'quarterly'
SIGNUP_PLAN_YEARLY    = 'yearly'

SIGNUP_PLAN_CHOICES = [
    (SIGNUP_PLAN_FREE,      'Grátis'),
    (SIGNUP_PLAN_MONTHLY,   'Mensal'),
    (SIGNUP_PLAN_QUARTERLY, 'Trimestral'),
    (SIGNUP_PLAN_YEARLY,    'Anual'),
]


class User(AbstractUser):
    id        = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email     = models.EmailField(unique=True, verbose_name="E-mail")
    username  = models.CharField(max_length=150, blank=True, verbose_name="Usuário")
    google_id = models.CharField(max_length=255, blank=True, null=True, unique=True, verbose_name="Google ID")
    signup_plan = models.CharField(
        max_length=20,
        blank=True,
        default='',
        choices=SIGNUP_PLAN_CHOICES,
        verbose_name="Plano escolhido no cadastro",
        help_text="Plano selecionado pelo usuário durante o cadastro. Vazio = legado (acesso completo via trial).",
    )
    trial_ends_at = models.DateTimeField(
        null=True, blank=True,
        verbose_name="Fim do período de teste",
        help_text="Data e hora em que o período de teste gratuito se encerra.",
    )
    deleted_at = models.DateTimeField(
        null=True, blank=True,
        verbose_name="Excluído em",
        help_text="Data e hora em que a conta foi excluída pelo usuário.",
    )
    deletion_reason = models.CharField(
        max_length=30,
        choices=DELETION_REASON_CHOICES,
        blank=True,
        default='',
        verbose_name="Motivo da exclusão",
    )
    deletion_reason_detail = models.TextField(
        blank=True,
        default='',
        verbose_name="Detalhe do motivo",
        help_text="Preenchido quando o motivo for 'OTHER'. Máximo 500 caracteres.",
    )

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    class Meta:
        db_table = "accounts_user"
        verbose_name = "Usuário"
        verbose_name_plural = "Usuários"

    def __str__(self):
        return self.email

    # ── Access helpers ─────────────────────────────────────────────────────────

    def set_trial(self):
        """Mantido para compatibilidade — sem efeito (período de teste removido)."""

    @property
    def trial_is_active(self) -> bool:
        """Período de teste removido — retorna sempre False."""
        return False

    @property
    def trial_days_remaining(self) -> int:
        """Período de teste removido — retorna sempre 0."""
        return 0

    @property
    def has_active_subscription(self) -> bool:
        """Retorna True se o usuário possui alguma assinatura ativa."""
        return self.subscriptions.filter(  # type: ignore[attr-defined]
            status='active',
            ends_at__gt=timezone.now(),
        ).exists()

    @property
    def has_platform_access(self) -> bool:
        """
        Plano gratuito existe para todos — retorna sempre True.
        Recursos premium requerem assinatura ativa (ver can_access_simulados).
        """
        return True

    @property
    def can_access_simulados(self) -> bool:
        """
        Simulados e recursos de IA exigem assinatura ativa.
        Quizzes básicos estão disponíveis no plano gratuito para todos.
        Superusuários sempre têm acesso.
        """
        if self.is_superuser:
            return True
        # Admin pode tudo, sem plano (decisão do Danilo, 07/12/2026).
        if self.roles.filter(role='admin').exists():  # type: ignore[attr-defined]
            return True
        return self.has_active_subscription


class Profile(AuditModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="profile",
        verbose_name="Usuário",
    )
    first_name = models.CharField(max_length=150, verbose_name="Nome")
    last_name = models.CharField(max_length=150, blank=True, verbose_name="Sobrenome")
    cpf = models.CharField(
        max_length=14,
        unique=True,
        blank=True,
        null=True,
        validators=[validate_cpf],
        verbose_name="CPF",
    )
    phone = models.CharField(
        max_length=20,
        blank=True,
        validators=[validate_phone],
        verbose_name="Telefone",
    )
    whatsapp = models.CharField(
        max_length=20,
        blank=True,
        validators=[validate_phone],
        verbose_name="WhatsApp",
        help_text="Numero de WhatsApp com DDD (ex: 11999998888)",
    )
    avatar_url  = models.URLField(blank=True, null=True, verbose_name="Avatar")
    birth_date  = models.DateField(blank=True, null=True, verbose_name="Data de Nascimento")
    city        = models.CharField(max_length=100, blank=True, verbose_name="Cidade")
    state       = models.CharField(max_length=2, blank=True, verbose_name="Estado")
    is_mesario      = models.BooleanField(default=False, verbose_name="Mesário")
    is_jurado       = models.BooleanField(default=False, verbose_name="Jurado")
    is_military     = models.BooleanField(default=False, verbose_name="Serviço Militar")
    pcd             = models.BooleanField(default=False, verbose_name="Pessoa com Deficiência (PCD)")
    raca_cor        = models.CharField(
        max_length=20,
        choices=RACA_COR_CHOICES,
        default='nao_informado',
        verbose_name="Raça/Cor",
    )
    education_level = models.CharField(
        max_length=30, choices=EDUCATION_LEVELS, blank=True,
        verbose_name="Nível de escolaridade",
    )
    course = models.ForeignKey(
        'Course',
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='profiles',
        verbose_name='Curso',
    )

    class Meta:
        db_table = "accounts_profile"
        verbose_name = "Perfil"
        verbose_name_plural = "Perfis"

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    def __str__(self):
        return self.full_name


class UserEducation(models.Model):
    EDUCATION_TYPES = [
        ('ensino_medio',    'Ensino Médio'),
        ('tecnico',         'Técnico'),
        ('graduacao',       'Graduação'),
        ('especializacao',  'Especialização'),
        ('mestrado',        'Mestrado'),
        ('doutorado',       'Doutorado'),
        ('certificacao',    'Certificação'),
    ]
    STATUS_CHOICES = [
        ('concluido',    'Concluído'),
        ('em_andamento', 'Em Andamento'),
    ]

    id             = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile        = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='educations', verbose_name="Perfil")
    type           = models.CharField(max_length=20, choices=EDUCATION_TYPES, verbose_name="Tipo")
    course_name    = models.CharField(max_length=200, verbose_name="Curso/Formação")
    institution    = models.CharField(max_length=200, verbose_name="Instituição")
    year_completed = models.PositiveIntegerField(blank=True, null=True, verbose_name="Ano de Conclusão")
    status         = models.CharField(max_length=15, choices=STATUS_CHOICES, default='concluido', verbose_name="Status")
    created_at     = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'accounts_user_education'
        ordering = ['-year_completed', 'type']
        verbose_name = 'Formação'
        verbose_name_plural = 'Formações'

    def __str__(self):
        return f"{self.get_type_display()} - {self.course_name}"


class AcademicFormation(models.Model):
    """Formação acadêmica do usuário (múltiplos registros)."""
    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile     = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='academic_formations')
    level       = models.CharField(max_length=30, choices=EDUCATION_LEVELS, blank=True, verbose_name="Grau de formação")
    course_name = models.CharField(max_length=200, blank=True, verbose_name="Nome do curso")
    curso       = models.ForeignKey(
        'Curso',
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='formacoes',
        verbose_name="Curso (catálogo)",
    )
    order       = models.PositiveSmallIntegerField(default=0, verbose_name="Ordem")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'accounts_academic_formation'
        ordering = ['order', 'level']
        verbose_name = 'Formação Acadêmica'
        verbose_name_plural = 'Formações Acadêmicas'

    def __str__(self):
        return self.get_level_display()


class Certification(models.Model):
    """Certificações profissionais (múltiplas por usuário)."""
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile    = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='certifications')
    name       = models.CharField(max_length=200, verbose_name="Nome da certificadora")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'accounts_certification'
        ordering = ['name']
        verbose_name = 'Certificação'
        verbose_name_plural = 'Certificações'

    def __str__(self):
        return self.name


class Language(models.Model):
    """Idiomas do usuário."""
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile    = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='languages')
    language   = models.CharField(max_length=100, verbose_name="Idioma")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'accounts_language'
        ordering = ['language']
        verbose_name = 'Idioma'
        verbose_name_plural = 'Idiomas'

    def __str__(self):
        return self.language


class UserRole(AuditModel):
    ROLE_ADMIN = "admin"
    ROLE_CREATOR = "creator"
    ROLE_PARTICIPANT = "participant"

    ROLE_CHOICES = [
        (ROLE_ADMIN, "Admin"),
        (ROLE_CREATOR, "Criador"),
        (ROLE_PARTICIPANT, "Participante"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="roles",
        verbose_name="Usuário",
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, verbose_name="Papel")

    class Meta:
        db_table = "accounts_user_role"
        verbose_name = "Papel do Usuário"
        verbose_name_plural = "Papéis dos Usuários"
        unique_together = [("user", "role")]

    def __str__(self):
        return f"{self.user.email} - {self.get_role_display()}"


class Permission(AuditModel):
    """Permissão granular do sistema (ex: 'quiz.create', 'user.manage')."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    codename = models.CharField(max_length=100, unique=True, verbose_name="Código")
    name = models.CharField(max_length=255, verbose_name="Nome")
    description = models.TextField(blank=True, verbose_name="Descrição")

    class Meta:
        db_table = "accounts_permission"
        verbose_name = "Permissão"
        verbose_name_plural = "Permissões"
        ordering = ["codename"]

    def __str__(self):
        return f"{self.codename} - {self.name}"


class PasswordResetToken(AuditModel):
    """Token de recuperação de senha enviado por e-mail."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
        verbose_name="Usuário",
    )
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, verbose_name="Token")
    expires_at = models.DateTimeField(verbose_name="Expira em")
    used = models.BooleanField(default=False, verbose_name="Usado")

    class Meta:
        db_table = "accounts_password_reset_token"
        verbose_name = "Token de Recuperação"
        verbose_name_plural = "Tokens de Recuperação"
        ordering = ["-created_at"]

    def is_valid(self):
        from django.utils import timezone
        return not self.used and self.expires_at > timezone.now()

    def __str__(self):
        return f"{self.user.email} - {'usado' if self.used else 'ativo'}"


class AuditLog(models.Model):
    """Log de auditoria - registra todas as ações relevantes do sistema."""

    ACTION_CHOICES = [
        ('quiz_created',           'Quiz criado'),
        ('quiz_updated',           'Quiz editado'),
        ('quiz_deleted',           'Quiz removido'),
        ('quiz_published',         'Quiz publicado'),
        ('question_created',       'Pergunta criada'),
        ('question_updated',       'Pergunta editada'),
        ('question_deleted',       'Pergunta excluída'),
        ('questions_imported',     'Perguntas importadas'),
        ('questions_import_undone', 'Importação de perguntas desfeita'),
        ('participation_started',  'Participação iniciada'),
        ('participation_finished', 'Participação finalizada'),
        ('invite_sent',            'Convite enviado'),
        ('login',                  'Login realizado'),
        ('register',               'Cadastro efetuado'),
        ('ranking_updated',        'Ranking atualizado'),
        ('user_created',           'Usuário criado'),
        ('user_status_updated',    'Status do usuário alterado'),
        ('user_role_updated',      'Papel do usuário alterado'),
        ('user_password_reset',    'Senha redefinida'),
        ('account_deleted',        'Conta excluída pelo usuário'),
        ('voucher_redeemed',       'Voucher resgatado'),
    ]

    STATUS_CHOICES = [
        ('success', 'Sucesso'),
        ('warning', 'Aviso'),
        ('error',   'Erro'),
    ]

    MODULE_CHOICES = [
        ('quizzes',      'Quizzes'),
        ('perguntas',    'Perguntas'),
        ('participacao', 'Participação'),
        ('usuarios',     'Usuários'),
        ('auth',         'Autenticação'),
        ('ranking',      'Ranking'),
        ('convites',     'Convites'),
    ]

    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    timestamp  = models.DateTimeField(auto_now_add=True, db_index=True)
    user       = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='audit_logs',
    )
    user_name  = models.CharField(max_length=255, blank=True)  # desnormalizado para histórico
    action     = models.CharField(max_length=50, choices=ACTION_CHOICES, db_index=True)
    module     = models.CharField(max_length=50, choices=MODULE_CHOICES, db_index=True)
    details    = models.TextField(blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    status     = models.CharField(max_length=10, choices=STATUS_CHOICES, default='success', db_index=True)

    class Meta:
        db_table = 'accounts_audit_log'
        ordering = ['-timestamp']
        verbose_name = 'Log de Auditoria'
        verbose_name_plural = 'Logs de Auditoria'

    def __str__(self):
        return f"{self.timestamp:%Y-%m-%d %H:%M} | {self.user_name} | {self.action}"


class RolePermission(AuditModel):
    """Associação entre papel (role) e permissão - define o RBAC."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    role = models.CharField(
        max_length=20,
        choices=UserRole.ROLE_CHOICES,
        verbose_name="Papel",
    )
    permission = models.ForeignKey(
        Permission,
        on_delete=models.CASCADE,
        related_name="role_permissions",
        verbose_name="Permissão",
    )

    class Meta:
        db_table = "accounts_role_permission"
        verbose_name = "Permissão do Papel"
        verbose_name_plural = "Permissões dos Papéis"
        unique_together = [("role", "permission")]

    def __str__(self):
        return f"{self.role} → {self.permission.codename}"


# ── Subscription ──────────────────────────────────────────────────────────────

class Subscription(models.Model):
    STATUS_ACTIVE    = 'active'
    STATUS_CANCELLED = 'cancelled'
    STATUS_EXPIRED   = 'expired'
    STATUS_PENDING   = 'pending'

    STATUS_CHOICES = [
        (STATUS_ACTIVE,    'Ativa'),
        (STATUS_CANCELLED, 'Cancelada'),
        (STATUS_EXPIRED,   'Expirada'),
        (STATUS_PENDING,   'Pendente'),
    ]

    id   = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='subscriptions',
        verbose_name='Usuário',
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING,
        verbose_name='Status',
    )
    plan = models.CharField(
        max_length=50, blank=True,
        verbose_name='Plano',
        help_text='Identificador do plano (ex: monthly, semiannual, annual)',
    )
    starts_at = models.DateTimeField(null=True, blank=True, verbose_name='Início da assinatura')
    ends_at   = models.DateTimeField(null=True, blank=True, verbose_name='Fim da assinatura')
    gateway   = models.CharField(
        max_length=50, blank=True,
        verbose_name='Gateway de pagamento',
        help_text='Ex: stripe, pagarme, manual',
    )
    gateway_subscription_id = models.CharField(
        max_length=255, blank=True,
        verbose_name='ID da assinatura no gateway',
    )
    notes = models.TextField(
        blank=True,
        verbose_name='Observações',
        help_text='Uso interno: ativações manuais, suporte, etc.',
    )
    will_renew = models.BooleanField(
        default=True,
        verbose_name='Renova automaticamente',
        help_text='Falso no Pix (pagamento único) e quando a renovação foi cancelada '
                  'no cartão ou na loja. Só quem não renova recebe os avisos de vencimento.',
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='Criado em')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='Atualizado em')

    class Meta:
        db_table            = 'accounts_subscription'
        verbose_name        = 'Assinatura'
        verbose_name_plural = 'Assinaturas'
        ordering            = ['-created_at']

    def __str__(self):
        return f"{self.user.email} — {self.plan or 'sem plano'} ({self.status})"

    @property
    def is_active(self) -> bool:
        return (
            self.status == self.STATUS_ACTIVE
            and bool(self.ends_at)
            and self.ends_at > timezone.now()
        )


class SubscriptionNotice(AuditModel):
    """Aviso já enviado sobre uma assinatura (boas-vindas ou vencimento).

    Garante que cada aviso saia uma vez só. A chave inclui o fim do período
    (``period_ends_at``): se a assinatura for renovada e o fim mudar, os avisos
    do novo período voltam a valer.
    """
    KIND_WELCOME  = 'welcome'
    KIND_EXPIRING = 'expiring'
    KIND_EXPIRED  = 'expired'
    KIND_CHOICES = [
        (KIND_WELCOME,  'Boas-vindas ao Premium'),
        (KIND_EXPIRING, 'Aviso de vencimento'),
        (KIND_EXPIRED,  'Aviso de assinatura encerrada'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subscription = models.ForeignKey(
        Subscription,
        on_delete=models.CASCADE,
        related_name='notices',
        verbose_name='Assinatura',
    )
    kind = models.CharField(max_length=20, choices=KIND_CHOICES, verbose_name='Tipo')
    days_before = models.PositiveSmallIntegerField(
        default=0,
        verbose_name='Dias antes do fim',
        help_text='Marco do aviso de vencimento (15, 10, 5, 2 ou 1). Zero nas boas-vindas.',
    )
    period_ends_at = models.DateTimeField(verbose_name='Fim do período avisado')
    email_sent = models.BooleanField(default=False, verbose_name='E-mail enviado')
    email_error = models.TextField(blank=True, verbose_name='Erro no envio do e-mail')

    class Meta:
        db_table            = 'accounts_subscription_notice'
        verbose_name        = 'Aviso de assinatura'
        verbose_name_plural = 'Avisos de assinatura'
        ordering            = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['subscription', 'kind', 'days_before', 'period_ends_at'],
                name='uniq_subscription_notice',
            ),
        ]

    def __str__(self):
        return f'{self.subscription_id} — {self.kind} ({self.days_before}d)'


# ── AccountDeletion ───────────────────────────────────────────────────────────

class AccountDeletion(models.Model):
    """
    Registro de exclusão de conta.
    Guarda o e-mail original (anonimizado no User) para:
      - Exibir mensagem adequada em tentativas de login com o e-mail excluído.
      - Analytics de motivos de cancelamento.
      - Auditoria / LGPD.
    Apagado automaticamente se o mesmo e-mail for usado para criar nova conta.
    """
    id             = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user           = models.OneToOneField(
        User,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='deletion_record',
        verbose_name='Usuário (histórico)',
    )
    original_email = models.EmailField(db_index=True, verbose_name='E-mail original')
    reason         = models.CharField(
        max_length=30,
        choices=DELETION_REASON_CHOICES,
        verbose_name='Motivo',
    )
    reason_detail  = models.TextField(
        blank=True,
        default='',
        verbose_name='Detalhe do motivo',
    )
    deleted_at     = models.DateTimeField(verbose_name='Excluído em')

    class Meta:
        db_table            = 'accounts_account_deletion'
        ordering            = ['-deleted_at']
        verbose_name        = 'Exclusão de Conta'
        verbose_name_plural = 'Exclusões de Conta'

    def __str__(self):
        return f"{self.original_email} excluída em {self.deleted_at:%Y-%m-%d}"


# ── Signal: inicia período de teste ao criar usuário ──────────────────────────

from django.db.models.signals import post_save  # noqa: E402
from django.dispatch import receiver             # noqa: E402


@receiver(post_save, sender=User)
def _init_user_trial(sender, instance, created, **kwargs):
    """Signal mantido para compatibilidade — período de teste removido, sem efeito."""


# ── Voucher ───────────────────────────────────────────────────────────────────

class Voucher(AuditModel):
    """Código de uso único que libera o Premium por 1, 3 ou 6 meses.

    Só usuários no plano gratuito podem resgatar. Ao resgatar, vira uma
    ``Subscription`` (gateway ``voucher``, sem renovação) e o código perde a
    validade. Pode ser revogado a qualquer momento; se já tiver sido usado,
    a revogação encerra o Premium que ele liberou.
    """
    STATUS_ACTIVE  = 'active'
    STATUS_USED    = 'used'
    STATUS_REVOKED = 'revoked'
    STATUS_CHOICES = [
        (STATUS_ACTIVE,  'Ativo'),
        (STATUS_USED,    'Usado'),
        (STATUS_REVOKED, 'Revogado'),
    ]

    DURATION_CHOICES = [
        (1, '1 mês'),
        (3, '3 meses'),
        (6, '6 meses'),
    ]

    id   = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=14, unique=True, db_index=True, verbose_name='Código')
    duration_months = models.PositiveSmallIntegerField(
        choices=DURATION_CHOICES, default=1, verbose_name='Duração (meses)',
    )
    note = models.CharField(
        max_length=200, blank=True, default='',
        verbose_name='Observação',
        help_text='Uso interno: campanha, parceiro, motivo da concessão etc.',
    )

    used_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='vouchers_used',
        verbose_name='Usado por',
    )
    used_at = models.DateTimeField(null=True, blank=True, verbose_name='Usado em')
    subscription = models.OneToOneField(
        Subscription,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='voucher',
        verbose_name='Assinatura gerada',
    )

    revoked_at = models.DateTimeField(null=True, blank=True, verbose_name='Revogado em')
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
        verbose_name='Revogado por',
    )

    class Meta:
        db_table            = 'accounts_voucher'
        verbose_name        = 'Voucher'
        verbose_name_plural = 'Vouchers'
        ordering            = ['-created_at']

    def __str__(self):
        return f'{self.code} ({self.get_duration_months_display()} — {self.status})'

    @property
    def status(self) -> str:
        if self.revoked_at:
            return self.STATUS_REVOKED
        if self.used_at:
            return self.STATUS_USED
        return self.STATUS_ACTIVE

    @property
    def is_redeemable(self) -> bool:
        return self.status == self.STATUS_ACTIVE
