"""
BaseAgent - classe base para todos os agentes do sistema.

Funcionalidades automáticas:
- Cronometragem da execução
- Gravação de AgentRun no banco (observabilidade)
- Logging estruturado com contexto do job
- Propagação segura de exceções
"""

from __future__ import annotations

import time
import traceback
from abc import ABC, abstractmethod

from django.utils import timezone

from agents.core.context import AgentContext
from agents.core.logging import get_logger

log = get_logger(__name__)


class BaseAgent(ABC):
    """
    Todos os agentes devem herdar desta classe e implementar `_run`.
    O método público `run` cuida de observabilidade e tratamento de erros.
    """

    name: str = 'BaseAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        """
        Executa o agente, mede tempo, grava AgentRun e retorna o contexto atualizado.
        Lança exceção em caso de falha (o Orchestrator trata).
        """
        start         = time.monotonic()
        started       = timezone.now()
        tokens_before = ctx.tokens_used
        log.info('agent_start', agent=self.name, job_id=ctx.job_id)

        try:
            ctx = self._run(ctx)
            duration_ms  = int((time.monotonic() - start) * 1000)
            tokens_delta = ctx.tokens_used - tokens_before
            self._save_run(ctx, started, duration_ms, success=True, tokens=tokens_delta)
            log.info(
                'agent_done',
                agent=self.name,
                job_id=ctx.job_id,
                duration_ms=duration_ms,
                tokens=ctx.tokens_used,
                tokens_this_run=tokens_delta,
            )
            return ctx

        except Exception as exc:
            duration_ms  = int((time.monotonic() - start) * 1000)
            tokens_delta = ctx.tokens_used - tokens_before
            tb = traceback.format_exc()
            log.error(
                'agent_error',
                agent=self.name,
                job_id=ctx.job_id,
                error=str(exc),
                traceback=tb,
            )
            self._save_run(ctx, started, duration_ms, success=False, error=str(exc), tokens=tokens_delta)
            raise

    @abstractmethod
    def _run(self, ctx: AgentContext) -> AgentContext:
        """Implementação específica do agente. Recebe e retorna AgentContext."""

    # ── Interno ──────────────────────────────────────────────────────────────

    def _save_run(
        self,
        ctx:         AgentContext,
        started_at,
        duration_ms: int,
        success:     bool,
        error:       str = '',
        tokens:      int = 0,
    ) -> None:
        if not ctx.job_db_id:
            return
        try:
            from agents.models import AgentRun
            AgentRun.objects.create(
                job_id      = ctx.job_db_id,
                agent_name  = self.name,
                started_at  = started_at,
                ended_at    = timezone.now(),
                success     = success,
                duration_ms = duration_ms,
                tokens_used = tokens,
                error       = error,
            )
        except Exception as exc:
            # Observabilidade nunca deve quebrar o fluxo principal
            log.warning('save_run_failed', agent=self.name, error=str(exc))
