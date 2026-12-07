"""
Garante que exista:
  1. EmailProvider Hostinger SMTP ativo
  2. EmailTemplate boas_vindas ativo
  3. EmailAutomation user_registered → boas_vindas ativa
Idempotente — usa get_or_create / update_or_create.
"""
from decouple import config
from django.db import migrations

# A senha vem do ambiente (EMAIL_HOST_PASSWORD), nunca do codigo.
# Esta migration ja rodou com a senha escrita aqui; ela foi trocada por esta
# leitura e a senha antiga precisa ser rotacionada no provedor, porque
# continua no historico do git.
SMTP_PASSWORD = config("EMAIL_HOST_PASSWORD", default="")

# ATENCAO: o HTML abaixo nunca chega ao banco. A 0001_initial ja cria o
# template boas_vindas, e o get_or_create desta migration (la embaixo) so
# aplica os `defaults` quando o registro nao existe. Quem define o conteudo
# em uso e a 0003_fix_template_dashes. Mantido aqui como historico; nao use
# como referencia do e-mail atual, e nao troque o get_or_create por
# update_or_create sem antes tirar o rodape proprio daqui — hoje a
# assinatura padrao (emails/signature.py) ja adiciona um no envio, e o
# e-mail sairia com dois.
PRIMARY      = "#6366f1"
PRIMARY_DARK = "#4f46e5"
BG           = "#f8fafc"
CARD_BG      = "#ffffff"
TEXT         = "#0f172a"
MUTED        = "#64748b"
BORDER       = "#e2e8f0"

BOAS_VINDAS_HTML = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Bem-vindo ao NexusIA!</title>
<style>
body{{margin:0;padding:0;background:{BG};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}
.wrapper{{width:100%;background:{BG};padding:40px 16px;box-sizing:border-box}}
.card{{max-width:580px;margin:0 auto;background:{CARD_BG};border-radius:16px;border:1px solid {BORDER};overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)}}
.header{{background:linear-gradient(135deg,{PRIMARY} 0%,{PRIMARY_DARK} 100%);padding:32px 40px;text-align:center}}
.logo-text{{color:#fff;font-size:22px;font-weight:700;margin:0}}
.logo-sub{{color:rgba(255,255,255,.75);font-size:13px;margin:4px 0 0}}
.body{{padding:40px}}
.greeting{{font-size:20px;font-weight:700;color:{TEXT};margin:0 0 8px}}
p{{font-size:15px;color:{MUTED};line-height:1.7;margin:0 0 16px}}
.btn{{display:inline-block;background:{PRIMARY};color:#fff!important;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;margin:8px 0 24px}}
.footer{{background:{BG};padding:24px 40px;text-align:center;border-top:1px solid {BORDER}}}
.footer p{{font-size:13px;color:{MUTED};margin:0}}
</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <p class="logo-text">NexusIA</p>
      <p class="logo-sub">Plataforma de simulados inteligentes</p>
    </div>
    <div class="body">
      <p class="greeting">Ola, {{{{nome}}}}! Seja bem-vindo(a)! 🎉</p>
      <p>Estamos muito felizes em ter voce na nossa plataforma. O <strong>NexusIA</strong> e a sua ferramenta de estudos com simulados inteligentes para concursos publicos e certificacoes.</p>
      <p>Com o NexusIA voce pode:</p>
      <ul style="color:{MUTED};font-size:15px;line-height:1.8;padding-left:20px">
        <li>Praticar com simulados personalizados</li>
        <li>Acompanhar seu desempenho em tempo real</li>
        <li>Estudar com planos de estudo gerados por IA</li>
        <li>Competir com outros estudantes no ranking</li>
      </ul>
      <p>Clique no botao abaixo para comecar agora:</p>
      <a href="http://nexusimulator.com/dashboard" class="btn">Acessar minha conta</a>
      <p style="font-size:13px">Seu e-mail de acesso e: <strong>{{{{email}}}}</strong></p>
    </div>
    <div class="footer">
      <p>Voce recebeu este email porque se cadastrou no NexusIA.</p>
      <p style="margin-top:8px">© 2025 NexusIA · support@nexusimulator.com</p>
    </div>
  </div>
</div>
</body>
</html>"""

BOAS_VINDAS_TEXT = (
    "Ola {{nome}}, seja bem-vindo(a) ao NexusIA!\n\n"
    "Sua conta foi criada com sucesso. Acesse sua conta em: http://nexusimulator.com/dashboard\n\n"
    "Seu e-mail de acesso: {{email}}\n\n"
    "Qualquer duvida, entre em contato: support@nexusimulator.com\n"
    "Equipe NexusIA"
)


def seed(apps, schema_editor):
    EmailProvider   = apps.get_model("emails", "EmailProvider")
    EmailTemplate   = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")

    # 1. Provider SMTP Hostinger
    provider, _ = EmailProvider.objects.get_or_create(
        smtp_username="support@nexusimulator.com",
        defaults={
            "name":          "Hostinger SMTP",
            "provider_type": "smtp",
            "is_active":     True,
            "smtp_host":     "smtp.hostinger.com",
            "smtp_port":     587,
            "smtp_use_tls":  True,
            "smtp_password": SMTP_PASSWORD,
            "from_email":    "support@nexusimulator.com",
            "from_name":     "NexusIA",
        },
    )
    # Garante que está ativo. A senha so e sobrescrita quando o ambiente
    # define EMAIL_HOST_PASSWORD: sem isso, apagaria a que ja funciona.
    EmailProvider.objects.filter(pk=provider.pk).update(is_active=True)
    if SMTP_PASSWORD:
        EmailProvider.objects.filter(pk=provider.pk).update(smtp_password=SMTP_PASSWORD)
    # Desativa outros providers
    EmailProvider.objects.exclude(pk=provider.pk).update(is_active=False)

    # 2. Template boas-vindas
    tpl, _ = EmailTemplate.objects.get_or_create(
        slug="boas_vindas",
        defaults={
            "name":         "Boas-vindas",
            "category":     "auth",
            "subject":      "Bem-vindo ao NexusIA! 🎉",
            "description":  "Enviado automaticamente apos o cadastro do usuario.",
            "html_content": BOAS_VINDAS_HTML,
            "text_content": BOAS_VINDAS_TEXT,
            "variables":    ["nome", "email"],
            "language":     "pt-BR",
            "status":       "active",
            "is_system":    True,
        },
    )
    EmailTemplate.objects.filter(pk=tpl.pk).update(status="active")

    # 3. Automacao user_registered
    auto, _ = EmailAutomation.objects.get_or_create(
        event="user_registered",
        defaults={
            "name":     "Boas-vindas ao novo usuario",
            "template": tpl,
            "status":   "active",
        },
    )
    EmailAutomation.objects.filter(pk=auto.pk).update(
        status="active",
        template_id=tpl.pk,
    )
    print("  Email: provider SMTP + template boas_vindas + automacao user_registered configurados.")


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0004_update_informacoes_generic"),
    ]

    operations = [
        migrations.RunPython(seed, noop),
    ]
