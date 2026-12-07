"""
Views de Plano de Estudos — jobs assíncronos via threading + Redis cache.

Endpoints:
  POST /api/study-plans/analyze/                          - envia PDF, retorna job_id e lista de cargos
  GET  /api/study-plans/analyze/<job_id>/status/          - polling do status da análise
  POST /api/study-plans/generate/                         - gera plano a partir do job_id e cargo
  GET  /api/study-plans/generate/<job_id>/status/         - polling do status da geração
  POST /api/study-plans/generate-from-quiz/               - gera plano a partir dos dados do simulado (sem PDF)
  GET  /api/study-plans/generate-from-quiz/<job_id>/status/ - polling do status
  GET    /api/study-plans/                                - lista planos do usuário
  GET    /api/study-plans/<id>/                           - detalhe do plano
  DELETE /api/study-plans/<id>/                           - exclui plano (soft delete)
  PATCH  /api/study-plans/<id>/topics/<tid>/toggle/       - marca/desmarca tópico como concluído
"""

import logging
import threading
import uuid

from django.core.cache import cache
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import StudyPlan, StudyPlanDiscipline, StudyPlanTopic
from .serializers import StudyPlanDetailSerializer, StudyPlanListSerializer

logger = logging.getLogger(__name__)

_PREFIX  = 'sp_job:'
_FILE_PX = 'sp_file:'
_JOB_TTL = 3600  # 1 hora


def _jkey(jid): return f'{_PREFIX}{jid}'
def _fkey(jid): return f'{_FILE_PX}{jid}'


def _job_set(jid, data):
    cache.set(_jkey(jid), data, timeout=_JOB_TTL)


def _job_get(jid):
    return cache.get(_jkey(jid))


def _job_upd(jid, **kw):
    d = cache.get(_jkey(jid)) or {}
    d.update(kw)
    cache.set(_jkey(jid), d, timeout=_JOB_TTL)


def _file_save(jid, b):
    cache.set(_fkey(jid), b, timeout=_JOB_TTL)


def _file_load(jid):
    b = cache.get(_fkey(jid))
    return b


def _file_del(jid):
    cache.delete(_fkey(jid))


# ─── Analyze job ──────────────────────────────────────────────────────────────

def _run_analyze(job_id: str):
    from . import agent
    try:
        _job_upd(job_id, status='running', progress=30, message='Lendo o edital...')
        pdf_bytes = cache.get(_fkey(job_id))
        if not pdf_bytes:
            _job_upd(job_id, status='error', error='Arquivo nao encontrado')
            return

        _job_upd(job_id, progress=60, message='Identificando cargos e vagas...')
        result = agent.analyze_edital(pdf_bytes)

        _job_upd(
            job_id,
            status='done',
            progress=100,
            message='Analise concluida',
            result=result,
        )
    except Exception as exc:
        logger.exception('Analyze job %s failed', job_id)
        _job_upd(job_id, status='error', error=str(exc))


class AnalyzeEditalView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not request.user.can_access_simulados:
            return Response({'error': 'Recurso disponível apenas para assinantes.'}, status=403)
        pdf = request.FILES.get('pdf')
        if not pdf:
            return Response({'error': 'Envie o campo "pdf" com o arquivo.'}, status=400)
        if not pdf.name.lower().endswith('.pdf'):
            return Response({'error': 'Apenas arquivos PDF sao aceitos.'}, status=400)

        job_id = str(uuid.uuid4())
        pdf_bytes = pdf.read()
        _file_save(job_id, pdf_bytes)
        _job_set(job_id, {
            'status': 'pending',
            'progress': 0,
            'message': 'Aguardando inicio...',
            'result': None,
            'error': None,
        })

        t = threading.Thread(target=_run_analyze, args=(job_id,), daemon=True)
        t.start()

        return Response({'job_id': job_id}, status=202)


class AnalyzeStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, job_id):
        job = _job_get(job_id)
        if not job:
            return Response({'error': 'Job nao encontrado ou expirado.'}, status=404)
        return Response(job)


# ─── Generate job ──────────────────────────────────────────────────────────────

def _run_generate(job_id: str, user_id: int, cargo: str, edital_name: str):
    from . import agent
    try:
        _job_upd(job_id, status='running', progress=15, message='Preparando o agente...')
        pdf_bytes = cache.get(_fkey(job_id))
        if not pdf_bytes:
            _job_upd(job_id, status='error', error='PDF nao encontrado no cache. Reinicie o processo.')
            return

        _job_upd(job_id, progress=30, message='Lendo e interpretando o edital completo...')
        _job_upd(job_id, progress=55, message='Expandindo disciplinas e conteudos...')
        plan_data = agent.generate_study_plan(pdf_bytes, cargo)

        _job_upd(job_id, progress=80, message='Salvando plano no banco de dados...')

        from django.contrib.auth import get_user_model
        User = get_user_model()
        user = User.objects.get(pk=user_id)

        plan = StudyPlan.objects.create(
            user=user,
            title=plan_data.get('title', f'Plano de Estudos - {cargo}'),
            concurso=plan_data.get('concurso', ''),
            orgao=plan_data.get('orgao', ''),
            cargo=cargo,
            edital_name=edital_name,
            strategy=plan_data.get('strategy', ''),
            total_hours=plan_data.get('total_hours', 0),
            daily_hours=plan_data.get('daily_hours', 2),
            weekly_hours=plan_data.get('weekly_hours', 14),
        )

        for disc_data in plan_data.get('disciplines', []):
            disc = StudyPlanDiscipline.objects.create(
                plan=plan,
                name=disc_data.get('name', ''),
                priority=disc_data.get('priority', 2),
                order=disc_data.get('order', 0),
                from_edital=disc_data.get('from_edital', True),
                total_hours=disc_data.get('total_hours', 0),
                weekly_hours=disc_data.get('weekly_hours', 0),
                recommendation=disc_data.get('recommendation', ''),
            )
            for topic_data in disc_data.get('topics', []):
                StudyPlanTopic.objects.create(
                    discipline=disc,
                    name=topic_data.get('name', ''),
                    order=topic_data.get('order', 0),
                    from_edital=topic_data.get('from_edital', True),
                )

        _file_del(job_id)
        _job_upd(
            job_id,
            status='done',
            progress=100,
            message='Plano de estudos gerado com sucesso!',
            plan_id=str(plan.id),
        )
    except Exception as exc:
        logger.exception('Generate job %s failed', job_id)
        _job_upd(job_id, status='error', error=str(exc))


class GeneratePlanView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not request.user.can_access_simulados:
            return Response({'error': 'Recurso disponível apenas para assinantes.'}, status=403)
        job_id   = request.data.get('job_id')
        cargo    = request.data.get('cargo', '').strip()

        if not job_id or not cargo:
            return Response({'error': 'Campos "job_id" e "cargo" sao obrigatorios.'}, status=400)

        # Verifica se o job de análise existe e está concluído
        analyze_job = _job_get(job_id)
        if not analyze_job:
            return Response({'error': 'Job de analise nao encontrado. Faca o upload novamente.'}, status=404)
        if analyze_job.get('status') != 'done':
            return Response({'error': 'A analise do edital ainda nao foi concluida.'}, status=400)

        # PDF ainda está em cache da etapa de análise
        pdf_bytes = cache.get(_fkey(job_id))

        # Nome do edital extraído do resultado da análise
        edital_name = analyze_job.get('edital_name', '')

        # Cria um novo job_id para a geração
        gen_job_id = str(uuid.uuid4())

        # Transfere o PDF para a chave do novo job
        if pdf_bytes:
            _file_save(gen_job_id, pdf_bytes)
        else:
            # PDF expirado do cache — solicita novo upload
            return Response({'error': 'Sessao expirada. Faca o upload do PDF novamente.'}, status=400)

        _job_set(gen_job_id, {
            'status': 'pending',
            'progress': 0,
            'message': 'Aguardando geracao...',
            'plan_id': None,
            'error': None,
        })

        t = threading.Thread(
            target=_run_generate,
            args=(gen_job_id, request.user.pk, cargo, edital_name),
            daemon=True,
        )
        t.start()

        return Response({'job_id': gen_job_id}, status=202)


class GenerateStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, job_id):
        job = _job_get(job_id)
        if not job:
            return Response({'error': 'Job nao encontrado ou expirado.'}, status=404)
        return Response(job)


# ─── Generate from quiz (no PDF) ─────────────────────────────────────────────

def _run_generate_from_quiz(job_id: str, user_id: int, quiz_data: dict, source_quiz_id=None):
    from . import agent
    try:
        _job_upd(job_id, status='running', progress=20, message='Analisando dados do simulado...')
        _job_upd(job_id, progress=50, message='Expandindo disciplinas e conteudos...')
        plan_data = agent.generate_plan_from_quiz(quiz_data)

        _job_upd(job_id, progress=85, message='Salvando plano no banco de dados...')

        from django.contrib.auth import get_user_model
        User = get_user_model()
        user = User.objects.get(pk=user_id)

        cargo = quiz_data.get('cargo', '')
        plan = StudyPlan.objects.create(
            user=user,
            title=plan_data.get('title', f'Plano de Estudos - {cargo}'),
            concurso=plan_data.get('concurso', quiz_data.get('title', '')),
            orgao=plan_data.get('orgao', quiz_data.get('orgao', '')),
            cargo=cargo,
            edital_name='',
            strategy=plan_data.get('strategy', ''),
            total_hours=plan_data.get('total_hours', 0),
            daily_hours=plan_data.get('daily_hours', 2),
            weekly_hours=plan_data.get('weekly_hours', 14),
            source_quiz_id=source_quiz_id,
        )

        for disc_data in plan_data.get('disciplines', []):
            disc = StudyPlanDiscipline.objects.create(
                plan=plan,
                name=disc_data.get('name', ''),
                priority=disc_data.get('priority', 2),
                order=disc_data.get('order', 0),
                from_edital=disc_data.get('from_edital', True),
                total_hours=disc_data.get('total_hours', 0),
                weekly_hours=disc_data.get('weekly_hours', 0),
                recommendation=disc_data.get('recommendation', ''),
            )
            for topic_data in disc_data.get('topics', []):
                StudyPlanTopic.objects.create(
                    discipline=disc,
                    name=topic_data.get('name', ''),
                    order=topic_data.get('order', 0),
                    from_edital=topic_data.get('from_edital', True),
                )

        _job_upd(
            job_id,
            status='done',
            progress=100,
            message='Plano de estudos gerado com sucesso!',
            plan_id=str(plan.id),
        )
    except Exception as exc:
        logger.exception('GenerateFromQuiz job %s failed', job_id)
        _job_upd(job_id, status='error', error=str(exc))


class GenerateFromQuizView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not request.user.can_access_simulados:
            return Response({'error': 'Recurso disponível apenas para assinantes.'}, status=403)
        quiz_id = request.data.get('quiz_id', '').strip() or None
        quiz_data = {
            'title':            request.data.get('title', ''),
            'cargo':            request.data.get('cargo', '').strip(),
            'orgao':            request.data.get('orgao', ''),
            'description':      request.data.get('description', ''),
            'discipline_names': request.data.get('discipline_names', []),
            'banca_name':       request.data.get('banca_name', ''),
            'banca_sigla':      request.data.get('banca_sigla', ''),
            'nature_name':      request.data.get('nature_name', ''),
        }
        if not quiz_data['cargo']:
            return Response({'error': 'O simulado nao possui cargo cadastrado.'}, status=400)

        # Impede planos duplicados para o mesmo simulado
        if quiz_id:
            existing = StudyPlan.objects.filter(
                user=request.user, source_quiz_id=quiz_id, is_active=True
            ).first()
            if existing:
                return Response(
                    {'error': 'Ja existe um plano de estudos para este simulado.', 'plan_id': str(existing.id)},
                    status=409,
                )

        job_id = str(uuid.uuid4())
        _job_set(job_id, {
            'status': 'pending',
            'progress': 0,
            'message': 'Aguardando geracao...',
            'plan_id': None,
            'error': None,
        })

        t = threading.Thread(
            target=_run_generate_from_quiz,
            args=(job_id, request.user.pk, quiz_data, quiz_id),
            daemon=True,
        )
        t.start()

        return Response({'job_id': job_id}, status=202)


class GenerateFromQuizStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, job_id):
        job = _job_get(job_id)
        if not job:
            return Response({'error': 'Job nao encontrado ou expirado.'}, status=404)
        return Response(job)


# ─── CRUD ────────────────────────────────────────────────────────────────────

class StudyPlanListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plans = StudyPlan.objects.filter(user=request.user, is_active=True)
        return Response(StudyPlanListSerializer(plans, many=True).data)


class StudyPlanDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_plan(self, request, pk):
        try:
            return StudyPlan.objects.get(pk=pk, user=request.user, is_active=True)
        except StudyPlan.DoesNotExist:
            return None

    def get(self, request, pk):
        plan = self._get_plan(request, pk)
        if not plan:
            return Response({'error': 'Plano nao encontrado.'}, status=404)
        return Response(StudyPlanDetailSerializer(plan).data)

    def delete(self, request, pk):
        plan = self._get_plan(request, pk)
        if not plan:
            return Response({'error': 'Plano nao encontrado.'}, status=404)
        plan.is_active = False
        plan.save(update_fields=['is_active', 'updated_at'])
        return Response(status=204)


class ToggleTopicView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk, tid):
        try:
            topic = StudyPlanTopic.objects.select_related('discipline__plan').get(
                pk=tid, discipline__plan__pk=pk, discipline__plan__user=request.user
            )
        except StudyPlanTopic.DoesNotExist:
            return Response({'error': 'Topico nao encontrado.'}, status=404)

        topic.is_done = not topic.is_done
        topic.toggled_at = timezone.now() if topic.is_done else None
        topic.save(update_fields=['is_done', 'toggled_at'])

        return Response({'id': str(topic.id), 'is_done': topic.is_done})
