"""
Celery tasks do módulo quizzes.
"""

from celery import shared_task

# ── Retrocompatibilidade: re-exporta task de simulado ────────────────────────
from agents.tasks import run_simulado_job  # noqa: F401
from agents.simulado.orchestrator import (  # noqa: F401
    edital_key  as _EDITAL_KEY,
    _EDITAL_TTL,
)
_EDITAL_KEY_FORMAT = 'agent_edital:{}'


# ── AI Question Import ────────────────────────────────────────────────────────

@shared_task(
    name='quizzes.run_ai_import_job',
    bind=True,
    max_retries=0,
    ignore_result=True,
    time_limit=1800,
    soft_time_limit=1500,
)
def run_ai_import_job(self, job_id: str) -> None:
    """
    Task Celery para importação de questões via IA.

    O arquivo da prova (bytes) é armazenado no Redis antes do dispatch,
    pois bytes não são serializáveis em JSON (serializer padrão do Celery).
    O job state (progresso, resultado) também é mantido no Redis.
    """
    from quizzes.ai_views import _process_job
    _process_job(job_id)
