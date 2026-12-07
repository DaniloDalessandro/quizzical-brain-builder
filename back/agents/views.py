"""
API Views do sistema multi-agente Nexus AI.

POST /api/simulados/ai/simulado/cargos/          - extrai cargos do edital (síncrono)
POST /api/simulados/ai/simulado/gerar/           - envia edital, retorna job_id
GET  /api/simulados/ai/simulado/<job_id>/status/ - polling de progresso (fallback)
GET  /api/simulados/ai/simulado/<job_id>/stream/ - SSE streaming em tempo real
POST /api/simulados/ai/simulado/feedback/        - feedback sobre questão gerada
"""

from __future__ import annotations

import json
import uuid

from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import BaseRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import perm_required
from agents.core.context import TEMPO_DO_EDITAL


class _SSERenderer(BaseRenderer):
    """Renderer para text/event-stream - permite que DRF aceite o Accept: text/event-stream do EventSource."""
    media_type = 'text/event-stream'
    format = 'event-stream'

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data

from agents.simulado.orchestrator import edital_save, job_get, job_set, sse_channel

_MAX_PDF_BYTES  = 20 * 1024 * 1024   # 20 MB
_SSE_TIMEOUT_S  = 25 * 60             # 25 min - soft limit para SSE


# ── Helpers ───────────────────────────────────────────────────────────────────

def _validate_pdfs(request) -> tuple[list | None, Response | None]:
    """
    Valida um ou mais arquivos de edital (campo 'edital', repetível).
    Retorna (lista_de_arquivos, None) ou (None, error_response).
    """
    edital_files = request.FILES.getlist('edital')
    if not edital_files:
        return None, Response({'detail': 'O arquivo do edital é obrigatório.'}, status=400)
    for f in edital_files:
        if not f.name.lower().endswith('.pdf'):
            return None, Response(
                {'detail': f'Apenas arquivos PDF são aceitos. "{f.name}" não é um PDF.'},
                status=400,
            )
        if f.size and f.size > _MAX_PDF_BYTES:
            return None, Response(
                {'detail': f'O PDF "{f.name}" não pode ultrapassar 20 MB.'},
                status=400,
            )
    return edital_files, None


def _extract_pdfs_text(edital_files) -> str:
    """
    Extrai e consolida o texto de múltiplos PDFs.
    Cada documento é separado por um cabeçalho identificador.
    Lança ValueError se algum PDF não puder ser extraído.
    """
    from agents.tools.pdf import PDFTool
    tool  = PDFTool()
    parts = []
    for f in edital_files:
        text = tool.extract(f.read())
        if len(edital_files) > 1:
            parts.append(f'=== DOCUMENTO: {f.name} ===\n{text}')
        else:
            parts.append(text)
    return '\n\n'.join(parts)


# ═══════════════════════════════════════════════════════════════════════════════
# POST /cargos/
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoCargosView(APIView):
    """
    Extrai sincronamente todos os cargos do(s) edital(is) usando o CargoExtractorAgent.
    Aceita múltiplos PDFs via campo 'edital' (repetível).
    Resposta: 200 { cargos: ["Cargo A", "Cargo B", ...] }
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def post(self, request):
        edital_files, err = _validate_pdfs(request)
        if err:
            return err

        from agents.simulado.agents import CargoExtractorAgent

        try:
            text = _extract_pdfs_text(edital_files)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=400)

        try:
            cargos, vagas_por_cargo = CargoExtractorAgent().extract_cargos(text)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response({'cargos': cargos, 'vagas_por_cargo': vagas_por_cargo})


# ═══════════════════════════════════════════════════════════════════════════════
# POST /cotas/
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoCotasView(APIView):
    """
    Extrai sincronamente as modalidades/cotas de participação do(s) edital(is).
    Aceita múltiplos PDFs via campo 'edital' (repetível).
    Resposta: 200 { cotas: ["Ampla Concorrência", "PCD", ...] }
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def post(self, request):
        edital_files, err = _validate_pdfs(request)
        if err:
            return err

        from agents.simulado.agents import CotaExtractorAgent

        cargo = request.data.get('cargo', '') or request.POST.get('cargo', '')
        try:
            text = _extract_pdfs_text(edital_files)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=400)

        result = CotaExtractorAgent().extract_cotas(text, cargo=cargo)
        return Response(result)


# ═══════════════════════════════════════════════════════════════════════════════
# POST /localidades/
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoLocalidadesView(APIView):
    """
    Extrai sincronamente as localidades/municípios com vagas do(s) edital(is).
    Aceita múltiplos PDFs via campo 'edital' (repetível).
    Resposta: 200 { localidades: ["Curitiba/PR", "São Paulo/SP", ...], vagas_por_localidade: {...} }
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def post(self, request):
        edital_files, err = _validate_pdfs(request)
        if err:
            return err

        from agents.simulado.agents import LocalidadeExtractorAgent

        cargo = request.data.get('cargo', '') or request.POST.get('cargo', '')
        try:
            text = _extract_pdfs_text(edital_files)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=400)

        result = LocalidadeExtractorAgent().extract_localidades(text, cargo=cargo)
        return Response(result)


# ═══════════════════════════════════════════════════════════════════════════════
# POST /gerar/
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoGerarView(APIView):
    """
    Envia edital(is) para geração assíncrona via Celery.
    Aceita múltiplos PDFs via campo 'edital' (repetível).
    Retorna job_id para acompanhar via SSE (/stream/) ou polling (/status/).
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def post(self, request):
        edital_files, err = _validate_pdfs(request)
        if err:
            return err

        cargo_hint      = (request.data.get('cargo')      or '').strip()[:255]
        orgao_hint      = (request.data.get('orgao')      or '').strip()[:255]
        cota_hint       = (request.data.get('cota')       or '').strip()[:255]
        localidade_hint = (request.data.get('localidade') or '').strip()[:255]
        try:
            localidade_vagas = int(request.data.get('localidade_vagas') or 0) or None
        except (TypeError, ValueError):
            localidade_vagas = None
        visibility = request.data.get('visibility', 'public')
        if visibility not in ('public', 'private'):
            visibility = 'public'

        is_indeterminate_raw = request.data.get('is_indeterminate', 'true')
        is_indeterminate = str(is_indeterminate_raw).lower() in ('true', '1', 'yes')
        start_date = (request.data.get('start_date') or '').strip() or None
        end_date   = (request.data.get('end_date')   or '').strip() or None

        # allowed_attempts: frontend sends 'max_attempts'; 0 means unlimited (null)
        _max_att_raw = request.data.get('allowed_attempts') or request.data.get('max_attempts')
        try:
            _max_att_int = int(_max_att_raw)
            allowed_attempts = None if _max_att_int == 0 else _max_att_int
        except (TypeError, ValueError):
            allowed_attempts = 1

        # 'edital' = usar a duração da prova lida do edital (o montador resolve).
        _tempo_raw = request.data.get('time_limit_minutes')
        if str(_tempo_raw).strip().lower() == 'edital':
            time_limit_minutes = TEMPO_DO_EDITAL
        else:
            try:
                time_limit_minutes = int(_tempo_raw or 0) or None
            except (TypeError, ValueError):
                time_limit_minutes = None
            if time_limit_minutes is not None and time_limit_minutes < 0:
                time_limit_minutes = None

        scoring_mode = request.data.get('scoring_mode', 'standard')
        if scoring_mode not in ('standard', 'negative'):
            scoring_mode = 'standard'

        # ── Duplicate orgao+cargo+localidade check ─────────────────────────
        if orgao_hint and cargo_hint and localidade_hint:
            from quizzes.models import Quiz
            city_name_lower = localidade_hint.strip().lower()
            existing = Quiz.objects.filter(
                creator=request.user,
                orgao__iexact=orgao_hint,
                cargo__iexact=cargo_hint,
                deleted_at__isnull=True,
            ).prefetch_related('localities')
            for q in existing:
                for loc in q.localities.all():
                    if loc.city_name.strip().lower() == city_name_lower:
                        return Response(
                            {'detail': f'Você já possui um simulado para o cargo "{cargo_hint}" em {loc.city_name}/{loc.state_code} ({q.title}).'},
                            status=status.HTTP_409_CONFLICT,
                        )

        job_id = str(uuid.uuid4())

        # Nome do edital principal (primeiro arquivo) para registro
        edital_filename = edital_files[0].name[:255]

        # Persiste no banco (observabilidade permanente)
        from agents.models import AgentJob
        job_db = AgentJob.objects.create(
            id              = job_id,
            user            = request.user,
            status          = 'pending',
            edital_filename = edital_filename,
            cargo_hint      = cargo_hint,
        )

        # Estado inicial no Redis (polling + SSE)
        job_set(job_id, {
            'status':      'pending',
            'progress':    0,
            'message':     'Iniciando análise do edital...',
            'phase':       'starting',
            'result':      None,
            'error':       None,
            'simulado_id': None,
            'user_id':     request.user.pk,
            'visibility':  visibility,
            'created_at':  timezone.now().isoformat(),
        })

        # ── Persistência do(s) edital(is) no Redis ─────────────────────────
        if len(edital_files) == 1:
            # Caminho original: salva bytes brutos do PDF
            edital_save(job_id, edital_files[0].read())
        else:
            # Múltiplos PDFs: extrai e consolida texto agora (no request thread)
            # e salva como texto pré-processado para o worker
            try:
                combined_text = _extract_pdfs_text(edital_files)
            except ValueError as exc:
                return Response({'detail': str(exc)}, status=400)
            from agents.simulado.orchestrator import edital_text_save
            edital_text_save(job_id, combined_text)

        # Despacha task Celery
        try:
            from agents.tasks import run_simulado_job
            run_simulado_job.delay(
                job_id, str(job_db.id), cargo_hint, request.user.pk,
                visibility, is_indeterminate, start_date, end_date, cota_hint,
                localidade_hint, localidade_vagas, allowed_attempts, time_limit_minutes, scoring_mode,
            )
        except Exception as exc:
            import traceback as _tb
            _tb.print_exc()
            # Limpa estado do job do Redis
            from agents.simulado.orchestrator import job_key
            from django.core.cache import cache
            cache.delete(job_key(job_id))
            # Atualiza DB
            job_db.status = 'error'
            job_db.error  = str(exc)
            job_db.save(update_fields=['status', 'error'])
            return Response(
                {'detail': f'Erro ao enfileirar tarefa: {exc}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({'job_id': job_id}, status=202)


# ═══════════════════════════════════════════════════════════════════════════════
# GET /<job_id>/stream/   - SSE em tempo real via Redis pub/sub
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoStreamView(APIView):
    """
    SSE (Server-Sent Events) - streaming de progresso em tempo real.

    O frontend conecta via EventSource e recebe eventos JSON:
      { status, progress, message, phase }            - enquanto processa
      { status: "done", progress: 100, result: {...} } - ao finalizar
      { status: "error", error: "..." }               - em caso de falha

    Usa Redis pub/sub: o worker publica eventos no canal sse:{job_id}.
    O endpoint subscreve e faz streaming para o cliente.
    """
    permission_classes  = [perm_required('use_ai_simulado')]
    renderer_classes    = [_SSERenderer]

    def get(self, request, job_id):
        # Verifica ownership
        job = job_get(str(job_id))
        if not job:
            from agents.models import AgentJob
            try:
                db_job = AgentJob.objects.get(id=job_id, user=request.user)
                # Job já concluído (não está mais no Redis)
                final_event = {
                    'status':      db_job.status,
                    'progress':    db_job.progress,
                    'message':     db_job.message,
                    'phase':       db_job.phase,
                    'result':      db_job.result,
                    'error':       db_job.error,
                    'simulado_id': db_job.result.get('simulado_id') if db_job.result else None,
                }
                def _single_event():
                    yield f'data: {json.dumps(final_event, ensure_ascii=False)}\n\n'
                return _sse_response(_single_event())
            except Exception:
                return Response({'detail': 'Job não encontrado.'}, status=404)

        if str(job.get('user_id')) != str(request.user.pk):
            return Response({'detail': 'Não autorizado.'}, status=403)

        # Se já concluído, retorna estado final imediatamente
        if job.get('status') in ('done', 'error'):
            def _immediate():
                safe = {k: v for k, v in job.items() if k != 'user_id'}
                yield f'data: {json.dumps(safe, ensure_ascii=False)}\n\n'
            return _sse_response(_immediate())

        # Subscreve ao canal Redis pub/sub para streaming em tempo real
        def _event_stream():
            import time
            import redis as redis_lib
            from django.conf import settings

            r      = redis_lib.from_url(settings.REDIS_URL)
            pubsub = r.pubsub()
            pubsub.subscribe(sse_channel(job_id))

            # Envia estado atual imediatamente (evita tela em branco)
            current = job_get(str(job_id)) or {}
            safe    = {k: v for k, v in current.items() if k != 'user_id'}
            yield f'data: {json.dumps(safe, ensure_ascii=False)}\n\n'

            deadline = time.time() + _SSE_TIMEOUT_S
            heartbeat_at = time.time() + 30

            try:
                for message in pubsub.listen():
                    if time.time() > deadline:
                        break

                    # Heartbeat a cada 30s (mantém conexão viva)
                    if time.time() > heartbeat_at:
                        yield ': heartbeat\n\n'
                        heartbeat_at = time.time() + 30

                    if message['type'] != 'message':
                        continue

                    raw = message['data']
                    if isinstance(raw, bytes):
                        raw = raw.decode('utf-8')

                    yield f'data: {raw}\n\n'

                    try:
                        evt = json.loads(raw)
                        if evt.get('status') in ('done', 'error'):
                            break
                    except Exception:
                        pass

            finally:
                try:
                    pubsub.unsubscribe()
                    pubsub.close()
                    r.close()
                except Exception:
                    pass

        return _sse_response(_event_stream())


def _sse_response(generator) -> StreamingHttpResponse:
    """Cria StreamingHttpResponse configurada para SSE."""
    resp = StreamingHttpResponse(generator, content_type='text/event-stream; charset=utf-8')
    resp['Cache-Control']     = 'no-cache, no-store'
    resp['X-Accel-Buffering'] = 'no'          # Nginx: desabilita buffering
    return resp


# ═══════════════════════════════════════════════════════════════════════════════
# GET /<job_id>/status/   - polling fallback
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoStatusView(APIView):
    """
    Polling de progresso - fallback para clientes que não suportam SSE.
    Apenas o dono do job pode consultar.
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def get(self, request, job_id):
        job = job_get(str(job_id))

        if not job:
            from agents.models import AgentJob
            try:
                db_job = AgentJob.objects.get(id=job_id, user=request.user)
                return Response({
                    'status':      db_job.status,
                    'progress':    db_job.progress,
                    'message':     db_job.message,
                    'phase':       db_job.phase,
                    'result':      db_job.result,
                    'error':       db_job.error,
                    'simulado_id': db_job.result.get('simulado_id') if db_job.result else None,
                })
            except Exception:
                return Response({'detail': 'Job não encontrado.'}, status=404)

        if str(job.get('user_id')) != str(request.user.pk):
            return Response({'detail': 'Não autorizado.'}, status=403)

        return Response({k: v for k, v in job.items() if k != 'user_id'})


# ═══════════════════════════════════════════════════════════════════════════════
# POST /feedback/
# ═══════════════════════════════════════════════════════════════════════════════

class AiSimuladoFeedbackView(APIView):
    """
    Registra feedback e ajusta score de qualidade das questões
    para as próximas buscas semânticas.
    """
    permission_classes = [perm_required('use_ai_simulado')]

    def post(self, request):
        question_id = request.data.get('question_id')
        kind        = request.data.get('kind', '').strip()
        comment     = (request.data.get('comment') or '').strip()[:500]
        job_id      = request.data.get('job_id')

        if not question_id or kind not in ('thumbs_up', 'thumbs_down', 'reported'):
            return Response(
                {'detail': 'question_id e kind (thumbs_up|thumbs_down|reported) são obrigatórios.'},
                status=400,
            )

        from agents.models import AgentFeedback
        from agents.simulado.knowledge import QuestionKnowledgeBase

        AgentFeedback.objects.create(
            question_id = question_id,
            user        = request.user,
            job_id      = job_id,
            kind        = kind,
            comment     = comment,
        )

        kb = QuestionKnowledgeBase()
        kb.apply_feedback(question_id, positive=(kind == 'thumbs_up'))

        return Response({'detail': 'Feedback registrado.'}, status=201)
