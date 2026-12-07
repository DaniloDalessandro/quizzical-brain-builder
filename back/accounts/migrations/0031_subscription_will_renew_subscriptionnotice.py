import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def pix_nao_renova(apps, schema_editor):
    """Assinaturas Pix já existentes não renovam sozinhas."""
    Subscription = apps.get_model('accounts', 'Subscription')
    Subscription.objects.filter(gateway='stripe_pix').update(will_renew=False)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0030_alter_auditlog_action'),
    ]

    operations = [
        migrations.AddField(
            model_name='subscription',
            name='will_renew',
            field=models.BooleanField(
                default=True,
                help_text='Falso no Pix (pagamento único) e quando a renovação foi cancelada '
                          'no cartão ou na loja. Só quem não renova recebe os avisos de vencimento.',
                verbose_name='Renova automaticamente',
            ),
        ),
        migrations.RunPython(pix_nao_renova, migrations.RunPython.noop),
        migrations.CreateModel(
            name='SubscriptionNotice',
            fields=[
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Criado em')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='Atualizado em')),
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('kind', models.CharField(
                    choices=[('welcome', 'Boas-vindas ao Premium'), ('expiring', 'Aviso de vencimento')],
                    max_length=20, verbose_name='Tipo',
                )),
                ('days_before', models.PositiveSmallIntegerField(
                    default=0,
                    help_text='Marco do aviso de vencimento (15, 10, 5, 2 ou 1). Zero nas boas-vindas.',
                    verbose_name='Dias antes do fim',
                )),
                ('period_ends_at', models.DateTimeField(verbose_name='Fim do período avisado')),
                ('email_sent', models.BooleanField(default=False, verbose_name='E-mail enviado')),
                ('email_error', models.TextField(blank=True, verbose_name='Erro no envio do e-mail')),
                ('created_by', models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL, verbose_name='Criado por',
                )),
                ('subscription', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE, related_name='notices',
                    to='accounts.subscription', verbose_name='Assinatura',
                )),
                ('updated_by', models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL, verbose_name='Atualizado por',
                )),
            ],
            options={
                'verbose_name': 'Aviso de assinatura',
                'verbose_name_plural': 'Avisos de assinatura',
                'db_table': 'accounts_subscription_notice',
                'ordering': ['-created_at'],
                'constraints': [
                    models.UniqueConstraint(
                        fields=('subscription', 'kind', 'days_before', 'period_ends_at'),
                        name='uniq_subscription_notice',
                    ),
                ],
            },
        ),
    ]
