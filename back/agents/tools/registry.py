"""
ToolRegistry - registro centralizado de ferramentas dos agentes.

Permite que agentes declarem quais ferramentas precisam e que novas ferramentas
sejam adicionadas sem modificar os agentes existentes.

Uso:
    registry = ToolRegistry()
    registry.register('llm', DeepSeekTool())
    registry.register('pdf', PDFTool())

    # Em um agente:
    llm = registry.get('llm')
    result = llm.call(messages=[...])
"""

from __future__ import annotations

from typing import Any


class ToolRegistry:
    """Registro singleton de ferramentas disponíveis para os agentes."""

    _instance: 'ToolRegistry | None' = None

    def __init__(self) -> None:
        self._tools: dict[str, Any] = {}

    @classmethod
    def get_instance(cls) -> 'ToolRegistry':
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def register(self, name: str, tool: Any) -> None:
        self._tools[name] = tool

    def get(self, name: str) -> Any:
        if name not in self._tools:
            raise KeyError(f"Ferramenta '{name}' não registrada. Disponíveis: {list(self._tools)}")
        return self._tools[name]

    def has(self, name: str) -> bool:
        return name in self._tools

    def all(self) -> dict[str, Any]:
        return dict(self._tools)
