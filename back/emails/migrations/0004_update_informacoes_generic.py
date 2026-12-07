"""
Migration 0004 - Torna o template de Comunicado generico:
- Substitui os 3 paragrafos por um unico campo 'conteudo'
- Adiciona botao opcional com link/texto_botao via marcadores HTML
"""
import importlib
from django.db import migrations

_mod = importlib.import_module("emails.migrations.0002_update_templates")
_make_informacoes = _mod._make_informacoes


def update_informacoes(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")
    EmailTemplate.objects.filter(slug="informacoes").update(
        subject="{{titulo}} | NexusIA",
        html_content=_make_informacoes(),
        variables=["titulo", "subtitulo", "saudacao", "conteudo", "link", "texto_botao", "rodape_extra"],
    )


def reverse_update(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0003_fix_template_dashes"),
    ]

    operations = [
        migrations.RunPython(update_informacoes, reverse_update),
    ]
