import secrets
import uuid
from django.conf import settings
from django.db import models, transaction
from django.db.models import Max, Sum
from django.utils import timezone
from django.utils.text import slugify

from .unicidade import (
    BANCA_REPETIDA, CONSTRAINT_BANCA, CONSTRAINT_ENUNCIADO, ENUNCIADO_REPETIDO,
    chave_enunciado, chave_nome,
)


def unique_slug(manager, text: str, max_length: int = 500, exclude_pk=None) -> str:
    """Slug a partir do texto, com sufixo -2, -3... se já existir."""
    base = (slugify(text or '') or 'item')[:max_length - 6]
    slug, n = base, 2
    qs = manager.all()
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    while qs.filter(slug=slug).exists():
        slug = f'{base}-{n}'
        n += 1
    return slug


# ─── Soft-delete manager ─────────────────────────────────────────────────────

class SoftDeleteManager(models.Manager):
    """Retorna somente registros onde deleted_at é nulo."""
    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class AllObjectsManager(models.Manager):
    """Retorna todos os registros, incluindo os soft-deletados (uso admin)."""
    pass


# ─── Quiz ─────────────────────────────────────────────────────────────────────

class Quiz(models.Model):
    STATUS_CHOICES = [
        ('draft',     'Rascunho'),
        ('published', 'Publicado'),
    ]

    VISIBILITY_CHOICES = [
        ('public',  'Público'),
        ('private', 'Privado'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='quizzes',
    )

    title       = models.CharField(max_length=200)
    description = models.TextField(max_length=200, blank=True, null=True)
    nature      = models.ForeignKey(
        'QuizNature',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='quizzes',
    )
    banca = models.ForeignKey(
        'Banca',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='quizzes',
    )

    status     = models.CharField(max_length=10, choices=STATUS_CHOICES, default='draft')
    visibility = models.CharField(max_length=10, choices=VISIBILITY_CHOICES, default='public')
    is_active  = models.BooleanField(default=True)

    invite_code = models.CharField(max_length=16, blank=True, null=True, unique=True)

    # Limites
    time_limit_minutes = models.PositiveIntegerField(null=True, blank=True)
    allowed_attempts   = models.PositiveIntegerField(null=True, blank=True, default=1)  # null = ilimitado
    max_participants   = models.PositiveIntegerField(null=True, blank=True)

    cargo  = models.CharField(max_length=255, blank=True, default='', verbose_name='Cargo a concorrer')
    orgao  = models.CharField(max_length=255, blank=True, default='', verbose_name='Órgão ou instituição')
    edital = models.CharField(max_length=50, blank=True, null=True, verbose_name='Número do Edital')

    # Perguntas selecionadas do banco (M2M via QuizQuestion)
    questions = models.ManyToManyField(
        'Question',
        through='QuizQuestion',
        related_name='in_quizzes',
        blank=True,
    )

    SCORING_STANDARD = 'standard'
    SCORING_NEGATIVE = 'negative'
    SCORING_CHOICES  = [
        ('standard', 'Padrão (1 ponto por acerto)'),
        ('negative', 'Anulação (errada cancela uma certa)'),
    ]

    scoring_mode = models.CharField(
        max_length=20, choices=SCORING_CHOICES, default='standard',
        help_text='Modo de pontuação: padrão (só acertos) ou anulação (errada cancela certa).',
    )

    tiebreak_criteria = models.JSONField(default=list, blank=True)

    # Regras da prova tiradas do edital (simulados gerados por IA)
    nota_minima = models.FloatField(
        null=True, blank=True,
        help_text='Pontuação mínima do edital para não ser eliminado (em pontos). Vazio = sem nota mínima.',
    )
    regras_edital = models.JSONField(
        default=dict, blank=True,
        help_text='Regras extraídas do edital: num_alternativas, duracao_minutos, pontuacao_minima, pesos.',
    )

    start_date      = models.DateTimeField(null=True, blank=True)
    end_date        = models.DateTimeField(null=True, blank=True)
    is_indeterminate = models.BooleanField(default=False, help_text='Se verdadeiro, o quiz não tem data de término definida.')

    quiz_number = models.PositiveIntegerField(unique=True, null=True, blank=True, editable=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='quiz_created')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='quiz_updated')

    # Default manager excludes soft-deleted rows
    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Simulado'
        verbose_name_plural = 'Simulados'
        indexes = [
            # Listagem principal: filtra por status + visibilidade + ativo
            models.Index(fields=['status', 'visibility', 'is_active'], name='quiz_status_vis_active_idx'),
            # Quizzes do criador (excluindo soft-deleted)
            models.Index(fields=['creator', 'deleted_at'], name='quiz_creator_deleted_idx'),
            # Filtro por datas de início/fim
            models.Index(fields=['start_date', 'end_date'], name='quiz_dates_idx'),
            # Listagem admin por status
            models.Index(fields=['is_active', 'status'], name='quiz_active_status_idx'),
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.quiz_number:
            with transaction.atomic():
                max_num = Quiz.all_objects.select_for_update().aggregate(
                    n=Max('quiz_number')
                )['n'] or 0
                self.quiz_number = max_num + 1
        super().save(*args, **kwargs)

    # ── Soft delete ───────────────────────────────────────────────────────────

    def soft_delete(self):
        """Marca como deletado sem remover do banco."""
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])

    def restore(self):
        """Desfaz o soft delete."""
        self.deleted_at = None
        self.save(update_fields=['deleted_at'])

    @property
    def is_deleted(self):
        return self.deleted_at is not None

    @property
    def question_count(self):
        return self.quiz_disciplines.aggregate(total=Sum('question_count'))['total'] or 0

    @property
    def total_points(self):
        """Pontuação máxima. Sem pesos: 1 ponto por questão. Com pesos do edital: soma dos pesos."""
        if not self.quiz_questions.exclude(peso=1).exists():
            return self.question_count
        total = self.quiz_questions.aggregate(total=Sum('peso'))['total'] or 0
        return int(total) if float(total).is_integer() else round(total, 2)

    def generate_invite_code(self):
        """Gera um código de compartilhamento único e salva."""
        while True:
            code = secrets.token_urlsafe(10)[:12]
            if not Quiz.all_objects.filter(invite_code=code).exists():
                self.invite_code = code
                self.save(update_fields=['invite_code'])
                return code


# ─── Question ─────────────────────────────────────────────────────────────────

class Question(models.Model):
    """
    Questão pertence ao banco global de perguntas.
    É vinculada a uma Natureza (e opcionalmente a uma Disciplina).
    Pode ser adicionada a múltiplos Quizzes via QuizQuestion.
    """
    TYPE_CHOICES = [
        ('multiple_choice', 'Múltipla Escolha'),
        ('true_false',      'Verdadeiro / Falso'),
    ]

    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Banco de perguntas: vínculo com Natureza (obrigatório) e Disciplina (opcional)
    nature     = models.ForeignKey(
        'QuizNature',
        on_delete=models.CASCADE,
        related_name='questions',
        null=True, blank=True,
    )
    discipline = models.ForeignKey(
        'Discipline',
        on_delete=models.SET_NULL,
        related_name='questions',
        null=True, blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name='created_questions',
        null=True, blank=True,
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name='updated_questions',
        null=True, blank=True,
    )

    text      = models.TextField()
    image     = models.ImageField(upload_to='questions/', null=True, blank=True)
    type      = models.CharField(max_length=20, choices=TYPE_CHOICES, default='multiple_choice')
    is_active = models.BooleanField(default=True)
    points    = models.PositiveIntegerField(default=1)
    banca     = models.ForeignKey(
        'Banca',
        on_delete=models.SET_NULL,
        related_name='questions',
        null=True, blank=True,
    )
    tags      = models.ManyToManyField('Tag', related_name='questions', blank=True)
    # Origem da questão (Danilo, 16/12/2026): concurso (ex.: "TJ-MA") e ano da prova.
    concurso  = models.CharField(max_length=200, blank=True, default='')
    ano       = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True)
    order_index = models.PositiveIntegerField(default=0)
    # Importação em lote de onde a questão veio (vazio = cadastro manual ou IA).
    importacao = models.ForeignKey(
        'ImportacaoQuestoes',
        on_delete=models.SET_NULL,
        related_name='questoes',
        null=True, blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['created_at']
        verbose_name = 'Questão'
        verbose_name_plural = 'Questões'
        indexes = [
            # Banco de questões: filtro por ativo + disciplina
            models.Index(fields=['is_active', 'discipline'], name='question_active_disc_idx'),
            # Filtro por ativo + natureza
            models.Index(fields=['is_active', 'nature'], name='question_active_nature_idx'),
            # Filtro por tipo + ativo
            models.Index(fields=['type', 'is_active'], name='question_type_active_idx'),
        ]
        constraints = [
            # Enunciado único entre as questões não excluídas (ver unicidade.py)
            models.UniqueConstraint(
                chave_enunciado(), name=CONSTRAINT_ENUNCIADO,
                condition=models.Q(deleted_at__isnull=True),
                violation_error_message=ENUNCIADO_REPETIDO,
            ),
        ]

    def __str__(self):
        return self.text[:80]

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])


# ─── ImportacaoQuestoes ───────────────────────────────────────────────────────

class ImportacaoQuestoes(models.Model):
    """Histórico das importações de questões em lote (planilha ou JSON)."""
    STATUS_CONCLUIDA = 'concluida'
    STATUS_FALHOU    = 'falhou'
    STATUS_DESFEITA  = 'desfeita'
    STATUS_CHOICES = [
        (STATUS_CONCLUIDA, 'Concluída'),
        (STATUS_FALHOU,    'Falhou'),
        (STATUS_DESFEITA,  'Desfeita'),
    ]

    id              = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Gerada pela tela a cada arquivo: clique duplo ou reenvio devolve a mesma
    # importação. Fica vazia quando a gravação falha, para poder tentar de novo.
    chave           = models.UUIDField(unique=True, null=True, blank=True, editable=False)
    arquivo_nome    = models.CharField(max_length=255)
    status          = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_CONCLUIDA, db_index=True)
    total           = models.PositiveIntegerField(default=0)
    total_inseridas = models.PositiveIntegerField(default=0)
    total_ignoradas = models.PositiveIntegerField(default=0, help_text='Questões repetidas (no arquivo ou no banco).')
    total_erros     = models.PositiveIntegerField(default=0)
    # Uma entrada por linha do arquivo: linha, enunciado, situacao e motivo.
    relatorio       = models.JSONField(default=list, blank=True)
    # Disciplinas, bancas e tags criadas nesta importação.
    criados         = models.JSONField(default=dict, blank=True)

    criado_em       = models.DateTimeField(auto_now_add=True, db_index=True)
    criado_por      = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='importacoes_questoes_criadas')
    atualizado_em   = models.DateTimeField(auto_now=True)
    atualizado_por  = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='importacoes_questoes_atualizadas')

    class Meta:
        ordering = ['-criado_em']
        verbose_name = 'Importação de Questões'
        verbose_name_plural = 'Importações de Questões'

    def __str__(self):
        return f'{self.arquivo_nome} ({self.get_status_display()})'


# ─── QuizQuestion (M2M through) ───────────────────────────────────────────────

class QuizQuestion(models.Model):
    """Associação Quiz ↔ Question com ordenação por quiz."""
    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz        = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='quiz_questions')
    question    = models.ForeignKey(Question, on_delete=models.CASCADE, related_name='quiz_questions')
    order_index = models.PositiveIntegerField(default=0)
    peso        = models.FloatField(default=1.0, help_text='Pontos que esta questão vale (peso da disciplina no edital).')
    discipline  = models.ForeignKey(
        'Discipline', on_delete=models.SET_NULL, null=True, blank=True, related_name='+',
        help_text='Disciplina do edital em que a questão entra neste simulado (questão do banco pode ter outro nome).',
    )

    @property
    def discipline_name(self):
        d = self.discipline or self.question.discipline
        return d.name if d else None

    class Meta:
        ordering        = ['order_index']
        unique_together = [('quiz', 'question')]
        verbose_name    = 'Questão do Simulado'
        verbose_name_plural = 'Questões do Simulado'

    def __str__(self):
        return f"{self.quiz.title} → {self.question.text[:40]}"


# ─── QuizLocality ─────────────────────────────────────────────────────────────

class QuizLocality(models.Model):
    """Vagas por localidade vinculada a um quiz/concurso."""

    SCOPE_NACIONAL  = 'nacional'
    SCOPE_ESTADUAL  = 'estadual'
    SCOPE_MUNICIPAL = 'municipal'

    SCOPE_CHOICES = [
        (SCOPE_NACIONAL,  'Nacional'),
        (SCOPE_ESTADUAL,  'Estadual'),
        (SCOPE_MUNICIPAL, 'Municipal'),
    ]

    id                  = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz                = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='localities')
    state_code          = models.CharField(max_length=2,   blank=True, default='')   # UF sigla, e.g. 'MA'
    state_name          = models.CharField(max_length=100, blank=True, default='')
    city_name           = models.CharField(max_length=200, blank=True, default='')
    immediate_vacancies = models.PositiveIntegerField(default=0)
    reserve_vacancies   = models.PositiveIntegerField(default=0)
    scope_type          = models.CharField(max_length=15, choices=SCOPE_CHOICES, default=SCOPE_NACIONAL)
    created_at          = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'quizzes_quiz_locality'
        ordering = ['state_name', 'city_name']
        verbose_name = 'Localidade'
        verbose_name_plural = 'Localidades'

    def save(self, *args, **kwargs):
        if not self.state_code:
            self.scope_type = self.SCOPE_NACIONAL
        elif not self.city_name:
            self.scope_type = self.SCOPE_ESTADUAL
        else:
            self.scope_type = self.SCOPE_MUNICIPAL
        super().save(*args, **kwargs)

    def __str__(self):
        if self.scope_type == self.SCOPE_NACIONAL:
            return 'Brasil'
        if self.scope_type == self.SCOPE_ESTADUAL:
            return self.state_name
        return f"{self.state_name} / {self.city_name}"


# ─── QuizDiscipline ───────────────────────────────────────────────────────────

class QuizDiscipline(models.Model):
    """Armazena a quantidade de questões por disciplina em um simulado."""
    id             = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz           = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='quiz_disciplines')
    discipline     = models.ForeignKey('Discipline', on_delete=models.CASCADE, related_name='quiz_disciplines')
    question_count = models.PositiveIntegerField(default=1)
    peso           = models.FloatField(default=1.0, help_text='Pontos de cada questão desta disciplina (peso do edital).')

    class Meta:
        ordering        = ['discipline__name']
        unique_together = [('quiz', 'discipline')]
        verbose_name    = 'Disciplina do Simulado'
        verbose_name_plural = 'Disciplinas do Simulado'

    def __str__(self):
        return f"{self.quiz.title} / {self.discipline.name}: {self.question_count}"


# ─── Option ───────────────────────────────────────────────────────────────────

class Option(models.Model):
    id       = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name='options')

    # Texto pode ficar vazio quando a alternativa é só uma figura.
    text        = models.CharField(max_length=500, blank=True)
    image       = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    is_correct  = models.BooleanField(default=False)
    order_index = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['order_index']
        verbose_name = 'Alternativa'
        verbose_name_plural = 'Alternativas'

    def __str__(self):
        return f"[{self.question_id}] {self.text[:60]}"

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])


# ─── Participation ────────────────────────────────────────────────────────────

class Participation(models.Model):
    id   = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='participations',
    )
    quiz           = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='participations')
    attempt_number = models.PositiveIntegerField(default=1)

    start_time = models.DateTimeField(auto_now_add=True)
    end_time   = models.DateTimeField(null=True, blank=True)

    score        = models.FloatField(default=0)
    total_points = models.FloatField(default=0)
    completed    = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='participation_created')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='participation_updated')

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['-start_time']
        unique_together = [('user', 'quiz', 'attempt_number')]
        verbose_name = 'Participação'
        verbose_name_plural = 'Participações'

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])


# ─── UserAnswer ───────────────────────────────────────────────────────────────

class UserAnswer(models.Model):
    id              = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    participation   = models.ForeignKey(Participation, on_delete=models.CASCADE, related_name='answers')
    question        = models.ForeignKey(Question, on_delete=models.CASCADE)
    selected_option = models.ForeignKey(Option, on_delete=models.CASCADE, null=True, blank=True)
    is_correct      = models.BooleanField(default=False)
    answered_at     = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('participation', 'question')]
        verbose_name = 'Resposta'
        verbose_name_plural = 'Respostas'


# ─── Discipline ───────────────────────────────────────────────────────────────

class Discipline(models.Model):
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name       = models.CharField(max_length=500, unique=True)
    slug       = models.SlugField(max_length=500, unique=True, blank=True)
    is_active  = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='discipline_created')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='discipline_updated')

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['name']
        verbose_name = 'Disciplina'
        verbose_name_plural = 'Disciplinas'

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        # O cadastro não envia slug: sem isto a disciplina era gravada com slug
        # vazio e a segunda criação quebrava no índice único (HTTP 500).
        if not self.slug:
            self.slug = unique_slug(Discipline.all_objects, self.name, exclude_pk=self.pk)
        super().save(*args, **kwargs)

    def soft_delete(self):
        """Marca como deletado sem remover do banco."""
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])

    def restore(self):
        """Desfaz o soft delete."""
        self.deleted_at = None
        self.save(update_fields=['deleted_at'])

    @property
    def is_deleted(self):
        return self.deleted_at is not None


# ─── ScoringRule ──────────────────────────────────────────────────────────────

class ScoringRule(models.Model):
    """Regra de correção parametrizável por banca."""
    id             = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name           = models.CharField(max_length=100, unique=True)
    correct_points = models.FloatField(default=1.0,  help_text='Pontos por resposta correta.')
    wrong_points   = models.FloatField(default=0.0,  help_text='Pontos por resposta errada (negativo = anulação).')
    blank_points   = models.FloatField(default=0.0,  help_text='Pontos por questão em branco.')
    is_system      = models.BooleanField(default=False, help_text='Regra de sistema - não pode ser excluída.')
    created_at     = models.DateTimeField(auto_now_add=True)
    updated_at     = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        verbose_name = 'Regra de Pontuação'
        verbose_name_plural = 'Regras de Pontuação'

    def __str__(self):
        return self.name

    def compute_score(self, correct: int, wrong: int, blank: int) -> int:
        """Retorna a pontuação final para os contadores informados."""
        raw = correct * self.correct_points + wrong * self.wrong_points + blank * self.blank_points
        return int(round(raw))


# ─── Banca ────────────────────────────────────────────────────────────────────

class Banca(models.Model):
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name       = models.CharField(max_length=100, unique=True)
    slug       = models.SlugField(max_length=100, unique=True, blank=True)
    sigla      = models.CharField(max_length=20)
    scoring_rule = models.ForeignKey(
        'ScoringRule',
        on_delete=models.PROTECT,
        related_name='bancas',
        null=True,   # null permitido apenas durante migração; será preenchido em seguida
        blank=True,
    )
    is_active  = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='banca_created')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='banca_updated')

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['name']
        verbose_name = 'Banca'
        verbose_name_plural = 'Bancas'
        constraints = [
            # Nome único sem diferenciar acentos, maiúsculas e espaços (ver unicidade.py)
            models.UniqueConstraint(
                chave_nome(), name=CONSTRAINT_BANCA,
                condition=models.Q(deleted_at__isnull=True),
                violation_error_message=BANCA_REPETIDA,
            ),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Banca.all_objects, self.name, max_length=100, exclude_pk=self.pk)
        super().save(*args, **kwargs)

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])

    def restore(self):
        self.deleted_at = None
        self.save(update_fields=['deleted_at'])

    @property
    def is_deleted(self):
        return self.deleted_at is not None


# ─── Tag ──────────────────────────────────────────────────────────────────────

class Tag(models.Model):
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name       = models.CharField(max_length=100, unique=True)
    slug       = models.SlugField(max_length=100, unique=True, blank=True)
    color      = models.CharField(max_length=7, default='#6366f1')
    is_active  = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='tag_created')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='tag_updated')

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['name']
        verbose_name = 'Tag'
        verbose_name_plural = 'Tags'

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])

    def restore(self):
        self.deleted_at = None
        self.save(update_fields=['deleted_at'])

    @property
    def is_deleted(self):
        return self.deleted_at is not None


# ─── QuizInvite ───────────────────────────────────────────────────────────────

class QuizInvite(models.Model):
    STATUS_PENDING  = 'pending'
    STATUS_ACCEPTED = 'accepted'
    STATUS_DECLINED = 'declined'
    STATUS_REVOKED  = 'revoked'
    STATUS_CHOICES = [
        (STATUS_PENDING,  'Pendente'),
        (STATUS_ACCEPTED, 'Aceito'),
        (STATUS_DECLINED, 'Recusado'),
        (STATUS_REVOKED,  'Revogado'),
    ]

    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz        = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='invites')
    email       = models.EmailField()
    token       = models.CharField(max_length=64, unique=True, blank=True)
    status      = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at  = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    expires_at  = models.DateTimeField(null=True, blank=True)
    created_by  = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='quiz_invites_created',
    )

    class Meta:
        unique_together = [('quiz', 'email')]
        ordering = ['-created_at']
        verbose_name = 'Convite de Simulado'
        verbose_name_plural = 'Convites de Simulado'

    def __str__(self):
        return f"{self.email} → {self.quiz.title}"

    def save(self, *args, **kwargs):
        if not self.token:
            self.token = secrets.token_urlsafe(32)
        super().save(*args, **kwargs)


# ─── QuizNature ───────────────────────────────────────────────────────────────

class QuizNature(models.Model):
    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name        = models.CharField(max_length=100, unique=True)
    color       = models.CharField(max_length=7, default='#6366f1')
    is_active   = models.BooleanField(default=True)
    created_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)
    deleted_at  = models.DateTimeField(null=True, blank=True, db_index=True)
    created_by  = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='nature_created')
    updated_by  = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='nature_updated')

    objects     = SoftDeleteManager()
    all_objects = AllObjectsManager()

    class Meta:
        ordering = ['name']
        verbose_name = 'Natureza / Tipo'
        verbose_name_plural = 'Naturezas / Tipos'

    def __str__(self):
        return self.name

    def soft_delete(self):
        """Marca como deletado sem remover do banco."""
        self.deleted_at = timezone.now()
        self.save(update_fields=['deleted_at'])

    def restore(self):
        """Desfaz o soft delete."""
        self.deleted_at = None
        self.save(update_fields=['deleted_at'])

    @property
    def is_deleted(self):
        return self.deleted_at is not None


# ─── UserQuizShortcut ─────────────────────────────────────────────────────────

class UserQuizShortcut(models.Model):
    """Atalho pessoal vinculando um usuário a um simulado público de acesso rápido."""
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user       = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='quiz_shortcuts',
    )
    quiz       = models.ForeignKey(
        Quiz,
        on_delete=models.CASCADE,
        related_name='shortcuts',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='shortcut_created',
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='shortcut_updated',
    )

    class Meta:
        unique_together = [('user', 'quiz')]
        ordering        = ['-created_at']
        verbose_name    = 'Atalho de Simulado'
        verbose_name_plural = 'Atalhos de Simulado'

    def __str__(self):
        return f"{self.user.email} → {self.quiz.title}"


# ─── Notification ─────────────────────────────────────────────────────────────

class Notification(models.Model):
    TYPE_QUIZ_INVITE      = 'quiz_invite'
    TYPE_INVITE_ACCEPTED  = 'invite_accepted'
    TYPE_INVITE_DECLINED  = 'invite_declined'
    TYPE_QUIZ_FINISHED    = 'quiz_finished'
    TYPE_QUIZ_STATUS      = 'quiz_status'
    TYPE_QUIZ_ENDING_72H  = 'quiz_ending_72h'
    TYPE_QUIZ_ENDING_24H  = 'quiz_ending_24h'
    TYPE_RANKING_DROP     = 'ranking_drop'
    TYPE_PERFORMANCE      = 'performance_agent'
    TYPE_PREMIUM_WELCOME  = 'premium_welcome'
    TYPE_PREMIUM_EXPIRING = 'premium_expiring'

    TYPE_CHOICES = [
        (TYPE_QUIZ_INVITE,     'Convite para simulado'),
        (TYPE_INVITE_ACCEPTED, 'Convite aceito'),
        (TYPE_INVITE_DECLINED, 'Convite recusado'),
        (TYPE_QUIZ_FINISHED,   'Simulado concluído'),
        (TYPE_QUIZ_STATUS,     'Status do simulado alterado'),
        (TYPE_QUIZ_ENDING_72H, 'Simulado encerrando em 72h'),
        (TYPE_QUIZ_ENDING_24H, 'Simulado encerrando em 24h'),
        (TYPE_RANKING_DROP,    'Queda no ranking'),
        (TYPE_PERFORMANCE,     'Agente de desempenho'),
        (TYPE_PREMIUM_WELCOME,  'Plano Premium ativado'),
        (TYPE_PREMIUM_EXPIRING, 'Plano Premium perto do fim'),
    ]

    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user       = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='quiz_notifications',
    )
    type       = models.CharField(max_length=30, choices=TYPE_CHOICES)
    title      = models.CharField(max_length=200)
    body       = models.TextField(blank=True, default='')
    is_read    = models.BooleanField(default=False)
    link       = models.CharField(max_length=500, blank=True, default='')
    invite     = models.ForeignKey(
        QuizInvite,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='notifications',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Notificação'
        verbose_name_plural = 'Notificações'

    def __str__(self):
        return f"{self.user.email} - {self.title}"


# ─── GlobalNotice ─────────────────────────────────────────────────────────────

class GlobalNotice(models.Model):
    PRIORITY_CHOICES = [
        ('low',    'Baixa'),
        ('medium', 'Média'),
        ('high',   'Alta'),
    ]
    TYPE_CHOICES = [
        ('single', 'Aviso Único'),
        ('period', 'Aviso por Período'),
    ]

    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title       = models.CharField(max_length=150)
    message     = models.TextField()
    notice_type = models.CharField(max_length=10, choices=TYPE_CHOICES, default='single')
    is_active   = models.BooleanField(default=True)
    priority    = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default='medium')
    starts_at   = models.DateTimeField(null=True, blank=True)
    ends_at     = models.DateTimeField(null=True, blank=True)
    created_by  = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='created_notices',
    )
    updated_by  = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='updated_notices',
    )
    created_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        db_table = 'quizzes_globalnotice'
        verbose_name = 'Aviso Global'
        verbose_name_plural = 'Avisos Globais'

    def __str__(self):
        return self.title


class GlobalNoticeDismiss(models.Model):
    """Registra quais usuários dispensaram avisos do tipo único."""
    id           = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    notice       = models.ForeignKey(GlobalNotice, on_delete=models.CASCADE, related_name='dismissals')
    user         = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='dismissed_notices')
    dismissed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('notice', 'user')
        db_table = 'quizzes_globalnoticedismiss'
        verbose_name = 'Dispensa de Aviso'
        verbose_name_plural = 'Dispensas de Aviso'

    def __str__(self):
        return f"{self.user.email} dismissed {self.notice.title}"
