from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0004_profile_city_state'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='google_id',
            field=models.CharField(blank=True, max_length=255, null=True, unique=True, verbose_name='Google ID'),
        ),
        migrations.AlterField(
            model_name='profile',
            name='cpf',
            field=models.CharField(
                blank=True,
                max_length=14,
                null=True,
                unique=True,
                verbose_name='CPF',
            ),
        ),
    ]
