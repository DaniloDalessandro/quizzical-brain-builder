"""
Tira o rodape proprio dos templates semeados.

Os templates criados pelas migrations 0002/0003 terminam com um bloco
`<div class="ft">` com marca, site, e-mail de suporte e "(c) ANO NexusIA".
Desde que a assinatura padrao passou a ser aplicada no envio
(emails/signature.py), esse bloco virou um segundo rodape: o e-mail sai
com a mesma informacao duas vezes, e com o ano fixo da epoca da migration.

Atingidos: boas_vindas, recuperacao_senha, convite_simulado, novo_admin e
informacoes.

O bloco nao tem div aninhada, entao o recorte ate o primeiro </div> e
exato. A migration so grava quando o resultado continua fechando o
documento, para nao deixar HTML quebrado em nenhum caso.

As regras CSS da classe `.ft` ficam onde estao: nao custam nada, e mexer
em CSS por regex arriscaria os cinco e-mails de uma vez.
"""
import re

from django.db import migrations

BLOCO_RODAPE = re.compile(r'<div class="ft">.*?</div>\s*', re.DOTALL)


def remover(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")

    for tpl in EmailTemplate.objects.all():
        html = tpl.html_content or ""
        if 'class="ft"' not in html:
            continue
        limpo = BLOCO_RODAPE.sub("", html)
        # Rede de seguranca: se o recorte desfigurou o documento, nao grava.
        if not limpo.rstrip().endswith("</html>"):
            continue
        if limpo == html:
            continue
        tpl.html_content = limpo
        tpl.save(update_fields=["html_content"])


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0011_senha_smtp_do_ambiente"),
    ]

    operations = [
        # Sem reverse: devolver o rodape seria recriar a duplicacao.
        migrations.RunPython(remover, migrations.RunPython.noop),
    ]
