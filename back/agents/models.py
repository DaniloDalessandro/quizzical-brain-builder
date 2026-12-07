"""
Modelos de persistência do sistema multi-agente.

AgentJob        - registro permanente de cada execução (sobrevive a flushes do Redis)
AgentRun        - rastreamento por agente individual (observabilidade)
AgentFeedback   - feedback dos usuários para o loop de aprendizado
QuestionEmbedding - vetores para busca semântica (pgvector)
"""

import uuid

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models

User = get_user_model()


class AgentJob(models.Model):
    """Registro persistente de cada execução do orquestrador."""

    class Status(models.TextChoices):
        PENDING = 'pending', 'Aguardando'
        RUNNING = 'running', 'Executando'
        DONE    = 'done',    'Concluído'
        ERROR   = 'error',   'Erro'

    id              = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user            = models.ForeignKey(User, on_delete=models.CASCADE, related_name='agent_jobs')
    status          = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    phase           = models.CharField(max_length=100, default='starting')
    progress        = models.PositiveSmallIntegerField(default=0)
    message         = models.TextField(default='')
    error           = models.TextField(blank=True)
    result          = models.JSONField(null=True, blank=True)

    # Input
    edital_filename = models.CharField(max_length=255, blank=True)
    cargo_hint      = models.CharField(max_length=255, blank=True)

    # Métricas
    tokens_used     = models.PositiveIntegerField(default=0)
    questions_bank  = models.PositiveSmallIntegerField(default=0, help_text='Questões retiradas do banco')
    questions_gen   = models.PositiveSmallIntegerField(default=0, help_text='Questões geradas pela IA')

    created_at      = models.DateTimeField(auto_now_add=True, db_index=True)
    completed_at    = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes  = [models.Index(fields=['user', 'status'])]
        verbose_name = 'Job do Agente'
        verbose_name_plural = 'Jobs do Agente'

    def __str__(self) -> str:
        return f'AgentJob {self.id} [{self.status}] - {self.user}'


class AgentRun(models.Model):
    """Rastreamento de execução de cada agente dentro de um job."""

    job         = models.ForeignKey(AgentJob, on_delete=models.CASCADE, related_name='runs')
    agent_name  = models.CharField(max_length=100, db_index=True)
    started_at  = models.DateTimeField()
    ended_at    = models.DateTimeField(null=True, blank=True)
    success     = models.BooleanField(default=False)
    tokens_used = models.PositiveIntegerField(default=0)
    duration_ms = models.PositiveIntegerField(default=0)
    error       = models.TextField(blank=True)
    context_out = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['started_at']
        indexes  = [models.Index(fields=['job', 'agent_name'])]
        verbose_name = 'Execução do Agente'
        verbose_name_plural = 'Execuções do Agente'

    def __str__(self) -> str:
        status = 'ok' if self.success else 'fail'
        return f'{self.agent_name} [{status}] {self.duration_ms}ms @ job={self.job_id}'


class AgentFeedback(models.Model):
    """
    Feedback dos usuários sobre questões geradas.
    Alimenta o loop de aprendizado: questões aprovadas têm peso maior na busca semântica.
    """

    class Kind(models.TextChoices):
        THUMBS_UP   = 'thumbs_up',   'Aprovado'
        THUMBS_DOWN = 'thumbs_down', 'Reprovado'
        REPORTED    = 'reported',    'Reportado'

    job           = models.ForeignKey(AgentJob, on_delete=models.SET_NULL, null=True, blank=True, related_name='feedbacks')
    question      = models.ForeignKey('quizzes.Question', on_delete=models.CASCADE, related_name='agent_feedbacks', null=True, blank=True)
    user          = models.ForeignKey(User, on_delete=models.CASCADE)
    kind          = models.CharField(max_length=20, choices=Kind.choices, db_index=True)
    comment       = models.TextField(blank=True)
    processed     = models.BooleanField(default=False, db_index=True)
    created_at    = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes  = [models.Index(fields=['question', 'kind'])]
        verbose_name = 'Feedback do Agente'
        verbose_name_plural = 'Feedbacks do Agente'

    def __str__(self) -> str:
        return f'{self.kind} q={self.question_id} user={self.user_id}'


class QuestionEmbedding(models.Model):
    """
    Embedding vetorial de cada questão para busca semântica via pgvector.
    Gerado automaticamente ao criar/atualizar questões.
    Aprovações de feedback aumentam o peso via campo `score`.
    """

    question    = models.OneToOneField(
        'quizzes.Question',
        on_delete=models.CASCADE,
        related_name='embedding_record',
    )
    # Vetor serializado como JSON list (pgvector é opcional; fallback para lista)
    # Se pgvector estiver instalado, a migration 0002 adiciona a coluna nativa.
    vector_json = models.JSONField(default=list, help_text='Embedding como lista de floats')
    model_name  = models.CharField(max_length=200, default='')
    # Score de qualidade: aumenta com thumbs_up, diminui com thumbs_down
    score       = models.FloatField(default=1.0, db_index=True)
    created_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['score', 'model_name'])]
        verbose_name = 'Embedding de Questão'
        verbose_name_plural = 'Embeddings de Questão'

    def __str__(self) -> str:
        return f'Embedding q={self.question_id} score={self.score:.2f}'
