from django.db import migrations, models
import accounts.models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0015_alter_academicformation_options_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="profile",
            name="whatsapp",
            field=models.CharField(
                max_length=20,
                blank=True,
                validators=[accounts.models.validate_phone],
                verbose_name="WhatsApp",
                help_text="Numero de WhatsApp com DDD (ex: 11999998888)",
            ),
        ),
    ]
