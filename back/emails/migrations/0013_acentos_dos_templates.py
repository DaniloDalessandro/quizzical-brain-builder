"""
Corrige a acentuação dos templates de e-mail e das automações já semeados.

As migrations 0005, 0006 e 0009 gravaram no banco textos sem acento ("Ola",
"voce", "nao conseguimos cobrar"), e esses textos chegam ao usuário. Também padroniza "email" para
"e-mail" nos templates da 0002.

A troca é por trecho, não pelo template inteiro: o que o admin editou pela tela
fica como está. Só entram os templates e as automações dessas migrations.
"""
from django.db import migrations

SLUGS = [
    "boas_vindas", "convite_simulado", "recuperacao_senha", "novo_admin",
    "senha_temporaria", "resultado_simulado", "pagamento_recusado", "premium_expirado",
]
EVENTOS = ["user_registered", "temp_password", "simulado_completed", "payment_declined", "subscription_expired"]

TROCAS = [
    # 0002: "email" -> "e-mail"
    ("ignore este email", "ignore este e-mail"),
    ("ignorar este email", "ignorar este e-mail"),
    ("por email ou telefone", "por e-mail ou telefone"),
    ("Email</span>", "E-mail</span>"),
    # 0005: boas-vindas
    ("Ola, {{nome}}", "Olá, {{nome}}"),
    ("Ola {{nome}}", "Olá, {{nome}}"),
    ("em ter voce na nossa plataforma", "em ter você na nossa plataforma"),
    ("</strong> e a sua ferramenta de estudos", "</strong> é a sua ferramenta de estudos"),
    ("concursos publicos e certificacoes", "concursos públicos e certificações"),
    ("Com o NexusIA voce pode", "Com o NexusIA você pode"),
    ("Clique no botao abaixo para comecar agora", "Clique no botão abaixo para começar agora"),
    ("Seu e-mail de acesso e:", "Seu e-mail de acesso é:"),
    ("Voce recebeu este email porque", "Você recebeu este e-mail porque"),
    ("Qualquer duvida", "Qualquer dúvida"),
    ("apos o cadastro do usuario", "após o cadastro do usuário"),
    ("Boas-vindas ao novo usuario", "Boas-vindas ao novo usuário"),
    # 0006: senha temporária
    ("Uma senha temporaria foi definida", "Uma senha temporária foi definida"),
    ("definiu uma senha temporaria", "definiu uma senha temporária"),
    ("Senha temporaria", "Senha temporária"),
    ("Nao esperava este e-mail", "Não esperava este e-mail"),
    ("redefine a senha de um usuario", "redefine a senha de um usuário"),
    # 0009: resultado do simulado
    ("Simulado concluido", "Simulado concluído"),
    ("simulado concluido", "simulado concluído"),
    ("Voce terminou o simulado", "Você terminou o simulado"),
    ("No gabarito voce ve questao por questao", "No gabarito você vê questão por questão"),
    ("Enviado quando o usuario conclui", "Enviado quando o usuário conclui"),
    # 0009: pagamento recusado
    ("nao conseguimos cobrar", "não conseguimos cobrar"),
    ("Nao conseguimos processar", "Não conseguimos processar"),
    ("A cobranca do plano", "A cobrança do plano"),
    ("cartao vencido", "cartão vencido"),
    ("Para nao perde-lo", "Para não perdê-lo"),
    ("Se voce ja resolveu", "Se você já resolveu"),
    ("tentar a cobranca de novo", "tentar a cobrança de novo"),
    ("recusa a cobranca da assinatura", "recusa a cobrança da assinatura"),
    # 0009: Premium terminou
    ("seu historico esta guardado", "seu histórico está guardado"),
    ("desempenho seguem la.", "desempenho seguem lá."),
    ("O que fica indisponivel agora sao os recursos", "O que fica indisponível agora são os recursos"),
]


def acentuar(texto):
    for errado, certo in TROCAS:
        texto = texto.replace(errado, certo)
    return texto


def _corrigir(objetos, campos):
    for obj in objetos:
        mudou = []
        for campo in campos:
            antes = getattr(obj, campo) or ""
            depois = acentuar(antes)
            if depois != antes:
                setattr(obj, campo, depois)
                mudou.append(campo)
        if mudou:
            obj.save(update_fields=mudou)


def corrigir(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")
    EmailAutomation = apps.get_model("emails", "EmailAutomation")
    _corrigir(
        EmailTemplate.objects.filter(slug__in=SLUGS),
        ["name", "subject", "description", "html_content", "text_content"],
    )
    _corrigir(EmailAutomation.objects.filter(event__in=EVENTOS), ["name"])


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0012_remover_rodape_dos_templates"),
    ]

    operations = [
        # Sem reverse: não há motivo para tirar os acentos de volta.
        migrations.RunPython(corrigir, migrations.RunPython.noop),
    ]
