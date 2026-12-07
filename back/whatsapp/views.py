from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from django.contrib.auth import get_user_model
from django.db.models import Q

from accounts.permissions import IsAdmin
from .models import EvolutionConfig, WhatsAppTemplate, WhatsAppMessage
from .serializers import (
    EvolutionConfigSerializer,
    WhatsAppTemplateSerializer,
    WhatsAppMessageSerializer,
    SendManualMessageSerializer,
)
from .services import get_client, get_active_config, normalize_phone

User = get_user_model()


class EvolutionConfigViewSet(viewsets.ModelViewSet):
    """CRUD da configuracao da Evolution API (apenas admins)."""

    queryset = EvolutionConfig.objects.all()
    serializer_class = EvolutionConfigSerializer
    permission_classes = [IsAdmin]

    @action(detail=False, methods=["get"], url_path="health")
    def health(self, request):
        """Testa a conexao com a Evolution API."""
        client = get_client()
        if not client:
            return Response(
                {"ok": False, "error": "Nenhuma configuracao ativa encontrada."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        result = client.health_check()
        http_status = status.HTTP_200_OK if result["ok"] else status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(result, status=http_status)


class WhatsAppTemplateViewSet(viewsets.ModelViewSet):
    """CRUD de templates de mensagem."""

    serializer_class = WhatsAppTemplateSerializer
    permission_classes = [IsAdmin]

    def get_queryset(self):
        qs = WhatsAppTemplate.objects.select_related("created_by")
        category = self.request.query_params.get("category")
        search = self.request.query_params.get("search")
        favorite = self.request.query_params.get("favorite")
        if category:
            qs = qs.filter(category=category)
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(content__icontains=search))
        if favorite == "true":
            qs = qs.filter(is_favorite=True)
        return qs

    @action(detail=True, methods=["post"], url_path="duplicate")
    def duplicate(self, request, pk=None):
        """Duplica um template."""
        original = self.get_object()
        clone = WhatsAppTemplate.objects.create(
            name=f"Copia de {original.name}",
            category=original.category,
            content=original.content,
            is_favorite=False,
            is_active=True,
            created_by=request.user,
        )
        return Response(WhatsAppTemplateSerializer(clone, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["patch"], url_path="toggle-favorite")
    def toggle_favorite(self, request, pk=None):
        """Alterna favorito do template."""
        obj = self.get_object()
        obj.is_favorite = not obj.is_favorite
        obj.save(update_fields=["is_favorite", "updated_at"])
        return Response({"is_favorite": obj.is_favorite})

class WhatsAppMessageViewSet(viewsets.ReadOnlyModelViewSet):
    """Historico de mensagens (somente leitura)."""

    serializer_class = WhatsAppMessageSerializer
    permission_classes = [IsAdmin]

    def get_queryset(self):
        qs = WhatsAppMessage.objects.select_related(
            "recipient", "template", "operator"
        )
        status_filter = self.request.query_params.get("status")
        msg_type = self.request.query_params.get("type")
        search = self.request.query_params.get("search")
        date_from = self.request.query_params.get("date_from")
        date_to = self.request.query_params.get("date_to")

        if status_filter:
            qs = qs.filter(status=status_filter)
        if msg_type:
            qs = qs.filter(message_type=msg_type)
        if search:
            qs = qs.filter(
                Q(recipient_phone__icontains=search)
                | Q(recipient_name__icontains=search)
                | Q(content__icontains=search)
            )
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)
        return qs

    @action(detail=True, methods=["post"], url_path="retry")
    def retry(self, request, pk=None):
        """Re-enfileira uma mensagem com erro."""
        msg = self.get_object()
        if msg.status not in [WhatsAppMessage.STATUS_FAILED, WhatsAppMessage.STATUS_CANCELLED]:
            return Response({"error": "Apenas mensagens com erro ou canceladas podem ser reenviadas."}, status=400)
        msg.status = WhatsAppMessage.STATUS_QUEUED
        msg.attempt = 0
        msg.error_message = ""
        msg.scheduled_at = None
        msg.save(update_fields=["status", "attempt", "error_message", "scheduled_at", "updated_at"])
        from .tasks import process_whatsapp_queue
        process_whatsapp_queue.delay()
        return Response({"ok": True, "message": "Mensagem re-enfileirada."})

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        """Cancela mensagem pendente ou na fila."""
        msg = self.get_object()
        if msg.status not in [WhatsAppMessage.STATUS_PENDING, WhatsAppMessage.STATUS_QUEUED]:
            return Response({"error": "Apenas mensagens pendentes ou na fila podem ser canceladas."}, status=400)
        msg.status = WhatsAppMessage.STATUS_CANCELLED
        msg.save(update_fields=["status", "updated_at"])
        return Response({"ok": True})


class SendManualMessageView(APIView):
    """Envia mensagem manual para um ou mais usuarios."""

    permission_classes = [IsAdmin]

    def post(self, request):
        serializer = SendManualMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        send_to_all = serializer.validated_data.get("send_to_all", False)
        content = serializer.validated_data["content"]
        template_id = str(serializer.validated_data.get("template_id") or "")

        if send_to_all:
            user_ids = list(
                User.objects.filter(
                    profile__whatsapp__isnull=False,
                ).exclude(profile__whatsapp="").values_list("pk", flat=True)
            )
            user_ids = [str(uid) for uid in user_ids]
        else:
            user_ids = [str(uid) for uid in serializer.validated_data["user_ids"]]

        if not user_ids:
            return Response(
                {"ok": False, "error": "Nenhum usuario com WhatsApp cadastrado encontrado."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from .tasks import send_bulk_task
        send_bulk_task.delay(
            user_ids=user_ids,
            content=content,
            template_id=template_id or None,
            operator_id=str(request.user.pk),
            images=serializer.validated_data.get("images") or {},
        )
        return Response(
            {"ok": True, "queued": len(user_ids), "message": f"{len(user_ids)} mensagem(ns) enfileiradas."},
            status=status.HTTP_202_ACCEPTED,
        )



class UsersWithWhatsAppView(APIView):
    """Lista usuarios que possuem numero de WhatsApp cadastrado.

    Cada usuario vem com a categoria usada nos filtros do seletor de destinatarios:
    ``admin`` (papel admin ou superusuario), ``premium`` (assinatura ativa) ou ``comum``.
    Sem ``search`` devolve todos (ate MAX_USERS), para o modal filtrar no navegador.
    ``category`` filtra no servidor.
    """

    permission_classes = [IsAdmin]
    MAX_USERS = 5000
    CATEGORIES = ("admin", "premium", "comum")

    def get(self, request):
        from django.db.models import Exists, OuterRef
        from django.utils import timezone
        from accounts.models import Subscription, UserRole

        search = request.query_params.get("search", "").strip()
        category = request.query_params.get("category", "").strip()

        qs = (
            User.objects.select_related("profile")
            .filter(is_active=True, profile__whatsapp__isnull=False)
            .exclude(profile__whatsapp="")
            .annotate(
                _premium=Exists(Subscription.objects.filter(
                    user=OuterRef("pk"),
                    status=Subscription.STATUS_ACTIVE,
                    ends_at__gt=timezone.now(),
                )),
                _admin_role=Exists(UserRole.objects.filter(
                    user=OuterRef("pk"), role=UserRole.ROLE_ADMIN,
                )),
            )
            .order_by("profile__first_name", "profile__last_name", "email")
        )

        if search:
            qs = qs.filter(
                Q(profile__first_name__icontains=search)
                | Q(profile__last_name__icontains=search)
                | Q(email__icontains=search)
                | Q(profile__whatsapp__icontains=search)
            )

        is_admin = Q(is_superuser=True) | Q(_admin_role=True)
        if category == "admin":
            qs = qs.filter(is_admin)
        elif category == "premium":
            qs = qs.exclude(is_admin).filter(_premium=True)
        elif category == "comum":
            qs = qs.exclude(is_admin).filter(_premium=False)

        data = []
        for u in qs[: self.MAX_USERS]:
            p = getattr(u, "profile", None)
            admin = bool(u.is_superuser or u._admin_role)
            data.append({
                "id": str(u.pk),
                "email": u.email,
                "name": (p.full_name if p else "") or u.email,
                "whatsapp": getattr(p, "whatsapp", "") if p else "",
                "avatar_url": getattr(p, "avatar_url", "") if p else "",
                "premium": bool(u._premium),
                "is_admin": admin,
                "category": "admin" if admin else ("premium" if u._premium else "comum"),
            })
        return Response(data)


class WhatsAppMediaUploadView(APIView):
    """POST multipart ``file``: guarda uma imagem para usar como [imagem N] na mensagem."""

    permission_classes = [IsAdmin]

    def post(self, request):
        from .models import WhatsAppMedia

        upload = request.FILES.get("file")
        if not upload:
            return Response({"error": "Envie a imagem no campo 'file'."}, status=400)
        content_type = (upload.content_type or "").lower()
        if content_type not in WhatsAppMedia.ALLOWED_TYPES:
            return Response({"error": "Formato nao suportado. Use JPG, PNG, WEBP ou GIF."}, status=400)
        if upload.size > WhatsAppMedia.MAX_SIZE:
            return Response({"error": "Imagem maior que 5 MB."}, status=400)

        media = WhatsAppMedia.objects.create(
            file_name=(upload.name or "imagem")[:255],
            content_type=content_type,
            size=upload.size,
            data=upload.read(),
            created_by=request.user,
            updated_by=request.user,
        )
        return Response(
            {"id": str(media.pk), "file_name": media.file_name, "size": media.size,
             "content_type": media.content_type},
            status=status.HTTP_201_CREATED,
        )
