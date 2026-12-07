"""Signals de auditoria para os models do app quizzes."""

from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver

from accounts.audit import get_current_user, log_action_direct


# ── Quiz ──────────────────────────────────────────────────────────────────────

@receiver(post_save, sender='quizzes.Quiz')
def quiz_saved(sender, instance, created, **kwargs):
    user = (instance.created_by if created else instance.updated_by) or get_current_user() or instance.creator
    action = 'quiz_created' if created else (
        'quiz_published' if instance.status == 'published' else 'quiz_updated'
    )
    log_action_direct(
        user=user,
        action=action,
        module='quizzes',
        details=f'"{instance.title}"',
    )


@receiver(post_delete, sender='quizzes.Quiz')
def quiz_deleted(sender, instance, **kwargs):
    log_action_direct(
        user=instance.updated_by or get_current_user() or instance.creator,
        action='quiz_deleted',
        module='quizzes',
        details=f'"{instance.title}"',
    )


# ── Question ──────────────────────────────────────────────────────────────────

@receiver(post_save, sender='quizzes.Question')
def question_saved(sender, instance, created, **kwargs):
    user = instance.created_by if created else instance.updated_by
    action = 'question_created' if created else 'question_updated'
    text_preview = (instance.text or '')[:60]
    log_action_direct(
        user=user,
        action=action,
        module='perguntas',
        details=f'"{text_preview}{"…" if len(instance.text or "") > 60 else ""}"',
    )


# ── Participation ─────────────────────────────────────────────────────────────

@receiver(post_save, sender='quizzes.Participation')
def participation_saved(sender, instance, created, **kwargs):
    if created:
        log_action_direct(
            user=instance.user,
            action='participation_started',
            module='participacao',
            details=f'Quiz: "{instance.quiz.title}"',
        )
    elif instance.completed and instance.end_time is not None:
        log_action_direct(
            user=instance.user,
            action='participation_finished',
            module='participacao',
            details=f'Quiz: "{instance.quiz.title}" - {instance.score} pts',
        )


# ── QuizInvite ────────────────────────────────────────────────────────────────

@receiver(post_save, sender='quizzes.QuizInvite')
def invite_saved(sender, instance, created, **kwargs):
    if created:
        log_action_direct(
            user=instance.created_by if hasattr(instance, 'created_by') else None,
            action='invite_sent',
            module='convites',
            details=f'Para: {instance.email} - Quiz: "{instance.quiz.title}"',
        )
