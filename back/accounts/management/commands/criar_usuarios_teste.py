"""Cria (ou atualiza) as contas fixas de teste da HML: 2 gratuitas, 2 pagas e 1 admin.

Só roda em homologação (SENTRY_ENVIRONMENT=homologation). A senha vem do secret
HML_TEST_USERS_PASSWORD. Sem ele, as contas recebem uma senha aleatória (ninguém
entra): o repositório é público, então nenhuma senha fica escrita no código.
Idempotente: a cada deploy garante que as contas existem, com a senha e o plano certos.
As contas não têm CPF (o campo é opcional no modelo).
"""
import os
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.contas_teste_hml import DOMINIO_CONTAS_TESTE, eh_hml
from accounts.models import Profile, Subscription, User, UserRole

DOMINIO = DOMINIO_CONTAS_TESTE
CONTAS = [
    # (e-mail,                         nome,     sobrenome,  paga)
    (f'teste.gratis1@{DOMINIO}', 'Teste', 'Gratis 1', False),
    (f'teste.gratis2@{DOMINIO}', 'Teste', 'Gratis 2', False),
    (f'teste.pago1@{DOMINIO}',   'Teste', 'Pago 1',   True),
    (f'teste.pago2@{DOMINIO}',   'Teste', 'Pago 2',   True),
]
# Admin de teste: cadastros do painel (disciplinas, questões com imagem) em HML.
# Mesmo domínio: o login dessas contas só é aceito na HML.
ADMIN = (f'teste.admin@{DOMINIO}', 'Teste', 'Admin')
NOTA_ASSINATURA = 'Conta de teste da HML (criar_usuarios_teste)'


class Command(BaseCommand):
    help = 'Cria/atualiza 2 contas gratuitas, 2 pagas e 1 admin de teste (somente HML).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--forcar', action='store_true',
            help='Roda fora da HML; só funciona com DEBUG=True (desenvolvimento local).',
        )

    def handle(self, *args, **options):
        # Trava dupla: SENTRY_ENVIRONMENT=homologation e FRONTEND_URL em hml.*
        # --forcar só vale em desenvolvimento local (DEBUG=True), nunca em servidor.
        if not eh_hml() and not (options['forcar'] and settings.DEBUG):
            raise CommandError(
                'Só roda em HML (SENTRY_ENVIRONMENT=homologation e FRONTEND_URL em hml.*). '
                f'Agora: SENTRY_ENVIRONMENT={os.environ.get("SENTRY_ENVIRONMENT") or "vazio"}, '
                f'FRONTEND_URL={settings.FRONTEND_URL}.'
            )

        senha = os.environ.get('HML_TEST_USERS_PASSWORD', '')
        if not senha:
            senha = secrets.token_urlsafe(32)
            self.stdout.write(self.style.WARNING(
                'HML_TEST_USERS_PASSWORD não definido: contas de teste com senha aleatória (sem login).'
            ))

        for email, nome, sobrenome, paga in CONTAS:
            with transaction.atomic():
                self._garantir(email, nome, sobrenome, paga, senha)
        with transaction.atomic():
            email, nome, sobrenome = ADMIN
            user = self._garantir(email, nome, sobrenome, False, senha, mostrar=False)
            UserRole.objects.get_or_create(
                user=user, role=UserRole.ROLE_ADMIN,
                defaults={'created_by': user, 'updated_by': user},
            )
            self.stdout.write(f'Admin de teste: {email}')

    def _garantir(self, email, nome, sobrenome, paga, senha, mostrar=True):
        user = User.objects.filter(email__iexact=email).first()
        criada = user is None
        if criada:
            user = User.objects.create_user(
                email=email, username=email, password=senha,
                first_name=nome, last_name=sobrenome,
            )
        else:
            user.set_password(senha)
            user.is_active = True
            user.save(update_fields=['password', 'is_active'])

        Profile.objects.get_or_create(
            user=user,
            defaults={'first_name': nome, 'last_name': sobrenome, 'created_by': user, 'updated_by': user},
        )
        UserRole.objects.get_or_create(
            user=user, role=UserRole.ROLE_PARTICIPANT,
            defaults={'created_by': user, 'updated_by': user},
        )

        agora = timezone.now()
        ativas = user.subscriptions.filter(status=Subscription.STATUS_ACTIVE, ends_at__gt=agora)
        if paga and not ativas.exists():
            Subscription.objects.create(
                user=user, status=Subscription.STATUS_ACTIVE, plan='annual',
                starts_at=agora, ends_at=agora + timedelta(days=365 * 5),
                gateway='manual', notes=NOTA_ASSINATURA,
            )
        elif not paga:
            # Conta gratuita volta a ser gratuita mesmo se alguém assinou num teste.
            ativas.update(status=Subscription.STATUS_CANCELLED)

        if mostrar:
            plano = 'paga' if paga else 'gratuita'
            self.stdout.write(f'{"Criada" if criada else "Atualizada"}: {email} ({plano})')
        return user
