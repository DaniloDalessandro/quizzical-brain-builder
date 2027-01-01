import logging
import random

from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdmin, perm_required, user_has_perm
from accounts.throttles import UserSearchThrottle
from django.utils import timezone

from .models import (
    Quiz, Question, QuizQuestion, QuizDiscipline, QuizLocality,
    Discipline, QuizNature, Participation, UserAnswer, Option, Tag, Banca, QuizInvite,
    Notification, UserQuizShortcut, GlobalNotice, GlobalNoticeDismiss, ScoringRule,
)
from .painel import totais_painel
from .unicidade import COM_ACENTO, SEM_ACENTO, q_banca_nexus
from .serializers import (
    QuizSerializer, QuizCreateSerializer, QuizPatchSerializer,
    QuizLocalitySerializer, QuizLocalityInputSerializer,
    QuestionSerializer, QuestionCreateSerializer,
    QuestionPlaySerializer,
    DisciplineSerializer, QuizNatureSerializer, TagSerializer, BancaSerializer,
    ScoringRuleSerializer,
    QuizInviteSerializer, NotificationSerializer,
    MyQuizSerializer, GlobalNoticeSerializer, GlobalNoticeAdminSerializer,
)

logger = logging.getLogger(__name__)


# ─── utilitários ──────────────────────────────────────────────────────────────

def _is_admin(user):
    if user.is_superuser:
        return True
    # Cache por request: evita query repetida ao banco na mesma requisição
    if not hasattr(user, '_is_admin_cache'):
        user._is_admin_cache = user.roles.filter(role='admin').exists()
    return user._is_admin_cache


def _is_creator_or_admin(user):
    if user.is_superuser:
        return True
    if not hasattr(user, '_is_creator_or_admin_cache'):
        user._is_creator_or_admin_cache = user.roles.filter(role__in=['admin', 'creator']).exists()
    return user._is_creator_or_admin_cache


def _create_notification(user, ntype, title, body='', link='', invite=None):
    try:
        Notification.objects.create(
            user=user, type=ntype, title=title, body=body, link=link, invite=invite,
        )
    except Exception:
        pass  # não-crítico


# ─── Estatísticas ─────────────────────────────────────────────────────────────

class QuizStatsView(APIView):
    """GET /api/simulados/stats/"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({
            'total_quizzes':       Quiz.objects.count(),
            'active_quizzes':      Quiz.objects.filter(status='published').count(),
            'active_participants': Participation.objects.values('user').distinct().count(),
        })


class PainelStatsView(APIView):
    """GET /api/simulados/stats/painel/ – totais dos cards do painel do administrador."""
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(totais_painel())


# ─── Simulados ────────────────────────────────────────────────────────────────

class QuizListCreateView(APIView):
    """
    GET  /api/simulados/  – lista simulados (admin vê todos; público vê publicados)
    POST /api/simulados/  – cria simulado com seleção aleatória de questões
    """

    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('add_simulado')()]
        return []

    def get(self, request):
        user = request.user
        # ?disponiveis=1 (vitrine da home): só públicos, publicados e não encerrados,
        # seja quem for o usuário logado.
        vitrine = request.query_params.get('disponiveis') in ('1', 'true')
        if vitrine:
            qs = Quiz.objects.filter(status='published', visibility='public', is_active=True).filter(
                Q(is_indeterminate=True) | Q(end_date__isnull=True) | Q(end_date__gt=timezone.now())
            ).select_related('nature', 'banca', 'creator').prefetch_related('quiz_disciplines__discipline')
        elif user.is_authenticated and _is_admin(user):
            qs = Quiz.all_objects.filter(deleted_at__isnull=True).select_related('nature', 'banca', 'creator').prefetch_related('quiz_disciplines__discipline')
        elif user.is_authenticated and _is_creator_or_admin(user):
            qs = Quiz.objects.filter(creator=user).select_related('nature', 'banca', 'creator').prefetch_related('quiz_disciplines__discipline')
        else:
            qs = Quiz.objects.filter(status='published', visibility='public').select_related('nature', 'banca', 'creator').prefetch_related('quiz_disciplines__discipline')
        return Response(QuizSerializer(qs, many=True, context={'request': request}).data)

    def post(self, request):
        # Plano gratuito não pode criar simulados
        if not request.user.can_access_simulados:
            return Response(
                {'detail': 'Seu plano gratuito não inclui acesso a simulados. Assine um plano para desbloquear.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = QuizCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        data       = serializer.validated_data
        nature_obj = data['nature']
        banca_obj  = data['banca']
        discs      = data['disciplines']

        # ── Verifica disponibilidade de questões por disciplina ────────────
        errors = []
        banca_q = Q() if banca_obj is None else (Q(banca=banca_obj) | q_banca_nexus() | Q(banca__isnull=True))
        for disc_item in discs:
            disc_id  = disc_item['discipline_id']
            required = disc_item['question_count']
            try:
                disc = Discipline.objects.get(pk=disc_id)
            except Discipline.DoesNotExist:
                errors.append({'discipline': str(disc_id), 'error': 'Disciplina não encontrada.'})
                continue
            available = Question.objects.filter(
                banca_q,
                is_active=True,
                nature=nature_obj,
                discipline=disc,
            ).count()
            if available < required:
                errors.append({
                    'discipline': disc.name,
                    'available':  available,
                    'required':   required,
                })
        if errors:
            return Response({'detail': 'Perguntas insuficientes.', 'errors': errors},
                            status=status.HTTP_400_BAD_REQUEST)

        # ── Checa duplicata de órgão+cargo+localidade ─────────────────────
        orgao_val     = (data.get('orgao') or '').strip()
        cargo_val     = (data.get('cargo') or '').strip()
        localities_val = data.get('localities', [])
        if orgao_val and cargo_val and localities_val:
            city_set = {
                (item.get('state_code', '').upper(), item.get('city_name', '').strip().lower())
                for item in localities_val
            }
            existing = Quiz.objects.filter(
                creator=request.user,
                orgao__iexact=orgao_val,
                cargo__iexact=cargo_val,
                deleted_at__isnull=True,
            ).prefetch_related('localities')
            for q in existing:
                for loc in q.localities.all():
                    key = (loc.state_code.upper(), loc.city_name.strip().lower())
                    if key in city_set:
                        return Response(
                            {'detail': f'Você já possui um simulado para o cargo "{cargo_val}" em {loc.city_name}/{loc.state_code} ({q.title}).'},
                            status=status.HTTP_409_CONFLICT,
                        )

        # ── Cria o simulado ────────────────────────────────────────────────
        quiz = Quiz.objects.create(
            creator            = request.user,
            created_by         = request.user,
            title              = data['title'],
            description        = data.get('description') or None,
            nature             = nature_obj,
            banca              = banca_obj,
            tiebreak_criteria  = data.get('tiebreak_criteria', []),
            start_date         = data.get('start_date'),
            end_date           = data.get('end_date'),
            is_indeterminate   = data.get('is_indeterminate', False),
            time_limit_minutes = data.get('time_limit_minutes'),
            allowed_attempts   = data.get('allowed_attempts', 1),
            max_participants   = data.get('max_participants'),
            cargo              = data.get('cargo', ''),
            orgao              = data.get('orgao', ''),
            edital             = data.get('edital') or None,
            visibility         = data.get('visibility', 'public'),
            status             = 'published',
        )

        # ── Cria disciplinas e seleciona questões aleatórias ──────────────
        order_index = 0
        for disc_item in discs:
            disc_id  = disc_item['discipline_id']
            required = disc_item['question_count']
            disc     = Discipline.objects.get(pk=disc_id)

            QuizDiscipline.objects.create(
                quiz           = quiz,
                discipline     = disc,
                question_count = required,
            )

            qs = list(
                Question.objects.filter(
                    banca_q,
                    is_active=True,
                    nature=nature_obj,
                    discipline=disc,
                ).values_list('id', flat=True)
            )
            selected = random.sample(qs, required)
            for q_id in selected:
                QuizQuestion.objects.create(quiz=quiz, question_id=q_id, order_index=order_index)
                order_index += 1

        # ── Cria localidades ───────────────────────────────────────────────
        for loc in data.get('localities', []):
            QuizLocality.objects.create(
                quiz                = quiz,
                state_code          = loc.get('state_code', ''),
                state_name          = loc.get('state_name', ''),
                city_name           = loc.get('city_name', ''),
                immediate_vacancies = loc['immediate_vacancies'],
                reserve_vacancies   = loc['reserve_vacancies'],
            )

        # ── Gera código de convite ─────────────────────────────────────────
        quiz.generate_invite_code()

        return Response(
            QuizSerializer(quiz, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class QuizDetailView(APIView):
    """GET / PATCH / DELETE /api/simulados/{id}/"""
    permission_classes = [IsAuthenticated]

    def _get_quiz(self, quiz_id, user):
        try:
            quiz = Quiz.objects.select_related('nature', 'banca').prefetch_related('quiz_disciplines__discipline').get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return None, Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = str(quiz.creator_id) == str(user.pk)
        if not (is_owner or _is_admin(user)):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return quiz, None

    def get(self, request, quiz_id):
        try:
            quiz = Quiz.objects.select_related('nature', 'banca').prefetch_related('quiz_disciplines__discipline').get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        # Quiz privado: somente criador, admin ou convidado com convite aceito pode ver
        if quiz.visibility == 'private':
            is_owner = str(quiz.creator_id) == str(request.user.pk)
            if not (is_owner or _is_admin(request.user)):
                has_invite = quiz.invites.filter(
                    email=request.user.email, status=QuizInvite.STATUS_ACCEPTED,
                ).exists()
                if not has_invite:
                    return Response(
                        {'detail': 'Acesso restrito. Você precisa de um convite aceito para visualizar este quiz.'},
                        status=status.HTTP_403_FORBIDDEN,
                    )

        return Response(QuizSerializer(quiz, context={'request': request}).data)

    @staticmethod
    def _dono_pode_gerir(quiz, user):
        """Quem pode criar simulados gere os próprios (editar, publicar, excluir).

        O POST já cria simulados publicados sem exigir publish_simulado; sem
        esta regra o dono criava mas depois não conseguia salvar nem excluir.
        """
        return str(quiz.creator_id) == str(user.pk) and user_has_perm(user, 'add_simulado')

    def patch(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        dono = self._dono_pode_gerir(quiz, request.user)
        if not dono and not user_has_perm(request.user, 'change_simulado'):
            return Response({'detail': 'Sem permissão para editar simulados.'}, status=status.HTTP_403_FORBIDDEN)
        publicando = request.data.get('status') == 'published' and quiz.status != 'published'
        if publicando and not dono and not user_has_perm(request.user, 'publish_simulado'):
            return Response({'detail': 'Sem permissão para publicar simulados.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = QuizPatchSerializer(quiz, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        serializer.save(updated_by=request.user)
        return Response(QuizSerializer(quiz, context={'request': request}).data)

    def delete(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        if not self._dono_pode_gerir(quiz, request.user) and not user_has_perm(request.user, 'delete_simulado'):
            return Response({'detail': 'Sem permissão para excluir simulados.'}, status=status.HTTP_403_FORBIDDEN)
        quiz.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Exportação do simulado (PDF com gabarito) ───────────────────────────────

class QuizExportView(APIView):
    """
    GET /api/simulados/<quiz_id>/export/
    Retorna todos os dados do simulado (incluindo alternativas corretas e
    eventuais comentários) para geração de PDF. Restrito ao criador ou admin,
    para não expor o gabarito a participantes.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca', 'creator')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        is_owner = str(quiz.creator_id) == str(request.user.pk)
        if not (is_owner or _is_admin(request.user)):
            return Response(
                {'detail': 'Apenas o criador do simulado pode exportar o PDF completo.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        quiz_questions = (
            quiz.quiz_questions
            .select_related('question', 'question__banca', 'question__discipline', 'discipline')
            .prefetch_related('question__options')
            .order_by('order_index')
        )

        questions_payload = []
        for qq in quiz_questions:
            q = qq.question
            opts = sorted(q.options.all(), key=lambda o: o.order_index)
            options_data = [
                {
                    'id':          str(o.id),
                    'text':        o.text,
                    'image':       request.build_absolute_uri(o.image.url) if o.image else None,
                    'is_correct':  bool(o.is_correct),
                    'order_index': o.order_index,
                }
                for o in opts
            ]
            image_url = request.build_absolute_uri(q.image.url) if q.image else None
            questions_payload.append({
                'id':           str(q.id),
                'text':         q.text,
                'image':        image_url,
                'type':         q.type,
                'order_index':  qq.order_index,
                'discipline_name': qq.discipline_name,
                'banca_name':   q.banca.name  if q.banca  else None,
                'banca_sigla':  q.banca.sigla if q.banca  else None,
                'explanation':  getattr(q, 'explanation', None) or getattr(q, 'comment', None),
                'options':      options_data,
            })

        disciplines = [
            {
                'discipline_id':   str(qd.discipline_id),
                'discipline_name': qd.discipline.name,
                'question_count':  qd.question_count,
                'peso':            qd.peso,
            }
            for qd in quiz.quiz_disciplines.select_related('discipline').all()
        ]

        user = request.user
        user_name = (user.get_full_name() or user.email) if user else ''

        return Response({
            'id':                str(quiz.id),
            'title':             quiz.title,
            'description':       quiz.description,
            'nature_name':       quiz.nature.name if quiz.nature else None,
            'banca_name':        quiz.banca.name  if quiz.banca  else None,
            'banca_sigla':       quiz.banca.sigla if quiz.banca  else None,
            'cargo':             quiz.cargo,
            'orgao':             quiz.orgao,
            'edital':            quiz.edital,
            'question_count':   quiz.question_count,
            'scoring_mode':      quiz.scoring_mode,
            'visibility':        quiz.visibility,
            'disciplines':       disciplines,
            'creator_name':      (quiz.creator.get_full_name() or quiz.creator.email) if quiz.creator else '',
            'generated_at':      timezone.now().isoformat(),
            'user_name':         user_name,
            'questions':         questions_payload,
        })


# ─── Validação prévia de questões disponíveis ─────────────────────────────────

class QuizValidateView(APIView):
    """POST /api/simulados/validate/ – verifica se há questões suficientes."""
    permission_classes = [perm_required('add_simulado')]

    def post(self, request):
        nature_id = request.data.get('nature')
        banca_id  = request.data.get('banca')
        discs     = request.data.get('disciplines', [])

        try:
            nature_obj = QuizNature.objects.get(pk=nature_id, is_active=True)
        except (QuizNature.DoesNotExist, Exception):
            return Response({'detail': 'Tipo inválido.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            banca_obj = Banca.objects.get(pk=banca_id, is_active=True)
        except (Banca.DoesNotExist, Exception):
            return Response({'detail': 'Banca inválida.'}, status=status.HTTP_400_BAD_REQUEST)

        # Mesma regra do POST /api/simulados/: questões da banca, da banca Nexus ou sem banca.
        banca_q = Q(banca=banca_obj) | q_banca_nexus() | Q(banca__isnull=True)

        results = []
        valid   = True
        for item in discs:
            disc_id  = item.get('discipline_id')
            required = int(item.get('question_count', 0))
            try:
                disc = Discipline.objects.get(pk=disc_id)
            except (Discipline.DoesNotExist, Exception):
                results.append({'discipline': str(disc_id), 'available': 0, 'required': required, 'ok': False})
                valid = False
                continue
            available = Question.objects.filter(
                banca_q,
                is_active=True,
                nature=nature_obj,
                discipline=disc,
            ).count()
            ok = available >= required
            if not ok:
                valid = False
            results.append({
                'discipline_id': str(disc.id),
                'discipline': disc.name,
                'available':  available,
                'required':   required,
                'ok':         ok,
            })

        return Response({'valid': valid, 'disciplines': results})


# ─── Localidades do simulado ──────────────────────────────────────────────────

class QuizLocalityListCreateView(APIView):
    """GET / POST /api/simulados/{quiz_id}/localities/"""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('change_simulado')()]
        return [perm_required('view_simulado')()]

    def _get_quiz(self, quiz_id, user):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return None, Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        if not (str(quiz.creator_id) == str(user.pk) or _is_admin(user)):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return quiz, None

    def get(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        localities = quiz.localities.all()
        return Response(QuizLocalitySerializer(localities, many=True).data)

    def post(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        serializer = QuizLocalityInputSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        d = serializer.validated_data
        # Verificação de duplicata
        existing = quiz.localities.filter(
            state_code=d.get('state_code', ''),
            city_name=d.get('city_name', ''),
        )
        if existing.exists():
            return Response({'detail': 'Localidade já cadastrada.'}, status=status.HTTP_400_BAD_REQUEST)
        locality = QuizLocality.objects.create(quiz=quiz, **d)
        return Response(QuizLocalitySerializer(locality).data, status=status.HTTP_201_CREATED)


class QuizLocalityDetailView(APIView):
    """PATCH / DELETE /api/simulados/{quiz_id}/localities/{pk}/"""
    permission_classes = [perm_required('change_simulado')]

    def _get_obj(self, quiz_id, pk, user):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return None, Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        if not (str(quiz.creator_id) == str(user.pk) or _is_admin(user)):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            locality = quiz.localities.get(pk=pk)
        except QuizLocality.DoesNotExist:
            return None, Response({'detail': 'Localidade não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        return locality, None

    def patch(self, request, quiz_id, locality_id):
        locality, err = self._get_obj(quiz_id, locality_id, request.user)
        if err:
            return err
        serializer = QuizLocalityInputSerializer(locality, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        for attr, value in serializer.validated_data.items():
            setattr(locality, attr, value)
        locality.save()
        return Response(QuizLocalitySerializer(locality).data)

    def delete(self, request, quiz_id, locality_id):
        locality, err = self._get_obj(quiz_id, locality_id, request.user)
        if err:
            return err
        locality.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Banco de questões ────────────────────────────────────────────────────────

def _url_imagem(obj):
    imagem = getattr(obj, 'image', None)
    return imagem.url if imagem else None


_PREFIXO_IMAGEM_OPCAO = 'option_image_'


class ImagemInvalida(Exception):
    pass


def _validar_imagem(arquivo) -> None:
    """Recusa arquivo que não é imagem (o ImageField só confere no form)."""
    from PIL import Image
    try:
        Image.open(arquivo).verify()
    except Exception as exc:
        raise ImagemInvalida(f'"{arquivo.name}" não é uma imagem válida.') from exc
    finally:
        arquivo.seek(0)


def _salvar_imagem(question, request) -> None:
    """Grava a figura do enunciado (image) e as das alternativas (option_image_<id>)."""
    if request.FILES.get('image'):
        _validar_imagem(request.FILES['image'])
        question.image = request.FILES['image']
        question.save(update_fields=['image'])
    opcoes = None
    for chave, arquivo in request.FILES.items():
        if not chave.startswith(_PREFIXO_IMAGEM_OPCAO):
            continue
        if opcoes is None:
            opcoes = {str(o.pk): o for o in question.options.all()}
        opcao = opcoes.get(chave[len(_PREFIXO_IMAGEM_OPCAO):])
        if opcao is None:
            raise ImagemInvalida('Alternativa da imagem não encontrada nesta questão.')
        _validar_imagem(arquivo)
        opcao.image = arquivo
        opcao.save(update_fields=['image', 'updated_at'])


def _erro_imagem(criada: bool):
    logger.exception('question_image_save_failed')
    detalhe = ('Não foi possível salvar a imagem no servidor. A questão não foi alterada.'
               if criada else
               'Não foi possível salvar a imagem no servidor. A questão não foi criada.')
    return Response({'detail': detalhe}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


_BANCA_NENHUMA = 'sem_banca'   # valor do filtro "Sem banca" na lista de perguntas


def _sem_acento(texto: str) -> str:
    return texto.translate(str.maketrans(COM_ACENTO, SEM_ACENTO)).lower()


def _filtrar_texto_sem_acento(qs, busca: str):
    """Busca no enunciado ignorando acentos e maiúsculas ("questao" acha "Questão")."""
    from django.db.models import F, Func, TextField, Value
    from django.db.models.functions import Lower
    normalizado = Lower(Func(
        F('text'), Value(COM_ACENTO), Value(SEM_ACENTO),
        function='TRANSLATE', output_field=TextField(),
    ))
    return qs.annotate(_texto_norm=normalizado).filter(_texto_norm__contains=_sem_acento(busca))


class QuestionBankView(APIView):
    """
    GET  /api/simulados/questions/
    POST /api/simulados/questions/
    """

    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('add_question')()]
        return [perm_required('view_question')()]

    def get(self, request):
        qs = (
            Question.objects
            .select_related('nature', 'discipline', 'banca', 'created_by')
            .prefetch_related('options', 'tags')
        )

        search     = request.query_params.get('search', '').strip()
        nature     = request.query_params.get('nature', '').strip()
        discipline = request.query_params.get('discipline', '').strip()
        banca      = request.query_params.get('banca', '').strip()
        tag        = request.query_params.get('tag', '').strip()
        concurso   = request.query_params.get('concurso', '').strip()
        ano        = request.query_params.get('ano', '').strip()

        if concurso:
            qs = qs.filter(concurso__icontains=concurso)
        if ano.isdigit():
            qs = qs.filter(ano=int(ano))
        if search:
            qs = _filtrar_texto_sem_acento(qs, search)
        if nature:
            qs = qs.filter(nature_id=nature)
        if discipline:
            qs = qs.filter(discipline_id=discipline)
        if banca == _BANCA_NENHUMA:
            qs = qs.filter(banca__isnull=True)
        elif banca:
            qs = qs.filter(banca_id=banca)
        if tag:
            qs = qs.filter(tags__id=tag)

        qtype      = request.query_params.get('type', '').strip()
        is_active  = request.query_params.get('is_active', '').strip().lower()
        has_image  = request.query_params.get('has_image', '').strip().lower()

        if qtype:
            qs = qs.filter(type=qtype)
        if is_active in ('true', 'false'):
            qs = qs.filter(is_active=(is_active == 'true'))
        if has_image in ('sim', 'nao'):
            com_imagem = ~(Q(image='') | Q(image__isnull=True))
            qs = qs.filter(com_imagem) if has_image == 'sim' else qs.exclude(com_imagem)

        user = request.user
        if not _is_admin(user):
            qs = qs.filter(Q(created_by=user) | Q(created_by__isnull=True))

        if tag:
            qs = qs.distinct()

        # Paginação no servidor (banco de perguntas): só com ?page=. Sem ele a
        # resposta continua sendo a lista inteira, para quem ainda a usa.
        if 'page' in request.query_params:
            try:
                page = max(1, int(request.query_params.get('page') or 1))
                page_size = int(request.query_params.get('page_size') or 15)
            except ValueError:
                return Response({'detail': 'Página inválida.'}, status=status.HTTP_400_BAD_REQUEST)
            page_size = min(max(page_size, 1), 100)
            qs = qs.order_by('-created_at', 'id')
            count = qs.count()
            inicio = (page - 1) * page_size
            itens = qs[inicio:inicio + page_size]
            return Response({
                'count': count,
                'page': page,
                'page_size': page_size,
                'results': QuestionSerializer(itens, many=True).data,
            })

        return Response(QuestionSerializer(qs, many=True).data)

    def post(self, request):
        serializer = QuestionCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        # Tudo ou nada: antes a pergunta e as alternativas ficavam gravadas
        # mesmo quando o arquivo da imagem não era salvo (ENEM 2025, Q136/Q140).
        try:
            with transaction.atomic():
                question = serializer.save(created_by=request.user)
                _salvar_imagem(question, request)
        except ImagemInvalida as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except OSError:
            return _erro_imagem(criada=False)
        return Response(QuestionSerializer(question).data, status=status.HTTP_201_CREATED)


class QuestionDetailView(APIView):
    """GET / PATCH / DELETE /api/simulados/questions/{id}/"""
    permission_classes = [IsAuthenticated]

    def _get_question(self, pk, user):
        try:
            q = Question.objects.select_related('nature', 'discipline', 'banca').prefetch_related('options', 'tags').get(pk=pk)
        except Question.DoesNotExist:
            return None, Response({'detail': 'Pergunta não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = q.created_by_id == user.pk
        if not (is_owner or _is_admin(user)):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return q, None

    def get(self, request, question_id):
        if not user_has_perm(request.user, 'view_question'):
            return Response({'detail': 'Sem permissão para visualizar questões.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            q = Question.objects.select_related('nature', 'discipline', 'banca').prefetch_related('options', 'tags').get(pk=question_id)
        except Question.DoesNotExist:
            return Response({'detail': 'Pergunta não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = q.created_by_id == request.user.pk
        if not (is_owner or _is_admin(request.user) or q.created_by_id is None):
            return Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return Response(QuestionSerializer(q).data)

    def patch(self, request, question_id):
        if not user_has_perm(request.user, 'change_question'):
            return Response({'detail': 'Sem permissão para editar questões.'}, status=status.HTTP_403_FORBIDDEN)
        q, err = self._get_question(question_id, request.user)
        if err:
            return err
        serializer = QuestionCreateSerializer(q, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                serializer.save(updated_by=request.user)
                _salvar_imagem(q, request)
        except ImagemInvalida as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except OSError:
            return _erro_imagem(criada=True)
        return Response(QuestionSerializer(serializer.instance).data)

    def delete(self, request, question_id):
        if not user_has_perm(request.user, 'delete_question'):
            return Response({'detail': 'Sem permissão para excluir questões.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            q = Question.objects.get(pk=question_id)
        except Question.DoesNotExist:
            return Response({'detail': 'Pergunta não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        q.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Associação simulado ↔ questão ────────────────────────────────────────────

class QuizQuestionLinkView(APIView):
    """GET / POST /api/simulados/{quiz_id}/questions/"""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('change_simulado')()]
        return [perm_required('view_simulado')()]

    def _get_quiz(self, quiz_id, user):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return None, Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = str(quiz.creator_id) == str(user.pk)
        if not (is_owner or _is_admin(user)):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return quiz, None

    def get(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        qs = (
            Question.objects
            .filter(in_quizzes=quiz)
            .select_related('nature', 'discipline')
            .prefetch_related('options')
            .order_by('quiz_questions__order_index')
        )
        return Response(QuestionSerializer(qs, many=True).data)

    def post(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        question_id = request.data.get('question_id')
        if not question_id:
            return Response({'detail': 'question_id é obrigatório.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            question = Question.objects.get(pk=question_id)
        except Question.DoesNotExist:
            return Response({'detail': 'Pergunta não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        order_index = quiz.quiz_questions.count()
        qq, created = QuizQuestion.objects.get_or_create(
            quiz=quiz, question=question,
            defaults={'order_index': order_index},
        )
        if not created:
            return Response({'detail': 'Pergunta já está no quiz.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(QuestionSerializer(question).data, status=status.HTTP_201_CREATED)


class QuizQuestionUnlinkView(APIView):
    """DELETE /api/simulados/{quiz_id}/questions/{question_id}/"""
    permission_classes = [perm_required('change_simulado')]

    def delete(self, request, quiz_id, question_id):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = str(quiz.creator_id) == str(request.user.pk)
        if not (is_owner or _is_admin(request.user)):
            return Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        deleted, _ = QuizQuestion.objects.filter(quiz=quiz, question_id=question_id).delete()
        if not deleted:
            return Response({'detail': 'Pergunta não estava no quiz.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Disciplinas ──────────────────────────────────────────────────────────────

class DisciplineListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('manage_catalog')()]
        return []

    def get(self, request):
        user     = request.user
        is_admin = user.is_authenticated and _is_admin(user)
        admin_all = is_admin and request.query_params.get('all')
        if admin_all:
            qs = Discipline.all_objects.filter(deleted_at__isnull=True)
        else:
            qs = Discipline.objects.filter(is_active=True)
        response = Response(DisciplineSerializer(qs, many=True).data)
        if not admin_all:
            response['Cache-Control'] = 'private, max-age=120'
        return response

    def post(self, request):
        serializer = DisciplineSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(DisciplineSerializer(serializer.save(created_by=request.user)).data, status=status.HTTP_201_CREATED)


class DisciplineDetailView(APIView):
    def get_permissions(self):
        if self.request.method in ('DELETE', 'PATCH'):
            return [perm_required('manage_catalog')()]
        return []

    def _get(self, pk):
        try:
            return Discipline.objects.get(pk=pk)
        except Discipline.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Disciplina não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(DisciplineSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Disciplina não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        s = DisciplineSerializer(obj, data=request.data, partial=True)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        s.save(updated_by=request.user)
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Disciplina não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        obj.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Bancas ───────────────────────────────────────────────────────────────────

class ScoringRuleListView(APIView):
    """GET /catalog/scoring-rules/ - lista pública; POST é restrito a admin."""
    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAdmin()]
        return []

    def get(self, request):
        qs = ScoringRule.objects.all()
        return Response(ScoringRuleSerializer(qs, many=True).data)

    def post(self, request):
        s = ScoringRuleSerializer(data=request.data)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(ScoringRuleSerializer(s.save()).data, status=status.HTTP_201_CREATED)


class ScoringRuleDetailView(APIView):
    """GET/PATCH/DELETE /catalog/scoring-rules/<pk>/"""
    def get_permissions(self):
        if self.request.method in ('PATCH', 'DELETE'):
            return [IsAdmin()]
        return []

    def _get(self, pk):
        try:
            return ScoringRule.objects.get(pk=pk)
        except ScoringRule.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Regra não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(ScoringRuleSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Regra não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if obj.is_system:
            return Response({'detail': 'Regras de sistema não podem ser editadas.'}, status=status.HTTP_400_BAD_REQUEST)
        s = ScoringRuleSerializer(obj, data=request.data, partial=True)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(ScoringRuleSerializer(s.save()).data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Regra não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        if obj.is_system:
            return Response({'detail': 'Regras de sistema não podem ser excluídas.'}, status=status.HTTP_400_BAD_REQUEST)
        if obj.bancas.exists():
            return Response({'detail': 'Regra em uso por bancas - não pode ser excluída.'}, status=status.HTTP_400_BAD_REQUEST)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _get_default_scoring_rule():
    return ScoringRule.objects.filter(name='Padrão', is_system=True).first()


class BancaListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('manage_catalog')()]
        return []

    def get(self, request):
        user     = request.user
        is_admin = user.is_authenticated and _is_admin(user)
        if is_admin and request.query_params.get('all'):
            qs = Banca.all_objects.filter(deleted_at__isnull=True)
        else:
            qs = Banca.objects.filter(is_active=True)
        return Response(BancaSerializer(qs, many=True).data)

    def post(self, request):
        # Se nenhuma regra informada, atribui Padrão automaticamente
        data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        if not data.get('scoring_rule_id'):
            default_rule = _get_default_scoring_rule()
            if default_rule:
                data['scoring_rule_id'] = str(default_rule.id)
        serializer = BancaSerializer(data=data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(BancaSerializer(serializer.save(created_by=request.user)).data, status=status.HTTP_201_CREATED)


class BancaDetailView(APIView):
    def get_permissions(self):
        if self.request.method in ('DELETE', 'PATCH'):
            return [perm_required('manage_catalog')()]
        return []

    def _get(self, pk):
        try:
            return Banca.objects.get(pk=pk)
        except Banca.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Banca não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(BancaSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Banca não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        s = BancaSerializer(obj, data=request.data, partial=True)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        s.save(updated_by=request.user)
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Banca não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        obj.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Tags ─────────────────────────────────────────────────────────────────────

class TagListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('manage_catalog')()]
        return []

    def get(self, request):
        user     = request.user
        is_admin = user.is_authenticated and _is_admin(user)
        if is_admin and request.query_params.get('all'):
            qs = Tag.all_objects.filter(deleted_at__isnull=True)
        else:
            qs = Tag.objects.filter(is_active=True)
        return Response(TagSerializer(qs, many=True).data)

    def post(self, request):
        serializer = TagSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(TagSerializer(serializer.save(created_by=request.user)).data, status=status.HTTP_201_CREATED)


class TagDetailView(APIView):
    def get_permissions(self):
        if self.request.method in ('DELETE', 'PATCH'):
            return [perm_required('manage_catalog')()]
        return []

    def _get(self, pk):
        try:
            return Tag.objects.get(pk=pk)
        except Tag.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tag não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(TagSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tag não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        s = TagSerializer(obj, data=request.data, partial=True)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        s.save(updated_by=request.user)
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tag não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        obj.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Participation ─────────────────────────────────────────────────────────────

class QuizParticipateView(APIView):
    """
    GET  /api/simulados/<quiz_id>/participate/ - quiz info for intro screen
    POST /api/simulados/<quiz_id>/participate/ - start a new attempt
    """
    permission_classes = [perm_required('participate_simulado')]

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        # Quiz privado: somente criador, admin ou convidado aceito pode ver a introdução
        if quiz.visibility == 'private':
            is_owner = str(quiz.creator_id) == str(request.user.pk)
            if not (is_owner or _is_admin(request.user)):
                has_invite = quiz.invites.filter(
                    email=request.user.email, status=QuizInvite.STATUS_ACCEPTED,
                ).exists()
                if not has_invite:
                    return Response(
                        {'detail': 'Acesso restrito. Você precisa aceitar um convite para acessar este quiz.'},
                        status=status.HTTP_403_FORBIDDEN,
                    )

        attempts_used = Participation.objects.filter(user=request.user, quiz=quiz).count()
        disciplines = [
            {
                'discipline_id':   str(qd.discipline_id),
                'discipline_name': qd.discipline.name,
                'question_count':  qd.question_count,
                'peso':            qd.peso,
            }
            for qd in quiz.quiz_disciplines.select_related('discipline').all()
        ]

        return Response({
            'id':                  str(quiz.id),
            'title':               quiz.title,
            'description':         quiz.description,
            'nature_name':         quiz.nature.name  if quiz.nature  else None,
            'banca_name':          quiz.banca.name   if quiz.banca   else None,
            'banca_sigla':         quiz.banca.sigla  if quiz.banca   else None,
            'cargo':               quiz.cargo,
            'orgao':               quiz.orgao,
            'edital':              quiz.edital,
            'question_count':      quiz.question_count,
            'time_limit_minutes':  quiz.time_limit_minutes,
            'allowed_attempts':    quiz.allowed_attempts,
            'attempts_used':       attempts_used,
            'start_date':          quiz.start_date,
            'end_date':            quiz.end_date,
            'is_indeterminate':    quiz.is_indeterminate,
            'status':              quiz.status,
            'is_active':           quiz.is_active,
            'visibility':          quiz.visibility,
            'scoring_mode':        quiz.scoring_mode,
            'total_points':        quiz.total_points,
            'nota_minima':         quiz.nota_minima,
            'regras_edital':       quiz.regras_edital or {},
            'disciplines':         disciplines,
        })

    def post(self, request, quiz_id):
        # Plano gratuito não pode participar de simulados
        if not request.user.can_access_simulados:
            return Response(
                {'detail': 'Seu plano gratuito não inclui acesso a simulados. Assine um plano para desbloquear.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .prefetch_related('quiz_questions__question__options')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        now = timezone.now()

        if not quiz.is_active:
            return Response({'detail': 'Este quiz está temporariamente indisponível.'}, status=status.HTTP_403_FORBIDDEN)
        if quiz.status != 'published':
            return Response({'detail': 'Este quiz não está publicado.'}, status=status.HTTP_403_FORBIDDEN)

        # Quiz privado: somente criador, admin ou convidado aceito pode participar
        if quiz.visibility == 'private':
            is_owner = str(quiz.creator_id) == str(request.user.pk)
            if not (is_owner or _is_admin(request.user)):
                has_invite = quiz.invites.filter(
                    email=request.user.email, status=QuizInvite.STATUS_ACCEPTED,
                ).exists()
                if not has_invite:
                    return Response(
                        {'detail': 'Acesso restrito. Você precisa aceitar um convite para participar deste quiz.'},
                        status=status.HTTP_403_FORBIDDEN,
                    )

        if quiz.start_date and now < quiz.start_date:
            return Response({
                'detail': 'Este quiz ainda não iniciou.',
                'start_date': quiz.start_date,
            }, status=status.HTTP_403_FORBIDDEN)
        if quiz.end_date and now > quiz.end_date:
            return Response({
                'detail': 'Este quiz foi encerrado.',
                'end_date': quiz.end_date,
            }, status=status.HTTP_403_FORBIDDEN)

        attempt_count = Participation.objects.filter(user=request.user, quiz=quiz).count()
        if quiz.allowed_attempts is not None and attempt_count >= quiz.allowed_attempts:
            return Response({
                'detail': 'Limite de tentativas atingido.',
                'attempts_used':    attempt_count,
                'allowed_attempts': quiz.allowed_attempts,
            }, status=status.HTTP_403_FORBIDDEN)

        participation = Participation.objects.create(
            user=request.user,
            quiz=quiz,
            attempt_number=attempt_count + 1,
            total_points=quiz.total_points,
        )

        quiz_questions = (
            quiz.quiz_questions
            .select_related('question', 'question__banca')
            .prefetch_related('question__options')
            .order_by('order_index')
        )
        questions_data = QuestionPlaySerializer(
            [qq.question for qq in quiz_questions], many=True
        ).data

        return Response({
            'participation_id': str(participation.id),
            'attempt_number':   participation.attempt_number,
            'questions':        questions_data,
        }, status=status.HTTP_201_CREATED)


class ParticipationAnswerView(APIView):
    """
    POST /api/simulados/<quiz_id>/participate/<participation_id>/answer/
    Body: { question_id, option_id }
    Saves or updates an answer. Returns { is_correct }.
    """
    permission_classes = [perm_required('participate_simulado')]

    def post(self, request, quiz_id, participation_id):
        try:
            participation = Participation.objects.select_related('quiz').get(
                pk=participation_id, user=request.user, quiz_id=quiz_id,
            )
        except Participation.DoesNotExist:
            return Response({'detail': 'Participação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if participation.completed:
            return Response({'detail': 'Esta participação já foi concluída.'}, status=status.HTTP_400_BAD_REQUEST)

        question_id = request.data.get('question_id')
        option_id   = request.data.get('option_id')

        try:
            # Inclui as excluídas do banco: elas continuam nos simulados em que já estavam.
            question = Question.all_objects.get(pk=question_id)
        except (Question.DoesNotExist, Exception):
            return Response({'detail': 'Questão não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if not QuizQuestion.objects.filter(quiz=participation.quiz, question=question).exists():
            return Response({'detail': 'Questão não pertence a este simulado.'}, status=status.HTTP_400_BAD_REQUEST)

        option     = None
        is_correct = False
        if option_id:
            try:
                option     = Option.objects.get(pk=option_id, question=question)
                is_correct = option.is_correct
            except (Option.DoesNotExist, Exception):
                return Response({'detail': 'Opção não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        UserAnswer.objects.update_or_create(
            participation=participation,
            question=question,
            defaults={'selected_option': option, 'is_correct': is_correct},
        )

        return Response({'is_correct': is_correct, 'points': question.points if is_correct else 0})


def _enviar_resultado_por_email(user, participation, quiz,
                                acertos, erros, em_branco, score, total_points):
    """
    Dispara a automacao 'simulado_completed'. Nunca derruba a finalizacao:
    o resultado ja esta salvo e vai na resposta de qualquer jeito.
    """
    if not getattr(user, 'email', ''):
        return
    try:
        from emails.services.email_service import EmailService

        profile = getattr(user, 'profile', None)
        primeiro = (getattr(profile, 'first_name', '') or user.first_name
                    or (user.email.split('@')[0] if user.email else ''))
        percentual = round((score / total_points * 100) if total_points else 0, 1)
        link = (f"{settings.FRONTEND_URL}/simulados/{quiz.id}"
                f"/gabarito/{participation.id}")

        EmailService.trigger_automation(
            'simulado_completed',
            to_email=user.email,
            to_name=primeiro,
            context={
                'nome':             primeiro,
                'titulo_simulado':  quiz.title,
                'acertos':          acertos,
                'erros':            erros,
                'em_branco':        em_branco,
                'total_questoes':   acertos + erros + em_branco,
                'percentual':       percentual,
                'link_gabarito':    link,
            },
        )
    except Exception:
        logger.exception('Falha ao enviar o resultado do simulado %s por e-mail', quiz.id)


def _pontos(valor):
    """Arredonda a pontuação: inteiro quando não há fração (9.0 → 9)."""
    valor = round(float(valor), 2)
    return int(valor) if valor.is_integer() else valor


def calcular_pontuacao(quiz, banca_rule, quiz_questions, answers_map,
                       correct_count, wrong_count, blank_count):
    """
    Nota do participante. Cada questão vale o seu peso (QuizQuestion.peso, vindo
    do edital). Sem pesos diferentes de 1, mantém o cálculo antigo (inclusive o
    arredondamento da regra da banca).
    """
    if all((qq.peso or 1) == 1 for qq in quiz_questions):
        if banca_rule:
            return banca_rule.compute_score(correct_count, wrong_count, blank_count)
        if quiz.scoring_mode == 'negative':
            return correct_count - wrong_count
        return correct_count

    if banca_rule:
        pts_c, pts_e, pts_b = banca_rule.correct_points, banca_rule.wrong_points, banca_rule.blank_points
    elif quiz.scoring_mode == 'negative':
        pts_c, pts_e, pts_b = 1.0, -1.0, 0.0
    else:
        pts_c, pts_e, pts_b = 1.0, 0.0, 0.0

    total = 0.0
    for qq in quiz_questions:
        peso = qq.peso or 1
        ua = answers_map.get(str(qq.question_id))
        if ua is None:
            total += peso * pts_b
        elif ua.is_correct:
            total += peso * pts_c
        else:
            total += peso * pts_e
    return _pontos(total)


class ParticipationFinishView(APIView):
    """
    POST /api/simulados/<quiz_id>/participate/<participation_id>/finish/
    Marks participation as completed and returns detailed results.
    """
    permission_classes = [perm_required('participate_simulado')]

    def post(self, request, quiz_id, participation_id):
        try:
            participation = Participation.objects.select_related('quiz').get(
                pk=participation_id, user=request.user, quiz_id=quiz_id,
            )
        except Participation.DoesNotExist:
            return Response({'detail': 'Participação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if participation.completed:
            return Response({'detail': 'Já finalizado.'}, status=status.HTTP_400_BAD_REQUEST)

        answers = (
            UserAnswer.objects
            .filter(participation=participation)
            .select_related('question', 'selected_option')
        )
        answers_map = {str(a.question_id): a for a in answers}

        quiz_questions = (
            participation.quiz.quiz_questions
            .select_related('question')
            .prefetch_related('question__options')
            .order_by('order_index')
        )

        total_questions = quiz_questions.count()
        correct_count   = sum(1 for a in answers if a.is_correct)
        wrong_count     = sum(1 for a in answers if not a.is_correct)
        blank_count     = total_questions - len(answers)
        total_points    = participation.quiz.total_points

        # Prioridade: regra da banca → fallback: scoring_mode do quiz.
        # Cada questão vale o peso da sua disciplina (regras do edital; padrão 1).
        quiz       = participation.quiz
        banca_rule = quiz.banca.scoring_rule if quiz.banca_id else None
        score = calcular_pontuacao(
            quiz, banca_rule, list(quiz_questions), answers_map,
            correct_count, wrong_count, blank_count,
        )

        end_time = timezone.now()
        participation.completed    = True
        participation.end_time     = end_time
        participation.score        = score
        participation.total_points = total_points
        participation.save(update_fields=['completed', 'end_time', 'score', 'total_points'])

        _enviar_resultado_por_email(request.user, participation, quiz,
                                    correct_count, wrong_count, blank_count,
                                    score, total_points)

        time_used_seconds = int((end_time - participation.start_time).total_seconds())

        details = []
        for qq in quiz_questions:
            q           = qq.question
            correct_opt = q.options.filter(is_correct=True).first()
            ua          = answers_map.get(str(q.id))
            details.append({
                'question_id':           str(q.id),
                'question_text':         q.text,
                'question_order':        qq.order_index + 1,
                'selected_option_id':    str(ua.selected_option_id)  if ua and ua.selected_option_id else None,
                'selected_option_text':  ua.selected_option.text      if ua and ua.selected_option   else None,
                'correct_option_id':     str(correct_opt.id)          if correct_opt                 else None,
                'correct_option_text':   correct_opt.text              if correct_opt                 else None,
                'selected_option_image': _url_imagem(ua.selected_option) if ua and ua.selected_option else None,
                'correct_option_image':  _url_imagem(correct_opt)        if correct_opt                 else None,
                'is_correct':            ua.is_correct                 if ua                          else False,
                'answered':              ua is not None,
            })

        scoring_rule_info = {
            'name':           banca_rule.name           if banca_rule else ('Erro Anula Acerto' if quiz.scoring_mode == 'negative' else 'Padrão'),
            'correct_points': banca_rule.correct_points if banca_rule else (1.0),
            'wrong_points':   banca_rule.wrong_points   if banca_rule else (-1.0 if quiz.scoring_mode == 'negative' else 0.0),
            'blank_points':   banca_rule.blank_points   if banca_rule else 0.0,
        }

        return Response({
            'score':            score,
            'total_points':     total_points,
            'correct_count':    correct_count,
            'wrong_count':      wrong_count,
            'unanswered_count': blank_count,
            'scoring_mode':     quiz.scoring_mode,
            'scoring_rule':     scoring_rule_info,
            'total_questions':  total_questions,
            'percentage':       round((score / total_points * 100) if total_points > 0 else 0, 1),
            'nota_minima':      quiz.nota_minima,
            'aprovado':         (score >= quiz.nota_minima) if quiz.nota_minima is not None else None,
            'time_used_seconds': time_used_seconds,
            'answers':          details,
        })


class ParticipationGabaritoView(APIView):
    """
    GET /api/simulados/<quiz_id>/participate/<participation_id>/gabarito/
    Returns detailed answer review for a completed participation.
    """
    permission_classes = [perm_required('view_gabarito')]

    def get(self, request, quiz_id, participation_id):
        try:
            participation = Participation.objects.select_related('quiz').get(
                pk=participation_id, user=request.user, quiz_id=quiz_id,
            )
        except Participation.DoesNotExist:
            return Response({'detail': 'Participação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if not participation.completed:
            return Response({'detail': 'Esta participação ainda não foi concluída.'}, status=status.HTTP_400_BAD_REQUEST)

        answers = (
            UserAnswer.objects
            .filter(participation=participation)
            .select_related('question', 'selected_option')
        )
        answers_map = {str(a.question_id): a for a in answers}

        quiz_questions = (
            participation.quiz.quiz_questions
            .select_related('question', 'question__discipline', 'discipline')
            .prefetch_related('question__options')
            .order_by('order_index')
        )

        total_questions   = quiz_questions.count()
        correct_count     = sum(1 for a in answers if a.is_correct)
        time_used_seconds = int((participation.end_time - participation.start_time).total_seconds()) if participation.end_time else 0

        details = []
        for qq in quiz_questions:
            q    = qq.question
            ua   = answers_map.get(str(q.id))
            opts = sorted(q.options.all(), key=lambda o: o.order_index)
            correct_opt = next((o for o in opts if o.is_correct), None)
            details.append({
                'question_id':          str(q.id),
                'question_text':        q.text,
                'question_image':       q.image.url if q.image else None,
                'question_order':       qq.order_index + 1,
                'discipline_name':      qq.discipline_name,
                'selected_option_id':   str(ua.selected_option_id)  if ua and ua.selected_option_id else None,
                'selected_option_text': ua.selected_option.text      if ua and ua.selected_option   else None,
                'correct_option_id':    str(correct_opt.id)          if correct_opt                 else None,
                'correct_option_text':  correct_opt.text              if correct_opt                 else None,
                'is_correct':           ua.is_correct                 if ua                          else False,
                'answered':             ua is not None,
                'selected_option_image': _url_imagem(ua.selected_option) if ua and ua.selected_option else None,
                'correct_option_image': _url_imagem(correct_opt) if correct_opt else None,
                'all_options':          [
                    {'id': str(o.id), 'text': o.text, 'image': _url_imagem(o), 'is_correct': o.is_correct}
                    for o in opts
                ],
            })

        quiz = participation.quiz
        banca_rule_g = quiz.banca.scoring_rule if getattr(quiz, 'banca_id', None) else None
        scoring_rule_info_g = {
            'name':           banca_rule_g.name           if banca_rule_g else ('Erro Anula Acerto' if quiz.scoring_mode == 'negative' else 'Padrão'),
            'correct_points': banca_rule_g.correct_points if banca_rule_g else 1.0,
            'wrong_points':   banca_rule_g.wrong_points   if banca_rule_g else (-1.0 if quiz.scoring_mode == 'negative' else 0.0),
            'blank_points':   banca_rule_g.blank_points   if banca_rule_g else 0.0,
        }

        return Response({
            'participation_id':  str(participation.id),
            'quiz_id':           str(quiz.id),
            'quiz_title':        quiz.title,
            'attempt_number':    participation.attempt_number,
            'started_at':        participation.start_time.isoformat(),
            'finished_at':       participation.end_time.isoformat() if participation.end_time else None,
            'score':             _pontos(participation.score),
            'total_points':      _pontos(participation.total_points),
            'nota_minima':       quiz.nota_minima,
            'aprovado':          (participation.score >= quiz.nota_minima) if quiz.nota_minima is not None else None,
            'correct_count':     correct_count,
            'wrong_count':       len(answers) - correct_count,
            'unanswered_count':  total_questions - len(answers),
            'total_questions':   total_questions,
            'percentage':        round((participation.score / participation.total_points * 100) if participation.total_points > 0 else 0, 1),
            'time_used_seconds': time_used_seconds,
            'scoring_rule':      scoring_rule_info_g,
            'answers':           details,
        })


class QuizRankingView(APIView):
    """
    GET /api/simulados/<quiz_id>/ranking/
    Returns quiz summary + full ranked list applying quiz.tiebreak_criteria.
    """
    permission_classes = [perm_required('view_ranking_simulado')]

    # ── Pesos por nível de escolaridade ─────────────────────────────────────────
    _EDU_RANK = {
        'ensino_medio':   1,
        'tecnico':        2,
        'certificacao':   2,
        'graduacao':      3,
        'especializacao': 4,
        'mestrado':       5,
        'doutorado':      6,
    }

    # ── Rótulos legíveis para critérios de desempate ──────────────────────────────
    _TB_LABELS = {
        'maior_idade':     'Desempate por maior idade',
        'maior_titulacao': 'Desempate por maior titulação',
        'mesario':         'Desempate por mesário',
        'jurado':          'Desempate por jurado',
        'militar':         'Desempate por serviço militar',
        'servico_militar': 'Desempate por serviço militar',
        'menor_tempo':     'Desempate por menor tempo',
        'cadastro':        'Desempate por cadastro mais antigo',
    }

    def _edu_level(self, profile):
        if not profile:
            return 0
        best = 0
        for edu in profile.educations.all():
            best = max(best, self._EDU_RANK.get(edu.type, 0))
        return best

    def _enrich(self, p, quiz_qcount):
        profile    = getattr(p.user, 'profile', None)
        time_secs  = int((p.end_time - p.start_time).total_seconds()) if p.end_time else None
        pct        = round((p.score / p.total_points * 100) if p.total_points > 0 else 0, 1)

        answers_list   = list(p.answers.all())
        correct_count  = sum(1 for a in answers_list if a.is_correct)
        wrong_count    = sum(1 for a in answers_list if a.selected_option_id and not a.is_correct)
        answered_count = len(answers_list)
        unanswered     = max(0, quiz_qcount - answered_count)

        return {
            'participation': p,
            'score':         p.score,
            'time_seconds':  time_secs,
            'percentage':    pct,
            'correct_count': correct_count,
            'wrong_count':   wrong_count,
            'unanswered':    unanswered,
            'birth_date':    profile.birth_date  if profile else None,
            'edu_level':     self._edu_level(profile),
            'is_mesario':    profile.is_mesario  if profile else False,
            'is_jurado':     profile.is_jurado   if profile else False,
            'is_military':   profile.is_military if profile else False,
            'avatar_url':    profile.avatar_url  if profile else None,
            'full_name':     profile.full_name   if profile else (p.user.get_full_name() or p.user.email),
            'email':         p.user.email,
            'date_joined':   p.user.date_joined,
        }

    def _sort_key(self, d, criteria):
        key = [-d['score']]
        for c in criteria:
            if c == 'maior_idade':
                bd = d['birth_date']
                key.append(bd.toordinal() if bd else 999_999_999)
            elif c == 'maior_titulacao':
                key.append(-d['edu_level'])
            elif c == 'mesario':
                key.append(0 if d['is_mesario'] else 1)
            elif c == 'jurado':
                key.append(0 if d['is_jurado'] else 1)
            elif c in ('militar', 'servico_militar'):
                key.append(0 if d['is_military'] else 1)
            elif c == 'menor_tempo':
                key.append(d['time_seconds'] if d['time_seconds'] is not None else 999_999_999)
        # Último desempate, sempre aplicado: quem se cadastrou antes no sistema.
        joined = d.get('date_joined')
        key.append(joined.timestamp() if joined else float('inf'))
        key.append(str(d['participation'].user_id))  # ordem estável
        return tuple(key)

    def _tiebreak_label(self, prev, curr, criteria):
        for c in criteria:
            if c == 'maior_idade':
                if prev['birth_date'] != curr['birth_date']:
                    return self._TB_LABELS.get(c)
            elif c == 'maior_titulacao':
                if prev['edu_level'] != curr['edu_level']:
                    return self._TB_LABELS.get(c)
            elif c == 'mesario':
                if prev['is_mesario'] != curr['is_mesario']:
                    return self._TB_LABELS.get(c)
            elif c == 'jurado':
                if prev['is_jurado'] != curr['is_jurado']:
                    return self._TB_LABELS.get(c)
            elif c in ('militar', 'servico_militar'):
                if prev['is_military'] != curr['is_military']:
                    return self._TB_LABELS.get(c)
            elif c == 'menor_tempo':
                if prev['time_seconds'] != curr['time_seconds']:
                    return self._TB_LABELS.get(c)
        if prev.get('date_joined') != curr.get('date_joined'):
            return self._TB_LABELS['cadastro']
        return None

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        # Apenas criador, admin ou quem já participou pode ver o ranking
        user = request.user
        is_owner = str(quiz.creator_id) == str(user.pk)
        if not (is_owner or _is_admin(user)):
            has_participated = Participation.objects.filter(quiz_id=quiz_id, user=user).exists()
            if not has_participated:
                return Response({'detail': 'Sem permissão. Apenas participantes podem ver o ranking.'}, status=status.HTTP_403_FORBIDDEN)

        # prefetch 'educations' somente se usado no desempate (evita N queries desnecessárias)
        _prefetches = ['answers']
        if 'maior_titulacao' in (quiz.tiebreak_criteria or []):
            _prefetches.append('user__profile__educations')
        all_parts = list(
            Participation.objects
            .filter(quiz_id=quiz_id)
            .select_related('user', 'user__profile')
            .prefetch_related(*_prefetches)
        )

        completed   = [p for p in all_parts if p.completed]
        in_progress = [p for p in all_parts if not p.completed]
        qcount      = quiz.question_count
        criteria    = quiz.tiebreak_criteria or []
        can_see_emails = _is_admin(request.user) or str(quiz.creator_id) == str(request.user.pk)

        # Melhor participação por usuário (maior pontuação, depois menor tempo)
        best_map: dict = {}
        for p in completed:
            uid = str(p.user_id)
            t   = int((p.end_time - p.start_time).total_seconds()) if p.end_time else 999_999
            if uid not in best_map:
                best_map[uid] = (p, t)
            else:
                prev_p, prev_t = best_map[uid]
                if p.score > prev_p.score or (p.score == prev_p.score and t < prev_t):
                    best_map[uid] = (p, t)

        enriched = [self._enrich(p, qcount) for p, _ in best_map.values()]
        enriched.sort(key=lambda d: self._sort_key(d, criteria))

        ranking = []
        for i, d in enumerate(enriched):
            prev             = enriched[i - 1] if i > 0 else None
            tiebreak_applied = None
            if prev and prev['score'] == d['score']:
                tiebreak_applied = self._tiebreak_label(prev, d, criteria)
            p = d['participation']
            ranking.append({
                'position':         i + 1,
                'user_id':          str(p.user_id),
                'user_name':        d['full_name'],
                'email':            d['email'] if (can_see_emails or str(p.user_id) == str(request.user.pk)) else None,
                'avatar_url':       d['avatar_url'],
                'score':            d['score'],
                'total_points':     p.total_points,
                'percentage':       d['percentage'],
                'correct_count':    d['correct_count'],
                'wrong_count':      d['wrong_count'],
                'unanswered_count': d['unanswered'],
                'time_seconds':     d['time_seconds'],
                'status':           'completed',
                'is_me':            str(p.user_id) == str(request.user.pk),
                'tiebreak_applied': tiebreak_applied,
                'completed_at':     p.end_time,
            })

        # Participantes em andamento (última tentativa, ignora quem já concluiu)
        ip_map: dict = {}
        completed_uids = set(best_map.keys())
        for p in in_progress:
            uid = str(p.user_id)
            if uid in completed_uids:
                continue
            if uid not in ip_map or p.start_time > ip_map[uid].start_time:
                ip_map[uid] = p

        for p in ip_map.values():
            profile = getattr(p.user, 'profile', None)
            ranking.append({
                'position':         None,
                'user_id':          str(p.user_id),
                'user_name':        profile.full_name if profile else (p.user.get_full_name() or p.user.email),
                'email':            p.user.email if (can_see_emails or str(p.user_id) == str(request.user.pk)) else None,
                'avatar_url':       profile.avatar_url if profile else None,
                'score':            None,
                'total_points':     p.total_points,
                'percentage':       None,
                'correct_count':    None,
                'wrong_count':      None,
                'unanswered_count': None,
                'time_seconds':     None,
                'status':           'in_progress',
                'is_me':            str(p.user_id) == str(request.user.pk),
                'tiebreak_applied': None,
                'completed_at':     None,
            })

        all_uids        = set(str(p.user_id) for p in all_parts)
        my_pos          = next((e['position'] for e in ranking if e['is_me']), None)

        locality_agg        = quiz.localities.aggregate(
            immediate=Sum('immediate_vacancies'),
            reserve=Sum('reserve_vacancies'),
        )
        immediate_vacancies = locality_agg['immediate'] or 0
        reserve_vacancies   = locality_agg['reserve']   or 0

        quiz_summary = {
            'id':               str(quiz.id),
            'title':            quiz.title,
            'description':      quiz.description,
            'nature_name':      quiz.nature.name   if quiz.nature else None,
            'nature_color':     quiz.nature.color  if quiz.nature else None,
            'banca_name':       quiz.banca.name    if quiz.banca  else None,
            'banca_sigla':      quiz.banca.sigla   if quiz.banca  else None,
            'question_count':   qcount,
            'total_participants': len(all_uids),
            'completed_count':  len(best_map),
            'in_progress_count': len(ip_map),
            'start_date':       quiz.start_date,
            'end_date':         quiz.end_date,
            'is_indeterminate': quiz.is_indeterminate,
            'status':           quiz.status,
            'is_active':        quiz.is_active,
            'cargo':            quiz.cargo,
            'tiebreak_criteria': criteria,
            'tiebreak_labels':  [self._TB_LABELS.get(c, c) for c in criteria],
            'immediate_vacancies': immediate_vacancies,
            'reserve_vacancies':   reserve_vacancies,
        }

        return Response({
            'quiz':        quiz_summary,
            'ranking':     ranking,
            'my_position': my_pos,
        })


# ─── QuizNature views ─────────────────────────────────────────────────────────

class QuizNatureListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('manage_catalog')()]
        return []

    def get(self, request):
        user     = request.user
        is_admin = user.is_authenticated and _is_admin(user)
        admin_all = is_admin and request.query_params.get('all')
        if admin_all:
            qs = QuizNature.all_objects.filter(deleted_at__isnull=True)
        else:
            qs = QuizNature.objects.filter(is_active=True)
        response = Response(QuizNatureSerializer(qs, many=True).data)
        if not admin_all:
            response['Cache-Control'] = 'private, max-age=120'
        return response

    def post(self, request):
        serializer = QuizNatureSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(QuizNatureSerializer(serializer.save(created_by=request.user)).data, status=status.HTTP_201_CREATED)


class QuizNatureDetailView(APIView):
    def get_permissions(self):
        if self.request.method in ('DELETE', 'PATCH'):
            return [perm_required('manage_catalog')()]
        return []

    def _get(self, pk):
        try:
            return QuizNature.objects.get(pk=pk)
        except QuizNature.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tipo não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(QuizNatureSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tipo não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        s = QuizNatureSerializer(obj, data=request.data, partial=True)
        if not s.is_valid():
            return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)
        s.save(updated_by=request.user)
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({'detail': 'Tipo não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        obj.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Quiz Invites ──────────────────────────────────────────────────────────────

class QuizInviteListCreateView(APIView):
    """GET / POST /api/simulados/{quiz_id}/invites/"""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [perm_required('invite_simulado')()]
        return [IsAuthenticated()]

    def _get_quiz(self, quiz_id, user):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return None, Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        is_owner = str(quiz.creator_id) == str(user.pk)
        is_participant = Participation.objects.filter(quiz=quiz, user=user).exists()
        if not (is_owner or _is_admin(user) or is_participant):
            return None, Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        return quiz, None

    def get(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        invites = quiz.invites.exclude(status='revoked')
        return Response(QuizInviteSerializer(invites, many=True).data)

    def post(self, request, quiz_id):
        quiz, err = self._get_quiz(quiz_id, request.user)
        if err:
            return err
        email = request.data.get('email', '').strip().lower()
        if not email:
            return Response({'detail': 'E-mail é obrigatório.'}, status=status.HTTP_400_BAD_REQUEST)

        from datetime import timedelta
        expires = timezone.now() + timedelta(hours=72)

        invite, created = QuizInvite.objects.get_or_create(
            quiz=quiz, email=email,
            defaults={'created_by': request.user, 'expires_at': expires},
        )
        if not created:
            if invite.status == 'revoked':
                invite.status     = QuizInvite.STATUS_PENDING
                invite.expires_at = expires
                invite.save(update_fields=['status', 'expires_at'])
            else:
                return Response({'detail': 'Convite já enviado para este e-mail.'}, status=status.HTTP_400_BAD_REQUEST)

        invite_link   = f"{settings.FRONTEND_URL}/simulados/{quiz.id}?invite={invite.token}"
        register_link = f"{settings.FRONTEND_URL}/register?invite={invite.token}"
        creator_name  = request.user.get_full_name() or request.user.email
        invites_link  = f"{settings.FRONTEND_URL}/convites"

        # Verifica se o usuário já existe
        from django.contrib.auth import get_user_model
        User = get_user_model()
        invited_user = None
        try:
            invited_user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            pass

        # Envia e-mail via EmailService centralizado
        try:
            from emails.services.email_service import EmailService
            first = (invited_user.first_name if invited_user else None) or email
            EmailService.trigger_automation(
                "invite_simulado",
                to_email=email,
                to_name=first,
                context={
                    "nome_convidado": first,
                    "nome_criador": creator_name,
                    "titulo_simulado": quiz.title,
                    "link": invite_link,
                },
            )
        except Exception:
            pass

        # Notificação interna para usuário cadastrado
        if invited_user:
            _create_notification(
                user=invited_user,
                ntype=Notification.TYPE_QUIZ_INVITE,
                title=f'Convite para: {quiz.title}',
                body=f'Você foi convidado por {creator_name} para participar do simulado "{quiz.title}".',
                link='/convites',
                invite=invite,
            )

        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(QuizInviteSerializer(invite).data, status=code)


class QuizInviteDeleteView(APIView):
    """DELETE /api/simulados/{quiz_id}/invites/{invite_id}/"""
    permission_classes = [IsAuthenticated]

    def delete(self, request, quiz_id, invite_id):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        if not (str(quiz.creator_id) == str(request.user.pk) or _is_admin(request.user)):
            return Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            invite = quiz.invites.get(pk=invite_id)
        except QuizInvite.DoesNotExist:
            return Response({'detail': 'Convite não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        invite.status = QuizInvite.STATUS_REVOKED
        invite.save(update_fields=['status'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyInvitesView(APIView):
    """GET /api/simulados/my-invites/ - list invites received by current user."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        invites = (
            QuizInvite.objects
            .filter(email__iexact=request.user.email)
            .exclude(status=QuizInvite.STATUS_REVOKED)
            .select_related('quiz__creator', 'quiz__nature', 'quiz__banca')
            .prefetch_related('quiz__quiz_disciplines')
            .order_by('-created_at')
        )
        return Response(QuizInviteSerializer(invites, many=True).data)


class MySentInvitesView(APIView):
    """GET /api/simulados/my-sent-invites/ - list invites sent by current user (for their quizzes)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        invites = (
            QuizInvite.objects
            .filter(quiz__creator=request.user)
            .select_related('quiz__creator', 'quiz__nature', 'quiz__banca')
            .prefetch_related('quiz__quiz_disciplines')
            .order_by('-created_at')
        )
        return Response(QuizInviteSerializer(invites, many=True).data)


class InviteRespondView(APIView):
    """POST /api/simulados/{quiz_id}/invites/{invite_id}/respond/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, quiz_id, invite_id):
        action = request.data.get('action', '').strip()
        if action not in ('accept', 'decline'):
            return Response({'detail': 'Ação inválida. Use "accept" ou "decline".'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            invite = QuizInvite.objects.select_related('quiz__creator').get(
                pk=invite_id, quiz_id=quiz_id,
            )
        except QuizInvite.DoesNotExist:
            return Response({'detail': 'Convite não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        # Somente o usuário convidado (pelo e-mail) pode responder
        if invite.email.lower() != request.user.email.lower():
            return Response({'detail': 'Sem permissão.'}, status=status.HTTP_403_FORBIDDEN)

        if invite.status not in (QuizInvite.STATUS_PENDING,):
            return Response({'detail': 'Este convite não pode mais ser respondido.'}, status=status.HTTP_400_BAD_REQUEST)

        if invite.expires_at and invite.expires_at < timezone.now():
            invite.status = 'expired'
            invite.save(update_fields=['status'])
            return Response({'detail': 'Este convite expirou.'}, status=status.HTTP_400_BAD_REQUEST)

        user_name   = request.user.get_full_name() or request.user.email
        quiz        = invite.quiz
        creator     = quiz.creator

        if action == 'accept':
            invite.status      = QuizInvite.STATUS_ACCEPTED
            invite.accepted_at = timezone.now()
            invite.save(update_fields=['status', 'accepted_at'])
            # Notifica o criador do simulado
            _create_notification(
                user=creator,
                ntype=Notification.TYPE_INVITE_ACCEPTED,
                title=f"{user_name} aceitou seu convite",
                body=f"{user_name} aceitou o convite para o quiz \"{quiz.title}\".",
                link=f"/simulados/{quiz.id}/ranking",
            )
        else:
            invite.status = QuizInvite.STATUS_DECLINED
            invite.save(update_fields=['status'])
            # Notifica o criador do simulado
            _create_notification(
                user=creator,
                ntype=Notification.TYPE_INVITE_DECLINED,
                title=f"{user_name} recusou seu convite",
                body=f"{user_name} recusou o convite para o quiz \"{quiz.title}\".",
                link=f"/simulados/{quiz.id}/ranking",
            )

        return Response(QuizInviteSerializer(invite).data)


class NotificationListView(APIView):
    """GET /api/simulados/notifications/ - list notifications for the current user."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        notifs = (
            Notification.objects
            .filter(user=request.user)
            .select_related('invite__quiz')[:50]
        )
        unread_count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({
            'unread_count':  unread_count,
            'notifications': NotificationSerializer(notifs, many=True).data,
        })


class NotificationReadView(APIView):
    """POST /api/simulados/notifications/{id}/read/ - mark one as read.
       POST /api/simulados/notifications/read-all/ - mark all as read."""
    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id=None):
        if notification_id:
            try:
                notif = Notification.objects.get(pk=notification_id, user=request.user)
            except Notification.DoesNotExist:
                return Response({'detail': 'Notificação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
            notif.is_read = True
            notif.save(update_fields=['is_read'])
        else:
            Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({'detail': 'Notificação(ões) marcada(s) como lida(s).'})


class NotificationDeleteView(APIView):
    """DELETE /api/simulados/notifications/{id}/ - remove uma notificação."""
    permission_classes = [IsAuthenticated]

    def delete(self, request, notification_id):
        try:
            notif = Notification.objects.get(pk=notification_id, user=request.user)
        except Notification.DoesNotExist:
            return Response({'detail': 'Notificação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)
        notif.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Meus Quizzes ─────────────────────────────────────────────────────────────

class MyQuizzesView(APIView):
    """GET /api/simulados/meus/
    Returns quizzes created by the user + public quizzes they incorporated."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # 1. Simulados próprios (criados pelo usuário)
        own_ids = set(
            Quiz.objects.filter(creator=user).values_list('id', flat=True)
        )

        # 2. Atalhos incorporados
        shortcut_quiz_ids = set(
            UserQuizShortcut.objects.filter(user=user).values_list('quiz_id', flat=True)
        )

        all_ids = own_ids | shortcut_quiz_ids

        from django.db.models import Prefetch
        my_participations_qs = Participation.objects.filter(user=user, completed=True).order_by('-start_time')

        quizzes = (
            Quiz.objects
            .filter(id__in=all_ids)
            .select_related('nature', 'banca', 'creator')
            .prefetch_related(
                'quiz_disciplines__discipline', 'shortcuts', 'localities',
                'participations',
                Prefetch('participations', queryset=my_participations_qs, to_attr='my_participations_list'),
            )
        )

        serializer = MyQuizSerializer(quizzes, many=True, context={'request': request})
        return Response(serializer.data)


class QuizIncorporateView(APIView):
    """POST /api/simulados/{quiz_id}/incorporar/  - add public quiz as shortcut."""
    permission_classes = [IsAuthenticated]

    def post(self, request, quiz_id):
        try:
            quiz = Quiz.objects.get(pk=quiz_id)
        except Quiz.DoesNotExist:
            return Response({'detail': 'Quiz não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        if quiz.visibility != 'public':
            return Response(
                {'detail': 'Apenas quizzes públicos podem ser incorporados.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if quiz.creator == request.user:
            return Response(
                {'detail': 'Você não pode incorporar um quiz que você mesmo criou.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        _, created = UserQuizShortcut.objects.get_or_create(
            user=request.user,
            quiz=quiz,
            defaults={'created_by': request.user, 'updated_by': request.user},
        )

        if not created:
            return Response({'detail': 'Quiz já incorporado.'}, status=status.HTTP_200_OK)

        return Response({'detail': 'Quiz incorporado com sucesso.'}, status=status.HTTP_201_CREATED)


class QuizRemoveShortcutView(APIView):
    """DELETE /api/simulados/{quiz_id}/remover-incorporado/"""
    permission_classes = [IsAuthenticated]

    def delete(self, request, quiz_id):
        deleted, _ = UserQuizShortcut.objects.filter(
            user=request.user, quiz_id=quiz_id,
        ).delete()

        if not deleted:
            return Response({'detail': 'Atalho não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        return Response({'detail': 'Atalho removido.'}, status=status.HTTP_204_NO_CONTENT)


class QuizOGView(APIView):
    """GET /api/simulados/{quiz_id}/og/
    Public endpoint - no auth required.
    Returns minimal data for Open Graph / link-preview metadata.
    Only responds for published + active simulados."""
    permission_classes = []

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .get(id=quiz_id, status='published', is_active=True)
            )
            question_count = quiz.questions.count()
            return Response({
                'title':          quiz.title,
                'description':    quiz.description or '',
                'question_count': question_count,
                'nature_name':    quiz.nature.name if quiz.nature else None,
                'banca_name':     quiz.banca.name if quiz.banca else None,
                'banca_sigla':    quiz.banca.sigla if quiz.banca else None,
                'cargo':          quiz.cargo or '',
            })
        except Quiz.DoesNotExist:
            return Response({'title': 'NEXUSAI Simulado', 'description': '', 'question_count': 0})


class UserSearchView(APIView):
    """GET /api/simulados/users/search/?q=<query>
    Busca usuários cadastrados por nome ou e-mail para autocomplete de convites."""
    permission_classes = [IsAuthenticated]
    throttle_classes   = [UserSearchThrottle]

    def get(self, request):
        from django.contrib.auth import get_user_model
        q = request.GET.get('q', '').strip()
        if len(q) < 2:
            return Response([])
        User = get_user_model()
        users = (
            User.objects
            .filter(
                Q(email__icontains=q) |
                Q(first_name__icontains=q) |
                Q(last_name__icontains=q)
            )
            .filter(is_active=True)
            .select_related('profile')
            .exclude(pk=request.user.pk)
            [:10]
        )
        data = []
        for u in users:
            avatar_url = None
            try:
                avatar_url = u.profile.avatar_url
            except Exception:
                pass
            data.append({
                'id':         str(u.pk),
                'email':      u.email,
                'first_name': u.first_name,
                'last_name':  u.last_name,
                'full_name':  u.get_full_name() or u.email,
                'avatar_url': avatar_url,
            })
        return Response(data)


# ─── Global Notices ───────────────────────────────────────────────────────────

class GlobalNoticeListCreateView(APIView):
    """
    GET  /api/simulados/notices/       - active notices for current user
    POST /api/simulados/notices/       - admin only, create notice
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        now = timezone.now()
        qs = GlobalNotice.objects.filter(is_active=True).filter(
            Q(notice_type='period', starts_at__lte=now, ends_at__gte=now) |
            Q(notice_type='single')
        )
        dismissed_ids = GlobalNoticeDismiss.objects.filter(
            user=request.user
        ).values_list('notice_id', flat=True)
        qs = qs.exclude(notice_type='single', id__in=dismissed_ids)
        # Ordenar por prioridade: alta > média > baixa
        priority_order = {'high': 0, 'medium': 1, 'low': 2}
        notices = sorted(qs, key=lambda n: priority_order.get(n.priority, 1))
        return Response(GlobalNoticeSerializer(notices, many=True).data)

    def post(self, request):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        s = GlobalNoticeAdminSerializer(data=request.data)
        if s.is_valid():
            s.save(created_by=request.user)
            return Response(s.data, status=status.HTTP_201_CREATED)
        return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)


class GlobalNoticeAdminListView(APIView):
    """GET /api/simulados/notices/admin/ - full list for admin management."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        qs = GlobalNotice.objects.all()
        return Response(GlobalNoticeAdminSerializer(qs, many=True).data)


class GlobalNoticeDetailView(APIView):
    """GET/PATCH/DELETE /api/simulados/notices/{id}/"""
    permission_classes = [IsAuthenticated]

    def _get(self, notice_id):
        try:
            return GlobalNotice.objects.get(id=notice_id)
        except GlobalNotice.DoesNotExist:
            return None

    def get(self, request, notice_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        notice = self._get(notice_id)
        if not notice:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(GlobalNoticeAdminSerializer(notice).data)

    def patch(self, request, notice_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        notice = self._get(notice_id)
        if not notice:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        s = GlobalNoticeAdminSerializer(notice, data=request.data, partial=True)
        if s.is_valid():
            s.save(updated_by=request.user)
            return Response(s.data)
        return Response(s.errors, status=status.HTTP_400_BAD_REQUEST)

    def delete(self, request, notice_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        notice = self._get(notice_id)
        if not notice:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        notice.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class GlobalNoticeDismissView(APIView):
    """POST /api/simulados/notices/{id}/dismiss/ - dismiss single-type notice."""
    permission_classes = [IsAuthenticated]

    def post(self, request, notice_id):
        try:
            notice = GlobalNotice.objects.get(id=notice_id, is_active=True)
        except GlobalNotice.DoesNotExist:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        if notice.notice_type == 'single':
            GlobalNoticeDismiss.objects.get_or_create(notice=notice, user=request.user)
        return Response({'ok': True})


class GlobalNoticeDismissalsView(APIView):
    """GET /api/simulados/notices/{id}/dismissals/ - list users who dismissed (admin)."""
    permission_classes = [IsAuthenticated]

    def get(self, request, notice_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            notice = GlobalNotice.objects.get(id=notice_id)
        except GlobalNotice.DoesNotExist:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        dismissals = notice.dismissals.select_related('user').order_by('-dismissed_at')
        return Response([{
            'id':           str(d.id),
            'user_id':      str(d.user_id),
            'user_name':    d.user.get_full_name() or d.user.email,
            'user_email':   d.user.email,
            'dismissed_at': d.dismissed_at.isoformat(),
        } for d in dismissals])


class GlobalNoticeUsersView(APIView):
    """GET /api/simulados/notices/{id}/users/ - all active users + dismiss status (admin)."""
    permission_classes = [IsAuthenticated]

    def get(self, request, notice_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            notice = GlobalNotice.objects.get(id=notice_id)
        except GlobalNotice.DoesNotExist:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        from django.contrib.auth import get_user_model
        User = get_user_model()
        users = User.objects.filter(is_active=True).order_by('email')
        dismissals = {
            str(d.user_id): d
            for d in notice.dismissals.select_related('user').all()
        }
        result = []
        for u in users:
            d = dismissals.get(str(u.id))
            result.append({
                'user_id':      str(u.id),
                'user_name':    u.get_full_name() or u.email,
                'user_email':   u.email,
                'status':       'dismissed' if d else 'received',
                'dismissed_at': d.dismissed_at.isoformat() if d else None,
                'dismissal_id': str(d.id) if d else None,
            })
        return Response(result)


class GlobalNoticeDismissalDetailView(APIView):
    """DELETE /api/simulados/notices/{notice_id}/dismissals/{dismissal_id}/ - remove a dismissal (admin)."""
    permission_classes = [IsAuthenticated]

    def delete(self, request, notice_id, dismissal_id):
        if not _is_admin(request.user):
            return Response({'detail': 'Apenas administradores.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            d = GlobalNoticeDismiss.objects.get(id=dismissal_id, notice_id=notice_id)
        except GlobalNoticeDismiss.DoesNotExist:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        d.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
