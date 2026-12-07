"""
Memória de curto prazo - Redis com escopo por job.

Armazena o contexto da execução atual: tópicos já abordados, resultados parciais,
estado de cada disciplina. Expira junto com o job (TTL = 24h).

É thread-safe para leituras concorrentes; writes são sequenciais por job
(apenas o worker Celery escreve, o endpoint de status apenas lê).
"""

from __future__ import annotations

from typing import Any

from django.core.cache import cache

_PREFIX = 'agent_stm:'
_TTL    = 60 * 60 * 24   # 24 horas


class ShortTermMemory:
    """
    Memória de curto prazo por job.

    Uso:
        mem = ShortTermMemory(job_id)
        mem.set('cargo', 'Analista de TI')
        mem.append('covered_topics:Português', 'Concordância verbal')
        topics = mem.get_list('covered_topics:Português')
    """

    def __init__(self, job_id: str) -> None:
        self._key = f'{_PREFIX}{job_id}'

    # ── Primitivas ────────────────────────────────────────────────────────────

    def set(self, field: str, value: Any) -> None:
        data = cache.get(self._key) or {}
        data[field] = value
        cache.set(self._key, data, timeout=_TTL)

    def get(self, field: str, default: Any = None) -> Any:
        data = cache.get(self._key) or {}
        return data.get(field, default)

    def delete(self, field: str) -> None:
        data = cache.get(self._key) or {}
        data.pop(field, None)
        cache.set(self._key, data, timeout=_TTL)

    def clear(self) -> None:
        cache.delete(self._key)

    # ── Helpers para listas ───────────────────────────────────────────────────

    def append(self, field: str, value: Any) -> None:
        """Adiciona um item ao final de uma lista armazenada no campo."""
        data = cache.get(self._key) or {}
        lst  = data.get(field, [])
        lst.append(value)
        data[field] = lst
        cache.set(self._key, data, timeout=_TTL)

    def get_list(self, field: str) -> list:
        return self.get(field) or []

    # ── Helpers específicos para o fluxo de agentes ───────────────────────────

    def add_covered_topic(self, discipline: str, topic: str) -> None:
        self.append(f'covered:{discipline}', topic)

    def covered_topics(self, discipline: str) -> list[str]:
        return self.get_list(f'covered:{discipline}')

    def add_tokens(self, count: int) -> None:
        current = self.get('total_tokens', 0)
        self.set('total_tokens', current + count)

    def total_tokens(self) -> int:
        return self.get('total_tokens', 0)

    def snapshot(self) -> dict:
        """Retorna cópia de todo o estado armazenado."""
        return dict(cache.get(self._key) or {})
