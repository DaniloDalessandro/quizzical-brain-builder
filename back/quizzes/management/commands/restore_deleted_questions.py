from django.core.management.base import BaseCommand
from quizzes.models import Question


class Command(BaseCommand):
    help = 'Restore all soft-deleted questions'

    def handle(self, *args, **options):
        qs = Question.all_objects.filter(deleted_at__isnull=False)
        count = qs.count()
        if count == 0:
            self.stdout.write('No deleted questions to restore.')
            return
        qs.update(deleted_at=None, is_active=True)
        self.stdout.write(self.style.SUCCESS(f'Restored {count} question(s).'))
