"""
Liga tres automacoes que estavam no catalogo sem nenhum gatilho:

  simulado_completed   -> Resultado do simulado
  payment_declined     -> Pagamento recusado
  subscription_expired -> Premium terminou

Cria um EmailTemplate e uma EmailAutomation para cada, e tira
`email_confirmation` do catalogo: o app nao tem confirmacao de e-mail
(sem token, sem endpoint, sem campo de verificado), entao o evento so
podia virar configuracao que nunca dispara.

`payment_approved` e `subscription_expiring` continuam no catalogo e
continuam sem automacao de proposito: quem cuida desses dois e o
accounts/premium_notices.py, com controle proprio para nao repetir.
Ligar automacao neles faria o assinante receber dois e-mails.

Os templates nao trazem rodape proprio: a assinatura padrao
(emails/signature.py) e aplicada no envio.
"""
from django.db import migrations

PRIMARY = "#6366f1"
PRIMARY_DARK = "#4f46e5"
BG = "#f8fafc"
CARD_BG = "#ffffff"
TEXT = "#0f172a"
MUTED = "#64748b"
BORDER = "#e2e8f0"
SITE = "http://nexusimulator.com"


def _pagina(titulo: str, cor: str, chapeu: str, corpo: str) -> str:
    """Casca HTML comum aos tres e-mails. `corpo` ja vem com os {{var}}."""
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>{titulo}</title>
<style>
body{{margin:0;padding:0;background:{BG};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}
.wrapper{{width:100%;background:{BG};padding:40px 16px;box-sizing:border-box}}
.card{{max-width:580px;margin:0 auto;background:{CARD_BG};border-radius:16px;border:1px solid {BORDER};overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)}}
.header{{background:linear-gradient(135deg,{cor} 0%,{PRIMARY_DARK} 100%);padding:32px 40px;text-align:center}}
.logo-text{{color:#fff;font-size:22px;font-weight:700;margin:0}}
.logo-sub{{color:rgba(255,255,255,.75);font-size:13px;margin:4px 0 0}}
.body{{padding:40px}}
.greeting{{font-size:20px;font-weight:700;color:{TEXT};margin:0 0 8px}}
p{{font-size:15px;color:{MUTED};line-height:1.7;margin:0 0 16px}}
.btn{{display:inline-block;background:{cor};color:#fff!important;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;margin:8px 0 8px}}
table.placar{{width:100%;border-collapse:collapse;margin:8px 0 24px}}
table.placar td{{padding:10px 12px;border-bottom:1px solid {BORDER};font-size:15px;color:{TEXT}}}
table.placar td.rotulo{{color:{MUTED}}}
table.placar td.valor{{text-align:right;font-weight:600}}
</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <p class="logo-text">NexusIA</p>
      <p class="logo-sub">{chapeu}</p>
    </div>
    <div class="body">
{corpo}
    </div>
  </div>
</div>
</body>
</html>"""


RESULTADO_HTML = _pagina(
    "Resultado do simulado",
    PRIMARY,
    "Seu resultado saiu",
    """      <p class="greeting">Ola, {{nome}}! Simulado concluido 🎯</p>
      <p>Voce terminou o simulado <strong>{{titulo_simulado}}</strong>. Veja como foi:</p>
      <table class="placar">
        <tr><td class="rotulo">Acertos</td><td class="valor">{{acertos}}</td></tr>
        <tr><td class="rotulo">Erros</td><td class="valor">{{erros}}</td></tr>
        <tr><td class="rotulo">Em branco</td><td class="valor">{{em_branco}}</td></tr>
        <tr><td class="rotulo">Aproveitamento</td><td class="valor">{{percentual}}%</td></tr>
      </table>
      <p>No gabarito voce ve questao por questao o que acertou, o que errou e qual era a resposta certa.</p>
      <a href="{{link_gabarito}}" class="btn">Ver o gabarito</a>""",
)

RESULTADO_TEXT = (
    "Ola, {{nome}}!\n\n"
    "Voce terminou o simulado {{titulo_simulado}}.\n\n"
    "Acertos: {{acertos}}\n"
    "Erros: {{erros}}\n"
    "Em branco: {{em_branco}}\n"
    "Aproveitamento: {{percentual}}%\n\n"
    "Veja o gabarito completo em: {{link_gabarito}}\n"
)

PAGAMENTO_RECUSADO_HTML = _pagina(
    "Pagamento recusado",
    "#dc2626",
    "Problema com o pagamento",
    """      <p class="greeting">Ola, {{nome}}, nao conseguimos cobrar sua assinatura</p>
      <p>A cobranca do plano <strong>{{plano}}</strong> foi recusada pelo banco emissor. Isso costuma acontecer por limite, cartao vencido ou bloqueio preventivo.</p>
      <p>Seu acesso Premium continua ativo por enquanto. Para nao perde-lo, atualize a forma de pagamento:</p>
      <a href="{{link_assinar}}" class="btn">Atualizar pagamento</a>
      <p style="font-size:13px">Se voce ja resolveu com o banco, pode ignorar este e-mail — vamos tentar a cobranca de novo automaticamente.</p>""",
)

PAGAMENTO_RECUSADO_TEXT = (
    "Ola, {{nome}}!\n\n"
    "A cobranca do plano {{plano}} foi recusada pelo banco emissor.\n\n"
    "Seu acesso Premium continua ativo por enquanto. Para nao perde-lo, "
    "atualize a forma de pagamento em: {{link_assinar}}\n\n"
    "Se voce ja resolveu com o banco, pode ignorar este e-mail.\n"
)

EXPIRADA_HTML = _pagina(
    "Seu Premium terminou",
    "#64748b",
    "Assinatura encerrada",
    """      <p class="greeting">Ola, {{nome}}, seu Premium terminou</p>
      <p>O acesso Premium do plano <strong>{{plano}}</strong> terminou em <strong>{{data_fim}}</strong>.</p>
      <p>Sua conta continua ativa e seu historico esta guardado — simulados feitos, resultados e desempenho seguem la. O que fica indisponivel agora sao os recursos Premium.</p>
      <a href="{{link_assinar}}" class="btn">Reativar o Premium</a>""",
)

EXPIRADA_TEXT = (
    "Ola, {{nome}}!\n\n"
    "O acesso Premium do plano {{plano}} terminou em {{data_fim}}.\n\n"
    "Sua conta continua ativa e seu historico esta guardado. "
    "Para reativar: {{link_assinar}}\n"
)


NOVAS = [
    {
        "slug": "resultado_simulado",
        "name": "Resultado do simulado",
        "category": "transacional",
        "subject": "Seu resultado em {{titulo_simulado}}",
        "description": "Enviado quando o usuario conclui um simulado.",
        "html": RESULTADO_HTML,
        "text": RESULTADO_TEXT,
        "variables": ["nome", "titulo_simulado", "acertos", "erros", "em_branco",
                      "total_questoes", "percentual", "link_gabarito"],
        "evento": "simulado_completed",
        "automacao": "Resultado do simulado concluido",
    },
    {
        "slug": "pagamento_recusado",
        "name": "Pagamento recusado",
        "category": "transacional",
        "subject": "Nao conseguimos processar seu pagamento",
        "description": "Enviado quando o gateway recusa a cobranca da assinatura.",
        "html": PAGAMENTO_RECUSADO_HTML,
        "text": PAGAMENTO_RECUSADO_TEXT,
        "variables": ["nome", "plano", "link_assinar"],
        "evento": "payment_declined",
        "automacao": "Aviso de pagamento recusado",
    },
    {
        "slug": "premium_expirado",
        "name": "Premium expirado",
        "category": "transacional",
        "subject": "Seu Premium terminou",
        "description": "Enviado quando a assinatura Premium chega ao fim.",
        "html": EXPIRADA_HTML,
        "text": EXPIRADA_TEXT,
        "variables": ["nome", "plano", "data_fim", "link_assinar"],
        "evento": "subscription_expired",
        "automacao": "Aviso de Premium expirado",
    },
]


def criar(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")

    # email_confirmation sai do catalogo: nao existe fluxo correspondente.
    EmailAutomation.objects.filter(event="email_confirmation").delete()

    for item in NOVAS:
        tpl, _ = EmailTemplate.objects.get_or_create(
            slug=item["slug"],
            defaults={
                "name": item["name"],
                "category": item["category"],
                "subject": item["subject"],
                "description": item["description"],
                "html_content": item["html"],
                "text_content": item["text"],
                "variables": item["variables"],
                "language": "pt-BR",
                "status": "active",
                "is_system": True,
            },
        )
        EmailAutomation.objects.get_or_create(
            event=item["evento"],
            defaults={
                "name": item["automacao"],
                "template": tpl,
                "status": "active",
            },
        )


def desfazer(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")
    EmailAutomation.objects.filter(event__in=[i["evento"] for i in NOVAS]).delete()
    EmailTemplate.objects.filter(slug__in=[i["slug"] for i in NOVAS]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0008_remover_campanha_fila_dominio"),
    ]

    operations = [
        migrations.RunPython(criar, desfazer),
    ]
