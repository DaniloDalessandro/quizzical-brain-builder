"""
Da o papel `participant` a quem ficou sem nenhum.

O cadastro por formulario cria o papel no RegisterSerializer. O login com
Google criava usuario e perfil e esquecia o papel. Como toda permissao vem
do papel, quem nasceu pelo Google ficou sem acesso ao banco de questoes e
aos recursos de IA (o resto da plataforma funcionava, por isso passou).

As views do Google foram corrigidas e tambem consertam no proximo login.
Esta migration resolve quem nao vai logar logo.

So mexe em quem tem ZERO papeis: nao altera admin, criador nem participante
ja existente. `participant` e o mesmo papel que o cadastro normal atribui,
entao e o padrao de qualquer conta.
"""
from django.db import migrations


def atribuir(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    UserRole = apps.get_model("accounts", "UserRole")

    sem_papel = User.objects.filter(roles__isnull=True)
    novos = [
        UserRole(user=u, role="participant", created_by=u, updated_by=u)
        for u in sem_papel
    ]
    if novos:
        UserRole.objects.bulk_create(novos, ignore_conflicts=True)


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0032_voucher"),
    ]

    operations = [
        # Sem reverse: tirar o papel devolveria as contas ao estado quebrado.
        migrations.RunPython(atribuir, migrations.RunPython.noop),
    ]
