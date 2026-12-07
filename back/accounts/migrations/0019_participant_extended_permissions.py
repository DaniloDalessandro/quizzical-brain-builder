"""
Migration 0019: Extend participant role with simulator creation and AI access.

Adds to participant:
  - add_simulado    → can create quizzes
  - change_simulado → can edit their own quizzes (add questions, etc.)
  - use_ai_simulado → AI feedback + AI quiz generation
  - view_question   → see question bank when building quizzes
  - invite_simulado → can invite others to their simulados
"""
from django.db import migrations


_NEW_PARTICIPANT_PERMS = [
    "add_simulado",
    "change_simulado",
    "use_ai_simulado",
    "view_question",
    "invite_simulado",
]


def add_participant_perms(apps, schema_editor):
    Permission = apps.get_model('accounts', 'Permission')
    RolePermission = apps.get_model('accounts', 'RolePermission')

    for codename in _NEW_PARTICIPANT_PERMS:
        perm = Permission.objects.filter(codename=codename).first()
        if perm is None:
            continue
        RolePermission.objects.get_or_create(
            role='participant',
            permission=perm,
        )


def remove_participant_perms(apps, schema_editor):
    Permission = apps.get_model('accounts', 'Permission')
    RolePermission = apps.get_model('accounts', 'RolePermission')

    for codename in _NEW_PARTICIPANT_PERMS:
        perm = Permission.objects.filter(codename=codename).first()
        if perm is None:
            continue
        RolePermission.objects.filter(
            role='participant',
            permission=perm,
        ).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0018_seed_permissions'),
    ]

    operations = [
        migrations.RunPython(add_participant_perms, reverse_code=remove_participant_perms),
    ]
