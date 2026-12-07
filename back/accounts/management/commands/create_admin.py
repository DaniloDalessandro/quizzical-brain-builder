import os
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model


class Command(BaseCommand):
    help = 'Create default admin user if none exists'

    def handle(self, *args, **options):
        User = get_user_model()
        email = os.environ.get('ADMIN_EMAIL', 'admin@admin.com')
        password = os.environ.get('ADMIN_PASSWORD', '')

        if User.objects.filter(email=email).exists():
            self.stdout.write(f'Admin {email} already exists, skipping.')
            return
        if not password:
            # Sem senha padrão no código (repositório público).
            self.stdout.write(self.style.WARNING('ADMIN_PASSWORD não definido: admin não criado.'))
            return

        from accounts.models import Profile, UserRole
        u = User.objects.create_superuser(email=email, password=password, username='admin')
        Profile.objects.create(user=u, first_name='Admin', last_name='NexusIA')
        UserRole.objects.create(user=u, role='admin')
        self.stdout.write(self.style.SUCCESS(f'Admin {email} created successfully.'))
