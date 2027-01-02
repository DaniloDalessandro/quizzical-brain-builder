"""
SimuladoOrchestrator - coordena os 10 agentes em sequência.

Responsabilidades:
- Instanciar ferramentas e memórias
- Criar AgentContext
- Executar 10 agentes em ordem
- Publicar progresso via Redis pub/sub (SSE streaming no frontend)
- Persistir AgentJob no banco (observabilidade)
- Tratar falhas e garantir que o job sempre termina em estado definido
"""

from __future__ import annotations

import json
from typing import Any

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone

from agents.core.context import AgentContext
from agents.core.logging import get_logger
from agents.memory.short_term import ShortTermMemory
from agents.simulado.agents import (
    AssemblerAgent,
    BancaStyleAgent,
    BankSearchAgent,
    ContentExtractorAgent,
    EditalCheckAgent,
    EditalReaderAgent,
    GapFillerAgent,
    PedagogicalReviewerAgent,
    QuestionGeneratorAgent,
    RequirementsExtractorAgent,
    ScheduleExtractorAgent,
    ValidatorAgent,
    conferir_atualidades,
    faltas_por_disciplina,
)
from agents.simulado.knowledge import QuestionKnowledgeBase
from agents.simulado.materias import MateriaAgent
from agents.tools.embeddings import EmbeddingService
from agents.tools.pdf import PDFTool

log     = get_logger(__name__)
User    = get_user_model()

# ── Redis keys ────────────────────────────────────────────────────────────────
_JOB_PREFIX    = 'agent_job:'
_EDITAL_PREFIX = 'agent_edital:'
_SSE_PREFIX    = 'sse:'
_JOB_TTL       = 60 * 60 * 24   # 24h
_EDITAL_TTL    = 60 * 60         # 1h


# ── Job store (Redis cache) ───────────────────────────────────────────────────

def job_key(job_id: str)    -> str: return f'{_JOB_PREFIX}{job_id}'
def edital_key(job_id: str) -> str: return f'{_EDITAL_PREFIX}{job_id}'
def sse_channel(job_id: str)-> str: return f'{_SSE_PREFIX}{job_id}'


def job_get(job_id: str) -> dict | None:
    return cache.get(job_key(job_id))


def job_set(job_id: str, data: dict) -> None:
    cache.set(job_key(job_id), data, timeout=_JOB_TTL)


def job_update(job_id: str, **kwargs) -> None:
    key  = job_key(job_id)
    data = cache.get(key)
    if data is not None:
        data.update(kwargs)
        cache.set(key, data, timeout=_JOB_TTL)


def edital_save(job_id: str, edital_bytes: bytes) -> None:
    cache.set(edital_key(job_id), edital_bytes, timeout=_EDITAL_TTL)


def edital_load(job_id: str) -> bytes | None:
    data = cache.get(edital_key(job_id))
    cache.delete(edital_key(job_id))
    return data


# Chave para texto pré-extraído (múltiplos PDFs consolidados)
_EDITAL_TEXT_PREFIX = 'agent_edital_text:'


def edital_text_save(job_id: str, text: str) -> None:
    """Salva texto já extraído (consolidado de múltiplos PDFs) no Redis."""
    cache.set(f'{_EDITAL_TEXT_PREFIX}{job_id}', text, timeout=_EDITAL_TTL)


def edital_text_load(job_id: str) -> str | None:
    """Carrega texto pré-extraído do Redis (e remove a chave)."""
    key  = f'{_EDITAL_TEXT_PREFIX}{job_id}'
    data = cache.get(key)
    cache.delete(key)
    return data


def _sse_publish(job_id: str, event: dict) -> None:
    """Publica evento SSE no canal Redis pub/sub para streaming em tempo real."""
    try:
        import redis as redis_lib
        from django.conf import settings
        r = redis_lib.from_url(settings.REDIS_URL)
        r.publish(sse_channel(job_id), json.dumps(event, ensure_ascii=False))
    except Exception as exc:
        log.debug('sse_publish_failed', error=str(exc))


# ── Orchestrator ──────────────────────────────────────────────────────────────

class SimuladoOrchestrator:
    """
    Coordena os agentes para gerar um simulado a partir de um edital.

    Pipeline:
       1. EditalReaderAgent          - lê estrutura + cargos
       2. ContentExtractorAgent      - filtra pelo cargo selecionado
       3. RequirementsExtractorAgent - extrai vagas/salários/datas/links
       4. ScheduleExtractorAgent     - extrai cronograma completo
       5. BancaStyleAgent            - carrega perfil da banca
       6. MateriaAgent               - separa "Conhecimentos Específicos" por matéria
           BankSearchAgent            - busca questões no banco (RAG/cosine)
       7. QuestionGeneratorAgent     - gera questões para lacunas
       8. ValidatorAgent             - valida estrutura
       9. PedagogicalReviewerAgent   - revisão pedagógica
      10. AssemblerAgent             - persiste simulado
    """

    _PHASES = [
        # (pct_inicio, pct_fim, nome_fase, mensagem)
        (5,  13, 'reading',     'Agente Leitor: extraindo estrutura do edital...'),
        (14, 19, 'content',     'Agente de Conteúdo: filtrando disciplinas do cargo...'),
        (20, 24, 'requirements','Agente de Requisitos: extraindo vagas, salários e datas...'),
        (25, 29, 'schedule',    'Agente de Cronograma: extraindo datas e eventos do concurso...'),
        (30, 33, 'banca',       'Agente de Banca: carregando perfil da banca...'),
        (34, 48, 'searching',   'Agente de Busca: consultando banco de questões...'),
        (49, 78, 'generating',  'Agente Gerador: criando questões originais...'),
        (79, 83, 'validating',  'Agente Validador: verificando estrutura das questões...'),
        (84, 90, 'reviewing',   'Agente Revisor: avaliação pedagógica das questões...'),
        (91, 100,'assembling',  'Agente Montador: salvando simulado no banco de dados...'),
    ]

    def __init__(self, job_id: str, job_db_id: Any) -> None:
        self.job_id    = job_id
        self.job_db_id = job_db_id

        self._pdf = PDFTool()
        self._emb = EmbeddingService()
        self._kb  = QuestionKnowledgeBase(self._emb if self._emb.available else None)

    def run(
        self,
        edital_bytes:          bytes | None,
        cargo_hint:            str,
        user,
        visibility:            str = 'public',
        is_indeterminate:      bool = True,
        start_date:            str | None = None,
        end_date:              str | None = None,
        cota_hint:             str = '',
        localidade_hint:       str = '',
        localidade_vagas:      int | None = None,
        allowed_attempts:      int | None = 1,
        time_limit_minutes:    int | None = None,
        scoring_mode:          str = 'standard',
        edital_text_override:  str | None = None,
    ) -> None:
        try:
            self._execute(edital_bytes, cargo_hint, user, visibility,
                          is_indeterminate=is_indeterminate,
                          start_date=start_date, end_date=end_date,
                          cota_hint=cota_hint,
                          localidade_hint=localidade_hint,
                          localidade_vagas=localidade_vagas,
                          allowed_attempts=allowed_attempts,
                          time_limit_minutes=time_limit_minutes,
                          scoring_mode=scoring_mode,
                          edital_text_override=edital_text_override)
        except Exception as exc:
            import traceback as _tb
            _tb.print_exc()   # garante que o traceback aparece nos logs do Celery
            log.error('orchestrator_error', job_id=self.job_id, error=str(exc))
            event = {
                'status':   'error',
                'progress': 0,
                'message':  str(exc),
                'phase':    'error',
                'error':    str(exc),
            }
            job_update(self.job_id, **event)
            _sse_publish(self.job_id, event)
            self._db_fail(str(exc))

    # ── Pipeline ──────────────────────────────────────────────────────────────

    def _execute(
        self,
        edital_bytes:          bytes | None,
        cargo_hint:            str,
        user,
        visibility:            str = 'public',
        is_indeterminate:      bool = True,
        start_date:            str | None = None,
        end_date:              str | None = None,
        cota_hint:             str = '',
        localidade_hint:       str = '',
        localidade_vagas:      int | None = None,
        allowed_attempts:      int | None = 1,
        time_limit_minutes:    int | None = None,
        scoring_mode:          str = 'standard',
        edital_text_override:  str | None = None,
    ) -> None:
        self._emit(2, 'Iniciando análise do edital...', 'starting')
        self._db_running()

        if edital_text_override:
            # Texto já consolidado de múltiplos PDFs - pula extração
            edital_text = edital_text_override
            n_docs = edital_text_override.count('=== DOCUMENTO:')
            label  = f'{n_docs} documento(s)' if n_docs > 1 else 'documento'
            self._emit(5, f'Texto consolidado ({label}, {len(edital_text):,} chars) pronto.', 'starting')
        else:
            # Extrai texto do PDF único
            self._emit(4, 'Extraindo texto do edital...', 'starting')
            edital_text = self._pdf.extract(edital_bytes)
            self._emit(5, f'PDF extraído ({len(edital_text):,} chars). Iniciando agentes...', 'starting')

        mem = ShortTermMemory(self.job_id)
        ctx = AgentContext(
            job_id             = self.job_id,
            job_db_id          = self.job_db_id,
            user_id            = user.pk,
            user               = user,
            edital_text        = edital_text,
            cargo_hint         = cargo_hint,
            memory             = mem,
            visibility         = visibility if visibility in ('public', 'private') else 'public',
            is_indeterminate   = is_indeterminate,
            start_date         = start_date or None,
            end_date           = end_date or None,
            cota_hint          = cota_hint or '',
            localidade_hint    = localidade_hint or '',
            localidade_vagas   = localidade_vagas,
            allowed_attempts   = allowed_attempts,
            time_limit_minutes = time_limit_minutes,
            scoring_mode       = scoring_mode if scoring_mode in ('standard', 'negative') else 'standard',
        )

        # ── Fase 1: EditalReader ───────────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[0]
        self._emit(pct_s, msg, phase)
        ctx = EditalReaderAgent().run(ctx)
        self._emit(pct_e,
            f'Edital lido: {ctx.total_needed}Q em {len(ctx.disciplines)} disciplina(s) - '
            f'{len(ctx.analysis.get("cargos_disponiveis", []))} cargo(s) - '
            f'Banca: {ctx.banca_name or "?"}',
            f'{phase}_done',
        )

        # ── Fase 2: ContentExtractor ──────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[1]
        self._emit(pct_s, f'{msg} "{cargo_hint or "geral"}"', phase)
        ctx = ContentExtractorAgent().run(ctx)
        self._emit(pct_e, f'Cargo: {ctx.cargo_final} | {len(ctx.disciplines)} disciplina(s)', f'{phase}_done')

        # ── Fase 2b: EditalCheck - confere o quadro de provas do cargo ─────────
        self._emit(pct_e, 'Conferindo o quadro de provas do edital (nº de questões por disciplina)...', 'checking')
        ctx = EditalCheckAgent().run(ctx)
        self._emit(
            pct_e,
            f'Edital conferido: {ctx.total_edital} questões em {len(ctx.disciplines)} disciplina(s) - '
            + ', '.join(f'{d.get("name")}: {d.get("question_count")}' for d in ctx.disciplines)
            + (f' ({ctx.verificacao_edital["aviso"]})' if ctx.verificacao_edital.get('aviso') else ''),
            'checking_done',
        )

        # ── Fase 3: RequirementsExtractor ─────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[2]
        self._emit(pct_s, msg, phase)
        ctx = RequirementsExtractorAgent().run(ctx)
        self._emit(pct_e, 'Requisitos extraídos.', f'{phase}_done')

        # ── Fase 4: ScheduleExtractor ─────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[3]
        self._emit(pct_s, msg, phase)
        ctx = ScheduleExtractorAgent().run(ctx)
        n_events = len(ctx.schedule_info.get('events', []))
        self._emit(pct_e, f'Cronograma extraído: {n_events} evento(s).', f'{phase}_done')

        # ── Fase 5: BancaStyle ────────────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[4]
        self._emit(pct_s, f'{msg} {ctx.banca_name or "padrão"}', phase)
        ctx = BancaStyleAgent().run(ctx)
        self._emit(pct_e, 'Perfil de banca carregado.', f'{phase}_done')

        # ── Fase 6: BankSearch ────────────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[5]
        mode = 'semântica' if self._kb.available else 'keyword'
        self._emit(pct_s, f'{msg} (modo {mode})', phase)
        ctx = MateriaAgent().run(ctx)
        ctx = BankSearchAgent(self._kb).run(ctx)
        conferir_atualidades(ctx)
        self._emit(
            pct_e,
            f'Banco: {ctx.total_found_in_bank} questão(ões) encontrada(s). '
            f'Lacuna: {ctx.gap} a gerar.',
            f'{phase}_done',
        )

        # ── Fase 7: QuestionGenerator ─────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[6]
        if ctx.gap > 0:
            self._emit(pct_s, f'{msg} ({ctx.gap} questão(ões) em paralelo)', phase)
            ctx = QuestionGeneratorAgent().run(ctx)
            total_gen = sum(len(v) for v in ctx.generated.values())
            self._emit(pct_e, f'Geração concluída: {total_gen} questão(ões).', f'{phase}_done')
        else:
            ctx.generated = {d.get('name', ''): [] for d in ctx.disciplines}
            self._emit(pct_e, 'Banco completo - geração dispensada.', f'{phase}_skip')

        # ── Fase 8: Validator ─────────────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[7]
        self._emit(pct_s, msg, phase)
        ctx = ValidatorAgent().run(ctx)
        total_valid = sum(len(v) for v in ctx.validated.values())
        self._emit(pct_e, f'Validação concluída: {total_valid} questão(ões) aprovadas.', f'{phase}_done')

        # ── Fase 9: PedagogicalReviewer ───────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[8]
        self._emit(pct_s, msg, phase)
        ctx = PedagogicalReviewerAgent().run(ctx)
        self._emit(pct_e, 'Revisão pedagógica concluída.', f'{phase}_done')

        # ── Fase 9b: GapFiller - número exato de questões do edital ──────────
        faltando = sum(n for _, n in faltas_por_disciplina(ctx))
        if faltando:
            self._emit(pct_e, f'Completando {faltando} questão(ões) para fechar o total do edital...', 'filling')
            ctx = GapFillerAgent().run(ctx)
            self._emit(pct_e, 'Total de questões do edital completo.', 'filling_done')

        # ── Fase 10: Assembler ────────────────────────────────────────────────
        pct_s, pct_e, phase, msg = self._PHASES[9]
        self._emit(pct_s, msg, phase)
        ctx    = AssemblerAgent(self._kb).run(ctx)
        report = ctx.assembly_report
        self._emit(pct_e, 'Simulado montado!', f'{phase}_done')

        # ── Finaliza ──────────────────────────────────────────────────────────
        done_event = {
            'status':        'done',
            'progress':      100,
            'phase':         'done',
            'message':       (
                f'{report["total_questoes"]} questões '
                f'({report["total_banco"]} do banco + {report["total_geradas"]} geradas). '
                f'Aderência: {report["aderencia_pct"]}%.'
            ),
            'result':        report,
            'simulado_id':   report['simulado_id'],
            'schedule_info': ctx.schedule_info,
        }
        job_update(self.job_id, **done_event)
        _sse_publish(self.job_id, done_event)
        self._db_done(report, ctx.tokens_used)

        log.info(
            'orchestrator_done',
            job_id       = self.job_id,
            simulado_id  = report['simulado_id'],
            total        = report['total_questoes'],
            aderencia    = report['aderencia_pct'],
            tokens       = ctx.tokens_used,
        )

    # ── Helpers ──────────────────────────────────────────────────────────────

    def _emit(self, pct: int, msg: str, phase: str) -> None:
        """Atualiza Redis cache e publica evento SSE."""
        event = {
            'status':   'running',
            'progress': pct,
            'message':  msg,
            'phase':    phase,
        }
        job_update(self.job_id, **event)
        _sse_publish(self.job_id, event)

    def _db_running(self) -> None:
        try:
            from agents.models import AgentJob
            AgentJob.objects.filter(id=self.job_db_id).update(status='running')
        except Exception as exc:
            log.warning('db_running_failed', error=str(exc))

    def _db_done(self, report: dict, tokens: int) -> None:
        try:
            from agents.models import AgentJob
            AgentJob.objects.filter(id=self.job_db_id).update(
                status         = 'done',
                progress       = 100,
                phase          = 'done',
                result         = report,
                tokens_used    = tokens,
                questions_bank = report.get('total_banco', 0),
                questions_gen  = report.get('total_geradas', 0),
                completed_at   = timezone.now(),
            )
        except Exception as exc:
            log.error('db_done_failed', error=str(exc))

    def _db_fail(self, error: str) -> None:
        try:
            from agents.models import AgentJob
            AgentJob.objects.filter(id=self.job_db_id).update(
                status       = 'error',
                error        = error,
                completed_at = timezone.now(),
            )
        except Exception as exc:
            log.error('db_fail_failed', error=str(exc))
