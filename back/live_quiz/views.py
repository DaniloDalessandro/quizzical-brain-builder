import json
import logging
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from django.db import transaction
from django.db.models import Count, F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.models import Option
from quizzes.views import _is_admin
from .models import LiveQuiz, LiveQuizInvite, LiveQuizParticipant, LiveQuizAnswer, LiveQuizQuestion
from .serializers import (
    LiveQuizCreateSerializer,
    LiveQuizDetailSerializer,
    LiveQuizListSerializer,
    LiveQuizRankingSerializer,
    LiveQuizUpdateSerializer,
    AnswerSubmitSerializer,
    ParticipantSerializer,
)

logger = logging.getLogger(__name__)

SPEED_BONUS = 0.5  # Bônus de velocidade fixo


def _broadcast(quiz_id, data):
    """Envia mensagem para todos na sala do quiz via WebSocket."""
    channel_layer = get_channel_layer()
    if channel_layer:
        async_to_sync(channel_layer.group_send)(
            f"quiz_{quiz_id}",
            {"type": "quiz_event", "data": data},
        )


def _ranking_payload(quiz):
    """Retorna payload de ranking com apenas participantes ativos (não removidos)."""
    participants = (
        quiz.participants
        .filter(is_removed=False)
        .order_by("-score", "correct_time_sum", "joined_at")
        .select_related("user", "user__profile")
    )
    return [
        {
            "id": str(p.id),
            "user_id": str(p.user_id),
            "name": p.get_display_name(),
            "score": p.score,
            "correct_count": p.correct_count,
            "speed_bonus_count": p.speed_bonus_count,
            "correct_time_sum": p.correct_time_sum,
            "is_connected": p.is_connected,
            "is_removed": p.is_removed,
            "position": i + 1,
        }
        for i, p in enumerate(participants)
    ]


class LiveQuizListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """Lista quizzes: criados pelo user + convidado."""
        created = LiveQuiz.objects.filter(creator=request.user)
        invited_ids = LiveQuizInvite.objects.filter(user=request.user).values_list("quiz_id", flat=True)
        qs = (created | LiveQuiz.objects.filter(id__in=invited_ids)).distinct().order_by("-created_at")
        serializer = LiveQuizListSerializer(qs, many=True, context={"request": request})
        return Response(serializer.data)

    def post(self, request):
        """Cria um novo quiz ao vivo."""
        serializer = LiveQuizCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        quiz = serializer.save()
        return Response(LiveQuizDetailSerializer(quiz, context={"request": request}).data, status=status.HTTP_201_CREATED)


class LiveQuizDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_quiz(self, pk, user):
        quiz = get_object_or_404(LiveQuiz, pk=pk)
        is_creator = quiz.creator == user
        is_invited = quiz.invites.filter(user=user).exists()
        is_participant = quiz.participants.filter(user=user).exists()
        if not (is_creator or is_invited or is_participant):
            return None, False
        return quiz, is_creator

    def get(self, request, pk):
        quiz, is_creator = self._get_quiz(pk, request.user)
        if quiz is None:
            return Response({"detail": "Não autorizado."}, status=status.HTTP_403_FORBIDDEN)
        serializer = LiveQuizDetailSerializer(quiz, context={"request": request})
        data = serializer.data
        data["is_creator"] = is_creator
        return Response(data)

    def patch(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)
        if quiz.status != LiveQuiz.STATUS_DRAFT:
            return Response({"detail": "Só é possível editar quizzes em Rascunho."}, status=status.HTTP_400_BAD_REQUEST)
        serializer = LiveQuizUpdateSerializer(quiz, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        quiz = serializer.save()
        return Response(LiveQuizDetailSerializer(quiz, context={"request": request}).data)

    def delete(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk)
        if quiz.creator != request.user and not _is_admin(request.user):
            return Response({"detail": "Sem permissão para excluir este quiz."}, status=status.HTTP_403_FORBIDDEN)
        if quiz.status == LiveQuiz.STATUS_ACTIVE:
            return Response({"detail": "Não é possível excluir um quiz em andamento."}, status=status.HTTP_400_BAD_REQUEST)
        quiz.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class JoinByCodeView(APIView):
    """Qualquer usuário autenticado entra num quiz pelo código PIN de 6 dígitos."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        raw = request.data.get("code") or request.data.get("join_code") or ""
        code = "".join(ch for ch in str(raw) if ch.isdigit())
        if not code:
            return Response({"detail": "Informe o código do quiz."}, status=status.HTTP_400_BAD_REQUEST)

        quiz = LiveQuiz.objects.filter(join_code=code).first()
        if not quiz:
            return Response({"detail": "Código inválido. Verifique e tente novamente."}, status=status.HTTP_404_NOT_FOUND)

        if quiz.status not in (LiveQuiz.STATUS_WAITING, LiveQuiz.STATUS_DRAFT, LiveQuiz.STATUS_ACTIVE):
            return Response({"detail": "Este quiz não está disponível para entrada."}, status=status.HTTP_400_BAD_REQUEST)

        return _do_join(quiz, request)


def _do_join(quiz, request):
    """Lógica compartilhada de entrada na sala."""
    is_creator = quiz.creator == request.user
    # Criador sem participação entra como administrador, não como jogador
    creator_without_play = is_creator and not quiz.creator_participates

    # Verificar se o participante foi removido (só aplica a jogadores reais)
    existing = quiz.participants.filter(user=request.user).first()
    if existing and existing.is_removed:
        return Response({"detail": "Você foi removido desta sala e não pode reingressar."}, status=status.HTTP_403_FORBIDDEN)

    # Verificar limite de participantes (só conta jogadores reais)
    if not creator_without_play and quiz.max_participants > 0 and not existing:
        current_count = quiz.participants.filter(is_removed=False).count()
        if current_count >= quiz.max_participants:
            return Response({"detail": "Sala lotada. Limite de participantes atingido."}, status=status.HTTP_400_BAD_REQUEST)

    # Criar/atualizar participante apenas se for jogador real
    if not creator_without_play:
        participant, created = LiveQuizParticipant.objects.get_or_create(
            quiz=quiz, user=request.user,
            defaults={"is_connected": True},
        )
        if not created:
            participant.is_connected = True
            participant.last_seen_at = timezone.now()
            participant.save(update_fields=["is_connected", "last_seen_at"])

    # Garante que o usuário está na lista de convidados
    LiveQuizInvite.objects.get_or_create(quiz=quiz, user=request.user)
    LiveQuizInvite.objects.filter(quiz=quiz, user=request.user).update(joined_at=timezone.now())

    if quiz.status == LiveQuiz.STATUS_DRAFT:
        quiz.status = LiveQuiz.STATUS_WAITING
        quiz.save(update_fields=["status"])

    # Notificar sala apenas quando um jogador entra (não quando o admin-apenas entra)
    if not creator_without_play:
        _broadcast(quiz.id, {
            "event": "participant_joined",
            "ranking": _ranking_payload(quiz),
            "status": quiz.status,
        })

    data = LiveQuizDetailSerializer(quiz, context={"request": request}).data
    data["is_creator"] = is_creator
    return Response(data)


class LiveQuizJoinView(APIView):
    """Participante entra na sala de espera (por UUID) — requer convite ou ser o criador."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk)

        # Verificar se o usuário tem autorização (criador, convidado ou já participante)
        is_creator = quiz.creator == request.user
        is_invited = quiz.invites.filter(user=request.user).exists()
        is_participant = quiz.participants.filter(user=request.user).exists()

        if not (is_creator or is_invited or is_participant):
            return Response({"detail": "Você não tem acesso a este quiz."}, status=status.HTTP_403_FORBIDDEN)

        if quiz.status not in (LiveQuiz.STATUS_WAITING, LiveQuiz.STATUS_DRAFT, LiveQuiz.STATUS_ACTIVE):
            return Response({"detail": "Este quiz não está disponível para entrada."}, status=status.HTTP_400_BAD_REQUEST)

        return _do_join(quiz, request)


class LiveQuizStartView(APIView):
    """Criador inicia o quiz."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)

        if quiz.status not in (LiveQuiz.STATUS_DRAFT, LiveQuiz.STATUS_WAITING):
            return Response({"detail": "Quiz não pode ser iniciado neste estado."}, status=status.HTTP_400_BAD_REQUEST)

        if not quiz.participants.filter(is_removed=False).exists():
            return Response({"detail": "É necessário ao menos um participante para iniciar."}, status=status.HTTP_400_BAD_REQUEST)

        if not quiz.live_questions.exists():
            return Response({"detail": "O quiz não possui questões válidas."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        quiz.status = LiveQuiz.STATUS_ACTIVE
        quiz.current_question_index = 0
        quiz.question_started_at = now
        quiz.question_ends_at = now + timezone.timedelta(seconds=quiz.time_per_question)
        quiz.transition_ends_at = None
        quiz.started_at = now
        quiz.save(update_fields=["status", "current_question_index", "question_started_at", "question_ends_at", "transition_ends_at", "started_at"])

        lq = quiz.live_questions.filter(order=0).select_related("question").first()
        from .serializers import LiveQuizQuestionSerializer
        question_data = LiveQuizQuestionSerializer(lq, context={"request": request}).data if lq else None

        _broadcast(quiz.id, {
            "event": "quiz_started",
            "current_question_index": 0,
            "question": question_data,
            "seconds_remaining": quiz.time_per_question,
            "question_ends_at": quiz.question_ends_at.isoformat() if quiz.question_ends_at else None,
            "ranking": _ranking_payload(quiz),
        })

        logger.info(f"Quiz {quiz.id} iniciado por {request.user}")
        return Response({"detail": "Quiz iniciado.", "status": quiz.status})


class LiveQuizAnswerView(APIView):
    """Participante envia resposta para a pergunta atual."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk)

        if quiz.status != LiveQuiz.STATUS_ACTIVE:
            return Response({"detail": "Quiz não está em andamento."}, status=status.HTTP_400_BAD_REQUEST)

        if quiz.is_question_expired():
            return Response({"detail": "Tempo esgotado para esta pergunta."}, status=status.HTTP_400_BAD_REQUEST)

        # Bloqueia se a questão já foi encerrada (transição em andamento)
        if (quiz.transition_ends_at and quiz.question_started_at and
                quiz.transition_ends_at > quiz.question_started_at):
            return Response({"detail": "Esta rodada já foi encerrada."}, status=status.HTTP_400_BAD_REQUEST)

        # Criador sem participação não pode responder
        if quiz.creator == request.user and not quiz.creator_participates:
            return Response({"detail": "Você está administrando este quiz e não pode responder."}, status=status.HTTP_403_FORBIDDEN)

        participant = quiz.participants.filter(user=request.user).first()
        if not participant:
            return Response({"detail": "Você não é participante deste quiz."}, status=status.HTTP_403_FORBIDDEN)

        if participant.is_removed:
            return Response({"detail": "Você foi removido desta sala."}, status=status.HTTP_403_FORBIDDEN)

        lq = quiz.live_questions.filter(order=quiz.current_question_index).select_related("question").first()
        if not lq:
            return Response({"detail": "Questão não encontrada."}, status=status.HTTP_400_BAD_REQUEST)

        if LiveQuizAnswer.objects.filter(participant=participant, live_question=lq).exists():
            return Response({"detail": "Você já respondeu esta pergunta."}, status=status.HTTP_400_BAD_REQUEST)

        serializer = AnswerSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        option_id = serializer.validated_data["option_id"]

        try:
            option = lq.question.options.get(id=option_id)
        except Option.DoesNotExist:
            return Response({"detail": "Alternativa inválida."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        question_opened_at = quiz.question_started_at or now
        time_taken_seconds = (now - question_opened_at).total_seconds()
        time_taken_seconds = max(0.0, min(time_taken_seconds, quiz.time_per_question))
        time_taken_ms = int(time_taken_seconds * 1000)

        is_correct = option.is_correct
        points = 1.0 if is_correct else 0.0

        with transaction.atomic():
            # Cria a resposta
            answer = LiveQuizAnswer.objects.create(
                participant=participant,
                live_question=lq,
                option=option,
                is_correct=is_correct,
                points_awarded=points,
                speed_bonus=0.0,
                is_fastest_correct=False,
                question_opened_at=question_opened_at,
                time_taken=time_taken_seconds,
                time_taken_ms=time_taken_ms,
            )

            if is_correct:
                participant.score = F("score") + points
                participant.correct_count = F("correct_count") + 1
                participant.correct_time_sum = F("correct_time_sum") + time_taken_seconds
                participant.save(update_fields=["score", "correct_count", "correct_time_sum"])
                participant.refresh_from_db()
            else:
                participant.wrong_count = F("wrong_count") + 1
                participant.save(update_fields=["wrong_count"])

        # Conta respostas (apenas de participantes ativos)
        active_participant_ids = list(quiz.participants.filter(is_removed=False).values_list("id", flat=True))
        answered_count = lq.answers.filter(participant_id__in=active_participant_ids).count()
        total_active = len(active_participant_ids)

        # Broadcast: participante respondeu (sem revelar escolha)
        _broadcast(quiz.id, {
            "event": "answer_received",
            "answered_count": answered_count,
            "total_participants": total_active,
            "ranking": _ranking_payload(quiz),
        })

        # Modo "primeiro a responder": QUALQUER resposta (certa ou errada) encerra a questão
        if quiz.advance_mode == LiveQuiz.ADVANCE_FIRST:
            _close_question(quiz, lq, request)
        # Modo "aguardar o tempo": encerra apenas via timer/criador — sem auto-close por contagem

        return Response({
            "is_correct": is_correct,
            "points": points,
        })


def _answer_counts(quiz, lq):
    """Quantidade de respostas por alternativa (apenas participantes ativos)."""
    rows = (
        lq.answers.filter(participant__quiz=quiz, participant__is_removed=False)
        .values("option_id")
        .annotate(total=Count("id"))
    )
    return {str(r["option_id"]): r["total"] for r in rows}


def _close_question(quiz, lq, request=None):
    """
    Encerra a rodada atual de forma atômica e idempotente.
    - Aplica bônus de velocidade somente no modo TIMED (primeiro acerto correto).
    - Modo FIRST_TO_ANSWER: sem bônus de velocidade.
    - select_for_update garante que respostas simultâneas não dupliquem o encerramento.
    """
    from .serializers import LiveQuizQuestionRevealSerializer

    with transaction.atomic():
        # Lock da linha do quiz para atomicidade
        quiz = LiveQuiz.objects.select_for_update().get(pk=quiz.pk)

        # Idempotência: se já foi encerrada (transition_ends_at > question_started_at), não repetir
        if quiz.status != LiveQuiz.STATUS_ACTIVE:
            return
        if (quiz.transition_ends_at and quiz.question_started_at and
                quiz.transition_ends_at > quiz.question_started_at):
            return

        # Aplicar bônus de velocidade APENAS no modo TIMED
        if quiz.advance_mode == LiveQuiz.ADVANCE_TIMED:
            active_ids = list(quiz.participants.filter(is_removed=False).values_list("id", flat=True))
            correct_answers = (
                LiveQuizAnswer.objects
                .filter(
                    live_question=lq,
                    is_correct=True,
                    participant_id__in=active_ids,
                    speed_bonus=0.0,
                )
                .select_related("participant")
                .order_by("time_taken_ms", "answered_at", "id")
            )
            first_correct = correct_answers.first()
            if first_correct:
                first_correct.speed_bonus = SPEED_BONUS
                first_correct.is_fastest_correct = True
                first_correct.points_awarded += SPEED_BONUS
                first_correct.save(update_fields=["speed_bonus", "is_fastest_correct", "points_awarded"])

                participant = first_correct.participant
                participant.score = F("score") + SPEED_BONUS
                participant.speed_bonus_count = F("speed_bonus_count") + 1
                participant.save(update_fields=["score", "speed_bonus_count"])
                participant.refresh_from_db()

                logger.info(f"Quiz {quiz.id} Q{lq.order}: bônus 0.5 concedido a {participant.user}")

        reveal_data = LiveQuizQuestionRevealSerializer(lq, context={"request": request}).data
        ranking = _ranking_payload(quiz)
        answer_counts = _answer_counts(quiz, lq)

        next_index = quiz.current_question_index + 1
        total_questions = quiz.live_questions.count()
        is_last = next_index >= total_questions

        transition_ends_at = timezone.now() + timezone.timedelta(seconds=LiveQuiz.TRANSITION_SECONDS)
        quiz.transition_ends_at = transition_ends_at
        quiz.save(update_fields=["transition_ends_at"])

    # Broadcast fora da transação (não bloqueia enquanto envia WS)
    _broadcast(quiz.id, {
        "event": "question_closed",
        "question": reveal_data,
        "ranking": ranking,
        "answer_counts": answer_counts,
        "is_last": is_last,
        "transition_seconds": LiveQuiz.TRANSITION_SECONDS,
        "next_question_index": next_index if not is_last else None,
        "pause_between_questions": quiz.pause_between_questions,
    })

    logger.info(f"Quiz {quiz.id} Q{lq.order}: encerrado. is_last={is_last}")

    if is_last:
        now = timezone.now()
        quiz.status = LiveQuiz.STATUS_FINISHED
        quiz.ended_at = now
        quiz.save(update_fields=["status", "ended_at"])

        active_participants = list(
            quiz.participants.filter(is_removed=False)
            .order_by("-score", "correct_time_sum", "joined_at")
        )
        for i, p in enumerate(active_participants):
            p.finished_at = now
            p.save(update_fields=["finished_at"])

        _broadcast(quiz.id, {"event": "quiz_finished", "ranking": ranking})
        logger.info(f"Quiz {quiz.id}: finalizado.")


class LiveQuizNextQuestionView(APIView):
    """
    Criador avança para a próxima pergunta (botão ou avanço automático da tela do
    criador ao fim da transição). `from_index` (opcional) torna a chamada
    idempotente: se o quiz já saiu desse índice, nada acontece.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)

        from_index = request.data.get("from_index")
        try:
            from_index = int(from_index) if from_index is not None else None
        except (TypeError, ValueError):
            return Response({"detail": "from_index inválido."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            quiz = LiveQuiz.objects.select_for_update().get(pk=quiz.pk)

            if quiz.status != LiveQuiz.STATUS_ACTIVE:
                if quiz.status == LiveQuiz.STATUS_FINISHED and from_index is not None:
                    return Response({"detail": "Quiz já finalizado."})
                return Response({"detail": "Quiz não está em andamento."}, status=status.HTTP_400_BAD_REQUEST)

            if from_index is not None and from_index != quiz.current_question_index:
                return Response({
                    "detail": "Já avançou.",
                    "current_question_index": quiz.current_question_index,
                })

            total_questions = quiz.live_questions.count()
            next_index = quiz.current_question_index + 1

            if next_index >= total_questions:
                now = timezone.now()
                quiz.status = LiveQuiz.STATUS_FINISHED
                quiz.ended_at = now
                quiz.save(update_fields=["status", "ended_at"])
                finished = True
            else:
                finished = False
                now = timezone.now()
                quiz.current_question_index = next_index
                quiz.question_started_at = now
                quiz.question_ends_at = now + timezone.timedelta(seconds=quiz.time_per_question)
                quiz.transition_ends_at = None  # reseta para não bloquear respostas da nova rodada
                quiz.save(update_fields=["current_question_index", "question_started_at", "question_ends_at", "transition_ends_at"])

        if finished:
            _broadcast(quiz.id, {"event": "quiz_finished", "ranking": _ranking_payload(quiz)})
            return Response({"detail": "Quiz finalizado."})

        lq = quiz.live_questions.filter(order=next_index).select_related("question").first()
        from .serializers import LiveQuizQuestionSerializer
        question_data = LiveQuizQuestionSerializer(lq, context={"request": request}).data if lq else None

        _broadcast(quiz.id, {
            "event": "next_question",
            "current_question_index": next_index,
            "question": question_data,
            "seconds_remaining": quiz.time_per_question,
            "question_ends_at": quiz.question_ends_at.isoformat() if quiz.question_ends_at else None,
        })

        logger.info(f"Quiz {quiz.id}: avançou para Q{next_index}")
        return Response({"detail": "Avançou.", "current_question_index": next_index})


class LiveQuizCancelView(APIView):
    """Criador cancela o quiz."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)
        if quiz.status == LiveQuiz.STATUS_FINISHED:
            return Response({"detail": "Quiz já finalizado."}, status=status.HTTP_400_BAD_REQUEST)
        if quiz.status == LiveQuiz.STATUS_CANCELLED:
            return Response({"detail": "Quiz já cancelado."}, status=status.HTTP_400_BAD_REQUEST)
        quiz.status = LiveQuiz.STATUS_CANCELLED
        quiz.ended_at = timezone.now()
        quiz.save(update_fields=["status", "ended_at"])
        _broadcast(quiz.id, {"event": "quiz_cancelled"})
        logger.info(f"Quiz {quiz.id}: cancelado por {request.user}")
        return Response({"detail": "Quiz cancelado."})


class LiveQuizRestartView(APIView):
    """Criador reinicia o quiz em andamento: zera respostas e pontos e volta para a sala."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)
        if quiz.status != LiveQuiz.STATUS_ACTIVE:
            return Response(
                {"detail": "Só é possível reiniciar um quiz em andamento."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            quiz = LiveQuiz.objects.select_for_update().get(pk=quiz.pk)
            LiveQuizAnswer.objects.filter(participant__quiz=quiz).delete()
            quiz.participants.update(
                score=0.0, correct_count=0, wrong_count=0,
                speed_bonus_count=0, correct_time_sum=0.0, finished_at=None,
            )
            quiz.status = LiveQuiz.STATUS_WAITING
            quiz.current_question_index = -1
            quiz.question_started_at = None
            quiz.question_ends_at = None
            quiz.transition_ends_at = None
            quiz.started_at = None
            quiz.ended_at = None
            quiz.save(update_fields=[
                "status", "current_question_index", "question_started_at",
                "question_ends_at", "transition_ends_at", "started_at", "ended_at",
            ])

        _broadcast(quiz.id, {
            "event": "quiz_restarted",
            "status": quiz.status,
            "ranking": _ranking_payload(quiz),
        })
        logger.info(f"Quiz {quiz.id}: reiniciado por {request.user}")
        return Response({"detail": "Quiz reiniciado.", "status": quiz.status})


class LiveQuizRankingView(APIView):
    """Ranking detalhado (disponível a qualquer momento)."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk)
        is_creator = quiz.creator == request.user
        is_participant = quiz.participants.filter(user=request.user).exists()
        if not (is_creator or is_participant):
            return Response({"detail": "Não autorizado."}, status=status.HTTP_403_FORBIDDEN)

        participants = (
            quiz.participants
            .filter(is_removed=False)
            .order_by("-score", "correct_time_sum", "joined_at")
            .select_related("user", "user__profile")
            .prefetch_related("answers")
        )
        serializer = LiveQuizRankingSerializer(participants, many=True, context={"request": request})
        return Response({
            "quiz_name": quiz.name,
            "status": quiz.status,
            "ranking": serializer.data,
        })


class LiveQuizCloseQuestionView(APIView):
    """
    Encerra a pergunta atual. Somente o criador. Idempotente.
    A tela do criador chama este endpoint ao zerar o cronômetro; é assim que a
    partida segue no modo "Aguardar o tempo" (e no "Primeiro a responder"
    quando ninguém responde).
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)
        if quiz.status != LiveQuiz.STATUS_ACTIVE:
            return Response({"detail": "Quiz não está em andamento."}, status=status.HTTP_400_BAD_REQUEST)

        lq = quiz.live_questions.filter(order=quiz.current_question_index).select_related("question").first()
        if not lq:
            return Response({"detail": "Questão não encontrada."}, status=status.HTTP_400_BAD_REQUEST)

        # Idempotência: se transition_ends_at já está definido para esta rodada,
        # significa que a rodada já foi encerrada (via auto-close ou chamada anterior)
        if quiz.transition_ends_at and quiz.question_started_at and quiz.transition_ends_at > quiz.question_started_at:
            return Response({"detail": "Rodada já encerrada."})

        _close_question(quiz, lq, request)
        return Response({"detail": "Rodada encerrada."})


class RemoveParticipantView(APIView):
    """Criador remove um participante da sala."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, participant_pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)

        if quiz.status == LiveQuiz.STATUS_FINISHED:
            return Response({"detail": "Quiz já finalizado."}, status=status.HTTP_400_BAD_REQUEST)

        participant = get_object_or_404(LiveQuizParticipant, pk=participant_pk, quiz=quiz)

        if participant.user == request.user:
            return Response({"detail": "Você não pode se remover."}, status=status.HTTP_400_BAD_REQUEST)

        if participant.is_removed:
            return Response({"detail": "Participante já foi removido."}, status=status.HTTP_400_BAD_REQUEST)

        reason = request.data.get("reason", "").strip()

        participant.is_removed = True
        participant.removed_by = request.user
        participant.removed_at = timezone.now()
        participant.removal_reason = reason
        participant.is_connected = False
        participant.save(update_fields=["is_removed", "removed_by", "removed_at", "removal_reason", "is_connected"])

        # Notifica a sala
        _broadcast(quiz.id, {
            "event": "participant_removed",
            "participant_id": str(participant.id),
            "user_id": str(participant.user_id),
            "reason": reason,
            "ranking": _ranking_payload(quiz),
        })

        logger.info(f"Quiz {quiz.id}: {participant.user} removido por {request.user}. Motivo: {reason or 'não informado'}")
        return Response({"detail": "Participante removido."})


class UserSearchView(APIView):
    """Busca de usuários para convidar num quiz ao vivo."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.contrib.auth import get_user_model
        User = get_user_model()
        q = request.query_params.get("search", "").strip()
        qs = User.objects.select_related("profile").order_by("email")
        if q:
            from django.db.models import Q
            qs = qs.filter(
                Q(email__icontains=q) |
                Q(profile__first_name__icontains=q) |
                Q(profile__last_name__icontains=q)
            )
        qs = qs.exclude(pk=request.user.pk)[:30]

        results = []
        for u in qs:
            profile = getattr(u, "profile", None)
            name = ""
            if profile:
                name = f"{profile.first_name or ''} {profile.last_name or ''}".strip()
            results.append({"id": str(u.pk), "email": u.email, "name": name or u.email})
        return Response(results)


class LiveQuizInviteUsersView(APIView):
    """Adiciona convidados após a criação."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        quiz = get_object_or_404(LiveQuiz, pk=pk, creator=request.user)
        if quiz.status not in (LiveQuiz.STATUS_DRAFT, LiveQuiz.STATUS_WAITING):
            return Response({"detail": "Não é possível convidar usuários neste estado."}, status=status.HTTP_400_BAD_REQUEST)

        from django.contrib.auth import get_user_model
        User = get_user_model()
        user_ids = request.data.get("user_ids", [])
        added = []
        for uid in user_ids:
            try:
                user = User.objects.get(pk=uid)
                _, created = LiveQuizInvite.objects.get_or_create(quiz=quiz, user=user)
                if created:
                    added.append(str(uid))
            except User.DoesNotExist:
                pass

        return Response({"added": added})
