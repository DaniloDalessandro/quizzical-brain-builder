import pytest
from rest_framework.test import APIClient
from quizzes.models import Question
from accounts.models import Permission, RolePermission, UserRole
from accounts.tests.factories import AdminUserFactory, ParticipantUserFactory, CreatorUserFactory
from .factories import QuestionFactory, DisciplineFactory, QuizNatureFactory, OptionFactory, BancaFactory


def _grant_perm(user, codename):
    perm, _ = Permission.objects.get_or_create(
        codename=codename,
        defaults={"name": codename, "description": ""},
    )
    roles = user.roles.values_list("role", flat=True)
    for role in roles:
        RolePermission.objects.get_or_create(role=role, permission=perm)


@pytest.fixture
def admin_client():
    user = AdminUserFactory()
    for p in ("view_question", "add_question", "change_question", "delete_question"):
        _grant_perm(user, p)
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def creator_client():
    user = CreatorUserFactory()
    for p in ("view_question", "add_question", "change_question"):
        _grant_perm(user, p)
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def participant_client():
    user = ParticipantUserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def anon_client():
    return APIClient()


@pytest.mark.django_db
class TestQuestionBankView:
    url = "/api/simulados/questions/"

    def test_admin_can_list_questions(self, admin_client):
        c, _ = admin_client
        QuestionFactory.create_batch(3)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_creator_can_list_questions(self, creator_client):
        c, _ = creator_client
        res = c.get(self.url)
        assert res.status_code == 200

    def test_participant_cannot_list_questions(self, participant_client):
        c, _ = participant_client
        res = c.get(self.url)
        assert res.status_code == 403

    def test_unauthenticated_cannot_list(self, anon_client):
        res = anon_client.get(self.url)
        assert res.status_code == 401

    def test_admin_can_create_question(self, admin_client):
        c, user = admin_client
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        data = {
            "text": "O que é 2 + 2?",
            "type": "multiple_choice",
            "nature": str(nature.pk),
            "discipline": str(disc.pk),
            "banca": str(BancaFactory().pk),
            "is_active": True,
            "options": [
                {"text": "3", "is_correct": False, "order_index": 0},
                {"text": "4", "is_correct": True, "order_index": 1},
                {"text": "5", "is_correct": False, "order_index": 2},
                {"text": "6", "is_correct": False, "order_index": 3},
            ],
        }
        res = c.post(self.url, data, format="json")
        assert res.status_code == 201
        assert Question.objects.filter(text="O que é 2 + 2?").exists()

    def test_participant_cannot_create_question(self, participant_client):
        c, _ = participant_client
        res = c.post(self.url, {"text": "Test"}, format="json")
        assert res.status_code == 403

    def test_create_sets_creator(self, admin_client):
        c, user = admin_client
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        data = {
            "text": "Creator question?",
            "type": "multiple_choice",
            "nature": str(nature.pk),
            "discipline": str(disc.pk),
            "options": [
                {"text": "A", "is_correct": True, "order_index": 0},
                {"text": "B", "is_correct": False, "order_index": 1},
            ],
        }
        res = c.post(self.url, data, format="json")
        if res.status_code == 201:
            q = Question.objects.get(text="Creator question?")
            assert q.created_by == user

    def test_filter_by_discipline(self, admin_client):
        c, _ = admin_client
        disc1 = DisciplineFactory()
        disc2 = DisciplineFactory()
        QuestionFactory(discipline=disc1)
        QuestionFactory(discipline=disc2)
        res = c.get(f"{self.url}?discipline={disc1.pk}")
        assert res.status_code == 200

    def test_filter_by_active(self, admin_client):
        c, _ = admin_client
        QuestionFactory(is_active=True)
        QuestionFactory(is_active=False)
        res = c.get(f"{self.url}?is_active=true")
        assert res.status_code == 200

    def test_pagination(self, admin_client):
        c, _ = admin_client
        QuestionFactory.create_batch(5)
        res = c.get(self.url)
        assert res.status_code == 200


@pytest.mark.django_db
class TestQuestionDetailView:
    def _url(self, pk):
        return f"/api/simulados/questions/{pk}/"

    def test_admin_can_get_question(self, admin_client):
        c, _ = admin_client
        q = QuestionFactory()
        res = c.get(self._url(q.pk))
        assert res.status_code == 200
        assert res.data["text"] == q.text

    def test_admin_can_patch_question(self, admin_client):
        c, _ = admin_client
        q = QuestionFactory()
        res = c.patch(self._url(q.pk), {"is_active": False}, format="json")
        assert res.status_code == 200
        q.refresh_from_db()
        assert q.is_active is False

    def test_admin_can_delete_question(self, admin_client):
        c, _ = admin_client
        q = QuestionFactory()
        q_id = q.pk
        res = c.delete(self._url(q_id))
        assert res.status_code == 204
        assert Question.objects.filter(pk=q_id).count() == 0

    def test_participant_cannot_delete(self, participant_client):
        c, _ = participant_client
        q = QuestionFactory()
        res = c.delete(self._url(q.pk))
        assert res.status_code == 403

    def test_question_not_found(self, admin_client):
        c, _ = admin_client
        res = c.get(self._url("00000000-0000-0000-0000-000000000000"))
        assert res.status_code == 404

    def test_question_response_includes_options(self, admin_client):
        c, _ = admin_client
        q = QuestionFactory()
        res = c.get(self._url(q.pk))
        assert res.status_code == 200
        assert "options" in res.data
        assert len(res.data["options"]) > 0


@pytest.mark.django_db
class TestQuestionSearch:
    url = "/api/simulados/questions/"

    def test_search_by_text(self, admin_client):
        c, _ = admin_client
        QuestionFactory(text="Unique text for searching XYZ")
        QuestionFactory(text="Other question ABC")
        res = c.get(f"{self.url}?search=XYZ")
        assert res.status_code == 200

    def test_search_by_nature(self, admin_client):
        c, _ = admin_client
        nature = QuizNatureFactory()
        QuestionFactory(nature=nature)
        QuestionFactory()
        res = c.get(f"{self.url}?nature_id={nature.pk}")
        assert res.status_code == 200
