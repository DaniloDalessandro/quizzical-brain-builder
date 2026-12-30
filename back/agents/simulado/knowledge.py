"""
QuestionKnowledgeBase - base de conhecimento de questões com RAG via PgVector.

Estratégia:
  1. Tenta usar PgVector nativo (PostgreSQL + extensão pgvector) via Agno.
  2. Cai graciosamente para busca coseno em Python (SQLite / Postgres sem pgvector).

O Agno Knowledge + PgVector indexa questões como documentos e permite
busca semântica híbrida (vetorial + filtragem por metadados).

Uso:
    kb = QuestionKnowledgeBase()
    results = kb.search(discipline='Português', topics=['concordância'], needed=10)
    kb.index_question(question_obj)
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from agents.core.logging import get_logger

if TYPE_CHECKING:
    from quizzes.models import Question

log = get_logger(__name__)


# ── PgVector availability check ───────────────────────────────────────────────

def _pgvector_available() -> bool:
    """True se pgvector estiver instalado e o banco for PostgreSQL."""
    try:
        import pgvector  # noqa: F401
        from django.conf import settings as _s
        db = _s.DATABASES.get('default', {})
        return 'postgres' in db.get('ENGINE', '').lower()
    except ImportError:
        return False


def _get_db_url() -> str:
    """Constrói a URL de conexão PostgreSQL a partir das settings do Django."""
    from django.conf import settings as _s
    db = _s.DATABASES['default']
    user     = db.get('USER', '')
    password = db.get('PASSWORD', '')
    host     = db.get('HOST', 'localhost')
    port     = db.get('PORT', '5432')
    name     = db.get('NAME', '')
    if password:
        return f'postgresql+psycopg://{user}:{password}@{host}:{port}/{name}'
    return f'postgresql+psycopg://{user}@{host}:{port}/{name}'


# ── Agno PgVector Knowledge Base ─────────────────────────────────────────────

class _PgVectorKB:
    """
    Wrapper do Agno Knowledge + PgVector para questões.
    Apenas instanciado quando PostgreSQL + pgvector estão disponíveis.
    """

    def __init__(self, embedding_service) -> None:
        from agno.knowledge.knowledge import Knowledge
        from agno.vectordb.pgvector.pgvector import PgVector
        from agno.vectordb.pgvector.index import HNSW
        from agno.vectordb.distance import Distance

        self._emb = embedding_service

        class _AgnoEmbedder:
            """Adaptador: wraps EmbeddingService para a interface do Agno."""
            def __init__(self, svc):
                self._svc = svc
                self.dimensions = svc.dimensions

            def get_embedding(self, text: str) -> list[float]:
                return self._svc.embed(text)

            def get_embedding_and_usage(self, text: str):
                vec = self._svc.embed(text)
                return vec, None

        self._vector_db = PgVector(
            table_name  = 'nexus_question_vectors',
            db_url      = _get_db_url(),
            embedder    = _AgnoEmbedder(embedding_service),
            distance    = Distance.cosine,
            vector_index= HNSW(lists=100),
        )
        self._kb = Knowledge(
            vector_db   = self._vector_db,
            max_results = 50,
        )

    @property
    def available(self) -> bool:
        return True

    def search(
        self,
        discipline:  str,
        topics:      list[str],
        needed:      int,
        exclude_ids: set,
        banca_ids:   set | None = None,
    ) -> list['Question']:
        from quizzes.models import Question

        query = self._build_query(discipline, topics)
        try:
            docs = self._kb.search(query, num_documents=needed * 3)
        except Exception as exc:
            log.warning('pgvector_search_failed', error=str(exc))
            return []

        result: list['Question'] = []
        seen: set = set(exclude_ids)
        for doc in docs:
            qid = doc.meta_data.get('question_id') if doc.meta_data else None
            if not qid or qid in seen:
                continue
            try:
                q = (
                    Question.objects
                    .select_related('discipline', 'banca')
                    .prefetch_related('options')
                    .get(id=qid, is_active=True)
                )
                if banca_ids is not None and q.banca_id not in banca_ids:
                    continue
                result.append(q)
                seen.add(qid)
                if len(result) >= needed:
                    break
            except Question.DoesNotExist:
                pass

        return result

    def index_question(self, question: 'Question') -> None:
        from agno.knowledge.document import Document
        text = _question_to_text(question)
        doc  = Document(
            id        = str(question.id),
            content   = text,
            meta_data = {
                'question_id': str(question.id),
                'discipline':  question.discipline.name if question.discipline else '',
                'banca':       question.banca.name if question.banca else '',
            },
        )
        try:
            self._kb.load_documents([doc], upsert=True)
        except Exception as exc:
            log.warning('pgvector_index_failed', error=str(exc), question_id=str(question.id))

    @staticmethod
    def _build_query(discipline: str, topics: list[str]) -> str:
        parts = [discipline] + (topics[:6] if topics else [])
        return ' | '.join(parts)


# ── Fallback coseno (portável) ────────────────────────────────────────────────

def _cosine(a: list[float], b: list[float]) -> float:
    dot   = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(x * x for x in b))
    return (dot / (mag_a * mag_b)) if (mag_a and mag_b) else 0.0


def _question_to_text(question: 'Question') -> str:
    disc = question.discipline.name if question.discipline else ''
    opts = ' '.join(o.text for o in question.options.all()[:5])
    return f'{disc} {question.text} {opts}'.strip()


class _CosineKB:
    """
    Fallback para busca coseno em Python - usado quando pgvector não está disponível.
    Mantém o comportamento exato do LongTermMemory original.
    """

    def __init__(self, embedding_service) -> None:
        self._emb = embedding_service

    @property
    def available(self) -> bool:
        return self._emb is not None and self._emb.available

    def search(
        self,
        discipline:  str,
        topics:      list[str],
        needed:      int,
        exclude_ids: set,
        banca_ids:   set | None = None,
    ) -> list['Question']:
        if not self.available:
            return []

        query_text = discipline + (' | '.join(topics[:8]) if topics else '')
        try:
            query_vec = self._emb.embed(query_text)
        except Exception as exc:
            log.warning('embedding_query_failed', error=str(exc))
            return []

        from agents.models import QuestionEmbedding

        qs = (
            QuestionEmbedding.objects
            .filter(question__is_active=True, question__deleted_at__isnull=True, question__discipline__name__icontains=discipline)
            .exclude(question_id__in=exclude_ids)
            .select_related('question__discipline', 'question__banca')
            .prefetch_related('question__options')
            .order_by('-score')
        )
        if banca_ids is not None:
            qs = qs.filter(question__banca_id__in=banca_ids)
        qs = qs[:min(needed * 10, 200)]

        scored: list[tuple[float, Any]] = []
        for rec in qs:
            vec = rec.vector_json
            if not vec:
                continue
            sim = _cosine(query_vec, vec)
            scored.append((sim + (rec.score - 1.0) * 0.05, rec.question))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [q for _, q in scored[:needed]]

    def index_question(self, question: 'Question') -> bool:
        if not self.available:
            return False
        text = _question_to_text(question)
        try:
            vec = self._emb.embed(text)
        except Exception as exc:
            log.warning('embed_failed', error=str(exc))
            return False
        from agents.models import QuestionEmbedding
        QuestionEmbedding.objects.update_or_create(
            question=question,
            defaults={'vector_json': vec, 'model_name': self._emb.model_name},
        )
        return True


# ── Fachada pública ───────────────────────────────────────────────────────────

class QuestionKnowledgeBase:
    """
    Base de conhecimento de questões com RAG.

    Usa PgVector (Agno) quando PostgreSQL + extensão pgvector estão disponíveis.
    Cai para busca coseno em Python caso contrário.

    Uso:
        kb = QuestionKnowledgeBase(embedding_service)
        questions = kb.search('Português', ['concordância', 'regência'], needed=10, exclude_ids=set())
        kb.index_question(question_obj)
        kb.apply_feedback(question_id, positive=True)
    """

    def __init__(self, embedding_service=None) -> None:
        self._emb = embedding_service
        self._backend = self._init_backend()
        mode = 'pgvector' if isinstance(self._backend, _PgVectorKB) else 'cosine'
        log.info('knowledge_base_init', mode=mode, available=self._backend.available)

    def _init_backend(self):
        if self._emb and self._emb.available and _pgvector_available():
            try:
                kb = _PgVectorKB(self._emb)
                return kb
            except Exception as exc:
                log.warning('pgvector_init_failed', error=str(exc), fallback='cosine')
        return _CosineKB(self._emb)

    @property
    def available(self) -> bool:
        return self._backend.available

    def search(
        self,
        discipline:  str,
        topics:      list[str],
        needed:      int,
        exclude_ids: set,
        banca_ids:   set | None = None,
    ) -> list['Question']:
        return self._backend.search(discipline, topics, needed, exclude_ids, banca_ids)

    def index_question(self, question: 'Question') -> None:
        self._backend.index_question(question)

    def apply_feedback(self, question_id: str, positive: bool) -> None:
        """Ajusta score de qualidade (compatibilidade com LongTermMemory)."""
        from agents.models import QuestionEmbedding
        try:
            emb = QuestionEmbedding.objects.get(question_id=question_id)
            emb.score = max(0.1, emb.score + (0.1 if positive else -0.2))
            emb.save(update_fields=['score'])
        except QuestionEmbedding.DoesNotExist:
            pass
