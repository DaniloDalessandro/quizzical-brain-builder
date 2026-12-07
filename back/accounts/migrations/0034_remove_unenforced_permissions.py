"""
Remove do catalogo as permissoes que nenhuma view verifica.

`view_all_reports`, `add_user`, `change_user`, `delete_user` e `view_user`
foram semeadas pela 0018 e apareciam na tela de Permissoes, mas nenhum
`perm_required(...)` nem `user_has_perm(...)` as consulta: os endpoints de
gestao de usuarios usam a classe `IsAdmin`, que olha o papel, nao a
permissao. Na pratica eram interruptores que nao ligavam nada.

Apagar a Permission leva junto as linhas de RolePermission (on_delete=CASCADE).
"""
from django.db import migrations

_OBSOLETE = [
    "view_all_reports",
    "add_user",
    "change_user",
    "delete_user",
    "view_user",
]


def remove_obsolete(apps, schema_editor):
    Permission = apps.get_model("accounts", "Permission")
    Permission.objects.filter(codename__in=_OBSOLETE).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0033_papel_para_quem_entrou_sem_nenhum"),
    ]

    operations = [
        # Sem reverse: recriar permissao que nao protege nada so traria o
        # problema de volta.
        migrations.RunPython(remove_obsolete, migrations.RunPython.noop),
    ]
