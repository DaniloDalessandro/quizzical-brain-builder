"""Os e-mails semeados nas migrations 0005, 0006 e 0009 saem com acento depois da 0013."""
import importlib
import re

import pytest
from django.apps import apps

from emails.models import EmailAutomation, EmailTemplate

SEM_ACENTO = re.compile(
    r"\b(ola|voce|nao|ja|ve|usuario|publicos|certificacoes|botao|comecar|temporaria|questao|"
    r"concluido|cobranca|cartao|historico|indisponivel|sao|duvida|apos)\b",
    re.IGNORECASE,
)


def _mod(nome):
    return importlib.import_module(f"emails.migrations.{nome}")


@pytest.mark.django_db
def test_templates_semeados_ficam_acentuados():
    _mod("0005_ensure_boas_vindas_automation").seed(apps, None)
    _mod("0006_senha_temporaria").criar(apps, None)
    _mod("0009_automacoes_resultado_pagamento_expiracao").criar(apps, None)

    _mod("0013_acentos_dos_templates").corrigir(apps, None)

    templates = EmailTemplate.objects.all()
    assert templates.count() == 5
    for tpl in templates:
        texto = " ".join([tpl.name, tpl.subject, tpl.description, tpl.html_content, tpl.text_content])
        assert SEM_ACENTO.findall(texto) == [], tpl.slug
    for auto in EmailAutomation.objects.all():
        assert SEM_ACENTO.findall(auto.name) == []


@pytest.mark.django_db
def test_texto_editado_pelo_admin_fica_como_esta():
    EmailTemplate.objects.create(
        slug="premium_expirado", name="Meu nome", subject="Assunto do admin",
        html_content="<p>Texto do admin</p>", text_content="Ola, {{nome}}!",
    )

    _mod("0013_acentos_dos_templates").corrigir(apps, None)

    tpl = EmailTemplate.objects.get(slug="premium_expirado")
    assert (tpl.name, tpl.subject, tpl.html_content) == ("Meu nome", "Assunto do admin", "<p>Texto do admin</p>")
    assert tpl.text_content == "Olá, {{nome}}!"
