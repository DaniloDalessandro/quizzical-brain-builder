# Generated manually - adds account_deleted to AuditLog.action choices

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0029_user_signup_plan"),
    ]

    operations = [
        migrations.AlterField(
            model_name="auditlog",
            name="action",
            field=models.CharField(
                choices=[
                    ("quiz_created", "Quiz criado"),
                    ("quiz_updated", "Quiz editado"),
                    ("quiz_deleted", "Quiz removido"),
                    ("quiz_published", "Quiz publicado"),
                    ("question_created", "Pergunta criada"),
                    ("question_updated", "Pergunta editada"),
                    ("question_deleted", "Pergunta excluída"),
                    ("participation_started", "Participação iniciada"),
                    ("participation_finished", "Participação finalizada"),
                    ("invite_sent", "Convite enviado"),
                    ("login", "Login realizado"),
                    ("register", "Cadastro efetuado"),
                    ("ranking_updated", "Ranking atualizado"),
                    ("user_created", "Usuário criado"),
                    ("user_status_updated", "Status do usuário alterado"),
                    ("user_role_updated", "Papel do usuário alterado"),
                    ("user_password_reset", "Senha redefinida"),
                    ("account_deleted", "Conta excluída pelo usuário"),
                ],
                db_index=True,
                max_length=50,
            ),
        ),
    ]
