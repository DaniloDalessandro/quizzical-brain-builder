import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0026_user_trial_ends_at'),
    ]

    operations = [
        migrations.CreateModel(
            name='Subscription',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('status', models.CharField(
                    choices=[
                        ('active',    'Ativa'),
                        ('cancelled', 'Cancelada'),
                        ('expired',   'Expirada'),
                        ('pending',   'Pendente'),
                    ],
                    default='pending',
                    max_length=20,
                    verbose_name='Status',
                )),
                ('plan', models.CharField(
                    blank=True,
                    max_length=50,
                    verbose_name='Plano',
                    help_text='Identificador do plano (ex: monthly, semiannual, annual)',
                )),
                ('starts_at', models.DateTimeField(
                    null=True, blank=True,
                    verbose_name='Início da assinatura',
                )),
                ('ends_at', models.DateTimeField(
                    null=True, blank=True,
                    verbose_name='Fim da assinatura',
                )),
                ('gateway', models.CharField(
                    blank=True,
                    max_length=50,
                    verbose_name='Gateway de pagamento',
                    help_text='Ex: stripe, pagarme, manual',
                )),
                ('gateway_subscription_id', models.CharField(
                    blank=True,
                    max_length=255,
                    verbose_name='ID da assinatura no gateway',
                )),
                ('notes', models.TextField(
                    blank=True,
                    verbose_name='Observações',
                    help_text='Uso interno: ativações manuais, suporte, etc.',
                )),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Criado em')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='Atualizado em')),
                ('user', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='subscriptions',
                    to=settings.AUTH_USER_MODEL,
                    verbose_name='Usuário',
                )),
            ],
            options={
                'verbose_name': 'Assinatura',
                'verbose_name_plural': 'Assinaturas',
                'db_table': 'accounts_subscription',
                'ordering': ['-created_at'],
            },
        ),
    ]
