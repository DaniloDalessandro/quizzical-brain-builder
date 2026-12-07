from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0025_seed_catalogo_cursos_mec_capes'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='trial_ends_at',
            field=models.DateTimeField(
                blank=True,
                null=True,
                verbose_name='Fim do período de teste',
                help_text='Data e hora em que o período de teste gratuito se encerra.',
            ),
        ),
    ]
