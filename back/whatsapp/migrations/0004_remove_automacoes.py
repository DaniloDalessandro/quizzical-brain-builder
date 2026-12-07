"""
Remove as automacoes de WhatsApp, que nunca chegaram a funcionar.

As 11 linhas de `whatsapp_automation` eram cascas criadas de uma vez pelo
endpoint `seed` do ViewSet: inativas, sem template, sem mensagem e com
zero execucoes. E o caminho estava desligado nas duas pontas — a task
`trigger_automation_task` nao era chamada por signal, view nem outra
task, entao nenhuma mensagem do tipo "automacao" jamais foi criada
(conferido: 0 linhas em WhatsAppMessage com automation preenchida).

Os eventos que isso prometia cobrir (boas-vindas, recuperacao de senha,
convite de simulado) ja saem de verdade pelas automacoes de e-mail.
"""

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('whatsapp', '0003_whatsapp_media_parts'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='whatsappmessage',
            name='automation',
        ),
        migrations.DeleteModel(
            name='WhatsAppAutomation',
        ),
    ]
