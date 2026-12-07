"""
Migration 0028: Adiciona campos de exclusão de conta no User e cria AccountDeletion.
"""
import uuid
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0027_subscription"),
    ]

    operations = [
        # 1. Novos campos no User
        migrations.AddField(
            model_name="user",
            name="deleted_at",
            field=models.DateTimeField(
                blank=True,
                null=True,
                verbose_name="Excluído em",
                help_text="Data e hora em que a conta foi excluída pelo usuário.",
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="deletion_reason",
            field=models.CharField(
                blank=True,
                default="",
                max_length=30,
                verbose_name="Motivo da exclusão",
                choices=[
                    ("NOT_USING", "Não estou mais usando o NexusAI"),
                    ("NOT_SATISFIED", "Não estou satisfeito com o aplicativo"),
                    ("PROBLEMS", "Encontrei problemas ou dificuldades no aplicativo"),
                    ("DOES_NOT_MEET_NEEDS", "O aplicativo não atende às minhas necessidades"),
                    ("OTHER", "Outro motivo"),
                ],
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="deletion_reason_detail",
            field=models.TextField(
                blank=True,
                default="",
                verbose_name="Detalhe do motivo",
                help_text="Preenchido quando o motivo for 'OTHER'. Máximo 500 caracteres.",
            ),
        ),
        # 2. Modelo AccountDeletion
        migrations.CreateModel(
            name="AccountDeletion",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                (
                    "original_email",
                    models.EmailField(db_index=True, verbose_name="E-mail original"),
                ),
                (
                    "reason",
                    models.CharField(
                        max_length=30,
                        verbose_name="Motivo",
                        choices=[
                            ("NOT_USING", "Não estou mais usando o NexusAI"),
                            ("NOT_SATISFIED", "Não estou satisfeito com o aplicativo"),
                            ("PROBLEMS", "Encontrei problemas ou dificuldades no aplicativo"),
                            ("DOES_NOT_MEET_NEEDS", "O aplicativo não atende às minhas necessidades"),
                            ("OTHER", "Outro motivo"),
                        ],
                    ),
                ),
                (
                    "reason_detail",
                    models.TextField(blank=True, default="", verbose_name="Detalhe do motivo"),
                ),
                (
                    "deleted_at",
                    models.DateTimeField(verbose_name="Excluído em"),
                ),
                (
                    "user",
                    models.OneToOneField(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="deletion_record",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="Usuário (histórico)",
                    ),
                ),
            ],
            options={
                "verbose_name": "Exclusão de Conta",
                "verbose_name_plural": "Exclusões de Conta",
                "db_table": "accounts_account_deletion",
                "ordering": ["-deleted_at"],
            },
        ),
    ]
