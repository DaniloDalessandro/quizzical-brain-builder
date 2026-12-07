import json
import logging
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.utils import timezone

logger = logging.getLogger(__name__)


class LiveQuizConsumer(AsyncWebsocketConsumer):
    """
    WebSocket consumer para a sala de quiz ao vivo.
    Grupo: quiz_<uuid>
    """

    async def connect(self):
        user = self.scope.get("user")
        if not user or not user.is_authenticated:
            await self.close(code=4001)
            return

        self.quiz_id = self.scope["url_route"]["kwargs"]["quiz_id"]
        self.group_name = f"quiz_{self.quiz_id}"

        # Verifica se o usuário tem acesso e não foi removido
        access_status = await self._check_access(user, self.quiz_id)
        if access_status == "removed" or not access_status:
            # Aceita e fecha logo em seguida: recusar antes do accept faz o navegador
            # receber 1006 (genérico) e o front não sabe que foi removido.
            await self.accept()
            await self.close(code=4003)
            return

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

        # Marca participante como conectado (se for participante)
        await self._set_connected(user, self.quiz_id, True)

        # Envia estado atual do quiz
        state = await self._get_quiz_state(user, self.quiz_id)
        await self.send(text_data=json.dumps({"event": "connected", **state}))

        # Anuncia conexão para a sala
        await self.channel_layer.group_send(
            self.group_name,
            {"type": "quiz_event", "data": {
                "event": "participant_connected",
                "user_id": str(user.id),
                "ranking": await self._get_ranking(self.quiz_id),
            }},
        )

    async def disconnect(self, close_code):
        user = self.scope.get("user")
        if user and user.is_authenticated and hasattr(self, "quiz_id"):
            await self._set_connected(user, self.quiz_id, False)
            if hasattr(self, "group_name"):
                await self.channel_layer.group_send(
                    self.group_name,
                    {"type": "quiz_event", "data": {
                        "event": "participant_disconnected",
                        "user_id": str(user.id),
                        "ranking": await self._get_ranking(self.quiz_id),
                    }},
                )

        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data):
        """Mensagens do cliente (ping keepalive, etc.)."""
        try:
            data = json.loads(text_data)
            event = data.get("event")
            if event == "ping":
                await self.send(text_data=json.dumps({"event": "pong"}))
        except Exception as e:
            logger.warning(f"LiveQuizConsumer receive error: {e}")

    async def quiz_event(self, event):
        """Recebe eventos do grupo e repassa ao cliente WebSocket."""
        data = event["data"]
        await self.send(text_data=json.dumps(data))

        # Se este cliente foi removido, fechar conexão
        if data.get("event") == "participant_removed":
            user = self.scope.get("user")
            if user and str(user.id) == str(data.get("user_id")):
                await self.close(code=4003)

    # ── DB helpers ────────────────────────────────────────────────────────────

    @database_sync_to_async
    def _check_access(self, user, quiz_id):
        """
        Retorna:
        - True: tem acesso
        - "removed": foi removido
        - False: sem acesso
        """
        from .models import LiveQuiz, LiveQuizInvite, LiveQuizParticipant
        try:
            quiz = LiveQuiz.objects.get(pk=quiz_id)
        except LiveQuiz.DoesNotExist:
            return False

        if quiz.creator == user:
            return True

        participant = LiveQuizParticipant.objects.filter(quiz=quiz, user=user).first()
        if participant:
            if participant.is_removed:
                return "removed"
            return True

        if LiveQuizInvite.objects.filter(quiz=quiz, user=user).exists():
            return True

        return False

    @database_sync_to_async
    def _set_connected(self, user, quiz_id, connected: bool):
        from .models import LiveQuizParticipant
        LiveQuizParticipant.objects.filter(quiz_id=quiz_id, user=user).update(
            is_connected=connected,
            last_seen_at=timezone.now(),
        )

    @database_sync_to_async
    def _get_quiz_state(self, user, quiz_id):
        from .models import LiveQuiz
        from .serializers import LiveQuizDetailSerializer
        try:
            quiz = LiveQuiz.objects.get(pk=quiz_id)
        except LiveQuiz.DoesNotExist:
            return {}

        # Fake request-like object para serializer
        class FakeRequest:
            def __init__(self, u):
                self.user = u
                self.META = {}

        data = LiveQuizDetailSerializer(quiz, context={"request": FakeRequest(user)}).data
        data["is_creator"] = quiz.creator == user
        return data

    @database_sync_to_async
    def _get_ranking(self, quiz_id):
        from .models import LiveQuizParticipant

        participants = (
            LiveQuizParticipant.objects
            .filter(quiz_id=quiz_id, is_removed=False)
            .order_by("-score", "correct_time_sum", "joined_at")
            .select_related("user", "user__profile")
        )
        result = []
        for i, p in enumerate(participants):
            result.append({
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
            })
        return result
