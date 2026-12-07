"""
Celery tasks do sistema multi-agente.

O PDF é armazenado no Redis antes de despachar a task (bytes não são
serializáveis em JSON, que é o serializer padrão do Celery).
"""

from celery import shared_task

from agents.simulado.orchestrator import edital_load, edital_text_load, job_update


@shared_task(name='agents.run_simulado_job')
def run_simulado_job(
    job_id: str,
    job_db_id: str,
    cargo_hint: str,
    user_id,
    visibility: str = 'public',
    is_indeterminate: bool = True,
    start_date: str | None = None,
    end_date: str | None = None,
    cota_hint: str = '',
    localidade_hint: str = '',
    localidade_vagas: int | None = None,
    allowed_attempts: int | None = 1,
    time_limit_minutes: int | None = None,
    scoring_mode: str = 'standard',
) -> None:
    """
    Task Celery que executa o pipeline multi-agente de geração de simulado.

    Fluxo:
      1. Lê texto pré-extraído (múltiplos PDFs) ou bytes do PDF do Redis
      2. Busca usuário no banco
      3. Executa SimuladoOrchestrator (10 agentes)
      4. Atualiza AgentJob no DB e job state no Redis
    """
    from django.contrib.auth import get_user_model

    from agents.simulado.orchestrator import SimuladoOrchestrator

    User = get_user_model()

    # Tenta carregar texto pré-extraído (múltiplos PDFs consolidados)
    edital_text = edital_text_load(job_id)
    if edital_text:
        edital_bytes = None
    else:
        # Fallback: PDF único em bytes
        edital_bytes = edital_load(job_id)
        if not edital_bytes:
            job_update(
                job_id,
                status  = 'error',
                message = 'Arquivo do edital expirou no servidor. Reenvie o PDF e tente novamente.',
                error   = 'edital_expired',
                phase   = 'error',
            )
            return

    try:
        user = User.objects.get(pk=user_id)
    except User.DoesNotExist:
        job_update(job_id, status='error', message='Usuário não encontrado.', error='user_not_found')
        return

    try:
        SimuladoOrchestrator(job_id, job_db_id).run(
            edital_bytes, cargo_hint, user, visibility,
            is_indeterminate=is_indeterminate,
            start_date=start_date,
            end_date=end_date,
            cota_hint=cota_hint,
            localidade_hint=localidade_hint,
            localidade_vagas=localidade_vagas,
            allowed_attempts=allowed_attempts,
            time_limit_minutes=time_limit_minutes,
            scoring_mode=scoring_mode,
            edital_text_override=edital_text,
        )
    except Exception as exc:
        import traceback as _tb
        _tb.print_exc()
        error_msg = str(exc) or 'Erro interno na geração do simulado.'
        job_update(job_id, status='error', message=error_msg, error=error_msg, phase='error', progress=0)
        # Publica erro no SSE para o frontend receber
        try:
            import json as _json
            import redis as _redis
            from django.conf import settings as _s
            from agents.simulado.orchestrator import sse_channel
            r = _redis.from_url(_s.REDIS_URL)
            r.publish(sse_channel(job_id), _json.dumps({
                'status': 'error', 'progress': 0,
                'message': error_msg, 'phase': 'error', 'error': error_msg,
            }))
            r.close()
        except Exception:
            pass
