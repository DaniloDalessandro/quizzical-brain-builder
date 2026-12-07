import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("whatsapp", "0002_alter_evolutionconfig_options_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="whatsappmessage",
            name="parts",
            field=models.JSONField(blank=True, default=list, verbose_name="Partes da mensagem"),
        ),
        migrations.AddField(
            model_name="whatsappmessage",
            name="parts_sent",
            field=models.PositiveSmallIntegerField(
                default=0,
                help_text="Numa nova tentativa, o envio continua da proxima parte (nao repete o que ja foi).",
                verbose_name="Partes ja enviadas",
            ),
        ),
        migrations.CreateModel(
            name="WhatsAppMedia",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("file_name", models.CharField(max_length=255, verbose_name="Nome do arquivo")),
                ("content_type", models.CharField(max_length=100, verbose_name="Tipo")),
                ("size", models.PositiveIntegerField(verbose_name="Tamanho (bytes)")),
                ("data", models.BinaryField(verbose_name="Conteudo")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="Criado em")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="Atualizado em")),
                ("created_by", models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                    related_name="+", to=settings.AUTH_USER_MODEL, verbose_name="Criado por",
                )),
                ("updated_by", models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                    related_name="+", to=settings.AUTH_USER_MODEL, verbose_name="Atualizado por",
                )),
            ],
            options={
                "verbose_name": "Midia WhatsApp",
                "verbose_name_plural": "Midias WhatsApp",
                "db_table": "whatsapp_media",
                "ordering": ["-created_at"],
            },
        ),
    ]
