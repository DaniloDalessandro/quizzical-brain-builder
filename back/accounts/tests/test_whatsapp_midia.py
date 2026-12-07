"""WhatsApp: link e imagem em qualquer ponto do texto (marcador [imagem N])."""
from types import SimpleNamespace
from unittest import mock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from whatsapp.models import WhatsAppMedia, WhatsAppMessage
from whatsapp.services import build_message_parts
from whatsapp.tasks import deliver_message
from .factories import AdminUserFactory, UserFactory

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


class TestPartes:
    def test_sem_marcador_e_texto_simples(self):
        assert build_message_parts("Oi https://x.com tudo bem?", {}) == []

    def test_uma_imagem_vai_numa_mensagem_so_com_o_texto_todo(self):
        parts = build_message_parts("Olá!\n[imagem 1]\nVeja o novo simulado: https://x.com", {"1": "m1"})
        assert parts == [
            {"type": "image", "media_id": "m1", "caption": "Olá!\n\nVeja o novo simulado: https://x.com"},
        ]

    def test_imagem_no_fim_tambem_vai_junto(self):
        assert build_message_parts("Texto todo\n[imagem 1]", {"1": "m1"}) == [
            {"type": "image", "media_id": "m1", "caption": "Texto todo"},
        ]

    def test_varias_imagens_uma_mensagem_por_imagem(self):
        parts = build_message_parts("Início [imagem 2] A [imagem 1] B", {"1": "m1", "2": "m2"})
        assert [(p["type"], p.get("media_id"), p.get("caption")) for p in parts] == [
            ("image", "m2", "Início\n\nA"), ("image", "m1", "B"),
        ]

    def test_legenda_longa_vira_texto_separado(self):
        longo = "x" * 4100
        parts = build_message_parts(f"[imagem 1] {longo}", {"1": "m1"})
        assert parts == [
            {"type": "image", "media_id": "m1", "caption": ""},
            {"type": "text", "text": longo},
        ]

    def test_marcador_sem_imagem_e_ignorado(self):
        parts = build_message_parts("Oi [imagem 9] tchau", {})
        assert parts == [{"type": "text", "text": "Oi\n\ntchau"}]


@pytest.fixture
def admin_client():
    c = APIClient()
    c.force_authenticate(user=AdminUserFactory())
    return c


def _media():
    return WhatsAppMedia.objects.create(file_name="a.png", content_type="image/png", size=len(PNG), data=PNG)


@pytest.mark.django_db
class TestUpload:
    URL = "/api/whatsapp/media/"

    def test_envia_imagem(self, admin_client):
        f = SimpleUploadedFile("foto.png", PNG, content_type="image/png")
        res = admin_client.post(self.URL, {"file": f}, format="multipart")
        assert res.status_code == 201
        media = WhatsAppMedia.objects.get(pk=res.json()["id"])
        assert bytes(media.data) == PNG
        assert media.created_by is not None

    def test_recusa_formato(self, admin_client):
        f = SimpleUploadedFile("doc.pdf", b"%PDF", content_type="application/pdf")
        assert admin_client.post(self.URL, {"file": f}, format="multipart").status_code == 400

    def test_recusa_maior_que_5mb(self, admin_client):
        f = SimpleUploadedFile("g.png", b"0" * (5 * 1024 * 1024 + 1), content_type="image/png")
        assert admin_client.post(self.URL, {"file": f}, format="multipart").status_code == 400

    def test_somente_admin(self):
        c = APIClient()
        c.force_authenticate(user=UserFactory())
        f = SimpleUploadedFile("foto.png", PNG, content_type="image/png")
        assert c.post(self.URL, {"file": f}, format="multipart").status_code == 403


@pytest.mark.django_db
class TestEnvio:
    URL = "/api/whatsapp/send/"

    def _dest(self):
        u = UserFactory()
        u.profile.whatsapp = "98988887777"
        u.profile.save()
        return u

    def test_marcador_sem_imagem_da_erro(self, admin_client):
        u = self._dest()
        res = admin_client.post(self.URL, {"user_ids": [str(u.pk)], "content": "Oi [imagem 1]"}, format="json")
        assert res.status_code == 400
        assert "[imagem 1]" in str(res.json())

    def test_enfileira_com_partes(self, admin_client):
        u = self._dest()
        m = _media()
        res = admin_client.post(self.URL, {
            "user_ids": [str(u.pk)],
            "content": "Oi {{primeiro_nome}}\n[imagem 1]\nhttps://nexusimulator.com",
            "images": {"1": str(m.pk)},
        }, format="json")
        assert res.status_code == 202
        msg = WhatsAppMessage.objects.get(recipient=u)
        assert msg.parts == [{
            "type": "image", "media_id": str(m.pk),
            "caption": f"Oi {u.profile.first_name}\n\nhttps://nexusimulator.com",
        }]

    def test_texto_simples_continua_sem_partes(self, admin_client):
        u = self._dest()
        admin_client.post(self.URL, {"user_ids": [str(u.pk)], "content": "Oi https://x.com"}, format="json")
        assert WhatsAppMessage.objects.get(recipient=u).parts == []


class FakeClient:
    def __init__(self, fail_on=None):
        self.calls = []
        self.fail_on = fail_on

    def _res(self):
        n = len(self.calls)
        if self.fail_on == n:
            return {"ok": False, "error": "HTTP 500"}
        return {"ok": True, "message_id": f"id{n}", "data": {}}

    def send_text(self, phone, text):
        self.calls.append(("text", text))
        return self._res()

    def send_media(self, phone, media_b64, mimetype, file_name, caption=""):
        self.calls.append(("image", caption))
        return self._res()


@pytest.mark.django_db
class TestEntrega:
    def _msg(self, parts, parts_sent=0):
        return SimpleNamespace(recipient_phone="5598988887777", content="x", parts=parts, parts_sent=parts_sent)

    @mock.patch("whatsapp.tasks.PART_PAUSE_SECONDS", 0)
    def test_envia_na_ordem(self):
        m = _media()
        client = FakeClient()
        res = deliver_message(client, self._msg([
            {"type": "text", "text": "A"},
            {"type": "image", "media_id": str(m.pk), "caption": "B"},
            {"type": "text", "text": "C"},
        ]))
        assert res["ok"] and res["parts_sent"] == 3
        assert client.calls == [("text", "A"), ("image", "B"), ("text", "C")]

    @mock.patch("whatsapp.tasks.PART_PAUSE_SECONDS", 0)
    def test_falha_no_meio_e_retomada_sem_repetir(self):
        m = _media()
        parts = [
            {"type": "text", "text": "A"},
            {"type": "image", "media_id": str(m.pk), "caption": "B"},
            {"type": "text", "text": "C"},
        ]
        primeira = FakeClient(fail_on=2)  # a 2a chamada (imagem) falha
        res = deliver_message(primeira, self._msg(parts))
        assert not res["ok"] and res["parts_sent"] == 1

        segunda = FakeClient()
        res = deliver_message(segunda, self._msg(parts, parts_sent=1))
        assert res["ok"] and res["parts_sent"] == 3
        assert segunda.calls == [("image", "B"), ("text", "C")]

    def test_texto_simples_usa_send_text(self):
        client = FakeClient()
        deliver_message(client, SimpleNamespace(recipient_phone="1", content="Oi", parts=[], parts_sent=0))
        assert client.calls == [("text", "Oi")]
