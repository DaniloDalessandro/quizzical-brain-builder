import factory
from django.utils.text import slugify
from quizzes.models import (
    Quiz, Question, Option, Discipline, QuizNature, Banca, Tag,
    QuizQuestion, QuizDiscipline,
)
from accounts.tests.factories import UserFactory


class QuizNatureFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = QuizNature

    name = factory.Sequence(lambda n: f"Nature {n}")
    color = "#4f46e5"
    is_active = True


class DisciplineFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Discipline

    name = factory.Sequence(lambda n: f"Discipline {n}")
    slug = factory.LazyAttribute(lambda o: slugify(o.name))
    is_active = True


class BancaFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Banca

    name = factory.Sequence(lambda n: f"Banca {n}")
    sigla = factory.Sequence(lambda n: f"B{n}")
    is_active = True


class TagFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Tag

    name = factory.Sequence(lambda n: f"tag-{n}")
    color = "#22c55e"
    is_active = True


class QuestionFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Question

    text = factory.Sequence(lambda n: f"Question text {n}?")
    type = "multiple_choice"
    is_active = True
    points = 1
    nature = factory.SubFactory(QuizNatureFactory)
    discipline = factory.SubFactory(DisciplineFactory)
    created_by = factory.SubFactory(UserFactory)
    updated_by = factory.SubFactory(UserFactory)

    @factory.post_generation
    def options(obj, create, extracted, **kwargs):
        if not create:
            return
        if extracted:
            for opt in extracted:
                opt.question = obj
                opt.save()
        else:
            OptionFactory(question=obj, is_correct=True, order_index=0)
            OptionFactory(question=obj, is_correct=False, order_index=1)
            OptionFactory(question=obj, is_correct=False, order_index=2)
            OptionFactory(question=obj, is_correct=False, order_index=3)


class OptionFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Option

    question = factory.SubFactory(QuestionFactory, options=[])
    text = factory.Sequence(lambda n: f"Option {n}")
    is_correct = False
    order_index = factory.Sequence(lambda n: n % 4)


class QuizFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Quiz

    creator = factory.SubFactory(UserFactory)
    title = factory.Sequence(lambda n: f"Quiz {n}")
    description = "Test quiz description"
    status = "draft"
    visibility = "public"
    is_active = True
    nature = factory.SubFactory(QuizNatureFactory)
