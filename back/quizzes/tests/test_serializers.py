import pytest
from quizzes.serializers import (
    QuestionSerializer, QuestionCreateSerializer,
    OptionSerializer, DisciplineSerializer, QuizNatureSerializer,
    QuizSerializer,
)
from .factories import QuestionFactory, OptionFactory, DisciplineFactory, QuizNatureFactory, QuizFactory, BancaFactory


@pytest.mark.django_db
class TestOptionSerializer:
    def test_serializes_option(self):
        q = QuestionFactory(options=[])
        opt = OptionFactory(question=q, text="Option A", is_correct=True, order_index=0)
        data = OptionSerializer(opt).data
        assert data["text"] == "Option A"
        assert data["is_correct"] is True
        assert data["order_index"] == 0

    def test_texto_pode_ficar_vazio(self):
        # Alternativa só com figura: texto vazio é aceito (a regra "texto ou
        # imagem" fica em QuestionCreateSerializer.validate_options).
        s = OptionSerializer(data={"text": ""})
        assert s.is_valid(), s.errors


@pytest.mark.django_db
class TestDisciplineSerializer:
    def test_serialize_discipline(self):
        disc = DisciplineFactory(name="Português")
        data = DisciplineSerializer(disc).data
        assert data["name"] == "PORTUGUÊS"
        assert data["is_active"] is True
        assert "id" in data

    def test_deserialize_discipline(self):
        data = {"name": "Matemática", "is_active": True}
        s = DisciplineSerializer(data=data)
        assert s.is_valid(), s.errors

    def test_name_required(self):
        s = DisciplineSerializer(data={"is_active": True})
        assert not s.is_valid()
        assert "name" in s.errors


@pytest.mark.django_db
class TestQuizNatureSerializer:
    def test_serialize_nature(self):
        nature = QuizNatureFactory(name="Concurso")
        data = QuizNatureSerializer(nature).data
        assert data["name"] == "CONCURSO"
        assert "color" in data
        assert "id" in data

    def test_deserialize_nature(self):
        data = {"name": "ENEM", "color": "#ff0000", "is_active": True}
        s = QuizNatureSerializer(data=data)
        assert s.is_valid(), s.errors

    def test_name_required(self):
        s = QuizNatureSerializer(data={"color": "#000000"})
        assert not s.is_valid()
        assert "name" in s.errors


@pytest.mark.django_db
class TestQuestionSerializer:
    def test_serialize_question(self):
        q = QuestionFactory()
        data = QuestionSerializer(q).data
        assert data["text"] == q.text
        assert data["is_active"] is True
        assert "options" in data
        assert len(data["options"]) == 4

    def test_includes_discipline_name(self):
        disc = DisciplineFactory(name="Física")
        q = QuestionFactory(discipline=disc)
        data = QuestionSerializer(q).data
        assert data["discipline_name"] == "FÍSICA"

    def test_includes_nature_name(self):
        nature = QuizNatureFactory(name="CESPE")
        q = QuestionFactory(nature=nature)
        data = QuestionSerializer(q).data
        assert data["nature_name"] == "CESPE"


@pytest.mark.django_db
class TestQuestionCreateSerializer:
    def test_valid_multiple_choice(self):
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        data = {
            "text": "What is 2+2?",
            "type": "multiple_choice",
            "nature": str(nature.pk),
            "discipline": str(disc.pk),
            "banca": str(BancaFactory().pk),
            "options": [
                {"text": "3", "is_correct": False, "order_index": 0},
                {"text": "4", "is_correct": True, "order_index": 1},
                {"text": "5", "is_correct": False, "order_index": 2},
                {"text": "6", "is_correct": False, "order_index": 3},
            ],
        }
        s = QuestionCreateSerializer(data=data)
        assert s.is_valid(), s.errors

    def test_text_required(self):
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        data = {
            "type": "multiple_choice",
            "nature": str(nature.pk),
            "discipline": str(disc.pk),
            "options": [],
        }
        s = QuestionCreateSerializer(data=data)
        assert not s.is_valid()
        assert "text" in s.errors

    def test_invalid_nature_uuid(self):
        disc = DisciplineFactory()
        data = {
            "text": "Test?",
            "type": "multiple_choice",
            "nature": "00000000-0000-0000-0000-000000000000",
            "discipline": str(disc.pk),
            "options": [],
        }
        s = QuestionCreateSerializer(data=data)
        assert not s.is_valid()


@pytest.mark.django_db
class TestQuizSerializer:
    def test_serialize_quiz(self):
        quiz = QuizFactory(title="Test Quiz")
        data = QuizSerializer(quiz).data
        assert data["title"] == "TEST QUIZ"
        assert data["status"] == "draft"
        assert "id" in data

    def test_includes_question_count(self):
        from quizzes.models import QuizDiscipline
        quiz = QuizFactory()
        disc = DisciplineFactory()
        QuizDiscipline.objects.create(quiz=quiz, discipline=disc, question_count=3)
        data = QuizSerializer(quiz).data
        assert data["question_count"] == 3
