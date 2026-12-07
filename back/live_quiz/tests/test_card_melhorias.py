"""
Melhorias do card de Meus Quizzes:
- nome do quiz sempre em MAIÚSCULAS (criação e edição)
- listagem traz a quantidade de vencedores (winner_count)
- dono pode cancelar o quiz (rascunho, aguardando ou em andamento)
"""
from live_quiz.models import LiveQuiz
from live_quiz.tests.test_live_quiz import BaseSetup, quiz_payload


class TestNomeMaiusculo(BaseSetup):
    def test_criacao_converte_nome_para_maiusculas(self):
        res = self.creator_client.post(
            "/api/live-quiz/", quiz_payload("  quiz de português  ", self.disc1, 3), format="json"
        )
        self.assertEqual(res.status_code, 201, res.json())
        self.assertEqual(res.json()["name"], "QUIZ DE PORTUGUÊS")
        self.assertEqual(LiveQuiz.objects.get(id=res.json()["id"]).name, "QUIZ DE PORTUGUÊS")

    def test_edicao_converte_nome_para_maiusculas(self):
        quiz_id = self.creator_client.post(
            "/api/live-quiz/", quiz_payload("Original", self.disc1, 3), format="json"
        ).json()["id"]
        res = self.creator_client.patch(
            f"/api/live-quiz/{quiz_id}/", {"name": "novo nome"}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.json())
        self.assertEqual(LiveQuiz.objects.get(id=quiz_id).name, "NOVO NOME")

    def test_nome_so_com_espacos_e_rejeitado(self):
        res = self.creator_client.post(
            "/api/live-quiz/", quiz_payload("   ", self.disc1, 3), format="json"
        )
        self.assertEqual(res.status_code, 400)


class TestVencedoresNaListagem(BaseSetup):
    def test_listagem_traz_winner_count(self):
        self.creator_client.post(
            "/api/live-quiz/",
            quiz_payload("Quiz", self.disc1, 3, extra={"winner_count": 5}),
            format="json",
        )
        data = self.creator_client.get("/api/live-quiz/").json()
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["winner_count"], 5)


class TestCancelarPeloDono(BaseSetup):
    def _criar(self):
        return self.creator_client.post(
            "/api/live-quiz/", quiz_payload("Quiz", self.disc1, 3), format="json"
        ).json()["id"]

    def test_dono_cancela_rascunho(self):
        quiz_id = self._criar()
        res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/cancel/")
        self.assertEqual(res.status_code, 200, res.json())
        self.assertEqual(LiveQuiz.objects.get(id=quiz_id).status, LiveQuiz.STATUS_CANCELLED)

    def test_dono_cancela_quiz_em_andamento(self):
        quiz_id = self._criar()
        LiveQuiz.objects.filter(id=quiz_id).update(status=LiveQuiz.STATUS_ACTIVE)
        res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/cancel/")
        self.assertEqual(res.status_code, 200, res.json())
        self.assertEqual(LiveQuiz.objects.get(id=quiz_id).status, LiveQuiz.STATUS_CANCELLED)

    def test_quem_nao_e_dono_nao_cancela(self):
        quiz_id = self._criar()
        res = self.outsider_client.post(f"/api/live-quiz/{quiz_id}/cancel/")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(LiveQuiz.objects.get(id=quiz_id).status, LiveQuiz.STATUS_DRAFT)

    def test_nao_cancela_duas_vezes(self):
        quiz_id = self._criar()
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/cancel/")
        res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/cancel/")
        self.assertEqual(res.status_code, 400)
