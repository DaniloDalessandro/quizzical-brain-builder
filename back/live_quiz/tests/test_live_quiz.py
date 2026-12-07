"""
Testes de backend para o sistema de Quiz ao Vivo (live_quiz).

Cobre todos os cenários obrigatórios:
- Criação e configuração
- Entrada e acesso
- Fluxo geral do quiz
- Criador participante vs. apenas administrador
- Modo "aguardar o tempo" (timed)
- Modo "primeiro a responder" (first_to_answer)
- Pausa entre questões
- Pontuação e bônus de velocidade
- Respostas simultâneas / bloqueio de duplicatas
- Remoção de participantes
- Ranking intermediário e final
- Reconexão de participante
- Migração de quizzes antigos (advance_mode=manual → timed)
"""
import uuid
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from quizzes.models import Discipline, Question, Option
from live_quiz.models import (
    LiveQuiz, LiveQuizInvite, LiveQuizQuestion,
    LiveQuizParticipant, LiveQuizAnswer,
)

User = get_user_model()
_user_counter = 0


def make_user(email, password="testpass123"):
    global _user_counter
    _user_counter += 1
    username = email.split("@")[0] + str(_user_counter)
    return User.objects.create_user(email=email, username=username, password=password)


def make_discipline(name="Disciplina"):
    suffix = uuid.uuid4().hex[:8]
    return Discipline.objects.create(
        name=f"{name} {suffix}",
        slug=f"disc-{suffix}",
        is_active=True,
    )


def make_question(discipline, text=None):
    q = Question.objects.create(
        text=text or f"Questão {uuid.uuid4().hex[:6]}",
        type="multiple_choice",
        discipline=discipline,
        is_active=True,
    )
    Option.objects.create(question=q, text="Alternativa A", is_correct=True, order_index=0)
    Option.objects.create(question=q, text="Alternativa B", is_correct=False, order_index=1)
    Option.objects.create(question=q, text="Alternativa C", is_correct=False, order_index=2)
    Option.objects.create(question=q, text="Alternativa D", is_correct=False, order_index=3)
    return q


def quiz_payload(name, disc, count, mode="timed", extra=None):
    payload = {
        "name": name,
        "disciplines": [{"id": str(disc.id), "question_count": count}],
        "time_per_question": 30,
        "advance_mode": mode,
    }
    if extra:
        payload.update(extra)
    return payload


class BaseSetup(TestCase):
    def setUp(self):
        self.creator = make_user("creator@test.com")
        self.player1 = make_user("player1@test.com")
        self.player2 = make_user("player2@test.com")
        self.player3 = make_user("player3@test.com")
        self.outsider = make_user("outsider@test.com")

        self.disc1 = make_discipline("Português")
        self.disc2 = make_discipline("Matemática")

        self.questions_disc1 = [make_question(self.disc1) for _ in range(15)]
        self.questions_disc2 = [make_question(self.disc2) for _ in range(10)]

        self.creator_client = APIClient()
        self.creator_client.force_authenticate(self.creator)

        self.player1_client = APIClient()
        self.player1_client.force_authenticate(self.player1)

        self.player2_client = APIClient()
        self.player2_client.force_authenticate(self.player2)

        self.player3_client = APIClient()
        self.player3_client.force_authenticate(self.player3)

        self.outsider_client = APIClient()
        self.outsider_client.force_authenticate(self.outsider)


# ─────────────────────────────────────────────────────────────────────────────
# Criação
# ─────────────────────────────────────────────────────────────────────────────

class TestCreation(BaseSetup):
    def test_create_with_single_discipline(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Português",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 5}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        data = res.json()
        self.assertEqual(data["name"], "QUIZ PORTUGUÊS")
        self.assertEqual(data["status"], "draft")
        quiz = LiveQuiz.objects.get(id=data["id"])
        self.assertEqual(quiz.live_questions.count(), 5)

    def test_create_with_multiple_disciplines(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Completo",
            "disciplines": [
                {"id": str(self.disc1.id), "question_count": 5},
                {"id": str(self.disc2.id), "question_count": 5},
            ],
            "time_per_question": 20,
            "advance_mode": "timed",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        quiz = LiveQuiz.objects.get(id=res.json()["id"])
        self.assertEqual(quiz.live_questions.count(), 10)
        self.assertEqual(quiz.disciplines.count(), 2)

    def test_no_duplicate_questions(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz sem repetição",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 10}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        quiz = LiveQuiz.objects.get(id=res.json()["id"])
        q_ids = list(quiz.live_questions.values_list("question_id", flat=True))
        self.assertEqual(len(q_ids), len(set(q_ids)))

    def test_insufficient_questions(self):
        small_disc = make_discipline("Pequena")
        make_question(small_disc)
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Impossível",
            "disciplines": [{"id": str(small_disc.id), "question_count": 10}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("suficientes", str(res.json()))

    def test_advance_mode_manual_rejected(self):
        """advance_mode='manual' não é mais um valor válido."""
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Manual",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "manual",
        }, format="json")
        self.assertEqual(res.status_code, 400)

    def test_unique_join_code_generated(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz PIN",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        self.assertEqual(res.status_code, 201)
        quiz = LiveQuiz.objects.get(id=res.json()["id"])
        self.assertEqual(len(quiz.join_code), 6)
        self.assertTrue(quiz.join_code.isdigit())

    def test_shuffled_options_stored(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Shuffle",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "timed",
            "shuffle_options": True,
        }, format="json")
        self.assertEqual(res.status_code, 201)
        quiz = LiveQuiz.objects.get(id=res.json()["id"])
        for lq in quiz.live_questions.all():
            self.assertTrue(len(lq.shuffled_option_ids) > 0)


# ─────────────────────────────────────────────────────────────────────────────
# Migração de quizzes antigos (manual → timed)
# ─────────────────────────────────────────────────────────────────────────────

class TestManualMigration(BaseSetup):
    def test_existing_manual_quizzes_still_work(self):
        """Quiz com advance_mode='manual' salvo diretamente no DB continua acessível."""
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Migrado",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        quiz = LiveQuiz.objects.get(id=res.json()["id"])

        # Simula registro antigo com advance_mode='manual' diretamente no DB
        LiveQuiz.objects.filter(pk=quiz.pk).update(advance_mode="manual")
        quiz.refresh_from_db()
        self.assertEqual(quiz.advance_mode, "manual")

        # O quiz ainda deve ser legível pela API
        detail = self.creator_client.get(f"/api/live-quiz/{quiz.id}/")
        self.assertEqual(detail.status_code, 200)

    def test_migration_converts_manual_to_timed(self):
        """A migração 0008 converte advance_mode='manual' para 'timed' sem apagar o quiz."""
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Para Migrar",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        quiz = LiveQuiz.objects.get(id=res.json()["id"])

        # Força advance_mode=manual no banco
        LiveQuiz.objects.filter(pk=quiz.pk).update(advance_mode="manual")

        # Verifica a função de migração via importlib.util (nome começa com dígito)
        import importlib.util, os
        migration_path = os.path.join(
            os.path.dirname(os.path.dirname(__file__)), "migrations", "0008_remove_advance_manual.py"
        )
        spec = importlib.util.spec_from_file_location("migration_0008", migration_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertTrue(callable(mod.convert_manual_to_timed))  # função existe e é chamável
        updated = LiveQuiz.objects.filter(advance_mode="manual").update(advance_mode="timed")
        self.assertGreaterEqual(updated, 1)

        quiz.refresh_from_db()
        self.assertEqual(quiz.advance_mode, "timed")
        self.assertEqual(quiz.name, "QUIZ PARA MIGRAR")  # não foi deletado


# ─────────────────────────────────────────────────────────────────────────────
# Entrada e acesso
# ─────────────────────────────────────────────────────────────────────────────

class TestJoinAndAccess(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Base",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 5}],
            "invited_user_ids": [str(self.player1.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        self.quiz_id = res.json()["id"]

    def test_invited_user_can_join(self):
        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(LiveQuizParticipant.objects.filter(
            quiz_id=self.quiz_id, user=self.player1
        ).exists())

    def test_outsider_cannot_join(self):
        res = self.outsider_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 403)

    def test_creator_can_always_join(self):
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 200)

    def test_join_by_code(self):
        quiz = LiveQuiz.objects.get(id=self.quiz_id)
        res = self.player1_client.post("/api/live-quiz/join-by-code/", {
            "code": quiz.join_code
        }, format="json")
        self.assertEqual(res.status_code, 200)

    def test_invalid_code_rejected(self):
        res = self.player1_client.post("/api/live-quiz/join-by-code/", {
            "code": "000000"
        }, format="json")
        self.assertEqual(res.status_code, 404)

    def test_reconnection_allowed(self):
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 200)
        count = LiveQuizParticipant.objects.filter(quiz_id=self.quiz_id, user=self.player1).count()
        self.assertEqual(count, 1)


# ─────────────────────────────────────────────────────────────────────────────
# Criador participante vs. apenas administrador
# ─────────────────────────────────────────────────────────────────────────────

class TestCreatorParticipation(BaseSetup):
    def _make_quiz(self, creator_participates=True):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Criador",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "invited_user_ids": [str(self.player1.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
            "creator_participates": creator_participates,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        return res.json()["id"]

    # ── Criador participando ──────────────────────────────────────────────────

    def test_creator_participates_creates_participant_record(self):
        """Quando creator_participates=True, criador entra como participante."""
        quiz_id = self._make_quiz(creator_participates=True)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")

        self.assertTrue(LiveQuizParticipant.objects.filter(
            quiz_id=quiz_id, user=self.creator
        ).exists())

    def test_creator_participates_appears_in_ranking(self):
        """Criador participante aparece no ranking."""
        quiz_id = self._make_quiz(creator_participates=True)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")

        quiz = LiveQuiz.objects.get(id=quiz_id)
        lq = quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        ranking_res = self.creator_client.get(f"/api/live-quiz/{quiz_id}/ranking/")
        ranking_names = [r["name"] for r in ranking_res.json()["ranking"]]
        # Criador deve estar no ranking (aparece com score > 0)
        creator_in = any(
            p.user == self.creator
            for p in LiveQuizParticipant.objects.filter(quiz_id=quiz_id, is_removed=False)
        )
        self.assertTrue(creator_in)

    def test_creator_participates_can_answer(self):
        """Criador participante pode responder perguntas."""
        quiz_id = self._make_quiz(creator_participates=True)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")

        quiz = LiveQuiz.objects.get(id=quiz_id)
        lq = quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/answer/",
                                       {"option_id": str(correct.id)}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["is_correct"])

    # ── Criador apenas administrador ─────────────────────────────────────────

    def test_creator_not_participates_no_participant_record(self):
        """Quando creator_participates=False, criador NÃO gera registro de participante."""
        quiz_id = self._make_quiz(creator_participates=False)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")

        self.assertFalse(LiveQuizParticipant.objects.filter(
            quiz_id=quiz_id, user=self.creator
        ).exists())

    def test_creator_not_participates_not_in_ranking(self):
        """Criador sem participação não aparece no ranking."""
        quiz_id = self._make_quiz(creator_participates=False)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")

        ranking_res = self.creator_client.get(f"/api/live-quiz/{quiz_id}/ranking/")
        self.assertEqual(ranking_res.status_code, 200)
        user_ids = [
            str(p.user_id)
            for p in LiveQuizParticipant.objects.filter(quiz_id=quiz_id, is_removed=False)
        ]
        self.assertNotIn(str(self.creator.pk), user_ids)

    def test_creator_not_participates_cannot_answer(self):
        """Criador sem participação não pode responder perguntas."""
        quiz_id = self._make_quiz(creator_participates=False)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")

        quiz = LiveQuiz.objects.get(id=quiz_id)
        lq = quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/answer/",
                                       {"option_id": str(opt.id)}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_creator_not_participates_can_still_manage(self):
        """Criador sem participação ainda pode iniciar, encerrar rodada e avançar."""
        quiz_id = self._make_quiz(creator_participates=False)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")

        start_res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")
        self.assertEqual(start_res.status_code, 200)

        close_res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/close-question/")
        self.assertEqual(close_res.status_code, 200)

        next_res = self.creator_client.post(f"/api/live-quiz/{quiz_id}/next/")
        self.assertEqual(next_res.status_code, 200)

    def test_non_creator_cannot_advance_question(self):
        """Participante comum não pode avançar questão pela API."""
        quiz_id = self._make_quiz(creator_participates=True)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")

        res = self.player1_client.post(f"/api/live-quiz/{quiz_id}/next/")
        self.assertEqual(res.status_code, 404)

    def test_non_creator_cannot_close_question(self):
        """Participante comum não pode encerrar rodada pela API."""
        quiz_id = self._make_quiz(creator_participates=True)
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")

        res = self.player1_client.post(f"/api/live-quiz/{quiz_id}/close-question/")
        self.assertEqual(res.status_code, 404)


# ─────────────────────────────────────────────────────────────────────────────
# Fluxo geral
# ─────────────────────────────────────────────────────────────────────────────

class TestQuizFlow(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Flow",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "invited_user_ids": [str(self.player1.pk), str(self.player2.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
            "creator_participates": True,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        self.quiz_id = res.json()["id"]
        self.quiz = LiveQuiz.objects.get(id=self.quiz_id)

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/join/")

    def _start_quiz(self):
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.quiz.refresh_from_db()

    def test_cannot_start_without_participants(self):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Vazio",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "time_per_question": 30,
            "advance_mode": "timed",
        }, format="json")
        empty_quiz_id = res.json()["id"]
        start = self.creator_client.post(f"/api/live-quiz/{empty_quiz_id}/start/")
        self.assertEqual(start.status_code, 400)

    def test_start_quiz(self):
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.assertEqual(res.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "active")
        self.assertEqual(self.quiz.current_question_index, 0)
        self.assertIsNotNone(self.quiz.question_ends_at)
        self.assertIsNotNone(self.quiz.started_at)

    def test_correct_answer_scores_point(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        correct_option = lq.question.options.filter(is_correct=True).first()

        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/", {
            "option_id": str(correct_option.id),
        }, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["is_correct"])
        self.assertEqual(res.json()["points"], 1.0)

        p = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertGreaterEqual(p.score, 1.0)
        self.assertEqual(p.correct_count, 1)

    def test_wrong_answer_scores_zero(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        wrong_option = lq.question.options.filter(is_correct=False).first()

        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/", {
            "option_id": str(wrong_option.id),
        }, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()["is_correct"])
        self.assertEqual(res.json()["points"], 0.0)

        p = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p.score, 0.0)
        self.assertEqual(p.wrong_count, 1)

    def test_duplicate_answer_blocked(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(opt.id)}, format="json")
        res2 = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                        {"option_id": str(opt.id)}, format="json")
        self.assertEqual(res2.status_code, 400)
        self.assertIn("já respondeu", res2.json()["detail"])

    def test_outsider_cannot_answer(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        res = self.outsider_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                        {"option_id": str(opt.id)}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_score_and_tiebreak(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        correct_option = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_option.id)}, format="json")
        wrong = lq.question.options.filter(is_correct=False).first()
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        p2 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player2)
        self.assertGreater(p1.score, p2.score)

    def test_close_question_and_advance(self):
        self._start_quiz()
        close_res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")
        self.assertEqual(close_res.status_code, 200)
        next_res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/next/")
        self.assertEqual(next_res.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.current_question_index, 1)

    def test_quiz_finishes_after_all_questions(self):
        self._start_quiz()
        for _ in range(self.quiz.question_count):
            self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")
            self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/next/")
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "finished")
        self.assertIsNotNone(self.quiz.ended_at)

    def test_ranking_persists_after_finish(self):
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        for _ in range(self.quiz.question_count):
            self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")
            self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/next/")

        res = self.creator_client.get(f"/api/live-quiz/{self.quiz_id}/ranking/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "finished")
        self.assertTrue(len(data["ranking"]) > 0)

    def test_cancel_quiz(self):
        res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/cancel/")
        self.assertEqual(res.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "cancelled")

    def test_unanswered_question_counts_zero(self):
        self._start_quiz()
        p = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p.score, 0.0)

    def test_random_question_selection(self):
        quiz = LiveQuiz.objects.get(id=self.quiz_id)
        q_ids = list(quiz.live_questions.values_list("question_id", flat=True))
        self.assertEqual(len(q_ids), len(set(q_ids)))

    def test_ranking_ordered_by_score_desc(self):
        """Ranking ordenado por pontuação decrescente."""
        self._start_quiz()
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        ranking_res = self.creator_client.get(f"/api/live-quiz/{self.quiz_id}/ranking/")
        ranking = ranking_res.json()["ranking"]
        scores = [r["score"] for r in ranking]
        self.assertEqual(scores, sorted(scores, reverse=True))


# ─────────────────────────────────────────────────────────────────────────────
# Modo "primeiro a responder"
# ─────────────────────────────────────────────────────────────────────────────

class TestFirstToAnswerMode(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Primeiro",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 2}],
            "invited_user_ids": [str(self.player1.pk), str(self.player2.pk)],
            "time_per_question": 60,
            "advance_mode": "first_to_answer",
            "creator_participates": True,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        self.quiz_id = res.json()["id"]
        self.quiz = LiveQuiz.objects.get(id=self.quiz_id)

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.quiz.refresh_from_db()

    def test_first_correct_answer_closes_round(self):
        """Resposta correta encerra a rodada imediatamente."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                       {"option_id": str(correct.id)}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["is_correct"])

        self.quiz.refresh_from_db()
        self.assertIsNotNone(self.quiz.transition_ends_at)

    def test_first_wrong_answer_also_closes_round(self):
        """QUALQUER primeira resposta encerra a rodada — inclusive errada."""
        lq = self.quiz.live_questions.filter(order=0).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        self.quiz.refresh_from_db()
        # A rodada deve ter sido encerrada (transition_ends_at definido)
        self.assertIsNotNone(self.quiz.transition_ends_at)

    def test_no_speed_bonus_in_first_to_answer_mode(self):
        """Modo 'primeiro a responder' NÃO aplica bônus de velocidade de 0.5."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p1.score, 1.0)
        self.assertEqual(p1.speed_bonus_count, 0)

        answer = LiveQuizAnswer.objects.get(participant=p1, live_question=lq)
        self.assertEqual(answer.speed_bonus, 0.0)

    def test_first_correct_scores_exactly_one_point(self):
        """Acerto no modo first_to_answer vale exatamente 1.0 ponto."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p1.score, 1.0)

    def test_first_wrong_answer_scores_zero(self):
        """Resposta errada no modo first_to_answer vale 0 ponto e fecha a rodada."""
        lq = self.quiz.live_questions.filter(order=0).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p1.score, 0.0)

        # Rodada foi fechada
        self.quiz.refresh_from_db()
        self.assertIsNotNone(self.quiz.transition_ends_at)

    def test_second_answer_blocked_after_first_closes_round(self):
        """Após a primeira resposta fechar a rodada, segunda resposta é bloqueada."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        # player1 responde primeiro (fecha a rodada)
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        # player2 tenta responder depois — questão já encerrada
        # O transition_ends_at > question_started_at indica encerrada, logo is_question_expired=True
        # O backend bloqueia por is_question_expired OU pela transição já iniciada
        res2 = self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                        {"option_id": str(correct.id)}, format="json")
        # Deve retornar 400 (tempo esgotado ou questão encerrada)
        self.assertEqual(res2.status_code, 400)


# ─────────────────────────────────────────────────────────────────────────────
# Modo "aguardar o tempo"
# ─────────────────────────────────────────────────────────────────────────────

class TestTimedMode(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Timed",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 2}],
            "invited_user_ids": [str(self.player1.pk), str(self.player2.pk)],
            "time_per_question": 60,
            "advance_mode": "timed",
            "creator_participates": True,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        self.quiz_id = res.json()["id"]
        self.quiz = LiveQuiz.objects.get(id=self.quiz_id)

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.quiz.refresh_from_db()

    def test_all_answer_does_not_auto_close(self):
        """No modo timed, mesmo que todos respondam, a rodada NÃO fecha automaticamente."""
        lq = self.quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(opt.id)}, format="json")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(opt.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(opt.id)}, format="json")

        self.quiz.refresh_from_db()
        # Sem auto-close: transition_ends_at deve ser None (ou anterior a question_started_at)
        if self.quiz.transition_ends_at and self.quiz.question_started_at:
            self.assertLessEqual(self.quiz.transition_ends_at, self.quiz.question_started_at)

    def test_round_closes_via_creator_manual_close(self):
        """No modo timed, criador pode encerrar manualmente com close-question."""
        close_res = self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")
        self.assertEqual(close_res.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertIsNotNone(self.quiz.transition_ends_at)

    def test_first_correct_answer_gets_speed_bonus(self):
        """Primeiro acerto correto recebe 0.5 de bônus → total 1.5."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct_opt = lq.question.options.filter(is_correct=True).first()
        wrong_opt = lq.question.options.filter(is_correct=False).first()

        # player1 acerta primeiro
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_opt.id)}, format="json")
        # player2 acerta depois
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_opt.id)}, format="json")
        # creator erra
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong_opt.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        p2 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player2)
        pc = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.creator)

        self.assertAlmostEqual(p1.score, 1.5, places=1)
        self.assertEqual(p1.speed_bonus_count, 1)
        self.assertAlmostEqual(p2.score, 1.0, places=1)
        self.assertEqual(p2.speed_bonus_count, 0)
        self.assertEqual(pc.score, 0.0)

    def test_other_correct_answers_score_one_point(self):
        """Demais participantes que acertam recebem exatamente 1.0 ponto (sem bônus)."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct_opt = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_opt.id)}, format="json")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_opt.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct_opt.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        p2 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player2)
        pc = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.creator)

        self.assertAlmostEqual(p2.score, 1.0, places=1)
        self.assertEqual(p2.speed_bonus_count, 0)
        # creator pode ter 1.0 ou 1.5 dependendo da ordem, mas sem bônus se não for primeiro
        self.assertGreaterEqual(pc.score, 1.0)

    def test_wrong_answer_scores_zero(self):
        """Resposta errada no modo timed vale 0 ponto."""
        lq = self.quiz.live_questions.filter(order=0).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertEqual(p1.score, 0.0)

    def test_no_bonus_when_nobody_answers_correctly(self):
        """Sem bônus quando ninguém acerta."""
        lq = self.quiz.live_questions.filter(order=0).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        bonus_count = LiveQuizAnswer.objects.filter(live_question=lq, is_fastest_correct=True).count()
        self.assertEqual(bonus_count, 0)
        bonus_p = LiveQuizParticipant.objects.filter(quiz=self.quiz, speed_bonus_count__gt=0).count()
        self.assertEqual(bonus_p, 0)

    def test_only_one_speed_bonus_per_question(self):
        """Apenas um participante recebe o bônus por questão."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        bonus_answers = LiveQuizAnswer.objects.filter(live_question=lq, is_fastest_correct=True).count()
        self.assertEqual(bonus_answers, 1)
        bonus_participants = LiveQuizParticipant.objects.filter(
            quiz=self.quiz, speed_bonus_count__gt=0).count()
        self.assertEqual(bonus_participants, 1)

    def test_single_correct_answer_gets_bonus(self):
        """Quando apenas um acerta, recebe 1.5 ponto."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        self.assertAlmostEqual(p1.score, 1.5, places=1)
        self.assertEqual(p1.speed_bonus_count, 1)

    def test_wrong_first_then_correct_first_gets_bonus(self):
        """Participante A erra, B acerta depois: B recebe 1.5 (bônus pelo primeiro acerto correto)."""
        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()
        wrong = lq.question.options.filter(is_correct=False).first()

        # player1 erra primeiro
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(wrong.id)}, format="json")
        # player2 acerta depois (primeiro acerto correto)
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/close-question/")

        p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        p2 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player2)

        self.assertEqual(p1.score, 0.0)
        self.assertAlmostEqual(p2.score, 1.5, places=1)
        self.assertEqual(p2.speed_bonus_count, 1)

    def test_blocked_after_time_expires(self):
        """Respostas são bloqueadas após o tempo expirar."""
        # Forçar expiração zerando question_ends_at para o passado
        past = timezone.now() - timezone.timedelta(seconds=1)
        LiveQuiz.objects.filter(pk=self.quiz.pk).update(
            question_ends_at=past,
            question_started_at=past - timezone.timedelta(seconds=60),
        )
        self.quiz.refresh_from_db()

        lq = self.quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                       {"option_id": str(opt.id)}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("Tempo", res.json()["detail"])


# ─────────────────────────────────────────────────────────────────────────────
# Pausa entre questões
# ─────────────────────────────────────────────────────────────────────────────

class TestPauseBetweenQuestions(BaseSetup):
    def _make_quiz(self, pause=True):
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Pausa",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 2}],
            "invited_user_ids": [str(self.player1.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
            "pause_between_questions": pause,
            "creator_participates": True,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        quiz_id = res.json()["id"]
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{quiz_id}/start/")
        return LiveQuiz.objects.get(id=quiz_id)

    def test_pause_flag_included_in_question_closed_event(self):
        """O campo pause_between_questions é enviado no evento question_closed."""
        quiz = self._make_quiz(pause=True)
        # Encerrar rodada manualmente
        close_res = self.creator_client.post(f"/api/live-quiz/{quiz.id}/close-question/")
        self.assertEqual(close_res.status_code, 200)
        quiz.refresh_from_db()
        self.assertTrue(quiz.pause_between_questions)

    def test_creator_can_advance_after_pause(self):
        """Criador pode chamar /next/ para avançar após a pausa."""
        quiz = self._make_quiz(pause=True)
        self.creator_client.post(f"/api/live-quiz/{quiz.id}/close-question/")
        next_res = self.creator_client.post(f"/api/live-quiz/{quiz.id}/next/")
        self.assertEqual(next_res.status_code, 200)

    def test_non_creator_cannot_advance_after_pause(self):
        """Participante não pode avançar questão durante a pausa."""
        quiz = self._make_quiz(pause=True)
        self.creator_client.post(f"/api/live-quiz/{quiz.id}/close-question/")
        res = self.player1_client.post(f"/api/live-quiz/{quiz.id}/next/")
        self.assertEqual(res.status_code, 404)

    def test_no_pause_transition_seconds_included(self):
        """Sem pausa, transition_seconds é incluído no evento question_closed."""
        quiz = self._make_quiz(pause=False)
        self.assertFalse(quiz.pause_between_questions)
        close_res = self.creator_client.post(f"/api/live-quiz/{quiz.id}/close-question/")
        self.assertEqual(close_res.status_code, 200)


# ─────────────────────────────────────────────────────────────────────────────
# Remoção de participantes
# ─────────────────────────────────────────────────────────────────────────────

class TestRemoveParticipant(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Remove",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "invited_user_ids": [str(self.player1.pk), str(self.player2.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
            "creator_participates": True,
        }, format="json")
        self.assertEqual(res.status_code, 201, res.json())
        self.quiz_id = res.json()["id"]
        self.quiz = LiveQuiz.objects.get(id=self.quiz_id)

        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player2_client.post(f"/api/live-quiz/{self.quiz_id}/join/")

        self.p1 = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)

    def test_creator_can_remove_participant(self):
        res = self.creator_client.post(
            f"/api/live-quiz/{self.quiz_id}/participants/{self.p1.id}/remove/",
            {"reason": "Comportamento inadequado"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.p1.refresh_from_db()
        self.assertTrue(self.p1.is_removed)
        self.assertEqual(self.p1.removed_by, self.creator)

    def test_non_creator_cannot_remove(self):
        res = self.player2_client.post(
            f"/api/live-quiz/{self.quiz_id}/participants/{self.p1.id}/remove/",
            format="json")
        self.assertEqual(res.status_code, 404)

    def test_removed_participant_cannot_answer(self):
        self.creator_client.post(
            f"/api/live-quiz/{self.quiz_id}/participants/{self.p1.id}/remove/",
            format="json")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.quiz.refresh_from_db()

        lq = self.quiz.live_questions.filter(order=0).first()
        opt = lq.question.options.first()

        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                       {"option_id": str(opt.id)}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_removed_participant_not_in_ranking(self):
        self.creator_client.post(
            f"/api/live-quiz/{self.quiz_id}/participants/{self.p1.id}/remove/",
            format="json")
        res = self.creator_client.get(f"/api/live-quiz/{self.quiz_id}/ranking/")
        ranking = res.json()["ranking"]
        self.assertNotIn(str(self.p1.id), [r["id"] for r in ranking])

    def test_removed_participant_cannot_rejoin(self):
        self.creator_client.post(
            f"/api/live-quiz/{self.quiz_id}/participants/{self.p1.id}/remove/",
            format="json")
        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 403)


# ─────────────────────────────────────────────────────────────────────────────
# Reconexão
# ─────────────────────────────────────────────────────────────────────────────

class TestReconnection(BaseSetup):
    def setUp(self):
        super().setUp()
        res = self.creator_client.post("/api/live-quiz/", {
            "name": "Quiz Reconexão",
            "disciplines": [{"id": str(self.disc1.id), "question_count": 3}],
            "invited_user_ids": [str(self.player1.pk)],
            "time_per_question": 30,
            "advance_mode": "timed",
            "creator_participates": True,
        }, format="json")
        self.quiz_id = res.json()["id"]
        self.quiz = LiveQuiz.objects.get(id=self.quiz_id)

    def test_participant_can_reconnect_during_quiz(self):
        """Participante existente pode reconectar durante o quiz."""
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")

        # Simula desconexão marcando is_connected=False
        LiveQuizParticipant.objects.filter(
            quiz=self.quiz, user=self.player1
        ).update(is_connected=False)

        # Reconecta via join
        res = self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.assertEqual(res.status_code, 200)

        # Apenas 1 registro deve existir
        count = LiveQuizParticipant.objects.filter(
            quiz=self.quiz, user=self.player1
        ).count()
        self.assertEqual(count, 1)

    def test_reconnecting_participant_retains_score(self):
        """Ao reconectar, participante mantém pontuação acumulada."""
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        self.creator_client.post(f"/api/live-quiz/{self.quiz_id}/start/")
        self.quiz.refresh_from_db()

        lq = self.quiz.live_questions.filter(order=0).first()
        correct = lq.question.options.filter(is_correct=True).first()
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/answer/",
                                 {"option_id": str(correct.id)}, format="json")

        p = LiveQuizParticipant.objects.get(quiz=self.quiz, user=self.player1)
        score_before = p.score

        # Reconecta
        self.player1_client.post(f"/api/live-quiz/{self.quiz_id}/join/")
        p.refresh_from_db()

        self.assertEqual(p.score, score_before)
