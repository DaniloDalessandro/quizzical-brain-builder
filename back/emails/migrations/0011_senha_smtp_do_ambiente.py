"""
Passa a senha do SMTP a vir do ambiente, nos bancos que ja existem.

As migrations 0001 e 0005 traziam a senha escrita no codigo. Elas foram
corrigidas para ler EMAIL_HOST_PASSWORD, mas isso so vale para banco novo:
quem ja rodou tem a senha antiga gravada na tabela. Esta migration alinha
o registro ao ambiente.

Importante: corrigir os arquivos NAO tira a senha antiga do historico do
git. Ela precisa ser rotacionada no provedor (Hostinger) e a nova
colocada em EMAIL_HOST_PASSWORD. Enquanto isso nao acontecer, considere a
senha antiga como vazada.

Se EMAIL_HOST_PASSWORD nao estiver definida, esta migration nao mexe em
nada: apagar a senha que esta funcionando seria pior do que deixa-la.
"""
from decouple import config
from django.db import migrations

SMTP_PASSWORD = config("EMAIL_HOST_PASSWORD", default="")


def sincronizar(apps, schema_editor):
    if not SMTP_PASSWORD:
        return
    EmailProvider = apps.get_model("emails", "EmailProvider")
    EmailProvider.objects.filter(provider_type="smtp").exclude(
        smtp_password=SMTP_PASSWORD,
    ).update(smtp_password=SMTP_PASSWORD)


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0010_automacoes_novas"),
    ]

    operations = [
        # Sem reverse: nao existe "senha anterior" para restaurar, e nao
        # queremos gravar senha nenhuma de volta no codigo.
        migrations.RunPython(sincronizar, migrations.RunPython.noop),
    ]
