"""
Migration 0003 - Remove travessoes dos templates, corrige icone do sistema
e remove campos emoji/link/texto_botao do template de comunicado.
"""
import importlib
from django.db import migrations

_mod = importlib.import_module("emails.migrations.0002_update_templates")
_make_boas_vindas     = _mod._make_boas_vindas
_make_recuperacao_senha = _mod._make_recuperacao_senha
_make_convite_simulado  = _mod._make_convite_simulado
_make_novo_admin        = _mod._make_novo_admin
_make_informacoes       = _mod._make_informacoes


def fix_templates(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")

    updates = [
        {
            "slug": "boas_vindas",
            "subject": "Bem-vindo ao NexusIA! 🎉",
            "html_content": _make_boas_vindas(),
        },
        {
            "slug": "recuperacao_senha",
            "subject": "🔐 Redefinição de senha | NexusIA",
            "html_content": _make_recuperacao_senha(),
        },
        {
            "slug": "convite_simulado",
            "subject": "🎯 Você foi convidado: {{titulo_simulado}}",
            "html_content": _make_convite_simulado(),
        },
        {
            "slug": "novo_admin",
            "subject": "🛡️ Você agora é administrador | NexusIA",
            "html_content": _make_novo_admin(),
        },
        {
            "slug": "informacoes",
            "subject": "{{titulo}} | NexusIA",
            "html_content": _make_informacoes(),
            "variables": ["titulo", "subtitulo", "saudacao", "paragrafo_1", "paragrafo_2", "paragrafo_3", "rodape_extra"],
        },
    ]

    for data in updates:
        slug = data.pop("slug")
        EmailTemplate.objects.filter(slug=slug).update(**data)


def reverse_fix(apps, schema_editor):
    pass  # irreversivel intencionalmente


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0002_update_templates"),
    ]

    operations = [
        migrations.RunPython(fix_templates, reverse_fix),
    ]
