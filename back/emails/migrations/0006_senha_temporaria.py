"""
Cria o e-mail de senha temporaria, que faltava.

Quando um admin redefine a senha de alguem, ou cria um usuario sem digitar
senha, o backend gerava uma senha e disparava a automacao `new_admin`. Duas
coisas erradas de uma vez: o template do new_admin tem como assunto
"Voce agora e administrador" e nao renderiza `senha_temp` em lugar nenhum.
Resultado: a pessoa tinha a senha trocada, recebia um e-mail dizendo que
virou administrador, sem a senha, e perdia o acesso.

Este e o template que aquele fluxo precisava: diz o que aconteceu e mostra
a senha. O `new_admin` volta a ser usado so na promocao de verdade, pelo
UserRoleManageView.

Segue o layout dos outros templates reusando os helpers da 0002 (mesmo
caminho que a 0003 ja usa), inclusive o rodape `<div class="ft">`.
"""
import importlib

from django.db import migrations

_mod = importlib.import_module("emails.migrations.0002_update_templates")
_html = _mod._html
_header = _mod._header
_footer = _mod._footer
MUTED = _mod.MUTED

SLUG = "senha_temporaria"
EVENTO = "temp_password"


def _make_senha_temporaria() -> str:
    body = _header("Senha de acesso", "Uma senha temporaria foi definida para a sua conta", "🔑")
    body += f"""<div class="bd">
  <p class="greeting">Olá, {{{{nome}}}}!</p>
  <p>Um administrador definiu uma <strong>senha temporária</strong> para a sua conta no NexusIA. Use os dados abaixo para entrar.</p>

  <div class="link-box" style="text-align:left">
    <strong>E-mail:</strong> {{{{email}}}}<br/>
    <strong>Senha temporária:</strong> {{{{senha_temp}}}}
  </div>

  <div class="alert alert-warn">
    🔒 Troque esta senha no primeiro acesso, em <strong>Perfil &rsaquo; Alterar senha</strong>.
  </div>

  <div class="btn-wrap">
    <a class="btn" href="{{{{link_login}}}}">Entrar na plataforma →</a>
  </div>

  <hr class="div"/>

  <p style="font-size:14px;color:{MUTED}"><strong>Não esperava este e-mail?</strong> Fale com o suporte antes de entrar: alguém com acesso administrativo alterou a sua senha.</p>

  <hr class="div"/>
  <div class="notice">Nunca compartilhe esta senha. O NexusIA nunca pedirá sua senha por e-mail ou telefone.</div>
</div>"""
    body += _footer()
    return _html("Senha de acesso | NexusIA", "Uma senha temporaria foi definida para a sua conta", body)


TEXTO = (
    "Ola, {{nome}}!\n\n"
    "Um administrador definiu uma senha temporaria para a sua conta no NexusIA.\n\n"
    "E-mail: {{email}}\n"
    "Senha temporaria: {{senha_temp}}\n\n"
    "Entre em {{link_login}} e troque a senha no primeiro acesso, em Perfil > Alterar senha.\n\n"
    "Nao esperava este e-mail? Fale com o suporte antes de entrar.\n"
)


def criar(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")

    tpl, _ = EmailTemplate.objects.get_or_create(
        slug=SLUG,
        defaults={
            "name": "Senha temporaria",
            "category": "auth",
            "subject": "🔑 Sua senha de acesso | NexusIA",
            "description": "Enviado quando um admin define ou redefine a senha de um usuario.",
            "html_content": _make_senha_temporaria(),
            "text_content": TEXTO,
            "variables": ["nome", "email", "senha_temp", "link_login"],
            "language": "pt-BR",
            "status": "active",
            "is_system": True,
        },
    )
    # Mantem o conteudo alinhado se o template ja existir de uma execucao anterior.
    EmailTemplate.objects.filter(pk=tpl.pk).update(
        html_content=_make_senha_temporaria(),
        text_content=TEXTO,
        status="active",
    )

    auto, _ = EmailAutomation.objects.get_or_create(
        event=EVENTO,
        defaults={
            "name": "Senha temporaria definida pelo admin",
            "template": tpl,
            "status": "active",
        },
    )
    EmailAutomation.objects.filter(pk=auto.pk).update(status="active", template_id=tpl.pk)


def desfazer(apps, schema_editor):
    apps.get_model("emails", "EmailAutomation").objects.filter(event=EVENTO).delete()
    apps.get_model("emails", "EmailTemplate").objects.filter(slug=SLUG).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0005_ensure_boas_vindas_automation"),
    ]

    operations = [
        migrations.RunPython(criar, desfazer),
    ]
