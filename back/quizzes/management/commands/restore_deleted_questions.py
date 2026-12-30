from django.core.management.base import BaseCommand
from quizzes.models import Question
from quizzes.unicidade import questoes_com_enunciado


class Command(BaseCommand):
    help = 'Restore all soft-deleted questions'

    def handle(self, *args, **options):
        qs = Question.all_objects.filter(deleted_at__isnull=False)
        count = qs.count()
        if count == 0:
            self.stdout.write('No deleted questions to restore.')
            return
        # Enunciado único: a que já tem outra igual no banco continua excluída.
        restored = 0
        for q in qs.order_by('-deleted_at').only('pk', 'text').iterator():
            if not questoes_com_enunciado(q.text).exists():
                restored += Question.all_objects.filter(pk=q.pk).update(deleted_at=None, is_active=True)
        self.stdout.write(self.style.SUCCESS(f'Restored {restored} question(s), skipped {count - restored} duplicate(s).'))
