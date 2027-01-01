"""Totais exibidos nos cards do painel do administrador (/dashboard)."""
from datetime import timedelta

from django.db.models import Count, Exists, OuterRef, Q
from django.utils import timezone

from accounts.models import Subscription, User, UserRole
from live_quiz.models import LiveQuiz
from study_plans.models import StudyPlan

from .models import Discipline, Participation, Question, Quiz

DIAS_USUARIO_NOVO = 30


def totais_usuarios() -> dict[str, int]:
    """Usuários ativos por plano.

    Pago = assinatura em vigor (mesma regra de ``User.has_active_subscription``).
    Administradores sem assinatura têm acesso livre e por isso não entram nos grátis.
    """
    agora = timezone.now()
    assinatura = Subscription.objects.filter(
        user=OuterRef('pk'), status=Subscription.STATUS_ACTIVE, ends_at__gt=agora,
    )
    papel_admin = UserRole.objects.filter(user=OuterRef('pk'), role='admin')
    return (
        User.objects.filter(is_active=True, deleted_at__isnull=True)
        .annotate(pago=Exists(assinatura), admin=Exists(papel_admin))
        .aggregate(
            total=Count('pk'),
            pagos=Count('pk', filter=Q(pago=True)),
            gratis=Count('pk', filter=Q(pago=False, admin=False, is_superuser=False)),
            novos=Count('pk', filter=Q(date_joined__gte=agora - timedelta(days=DIAS_USUARIO_NOVO))),
        )
    )


def totais_painel() -> dict[str, dict[str, int]]:
    return {
        'usuarios': totais_usuarios(),
        'simulados': Quiz.objects.aggregate(
            total=Count('pk'),
            publicados=Count('pk', filter=Q(status='published')),
        ),
        'participacoes': Participation.objects.aggregate(
            usuarios=Count('user', distinct=True),
            concluidas=Count('pk', filter=Q(completed=True)),
        ),
        'quizzes': LiveQuiz.objects.aggregate(
            total=Count('pk'),
            finalizados=Count('pk', filter=Q(status=LiveQuiz.STATUS_FINISHED)),
        ),
        'perguntas': Question.objects.aggregate(
            total=Count('pk'),
            ativas=Count('pk', filter=Q(is_active=True)),
        ),
        'disciplinas': {'total': Discipline.objects.filter(is_active=True).count()},
        'planos_estudo': {'total': StudyPlan.objects.filter(is_active=True).count()},
    }
