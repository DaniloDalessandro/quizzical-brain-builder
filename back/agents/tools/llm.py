"""
DeepSeekTool - ferramenta LLM usando o framework Agno + DeepSeek.

Centraliza toda a lógica de comunicação com DeepSeek via Agno Agent.
Mantém a mesma interface pública (call, call_json, call_structured)
para que os agentes existentes não precisem mudar.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

from django.conf import settings

from agents.core.logging import get_logger

log = get_logger(__name__)

_DEFAULT_MAX_TOKENS = 8192
_MODEL_ID           = 'deepseek-chat'


def _get_api_key() -> str:
    key = os.environ.get('DEEPSEEK_API_KEY') or getattr(settings, 'DEEPSEEK_API_KEY', '')
    if not key:
        raise ValueError('DEEPSEEK_API_KEY não configurada. Adicione ao .env.')
    # Agno lê de os.environ - garantir que esteja setada
    os.environ['DEEPSEEK_API_KEY'] = key
    return key


class DeepSeekTool:
    """
    Ferramenta LLM baseada no Agno Agent + DeepSeek.

    Uso:
        tool = DeepSeekTool()
        raw  = tool.call(messages=[...], max_tokens=4096)
        data = tool.call_json(messages=[...])
        obj  = tool.call_structured(messages=[...], schema=MyModel)
    """

    def __init__(self) -> None:
        self._last_tokens:  int = 0
        self._total_tokens: int = 0

    @property
    def last_tokens(self) -> int:
        return self._last_tokens

    @property
    def total_tokens(self) -> int:
        return self._total_tokens

    # ── Público ───────────────────────────────────────────────────────────────

    def call(
        self,
        messages:    list[dict],
        max_tokens:  int   = _DEFAULT_MAX_TOKENS,
        temperature: float = 0.5,
        json_mode:   bool  = False,
    ) -> str:
        """Chama o agente Agno e retorna o texto da resposta."""
        from agno.agent import Agent
        from agno.models.deepseek import DeepSeek

        system, user = _split_messages(messages)
        agent = Agent(
            model=DeepSeek(
                id=_MODEL_ID,
                api_key=_get_api_key(),
                max_tokens=max_tokens,
                temperature=temperature,
            ),
            instructions=system,
            markdown=False,
        )
        response = agent.run(user)
        content  = response.content if response.content is not None else ''
        log.debug('llm_call_done', chars=len(str(content)))
        return str(content)

    def call_json(
        self,
        messages:    list[dict],
        max_tokens:  int   = _DEFAULT_MAX_TOKENS,
        temperature: float = 0.0,
        json_mode:   bool  = True,
    ) -> Any:
        """Chama o agente e parseia JSON automaticamente da resposta."""
        raw = self.call(messages, max_tokens=max_tokens, temperature=temperature)
        return parse_json(raw)

    def call_structured(
        self,
        messages:    list[dict],
        schema,
        max_tokens:  int   = _DEFAULT_MAX_TOKENS,
        temperature: float = 0.0,
    ):
        """
        Chama o agente com output_schema Pydantic (Agno).
        Retorna instância validada do schema.
        """
        from agno.agent import Agent
        from agno.models.deepseek import DeepSeek

        system, user = _split_messages(messages)
        agent = Agent(
            model=DeepSeek(
                id=_MODEL_ID,
                api_key=_get_api_key(),
                max_tokens=max_tokens,
                temperature=temperature,
            ),
            instructions=system,
            output_schema=schema,
            markdown=False,
        )
        response = agent.run(user)
        content  = response.content

        # Agno retorna instância Pydantic diretamente quando output_schema está setado
        if isinstance(content, schema):
            return content
        # Fallback: parsear manualmente se retornou string ou dict
        if isinstance(content, dict):
            return schema.model_validate(content)
        if isinstance(content, str):
            data = parse_json(content)
            if isinstance(data, dict):
                return schema.model_validate(data)
        raise ValueError(f'Resposta inesperada do Agno: {type(content)}: {str(content)[:200]}')


# ── Utilitário ────────────────────────────────────────────────────────────────

def _split_messages(messages: list[dict]) -> tuple[str, str]:
    """Separa mensagens em (system_content, user_content)."""
    system = '\n'.join(m['content'] for m in messages if m.get('role') == 'system')
    user   = '\n'.join(m['content'] for m in messages if m.get('role') == 'user')
    return system, user


def parse_json(raw: str) -> Any:
    """
    Extrai e parseia JSON de uma resposta LLM, tolerando:
    - Blocos markdown (```json ... ```)
    - Texto antes/depois do JSON
    - JSON ligeiramente truncado (tenta múltiplas posições de fechamento)
    """
    if not isinstance(raw, str):
        return raw
    raw = raw.strip()
    raw = re.sub(r'^```(?:json)?\s*', '', raw, flags=re.MULTILINE)
    raw = re.sub(r'\s*```\s*$',        '', raw, flags=re.MULTILINE)
    raw = raw.strip()

    for start_ch, end_ch in [('{', '}'), ('[', ']')]:
        start_idx = raw.find(start_ch)
        if start_idx == -1:
            continue
        search = raw[start_idx:]
        pos    = len(search)
        for _ in range(5):
            pos = search.rfind(end_ch, 0, pos)
            if pos <= 0:
                break
            try:
                return json.loads(search[:pos + 1])
            except json.JSONDecodeError:
                pass

    raise ValueError(f'Sem JSON válido na resposta. Trecho: {raw[:300]!r}')
