"""
- Entrada liberada com o quiz em andamento (pelo PIN e pela sala).
- Criador reinicia o quiz em andamento: zera respostas/pontos e volta para a sala.
- Nome em MAIÚSCULAS também quando salvo direto pelo model.
"""
from live_quiz.models import LiveQuiz, LiveQuizAnswer
from live_quiz.tests.test_live_quiz import BaseSetup, quiz_payload


class _QuizEmAndamento(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post(
            "/api/live-quiz/", quiz_payload("Quiz", self.disc1, 3), format="json"
        )
        self.quiz = LiveQuiz.objects.get(id=res.json()["id"])
        # player1 entra e o criador inicia
        self.player1_client.post("/api/live-quiz/join-by-code/", {"code": self.quiz.join_code}, format="json")
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/start/")
        self.assertEqual(res.status_code, 200, res.json())
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, LiveQuiz.STATUS_ACTIVE)

    def _responder_certo(self, client):
        lq = self.quiz.live_questions.get(order=0)
        certa = lq.question.options.get(is_correct=True)
        return client.post(f"/api/live-quiz/{self.quiz.id}/answer/", {"option_id": str(certa.id)}, format="json")


class TestEntradaComQuizEmAndamento(_QuizEmAndamento):
    def test_entra_pelo_pin_com_quiz_em_andamento(self):
        res = self.player2_client.post(
            "/api/live-quiz/join-by-code/", {"code": self.quiz.join_code}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.json())
        self.assertEqual(res.json()["status"], LiveQuiz.STATUS_ACTIVE)
        self.assertTrue(self.quiz.participants.filter(user=self.player2).exists())

    def test_quem_entra_atrasado_pode_responder(self):
        self.player2_client.post("/api/live-quiz/join-by-code/", {"code": self.quiz.join_code}, format="json")
        res = self._responder_certo(self.player2_client)
        self.assertEqual(res.status_code, 200, res.json())

    def test_convidado_entra_pela_sala_com_quiz_em_andamento(self):
        self.quiz.invites.create(user=self.player3)
        res = self.player3_client.post(f"/api/live-quiz/{self.quiz.id}/join/")
        self.assertEqual(res.status_code, 200, res.json())


class TestReiniciarQuiz(_QuizEmAndamento):
    def test_criador_reinicia_e_zera_tudo(self):
        self.assertEqual(self._responder_certo(self.player1_client).status_code, 200)
        p1 = self.quiz.participants.get(user=self.player1)
        self.assertGreater(p1.score, 0)

        res = self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/restart/")
        self.assertEqual(res.status_code, 200, res.json())

        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, LiveQuiz.STATUS_WAITING)
        self.assertEqual(self.quiz.current_question_index, -1)
        self.assertIsNone(self.quiz.started_at)
        self.assertIsNone(self.quiz.question_ends_at)
        self.assertFalse(LiveQuizAnswer.objects.filter(participant__quiz=self.quiz).exists())

        p1.refresh_from_db()
        self.assertEqual(p1.score, 0)
        self.assertEqual(p1.correct_count, 0)
        self.assertEqual(p1.wrong_count, 0)
        self.assertFalse(p1.is_removed)  # continua na sala

    def test_pode_iniciar_de_novo_depois_de_reiniciar(self):
        self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/restart/")
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/start/")
        self.assertEqual(res.status_code, 200, res.json())
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, LiveQuiz.STATUS_ACTIVE)
        self.assertEqual(self.quiz.current_question_index, 0)
        # e a mesma pessoa consegue responder a 1ª questão de novo
        self.assertEqual(self._responder_certo(self.player1_client).status_code, 200)

    def test_participante_nao_reinicia(self):
        res = self.player1_client.post(f"/api/live-quiz/{self.quiz.id}/restart/")
        self.assertEqual(res.status_code, 404)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, LiveQuiz.STATUS_ACTIVE)

    def test_so_reinicia_quiz_em_andamento(self):
        self.quiz.status = LiveQuiz.STATUS_FINISHED
        self.quiz.save(update_fields=["status"])
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/restart/")
        self.assertEqual(res.status_code, 400)


class TestNomeMaiusculoNoModel(BaseSetup):
    def test_save_direto_converte(self):
        quiz = LiveQuiz.objects.create(creator=self.creator, name="  quiz criado pelo admin ")
        quiz.refresh_from_db()
        self.assertEqual(quiz.name, "QUIZ CRIADO PELO ADMIN")
