"""
AgentContext - estado tipado e compartilhado entre os 10 agentes.

Cada agente recebe o contexto, preenche seus campos de saída e retorna.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from agents.memory.short_term import ShortTermMemory


@dataclass
class AgentContext:
    # ── Entradas ──────────────────────────────────────────────────────────────
    job_id:      str
    job_db_id:   Any
    user_id:     Any
    edital_text: str
    cargo_hint:  str
    memory:      'ShortTermMemory'

    # ── Agente 1 - EditalReader ────────────────────────────────────────────────
    analysis:    dict       = field(default_factory=dict)
    disciplines: list[dict] = field(default_factory=list)

    # ── Agente 3 - ContentExtractor ───────────────────────────────────────────
    cargo_final: str = ''

    # ── Agente 4 - RequirementsExtractor ──────────────────────────────────────
    # vagas, salário, datas, taxas, links - alimenta a tela de resumo
    edital_metadata: dict = field(default_factory=dict)

    # ── Agente 5 - ScheduleExtractor ──────────────────────────────────────────
    # cronograma completo do concurso - alimenta a tela de resumo
    schedule_info: dict = field(default_factory=dict)

    # ── Agente 6 - BancaStyle ─────────────────────────────────────────────────
    banca_style: str = ''

    # ── Agente 6 - BankSearch ─────────────────────────────────────────────────
    bank_found: dict[str, list] = field(default_factory=dict)

    # ── Agente 7 - QuestionGenerator ──────────────────────────────────────────
    generated: dict[str, list[dict]] = field(default_factory=dict)

    # ── Agente 8 - Validator ──────────────────────────────────────────────────
    validated: dict[str, list[dict]] = field(default_factory=dict)

    # ── Usuário Django ─────────────────────────────────────────────────────────
    user: Any = None

    # ── Visibilidade ───────────────────────────────────────────────────────────
    visibility: str = 'public'

    # ── Período de vigência ────────────────────────────────────────────────────
    is_indeterminate: bool      = True
    start_date:       str | None = None   # 'YYYY-MM-DD'
    end_date:         str | None = None   # 'YYYY-MM-DD'

    # ── Cota de participação ───────────────────────────────────────────────────
    cota_hint: str = ''  # ex: 'Ampla Concorrência', 'PCD', 'Negros e Pardos'

    # ── Localidade das vagas ───────────────────────────────────────────────────
    localidade_hint:  str       = ''   # ex: 'Curitiba/PR', 'São Paulo/SP'
    localidade_vagas: int | None = None  # vagas imediatas para a localidade escolhida

    # ── Configurações do simulado ──────────────────────────────────────────────
    allowed_attempts:   int | None = 1        # None = ilimitado
    time_limit_minutes: int | None = None     # None = sem limite de tempo
    scoring_mode:       str        = 'standard'  # 'standard' | 'negative'

    # ── Métricas ───────────────────────────────────────────────────────────────
    tokens_used: int = 0

    # ── Agente 10 - Assembler ─────────────────────────────────────────────────
    assembly_report: dict = field(default_factory=dict)

    # ── Erros de geração por disciplina ───────────────────────────────────────
    generation_errors: dict[str, str] = field(default_factory=dict)

    # ── Propriedades derivadas ────────────────────────────────────────────────

    @property
    def total_needed(self) -> int:
        return sum(d.get('question_count', 5) for d in self.disciplines)

    @property
    def total_found_in_bank(self) -> int:
        return sum(len(v) for v in self.bank_found.values())

    @property
    def gap(self) -> int:
        return max(0, self.total_needed - self.total_found_in_bank)

    @property
    def banca_name(self) -> str:
        return self.analysis.get('banca', '')

    @property
    def banca_sigla(self) -> str:
        return self.analysis.get('banca_sigla', '')

    @property
    def concurso(self) -> str:
        return self.analysis.get('concurso', 'Concurso Público')

    def add_tokens(self, count: int) -> None:
        self.tokens_used += count

    def disc_names(self) -> list[str]:
        return [d.get('name', '') for d in self.disciplines]
