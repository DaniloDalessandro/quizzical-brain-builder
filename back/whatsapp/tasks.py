"""
Celery tasks para processamento da fila de mensagens WhatsApp.
Usa a fila ja existente no projeto (Redis + Celery).
"""
import random
import logging
from datetime import timedelta

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=0, name="whatsapp.process_queue")
def process_whatsapp_queue(self):
    """
    Processa a fila de mensagens pendentes uma a uma, com intervalo aleatorio.
    Chamado pelo Celery beat a cada 30 segundos.
    """
    from .models import WhatsAppMessage, EvolutionConfig
    from .services import get_client, get_active_config

    config = get_active_config()
    if not config:
        logger.warning("Nenhuma EvolutionConfig ativa encontrada. Pulando.")
        return {"processed": 0, "reason": "no_config"}

    client = get_client()
    if not client:
        return {"processed": 0, "reason": "no_client"}

    now = timezone.now()

    # Limites da Config (por minuto, hora e dia). Se estourou, espera o proximo
    # ciclo do beat (30 s): nao reagenda aqui para nao criar cadeias paralelas.
    limit = rate_limit_reached(config, now)
    if limit:
        logger.info("Fila WhatsApp pausada pelo limite %s.", limit)
        return {"processed": 0, "reason": f"rate_limit_{limit}"}

    # Busca mensagens prontas para envio (pendente ou na fila, sem agendamento futuro)
    qs = (
        WhatsAppMessage.objects.filter(
            status__in=[WhatsAppMessage.STATUS_PENDING, WhatsAppMessage.STATUS_QUEUED],
        )
        .filter(
            models_scheduled_ok(now)
        )
        .order_by("created_at")
        .select_for_update(skip_locked=True)[:1]
    )

    from django.db import transaction
    with transaction.atomic():
        qs_list = list(qs)
        if not qs_list:
            return {"processed": 0, "reason": "queue_empty"}

        msg = qs_list[0]
        msg.status = WhatsAppMessage.STATUS_SENDING
        msg.attempt += 1
        msg.save(update_fields=["status", "attempt", "updated_at"])

    # Envio fora da transacao para nao segurar o lock
    result = deliver_message(client, msg)

    with transaction.atomic():
        msg.refresh_from_db()
        msg.api_response = result.get("data") or {"error": result.get("error")}

        if result["ok"]:
            msg.status = WhatsAppMessage.STATUS_SENT
            msg.evolution_message_id = result.get("message_id", "")
            msg.sent_at = timezone.now()
            msg.error_message = ""
        else:
            msg.error_message = result.get("error", "Erro desconhecido")
            if result.get("detail"):
                msg.error_message += f" | {result['detail']}"

            if msg.attempt < msg.max_attempts:
                # Re-agenda para tentar novamente
                delay = random.randint(
                    config.min_interval_seconds * 2,
                    config.max_interval_seconds * 3,
                )
                msg.status = WhatsAppMessage.STATUS_QUEUED
                msg.scheduled_at = timezone.now() + timedelta(seconds=delay)
                logger.warning(
                    "Mensagem %s falhou (tentativa %d/%d), re-agendada em %ds",
                    msg.id, msg.attempt, msg.max_attempts, delay,
                )
            else:
                msg.status = WhatsAppMessage.STATUS_FAILED
                logger.error("Mensagem %s falhou apos %d tentativas.", msg.id, msg.attempt)

        msg.parts_sent = result.get("parts_sent", msg.parts_sent)
        msg.save(update_fields=["status", "evolution_message_id", "sent_at", "error_message", "api_response", "scheduled_at", "parts_sent", "updated_at"])

    # Agenda proxima execucao com intervalo aleatorio para simular comportamento humano
    delay = random.randint(config.min_interval_seconds, config.max_interval_seconds)
    process_whatsapp_queue.apply_async(countdown=delay)

    return {"processed": 1, "ok": result["ok"], "delay_next": delay}


def rate_limit_reached(config, now=None):
    """
    Devolve qual limite da Config foi atingido ('minuto', 'hora' ou 'dia') ou None.
    Conta as mensagens enviadas (status sent) nas janelas moveis de 1 min, 1 h e 24 h.
    Limite 0 = sem limite.
    """
    from .models import WhatsAppMessage

    now = now or timezone.now()
    sent = WhatsAppMessage.objects.filter(status=WhatsAppMessage.STATUS_SENT)
    windows = (
        ("minuto", config.max_per_minute, timedelta(minutes=1)),
        ("hora", config.max_per_hour, timedelta(hours=1)),
        ("dia", config.max_per_day, timedelta(days=1)),
    )
    for name, cap, span in windows:
        if cap and sent.filter(sent_at__gte=now - span).count() >= cap:
            return name
    return None


def max_attempts_from_config() -> int:
    """Tentativas por mensagem: o 'Max retries' da Config ativa (padrao 3)."""
    from .services import get_active_config

    cfg = get_active_config()
    return max(1, cfg.max_retries) if cfg and cfg.max_retries else 3


PART_PAUSE_SECONDS = 1.5  # pausa entre as partes de uma mesma mensagem (mantem a ordem no app)


def deliver_message(client, msg) -> dict:
    """
    Envia a mensagem: texto simples ou, se tiver ``parts``, cada parte na ordem.

    Em caso de falha no meio, devolve ``parts_sent`` com quantas partes ja foram;
    a proxima tentativa continua dali, sem repetir para o usuario o que ja chegou.
    """
    import base64
    import time
    from .models import WhatsAppMedia

    if not msg.parts:
        return client.send_text(phone=msg.recipient_phone, text=msg.content)

    sent = msg.parts_sent or 0
    result = {"ok": True, "message_id": "", "data": None}
    for idx in range(sent, len(msg.parts)):
        part = msg.parts[idx]
        if idx > sent:
            time.sleep(PART_PAUSE_SECONDS)
        if part.get("type") == "image":
            media = WhatsAppMedia.objects.filter(pk=part.get("media_id")).first()
            if not media:
                # Imagem apagada: segue com a legenda como texto para nao perder o conteudo.
                if part.get("caption"):
                    result = client.send_text(phone=msg.recipient_phone, text=part["caption"])
                else:
                    result = {"ok": True, "message_id": "", "data": {"skipped": "media_not_found"}}
            else:
                result = client.send_media(
                    phone=msg.recipient_phone,
                    media_b64=base64.b64encode(bytes(media.data)).decode("ascii"),
                    mimetype=media.content_type,
                    file_name=media.file_name,
                    caption=part.get("caption", ""),
                )
        else:
            result = client.send_text(phone=msg.recipient_phone, text=part.get("text", ""))

        if not result.get("ok"):
            result["parts_sent"] = idx
            return result
        sent = idx + 1

    result["parts_sent"] = sent
    return result


def models_scheduled_ok(now):
    """Condicao Q para mensagens com agendamento passado ou sem agendamento."""
    from django.db.models import Q
    return Q(scheduled_at__isnull=True) | Q(scheduled_at__lte=now)


@shared_task(name="whatsapp.send_bulk")
def send_bulk_task(user_ids: list, content: str, template_id: str = None, operator_id: str = None,
                   images: dict = None):
    """
    Enfileira mensagens em lote para uma lista de user_ids.
    Cada mensagem vai para a fila e sera processada individualmente.
    ``images`` liga os marcadores [imagem N] do texto as midias enviadas ({"1": "<uuid>"}).
    """
    from django.contrib.auth import get_user_model
    from .models import WhatsAppTemplate, WhatsAppMessage
    from .services import build_context_for_user, build_message_parts, interpolate_variables

    User = get_user_model()

    template = None
    if template_id:
        try:
            template = WhatsAppTemplate.objects.get(pk=template_id)
        except WhatsAppTemplate.DoesNotExist:
            pass

    operator = None
    if operator_id:
        try:
            operator = User.objects.get(pk=operator_id)
        except User.DoesNotExist:
            pass

    queued = 0
    skipped = 0
    attempts = max_attempts_from_config()

    for user_id in user_ids:
        try:
            user = User.objects.select_related("profile").get(pk=user_id)
        except User.DoesNotExist:
            skipped += 1
            continue

        profile = getattr(user, "profile", None)
        phone = getattr(profile, "whatsapp", "") if profile else ""
        if not phone:
            skipped += 1
            continue

        context = build_context_for_user(user)
        final_content = interpolate_variables(content, context)
        recipient_name = profile.full_name if profile and hasattr(profile, "full_name") else ""

        WhatsAppMessage.objects.create(
            recipient=user,
            recipient_phone=phone,
            recipient_name=recipient_name,
            content=final_content,
            parts=build_message_parts(final_content, images or {}),
            template=template,
            message_type=WhatsAppMessage.TYPE_BULK,
            status=WhatsAppMessage.STATUS_QUEUED,
            max_attempts=attempts,
            operator=operator,
        )
        queued += 1

    # Dispara o processador
    if queued > 0:
        process_whatsapp_queue.delay()

    return {"queued": queued, "skipped": skipped}
