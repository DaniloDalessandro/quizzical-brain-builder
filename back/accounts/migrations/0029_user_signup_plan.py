from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0028_delete_account'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='signup_plan',
            field=models.CharField(
                blank=True,
                choices=[
                    ('free',      'Grátis'),
                    ('monthly',   'Mensal'),
                    ('quarterly', 'Trimestral'),
                    ('yearly',    'Anual'),
                ],
                default='',
                help_text='Plano selecionado pelo usuário durante o cadastro. Vazio = legado (acesso completo via trial).',
                max_length=20,
                verbose_name='Plano escolhido no cadastro',
            ),
        ),
    ]
