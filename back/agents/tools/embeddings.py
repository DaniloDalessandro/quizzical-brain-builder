"""
EmbeddingService - geração de vetores semânticos configurável.

Usa DeepSeek por padrão (mesma chave DEEPSEEK_API_KEY).
Suporta qualquer provedor com API OpenAI-compatível via variáveis de ambiente.

Configuração via settings (ou .env):
  DEEPSEEK_API_KEY    = sk-...  (usado automaticamente como chave padrão)
  EMBEDDING_API_URL   = https://api.deepseek.com/v1/embeddings  (padrão)
  EMBEDDING_MODEL     = text-embedding-ada-002                   (padrão)
  EMBEDDING_DIM       = 1536                                     (padrão)

Para usar outro provedor, basta sobrescrever as variáveis:
  EMBEDDING_API_URL   = https://api.openai.com/v1/embeddings
  EMBEDDING_MODEL     = text-embedding-3-small

Se nenhuma chave estiver disponível, o serviço retorna `available=False`
e a busca semântica cai graciosamente para busca por keywords.
"""

from __future__ import annotations

import os
from typing import Any

from django.conf import settings

from agents.core.logging import get_logger

log = get_logger(__name__)

_DEFAULT_URL   = 'https://api.deepseek.com/v1/embeddings'
_DEFAULT_MODEL = 'text-embedding-ada-002'
_DEFAULT_DIM   = 1536


class EmbeddingService:
    """
    Serviço de embeddings via API OpenAI-compatível.

    Uso:
        svc = EmbeddingService()
        if svc.available:
            vec = svc.embed("Concordância verbal em português")
    """

    def __init__(self) -> None:
        # Chave: prioridade EMBEDDING_API_KEY (override) → DEEPSEEK_API_KEY (padrão)
        self._api_key   = (
            self._resolve('EMBEDDING_API_KEY', '')
            or self._resolve('DEEPSEEK_API_KEY', '')
        )
        self._api_url   = self._resolve('EMBEDDING_API_URL', _DEFAULT_URL)
        self._model     = self._resolve('EMBEDDING_MODEL',   _DEFAULT_MODEL)
        self._dim       = int(self._resolve('EMBEDDING_DIM', str(_DEFAULT_DIM)))
        self._cache:    dict[str, list[float]] = {}   # cache em memória (por processo)

    @property
    def available(self) -> bool:
        # A DeepSeek não oferece API de embeddings: com a URL padrão toda chamada falhava
        # (embed_failed em cada questão). Só liga com um provedor de embeddings de verdade.
        if 'api.deepseek.com' in (self._api_url or ''):
            return False
        return bool(self._api_key)

    @property
    def model_name(self) -> str:
        return self._model

    @property
    def dimensions(self) -> int:
        return self._dim

    def embed(self, text: str) -> list[float]:
        """
        Gera embedding para o texto.
        Usa cache em memória para textos repetidos dentro do mesmo worker.
        """
        if not self.available:
            raise RuntimeError('EmbeddingService não configurado (DEEPSEEK_API_KEY ausente).')

        # Cache de curto prazo (por processo)
        cache_key = f'{self._model}:{text[:200]}'
        if cache_key in self._cache:
            return self._cache[cache_key]

        vec = self._call_api(text)
        if len(self._cache) < 1000:   # evita crescimento ilimitado
            self._cache[cache_key] = vec
        return vec

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Gera embeddings para múltiplos textos em uma única chamada."""
        if not self.available:
            raise RuntimeError('EmbeddingService não configurado.')
        return self._call_api_batch(texts)

    # ── Interno ──────────────────────────────────────────────────────────────

    def _call_api(self, text: str) -> list[float]:
        import requests as http
        resp = http.post(
            self._api_url,
            json={'input': text[:8000], 'model': self._model},
            headers={
                'Authorization': f'Bearer {self._api_key}',
                'Content-Type':  'application/json',
            },
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        return data['data'][0]['embedding']

    def _call_api_batch(self, texts: list[str]) -> list[list[float]]:
        import requests as http
        resp = http.post(
            self._api_url,
            json={'input': [t[:8000] for t in texts], 'model': self._model},
            headers={
                'Authorization': f'Bearer {self._api_key}',
                'Content-Type':  'application/json',
            },
            timeout=60,
        )
        resp.raise_for_status()
        data = resp.json()
        return [item['embedding'] for item in sorted(data['data'], key=lambda x: x['index'])]

    @staticmethod
    def _resolve(env_name: str, default: str) -> str:
        return (
            os.environ.get(env_name)
            or getattr(settings, env_name, None)
            or default
        )
