"""
Fluxo da partida conduzido pelo criador:
- Só o criador encerra a pergunta e avança (a tela dele faz isso sozinha ao zerar o
  cronômetro e ao fim da transição, quando não há pausa entre questões).
- Encerrar e avançar são idempotentes (botão + automático não duplicam).
- O encerramento informa quantas pessoas escolheram cada alternativa.
- A sala detalhada informa as questões sorteadas por disciplina (para a edição).
"""
from unittest.mock import patch

from live_quiz.models import LiveQuiz
from live_quiz.tests.test_live_quiz import BaseSetup, quiz_payload


class _Partida(BaseSetup):
    def setUp(self):
        super().setUp()
        payload = quiz_payload("Quiz", self.disc1, 3)
        res = self.creator_client.post("/api/live-quiz/", payload, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        self.quiz = LiveQuiz.objects.get(id=res.json()["id"])
        for client in (self.player1_client, self.player2_client):
            client.post("/api/live-quiz/join-by-code/", {"code": self.quiz.join_code}, format="json")
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz.id}/start/")
        self.assertEqual(res.status_code, 200, res.json())
        self.quiz.refresh_from_db()

    def _rodada_encerrada(self):
        self.quiz.refresh_from_db()
        return bool(
            self.quiz.transition_ends_at and self.quiz.question_started_at
            and self.quiz.transition_ends_at > self.quiz.question_started_at
        )

    def _url(self, acao):
        return f"/api/live-quiz/{self.quiz.id}/{acao}/"


class TestSoOCriadorConduz(_Partida):
    def test_participante_nao_encerra(self):
        res = self.player1_client.post(self._url("close-question"))
        self.assertEqual(res.status_code, 404)
        self.assertFalse(self._rodada_encerrada())

    def test_participante_nao_avanca(self):
        self.creator_client.post(self._url("close-question"))
        res = self.player1_client.post(self._url("next"), {"from_index": 0}, format="json")
        self.assertEqual(res.status_code, 404)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.current_question_index, 0)

    def test_criador_encerra(self):
        res = self.creator_client.post(self._url("close-question"))
        self.assertEqual(res.status_code, 200, res.json())
        self.assertTrue(self._rodada_encerrada())

    def test_encerrar_duas_vezes_nao_duplica(self):
        with patch("live_quiz.views._broadcast") as broadcast:
            r1 = self.creator_client.post(self._url("close-question"))
            r2 = self.creator_client.post(self._url("close-question"))
        self.assertEqual((r1.status_code, r2.status_code), (200, 200))
        fechamentos = [c for c in broadcast.call_args_list if c.args[1]["event"] == "question_closed"]
        self.assertEqual(len(fechamentos), 1)

    def test_avancar_com_from_index_e_idempotente(self):
        self.creator_client.post(self._url("close-question"))
        r1 = self.creator_client.post(self._url("next"), {"from_index": 0}, format="json")
        r2 = self.creator_client.post(self._url("next"), {"from_index": 0}, format="json")
        self.assertEqual((r1.status_code, r2.status_code), (200, 200))
        self.assertEqual(r2.json()["detail"], "Já avançou.")
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.current_question_index, 1)

    def test_avancar_sem_from_index_continua_funcionando(self):
        self.creator_client.post(self._url("close-question"))
        res = self.creator_client.post(self._url("next"))
        self.assertEqual(res.status_code, 200, res.json())
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.current_question_index, 1)


class TestContagemPorAlternativa(_Partida):
    def test_encerramento_envia_contagem_por_alternativa(self):
        lq = self.quiz.live_questions.get(order=0)
        certa = lq.question.options.get(is_correct=True)
        errada = lq.question.options.filter(is_correct=False).first()
        self.player1_client.post(self._url("answer"), {"option_id": str(certa.id)}, format="json")
        self.player2_client.post(self._url("answer"), {"option_id": str(errada.id)}, format="json")
        with patch("live_quiz.views._broadcast") as broadcast:
            self.creator_client.post(self._url("close-question"))
        evento = next(c.args[1] for c in broadcast.call_args_list if c.args[1]["event"] == "question_closed")
        self.assertEqual(evento["answer_counts"], {str(certa.id): 1, str(errada.id): 1})


class TestQuestoesPorDisciplina(BaseSetup):
    def test_detalhe_informa_questoes_por_disciplina(self):
        res = self.creator_client.post("/api/live-quiz/", quiz_payload("Quiz", self.disc1, 3), format="json")
        quiz_id = res.json()["id"]
        detalhe = self.creator_client.get(f"/api/live-quiz/{quiz_id}/").json()
        self.assertEqual(detalhe["discipline_counts"], [{"id": str(self.disc1.id), "question_count": 3}])
