"""
Data migration: atribui avatar padrão a todos os perfis sem avatar_url.
"""

from django.db import migrations

DEFAULT_URL = (
    "https://api.dicebear.com/9.x/avataaars/svg"
    "?seed=Luca&backgroundColor=bbdefb&backgroundType=solid&radius=50"
)


def assign_defaults(apps, schema_editor):
    Profile = apps.get_model("accounts", "Profile")
    Profile.objects.filter(avatar_url__isnull=True).update(avatar_url=DEFAULT_URL)
    Profile.objects.filter(avatar_url="").update(avatar_url=DEFAULT_URL)


def reverse_defaults(apps, schema_editor):
    pass  # não reverte — manter os avatars atribuídos


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0008_alter_auditlog_action_alter_profile_cpf"),
    ]

    operations = [
        migrations.RunPython(assign_defaults, reverse_defaults),
    ]
