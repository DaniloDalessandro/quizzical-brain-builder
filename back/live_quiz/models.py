import random
import string
import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone


def _generate_join_code():
    """Gera um PIN numérico de 6 dígitos único entre salas ativas."""
    for _ in range(100):
        code = ''.join(random.choices(string.digits, k=6))
        if not LiveQuiz.objects.filter(join_code=code, status__in=[
            LiveQuiz.STATUS_DRAFT, LiveQuiz.STATUS_WAITING, LiveQuiz.STATUS_ACTIVE
        ]).exists():
            return code
    # Fallback: qualquer código único
    while True:
        code = ''.join(random.choices(string.digits, k=6))
        if not LiveQuiz.objects.filter(join_code=code).exists():
            return code


class LiveQuiz(models.Model):
    """Quiz ao vivo — competição multiplayer em tempo real."""

    STATUS_DRAFT    = "draft"
    STATUS_WAITING  = "waiting"
    STATUS_ACTIVE   = "active"
    STATUS_FINISHED = "finished"
    STATUS_CANCELLED = "cancelled"

    STATUS_CHOICES = [
        (STATUS_DRAFT,     "Rascunho"),
        (STATUS_WAITING,   "Aguardando participantes"),
        (STATUS_ACTIVE,    "Em andamento"),
        (STATUS_FINISHED,  "Finalizado"),
        (STATUS_CANCELLED, "Cancelado"),
    ]

    # Modos de encerramento da pergunta
    ADVANCE_FIRST  = "first_to_answer"
    ADVANCE_TIMED  = "timed"

    ADVANCE_CHOICES = [
        (ADVANCE_FIRST, "Primeiro a responder — primeira resposta encerra a questão"),
        (ADVANCE_TIMED, "Aguardar o tempo — questão fica aberta pelo tempo configurado"),
    ]

    TRANSITION_SECONDS = 5  # segundos na tela de resultado entre perguntas

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    join_code = models.CharField(max_length=6, unique=True, blank=True, db_index=True)
    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_quizzes_created",
    )

    # Informações básicas
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")

    # Configurações da partida
    question_count = models.PositiveIntegerField(default=10)
    time_per_question = models.PositiveIntegerField(default=30, help_text="Segundos por pergunta")
    max_participants = models.PositiveIntegerField(default=100, help_text="Limite de participantes (0 = sem limite)")
    advance_mode = models.CharField(max_length=20, choices=ADVANCE_CHOICES, default=ADVANCE_TIMED)
    shuffle_questions = models.BooleanField(default=True, help_text="Embaralhar ordem das perguntas")
    shuffle_options = models.BooleanField(default=True, help_text="Embaralhar alternativas")
    show_partial_ranking = models.BooleanField(default=True, help_text="Mostrar ranking após cada pergunta")
    allow_late_join = models.BooleanField(default=True, help_text="Permitir entrada após início (sempre liberada)")
    pause_between_questions = models.BooleanField(default=False, help_text="Exibir tela de pausa entre perguntas — criador avança manualmente")
    creator_participates = models.BooleanField(default=True, help_text="Criador participa como jogador")
    winner_count = models.PositiveIntegerField(default=3, help_text="Quantidade de vencedores exibidos no ranking final")

    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default=STATUS_DRAFT)

    # Conteúdos (disciplinas)
    disciplines = models.ManyToManyField(
        "quizzes.Discipline",
        blank=True,
        related_name="live_quizzes",
    )

    # Participantes convidados (M2M)
    invited_users = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        blank=True,
        related_name="live_quizzes_invited",
        through="LiveQuizInvite",
    )

    # Questões selecionadas aleatoriamente no momento da criação/início
    questions = models.ManyToManyField(
        "quizzes.Question",
        through="LiveQuizQuestion",
        blank=True,
        related_name="live_quizzes",
    )

    # Estado da sessão ao vivo
    current_question_index = models.IntegerField(default=-1)  # -1 = não iniciado
    question_started_at = models.DateTimeField(null=True, blank=True)
    question_ends_at = models.DateTimeField(null=True, blank=True)
    transition_ends_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Quiz ao Vivo"
        verbose_name_plural = "Quizzes ao Vivo"

    def save(self, *args, **kwargs):
        if not self.join_code:
            self.join_code = _generate_join_code()
        # Nome sempre em MAIÚSCULAS, venha de onde vier (API, admin, scripts)
        if self.name:
            self.name = self.name.strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name

    @property
    def active_participant_count(self):
        return self.participants.filter(is_removed=False).count()

    @property
    def participant_count(self):
        return self.participants.count()

    @property
    def current_question(self):
        if self.current_question_index < 0:
            return None
        return self.live_questions.filter(order=self.current_question_index).first()

    def is_question_expired(self):
        if not self.question_ends_at:
            if not self.question_started_at:
                return False
            elapsed = (timezone.now() - self.question_started_at).total_seconds()
            return elapsed >= self.time_per_question
        return timezone.now() >= self.question_ends_at

    def seconds_remaining(self):
        if self.question_ends_at:
            remaining = (self.question_ends_at - timezone.now()).total_seconds()
            return max(0, remaining)
        if not self.question_started_at:
            return self.time_per_question
        elapsed = (timezone.now() - self.question_started_at).total_seconds()
        return max(0, self.time_per_question - elapsed)


class LiveQuizInvite(models.Model):
    """Convite para participar de um quiz ao vivo."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz = models.ForeignKey(LiveQuiz, on_delete=models.CASCADE, related_name="invites")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_quiz_invites",
    )
    joined_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("quiz", "user")
        verbose_name = "Convite Quiz ao Vivo"

    def __str__(self):
        return f"{self.user} → {self.quiz}"


class LiveQuizQuestion(models.Model):
    """Questão selecionada para um quiz ao vivo, com ordem."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz = models.ForeignKey(LiveQuiz, on_delete=models.CASCADE, related_name="live_questions")
    question = models.ForeignKey(
        "quizzes.Question",
        on_delete=models.CASCADE,
        related_name="live_quiz_questions",
    )
    order = models.PositiveIntegerField()
    # Ordem das alternativas embaralhada (lista de IDs de opções)
    shuffled_option_ids = models.JSONField(default=list, blank=True)

    class Meta:
        unique_together = ("quiz", "order")
        ordering = ["order"]
        verbose_name = "Questão do Quiz ao Vivo"

    def __str__(self):
        return f"{self.quiz} Q{self.order}"


class LiveQuizParticipant(models.Model):
    """Participante num quiz ao vivo — criado ao entrar na sala."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz = models.ForeignKey(LiveQuiz, on_delete=models.CASCADE, related_name="participants")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_quiz_participations",
    )
    nickname = models.CharField(max_length=50, blank=True, default="")

    # Pontuação — FloatField para suportar bônus de 0.5
    score = models.FloatField(default=0.0)
    correct_count = models.PositiveIntegerField(default=0)
    wrong_count = models.PositiveIntegerField(default=0)
    speed_bonus_count = models.PositiveIntegerField(default=0, help_text="Quantidade de bônus de velocidade recebidos")
    correct_time_sum = models.FloatField(default=0.0, help_text="Soma dos tempos nas respostas corretas (desempate)")

    # Conexão
    is_connected = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    # Remoção
    is_removed = models.BooleanField(default=False, db_index=True)
    removed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="live_quiz_removals",
    )
    removed_at = models.DateTimeField(null=True, blank=True)
    removal_reason = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        unique_together = ("quiz", "user")
        ordering = ["-score", "correct_time_sum", "joined_at"]
        verbose_name = "Participante Quiz ao Vivo"

    def __str__(self):
        return f"{self.user} em {self.quiz}"

    def get_display_name(self):
        if self.nickname:
            return self.nickname
        profile = getattr(self.user, "profile", None)
        if profile:
            name = f"{profile.first_name or ''} {profile.last_name or ''}".strip()
            return name or self.user.email
        return self.user.email

    @property
    def rank_position(self):
        """Posição no ranking ativo (apenas não-removidos)."""
        qs = LiveQuizParticipant.objects.filter(
            quiz=self.quiz, is_removed=False
        ).order_by("-score", "correct_time_sum", "joined_at")
        for i, p in enumerate(qs, 1):
            if p.id == self.id:
                return i
        return None


class LiveQuizAnswer(models.Model):
    """Resposta de um participante para uma questão."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    participant = models.ForeignKey(LiveQuizParticipant, on_delete=models.CASCADE, related_name="answers")
    live_question = models.ForeignKey(LiveQuizQuestion, on_delete=models.CASCADE, related_name="answers")
    option = models.ForeignKey(
        "quizzes.Option",
        on_delete=models.CASCADE,
        null=True, blank=True,
        related_name="live_answers",
    )
    is_correct = models.BooleanField(default=False)
    points_awarded = models.FloatField(default=0.0)
    speed_bonus = models.FloatField(default=0.0, help_text="Bônus de velocidade recebido (0.5 ou 0.0)")
    is_fastest_correct = models.BooleanField(default=False, help_text="Foi o acerto correto mais rápido")

    # Timestamps para cálculo preciso de tempo
    question_opened_at = models.DateTimeField(null=True, blank=True, help_text="Quando a pergunta foi aberta")
    answered_at = models.DateTimeField(auto_now_add=True)

    time_taken_ms = models.PositiveIntegerField(default=0, help_text="Tempo de resposta em milissegundos")
    time_taken = models.FloatField(default=0.0, help_text="Segundos para responder (compatibilidade)")

    class Meta:
        unique_together = ("participant", "live_question")
        ordering = ["answered_at"]
        verbose_name = "Resposta Quiz ao Vivo"
        indexes = [
            models.Index(fields=["live_question", "is_correct", "answered_at"]),
        ]

    def __str__(self):
        return f"{self.participant.user} Q{self.live_question.order}: {'✓' if self.is_correct else '✗'}"
