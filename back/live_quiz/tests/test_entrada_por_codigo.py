"""
Entrada no quiz ao vivo pelo PIN (link /entrar?codigo=PIN usado pelo QR code).
"""
from live_quiz.models import LiveQuiz
from live_quiz.tests.test_live_quiz import BaseSetup, quiz_payload


class TestEntradaPorCodigo(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post(
            "/api/live-quiz/", quiz_payload("Quiz QR", self.disc1, 3), format="json"
        )
        self.quiz = LiveQuiz.objects.get(id=res.json()["id"])
        self.pin = self.quiz.join_code

    def test_pin_tem_6_digitos(self):
        self.assertRegex(self.pin, r"^\d{6}$")

    def test_qualquer_usuario_logado_entra_pelo_pin(self):
        # outsider não foi convidado: pelo PIN entra mesmo assim
        res = self.outsider_client.post("/api/live-quiz/join-by-code/", {"code": self.pin}, format="json")
        self.assertEqual(res.status_code, 200, res.json())
        self.assertEqual(res.json()["id"], str(self.quiz.id))
        self.assertTrue(self.quiz.participants.filter(user=self.outsider).exists())

    def test_aceita_campo_join_code(self):
        # telas antigas mandavam "join_code" — continua funcionando
        res = self.player1_client.post("/api/live-quiz/join-by-code/", {"join_code": self.pin}, format="json")
        self.assertEqual(res.status_code, 200, res.json())

    def test_ignora_espacos_e_tracos_no_pin(self):
        pin = f" {self.pin[:3]}-{self.pin[3:]} "
        res = self.player2_client.post("/api/live-quiz/join-by-code/", {"code": pin}, format="json")
        self.assertEqual(res.status_code, 200, res.json())

    def test_pin_vazio_ou_errado(self):
        self.assertEqual(
            self.player1_client.post("/api/live-quiz/join-by-code/", {}, format="json").status_code, 400
        )
        errado = "000000" if self.pin != "000000" else "111111"
        self.assertEqual(
            self.player1_client.post("/api/live-quiz/join-by-code/", {"code": errado}, format="json").status_code,
            404,
        )

    def test_quiz_cancelado_nao_aceita_entrada(self):
        self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/cancel/")
        res = self.player1_client.post("/api/live-quiz/join-by-code/", {"code": self.pin}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_sem_login_nao_entra(self):
        from rest_framework.test import APIClient
        res = APIClient().post("/api/live-quiz/join-by-code/", {"code": self.pin}, format="json")
        self.assertIn(res.status_code, (401, 403))
