"""Contas fixas de teste da HML: só podem existir e entrar em homologação."""
import os
from urllib.parse import urlparse

from django.conf import settings

DOMINIO_CONTAS_TESTE = 'hml.nexusimulator.com'


def eh_hml() -> bool:
    """True só em homologação: SENTRY_ENVIRONMENT=homologation E FRONTEND_URL em hml.*"""
    host = urlparse(getattr(settings, 'FRONTEND_URL', '') or '').hostname or ''
    return (
        os.environ.get('SENTRY_ENVIRONMENT', '') == 'homologation'
        and host.startswith('hml.')
    )


def eh_conta_teste_hml(email: str) -> bool:
    return (email or '').strip().lower().endswith('@' + DOMINIO_CONTAS_TESTE)
