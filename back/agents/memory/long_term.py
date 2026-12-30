"""
Memória de longo prazo - busca semântica por similaridade vetorial.

Estratégia:
  1. Cada questão tem um embedding gerado pelo EmbeddingService.
  2. Na busca, o texto da disciplina + tópicos é convertido em embedding.
  3. A similaridade é calculada via produto escalar (cosine) em Python
     (sem pgvector nativo - portável em qualquer PostgreSQL).
  4. O campo `score` em QuestionEmbedding é ajustado pelo feedback:
     thumbs_up → score += 0.1 / thumbs_down → score -= 0.2

  Quando o banco de embeddings estiver vazio ou o EmbeddingService não estiver
  configurado, a busca cai silenciosamente para o método keyword do BankSearchAgent.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING

from agents.core.logging import get_logger

if TYPE_CHECKING:
    from quizzes.models import Question

log = get_logger(__name__)


def _cosine(a: list[float], b: list[float]) -> float:
    """Similaridade coseno entre dois vetores."""
    dot   = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(x * x for x in b))
    if mag_a == 0 or mag_b == 0:
        return 0.0
    return dot / (mag_a * mag_b)


class LongTermMemory:
    """
    Busca semântica de questões via embeddings.

    Uso:
        ltm = LongTermMemory()
        questions = ltm.find_similar(
            discipline='Português',
            topics=['Concordância verbal', 'Regência'],
            needed=10,
            exclude_ids={uuid1, uuid2},
            banca_name='FCC',
        )
    """

    def __init__(self, embedding_service=None) -> None:
        self._emb = embedding_service   # EmbeddingService | None

    @property
    def available(self) -> bool:
        """True se o serviço de embeddings estiver configurado."""
        return self._emb is not None and self._emb.available

    def find_similar(
        self,
        discipline:  str,
        topics:      list[str],
        needed:      int,
        exclude_ids: set,
        banca_name:  str = '',
    ) -> list['Question']:
        """
        Retorna até `needed` questões semanticamente similares à disciplina+tópicos.
        Retorna lista vazia se embeddings não estiverem disponíveis.
        """
        if not self.available:
            return []

        query_text = self._build_query(discipline, topics)
        try:
            query_vec = self._emb.embed(query_text)
        except Exception as exc:
            log.warning('embedding_query_failed', error=str(exc), discipline=discipline)
            return []

        if not query_vec:
            return []

        return self._search(query_vec, discipline, needed, exclude_ids, banca_name)

    def embed_question(self, question: 'Question') -> bool:
        """
        Gera e salva o embedding de uma questão.
        Retorna True se bem-sucedido.
        """
        if not self.available:
            return False

        text = self._question_text(question)
        try:
            vec = self._emb.embed(text)
        except Exception as exc:
            log.warning('embedding_question_failed', error=str(exc), question_id=str(question.id))
            return False

        from agents.models import QuestionEmbedding
        QuestionEmbedding.objects.update_or_create(
            question   = question,
            defaults   = {
                'vector_json': vec,
                'model_name':  self._emb.model_name,
            },
        )
        return True

    def apply_feedback(self, question_id, positive: bool) -> None:
        """
        Ajusta o score da questão baseado no feedback.
        Questões aprovadas ficam mais relevantes nas próximas buscas.
        """
        from agents.models import QuestionEmbedding
        try:
            emb = QuestionEmbedding.objects.get(question_id=question_id)
            emb.score = max(0.1, emb.score + (0.1 if positive else -0.2))
            emb.save(update_fields=['score'])
        except QuestionEmbedding.DoesNotExist:
            pass

    # ── Internos ─────────────────────────────────────────────────────────────

    def _build_query(self, discipline: str, topics: list[str]) -> str:
        parts = [discipline]
        if topics:
            parts.extend(topics[:8])
        return ' | '.join(parts)

    def _question_text(self, question: 'Question') -> str:
        disc = question.discipline.name if question.discipline else ''
        opts = ' '.join(o.text for o in question.options.all()[:5])
        return f'{disc} {question.text} {opts}'.strip()

    def _search(
        self,
        query_vec:   list[float],
        discipline:  str,
        needed:      int,
        exclude_ids: set,
        banca_name:  str,
    ) -> list['Question']:
        from agents.models import QuestionEmbedding
        from quizzes.models import Question

        # Busca embeddings de questões ativas da disciplina
        qs = (
            QuestionEmbedding.objects
            .filter(question__is_active=True, question__deleted_at__isnull=True)
            .filter(question__discipline__name__icontains=discipline)
            .exclude(question_id__in=exclude_ids)
            .select_related('question__discipline', 'question__banca')
            .prefetch_related('question__options')
            # Limita para não carregar o banco inteiro
            .order_by('-score')[:min(needed * 10, 200)]
        )

        scored: list[tuple[float, 'Question']] = []
        for emb_record in qs:
            vec = emb_record.vector_json
            if not vec:
                continue
            sim   = _cosine(query_vec, vec)
            bonus = 0.2 if (banca_name and emb_record.question.banca
                            and banca_name.lower() in emb_record.question.banca.name.lower()) else 0.0
            # Score final = similaridade + bônus de banca + peso de qualidade
            final = sim + bonus + (emb_record.score - 1.0) * 0.05
            scored.append((final, emb_record.question))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [q for _, q in scored[:needed]]
