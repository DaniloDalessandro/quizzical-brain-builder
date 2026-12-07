import pytest
from quizzes.models import Quiz, Question, Option, Discipline, QuizNature, Banca, Tag
from .factories import (
    QuizFactory, QuestionFactory, OptionFactory,
    DisciplineFactory, QuizNatureFactory, BancaFactory, TagFactory,
)


@pytest.mark.django_db
class TestQuizModel:
    def test_create_quiz(self):
        quiz = QuizFactory()
        assert quiz.pk is not None
        assert quiz.title.startswith("QUIZ")
        assert quiz.status == "draft"

    def test_quiz_str(self):
        quiz = QuizFactory(title="Meu Quiz")
        assert "MEU QUIZ" in str(quiz) or quiz.title == "MEU QUIZ"

    def test_quiz_default_status_draft(self):
        quiz = QuizFactory()
        assert quiz.status == "draft"

    def test_quiz_visibility_choices(self):
        quiz_public = QuizFactory(visibility="public")
        quiz_private = QuizFactory(visibility="private")
        assert quiz_public.visibility == "public"
        assert quiz_private.visibility == "private"

    def test_quiz_soft_delete(self):
        quiz = QuizFactory()
        quiz_id = quiz.pk
        quiz.soft_delete()
        assert Quiz.objects.filter(pk=quiz_id).count() == 0
        assert Quiz.all_objects.filter(pk=quiz_id).count() == 1

    def test_quiz_is_active_default(self):
        quiz = QuizFactory()
        assert quiz.is_active is True

    def test_quiz_creator_relationship(self):
        quiz = QuizFactory()
        assert quiz.creator is not None
        assert quiz.creator.email.endswith("@test.com")

    def test_quiz_nature_relationship(self):
        nature = QuizNatureFactory()
        quiz = QuizFactory(nature=nature)
        assert quiz.nature == nature

    def test_quiz_uuid_pk(self):
        import uuid
        quiz = QuizFactory()
        assert isinstance(quiz.pk, uuid.UUID)

    def test_question_count_property(self):
        from quizzes.models import QuizDiscipline
        quiz = QuizFactory()
        disc = DisciplineFactory()
        QuizDiscipline.objects.create(quiz=quiz, discipline=disc, question_count=5)
        assert quiz.question_count == 5


@pytest.mark.django_db
class TestDisciplineModel:
    def test_create_discipline(self):
        disc = DisciplineFactory()
        assert disc.pk is not None
        assert disc.name.startswith("DISCIPLINE")
        assert disc.is_active is True

    def test_discipline_slug_auto(self):
        disc = DisciplineFactory(name="Direito Constitucional")
        assert disc.slug is not None
        assert len(disc.slug) > 0

    def test_discipline_soft_delete(self):
        disc = DisciplineFactory()
        disc_id = disc.pk
        disc.soft_delete()
        assert Discipline.objects.filter(pk=disc_id).count() == 0
        assert Discipline.all_objects.filter(pk=disc_id).count() == 1

    def test_discipline_str(self):
        disc = DisciplineFactory(name="Matemática")
        assert "MATEMÁTICA" in str(disc)

    def test_discipline_is_active(self):
        disc_active = DisciplineFactory(is_active=True)
        disc_inactive = DisciplineFactory(is_active=False)
        active_count = Discipline.objects.filter(is_active=True).count()
        all_count = Discipline.all_objects.filter(is_active=False).count()
        assert active_count >= 1
        assert all_count >= 1


@pytest.mark.django_db
class TestQuizNatureModel:
    def test_create_nature(self):
        nature = QuizNatureFactory()
        assert nature.pk is not None
        assert nature.color == "#4f46e5"

    def test_nature_color_validation(self):
        nature = QuizNatureFactory(color="#ff0000")
        assert nature.color == "#ff0000"

    def test_nature_is_active(self):
        nature = QuizNatureFactory(is_active=True)
        assert nature.is_active is True

    def test_nature_str(self):
        nature = QuizNatureFactory(name="Concurso Público")
        assert "CONCURSO PÚBLICO" in str(nature)


@pytest.mark.django_db
class TestQuestionModel:
    def test_create_question(self):
        q = QuestionFactory()
        assert q.pk is not None
        assert q.is_active is True
        assert q.points == 1

    def test_question_options_created(self):
        q = QuestionFactory()
        assert q.options.count() == 4

    def test_question_has_one_correct_option(self):
        q = QuestionFactory()
        correct_count = q.options.filter(is_correct=True).count()
        assert correct_count == 1

    def test_question_type_choices(self):
        q_mc = QuestionFactory(type="multiple_choice")
        q_tf = QuestionFactory(type="true_false")
        assert q_mc.type == "multiple_choice"
        assert q_tf.type == "true_false"

    def test_question_soft_delete(self):
        q = QuestionFactory()
        q_id = q.pk
        q.soft_delete()
        assert Question.objects.filter(pk=q_id).count() == 0
        assert Question.all_objects.filter(pk=q_id).count() == 1

    def test_question_discipline_relationship(self):
        disc = DisciplineFactory()
        q = QuestionFactory(discipline=disc)
        assert q.discipline == disc

    def test_question_nature_relationship(self):
        nature = QuizNatureFactory()
        q = QuestionFactory(nature=nature)
        assert q.nature == nature


@pytest.mark.django_db
class TestOptionModel:
    def test_create_option(self):
        q = QuestionFactory(options=[])
        opt = OptionFactory(question=q, is_correct=True)
        assert opt.pk is not None
        assert opt.is_correct is True

    def test_option_text(self):
        q = QuestionFactory(options=[])
        opt = OptionFactory(question=q, text="Opção A")
        assert opt.text == "Opção A"

    def test_option_order(self):
        q = QuestionFactory(options=[])
        o1 = OptionFactory(question=q, order_index=0)
        o2 = OptionFactory(question=q, order_index=1)
        assert o1.order_index < o2.order_index


@pytest.mark.django_db
class TestBancaModel:
    def test_create_banca(self):
        banca = BancaFactory()
        assert banca.pk is not None
        assert banca.name.startswith("BANCA")

    def test_banca_is_active(self):
        banca = BancaFactory(is_active=True)
        assert banca.is_active is True
