"""Fila do WhatsApp: limites da Config, tentativas e agendamento do beat."""
from datetime import timedelta
from unittest import mock

import pytest
from django.conf import settings
from django.utils import timezone

from whatsapp.models import EvolutionConfig, WhatsAppMessage
from whatsapp.tasks import (
    max_attempts_from_config, process_whatsapp_queue, rate_limit_reached, send_bulk_task,
)
from .factories import UserFactory


def _cfg(**kw):
    base = dict(base_url="http://evo.test", api_key="k", instance_name="i", is_active=True,
                max_per_minute=2, max_per_hour=5, max_per_day=8, max_retries=3)
    base.update(kw)
    return EvolutionConfig.objects.create(**base)


def _enviadas(n, ha):
    for i in range(n):
        WhatsAppMessage.objects.create(
            recipient_phone=f"55119000{i:05d}", content="x",
            status=WhatsAppMessage.STATUS_SENT, sent_at=timezone.now() - ha,
        )


def test_beat_usa_o_nome_registrado_da_task():
    task = settings.CELERY_BEAT_SCHEDULE["process-whatsapp-queue"]["task"]
    assert task == process_whatsapp_queue.name == "whatsapp.process_queue"


@pytest.mark.django_db
class TestLimites:
    def test_sem_envios_nao_limita(self):
        assert rate_limit_reached(_cfg()) is None

    def test_limite_por_minuto(self):
        _enviadas(2, timedelta(seconds=10))
        assert rate_limit_reached(_cfg()) == "minuto"

    def test_limite_por_hora(self):
        _enviadas(5, timedelta(minutes=10))
        assert rate_limit_reached(_cfg()) == "hora"

    def test_limite_por_dia(self):
        _enviadas(8, timedelta(hours=5))
        assert rate_limit_reached(_cfg()) == "dia"

    def test_envios_antigos_nao_contam(self):
        _enviadas(20, timedelta(days=2))
        assert rate_limit_reached(_cfg()) is None

    def test_zero_e_sem_limite(self):
        _enviadas(3, timedelta(seconds=5))
        assert rate_limit_reached(_cfg(max_per_minute=0)) is None

    def test_fila_nao_envia_quando_estourou(self):
        _cfg()
        _enviadas(2, timedelta(seconds=10))
        WhatsAppMessage.objects.create(recipient_phone="5511999990000", content="oi",
                                       status=WhatsAppMessage.STATUS_QUEUED)
        with mock.patch("whatsapp.services.EvolutionAPIClient.send_text") as send:
            res = process_whatsapp_queue.apply().get()
        assert res == {"processed": 0, "reason": "rate_limit_minuto"}
        send.assert_not_called()


@pytest.mark.django_db
class TestTentativas:
    def test_padrao_sem_config(self):
        assert max_attempts_from_config() == 3

    def test_usa_max_retries_da_config(self):
        _cfg(max_retries=5)
        assert max_attempts_from_config() == 5

    def test_envio_em_lote_usa_a_config(self):
        _cfg(max_retries=4, is_active=False)  # inativa: nao dispara a fila de verdade
        cfg_ativa = _cfg(max_retries=4)
        u = UserFactory()
        u.profile.whatsapp = "98988887777"
        u.profile.save()
        with mock.patch("whatsapp.tasks.process_whatsapp_queue.delay"):
            send_bulk_task(user_ids=[str(u.pk)], content="Oi")
        assert WhatsAppMessage.objects.get(recipient=u).max_attempts == cfg_ativa.max_retries
