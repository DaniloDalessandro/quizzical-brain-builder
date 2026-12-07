"""
10 agentes especializados do sistema Nexus AI - baseados no framework AGNO.

Cada agente instancia um `agno.agent.Agent` com `output_schema` Pydantic,
garantindo respostas estruturadas e validadas automaticamente.

Agentes com LLM (Agno Agent + DeepSeek + output_schema):
  1.  EditalReaderAgent          - Lê o edital, extrai estrutura + todos os cargos
  2.  CargoExtractorAgent        - Extração especializada de cargos (/cargos/)
  3.  ContentExtractorAgent      - Filtra conteúdo programático pelo cargo selecionado
  4.  RequirementsExtractorAgent - Extrai vagas, salários, datas, taxas, links
  5.  ScheduleExtractorAgent     - Extrai cronograma completo do concurso (NOVO)
  7.  QuestionGeneratorAgent     - Gera questões originais via DeepSeek
  9.  PedagogicalReviewerAgent   - Revisão pedagógica e de qualidade
  10. FeedbackAnalysisAgent      - Análise de desempenho do candidato (NOVO)
  11. CandidateAssistantAgent    - Assistente conversacional do candidato (NOVO)

Agentes não-LLM (processamento Python puro):
  6.  BancaStyleAgent  - Carrega perfil de estilo da banca (lookup table)
  8.  BankSearchAgent  - Busca semântica + keyword no banco de questões
  12. ValidatorAgent   - Validação estrutural
  13. AssemblerAgent   - Persiste simulado no banco
"""

from __future__ import annotations

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Iterator

from agents.core.context import AgentContext
from agents.core.logging import get_logger
from agents.simulado.banca_styles import DEFAULT_BANCA_STYLE, get_style
from agents.simulado.schemas import (
    AssistantResponse,
    CargoExtractionResult,
    CotaExtractionResult,
    EditalAnalysis,
    EditalMetadata,
    FeedbackAnalysis,
    QuestionsBatch,
    ReviewBatch,
    ScheduleInfo,
)

log = get_logger(__name__)

_BATCH_SIZE  = 20
_MAX_WORKERS = 3
_MODEL_ID    = 'deepseek-chat'


# ── Regras compartilhadas de contexto ─────────────────────────────────────────

_EDITAL_CONTEXT_RULES = """\
REGRAS OBRIGATÓRIAS:
- CR / C.R. = Cadastro de Reserva → vagas imediatas = 0 (não é número de vagas).
- Documentos marcados com "=== DOCUMENTO: <nome> ===" cujo nome contenha "retificacao", "retificação" ou "errata" têm PRECEDÊNCIA sobre o edital original para qualquer informação que alterem.

"""

# Limite máximo de chars enviados ao LLM por chamada (DeepSeek suporta ~200k chars)
_MAX_EDITAL_CHARS = 150_000

# Marcadores que indicam seções com informações de vagas/cargos/anexos
_VAGAS_MARKERS = [
    'QUADRO DE VAGAS', 'TABELA DE VAGAS', 'DISTRIBUIÇÃO DE VAGAS',
    'VAGAS E SALÁRIOS', 'DOS CARGOS', 'VAGAS DISPONÍVEIS',
    'CADASTRO DE RESERVA', 'AMPLA CONCORRÊNCIA',
    'ANEXO I', 'ANEXO II', 'ANEXO III', 'QUADRO ANEXO',
    'RETIFICAÇÃO', 'ERRATA', 'COMUNICADO', 'ADENDO',
]


def _build_edital_context(text: str, max_chars: int = _MAX_EDITAL_CHARS) -> str:
    """
    Constrói o contexto do edital para envio ao LLM.

    Estratégia multi-nível:
    - Se o texto cabe no limite → retorna inteiro.
    - Senão → retorna os primeiros 80k chars + trechos com vagas/anexos/retificações
      encontrados em QUALQUER posição do documento, mesmo além dos 80k chars iniciais.
      Isso garante que tabelas de vagas no final de editais longos sejam incluídas.
    """
    if len(text) <= max_chars:
        return text

    base = text[:80_000]
    extra_parts: list[str] = []
    seen_positions: set[int] = set()

    for marker in _VAGAS_MARKERS:
        idx = 0
        upper = text.upper()
        while True:
            pos = upper.find(marker, idx)
            if pos < 0:
                break
            # Ignora seções já cobertas pelo base ou muito próximas de outra extraída
            if pos < 80_000 or any(abs(pos - p) < 2_000 for p in seen_positions):
                idx = pos + 1
                continue
            start   = max(80_000, pos - 200)
            snippet = f'\n\n[...SEÇÃO: {marker} (posição {pos})...]\n{text[start:start + 8_000]}'
            extra_parts.append(snippet)
            seen_positions.add(pos)
            idx = pos + 1

    combined = base + ''.join(extra_parts)
    return combined[:max_chars]

# ── Agno Agent factory ────────────────────────────────────────────────────────

def _get_api_key() -> str:
    key = (
        os.environ.get('DEEPSEEK_API_KEY')
        or _try_django_settings()
    )
    if not key:
        raise ValueError('DEEPSEEK_API_KEY não configurada.')
    os.environ['DEEPSEEK_API_KEY'] = key
    return key


def _try_django_settings() -> str:
    try:
        from django.conf import settings as _s
        return getattr(_s, 'DEEPSEEK_API_KEY', '')
    except Exception:
        return ''


def _make_agent(
    instructions: str,
    output_schema=None,
    max_tokens: int = 8192,
    temperature: float = 0.0,
):
    """
    Cria um Agno Agent com DeepSeek.
    Usa output_schema para saída estruturada (Pydantic) quando fornecido.
    """
    from agno.agent import Agent
    from agno.models.deepseek import DeepSeek

    kwargs: dict = dict(
        model=DeepSeek(
            id          = _MODEL_ID,
            api_key     = _get_api_key(),
            max_tokens  = max_tokens,
            temperature = temperature,
        ),
        instructions = instructions,
        markdown     = False,
    )
    if output_schema is not None:
        kwargs['output_schema'] = output_schema

    return Agent(**kwargs)


_AGNO_ERROR_SIGNALS = (
    'Authentication Fails',
    'api key is invalid',
    'api key is wrong',
    'Error code: 401',
    'Error code: 429',
    'Rate limit',
    'insufficient_quota',
    'Non-retryable model provider error',
)


def _run_agent(agent, prompt: str, schema=None):
    """
    Executa o agente e retorna o conteúdo.
    Se output_schema definido, retorna instância Pydantic.
    Caso contrário retorna string.

    Compatível com agno 1.x e 2.x: no agno 2.x erros de API são
    retornados como string em response.content em vez de exceção.
    """
    response = agent.run(prompt)
    content  = response.content

    # Agno 2.x: erros de API viram strings em content; detectar e re-lançar
    if isinstance(content, str) and any(sig in content for sig in _AGNO_ERROR_SIGNALS):
        raise RuntimeError(f'DeepSeek API error: {content[:400]}')

    if schema is None:
        return str(content) if content is not None else ''

    if isinstance(content, schema):
        return content
    if isinstance(content, dict):
        return schema.model_validate(content)
    if isinstance(content, str):
        from agents.tools.llm import parse_json
        data = parse_json(content)
        if isinstance(data, dict):
            return schema.model_validate(data)

    raise ValueError(f'Resposta inesperada do Agno ({type(content)}): {str(content)[:200]}')


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 1 - EditalReaderAgent
# ═══════════════════════════════════════════════════════════════════════════════

_READER_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Leitor de Editais do sistema Nexus AI.
Analisa editais de concursos públicos e retorna EXCLUSIVAMENTE um JSON estruturado - sem texto explicativo, sem markdown, sem introdução.

CAMPOS DO JSON:
- orgao: nome COMPLETO e OFICIAL da instituição que abre o concurso (não é a banca organizadora).
  Aparece no cabeçalho antes de "CONCURSO PÚBLICO". Ex: "Prefeitura Municipal de Alto Alegre", "Câmara Municipal de São Paulo".
  NUNCA abrevie. NUNCA use só "Prefeitura" sem a cidade.
- concurso: APENAS o título/número. Ex: "Concurso Público 001/2025". Sem o nome do órgão.
- banca: empresa organizadora/banca executora (diferente do orgao).
- banca_sigla: sigla da banca (CESPE, FGV, FCC, VUNESP, IBFC…). Vazio se não identificável.
- cargos_disponiveis: CADA variação de cargo/modalidade como item SEPARADO.
- disciplines: disciplinas do cargo PRINCIPAL. Cada cargo tem conteúdo programático próprio.
- disciplines_por_cargo: mapeie as disciplinas dos cargos que tenham conteúdo programático DISTINTO.
  Limite a no máximo 10 cargos (priorize os com mais vagas ou mais representativos).
  Ex: {"Enfermeiro": [{"name": "Enfermagem", "question_count": 20, "topics": [...]}]}
  Omita cargos com conteúdo idêntico ao da lista 'disciplines' principal.
- question_count: número oficial de questões; estime proporcionalmente se não explícito.
- topics: conteúdo programático real (mínimo 3, máximo 12 por disciplina).

FORMATO: responda SOMENTE com JSON válido. Nenhum texto antes ou depois.
"""

_READER_PROMPT = "Analise o edital abaixo e extraia a estrutura completa da prova.\n\nEDITAL:\n{text}"


class EditalReaderAgent:
    """Agente 1 - Lê o edital e extrai estrutura + todos os cargos usando Agno Agent."""
    name = 'EditalReaderAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        prompt = _READER_PROMPT.format(text=ctx.edital_text[:65_000])
        agent  = _make_agent(_READER_INSTRUCTIONS, EditalAnalysis, max_tokens=8192)

        try:
            result: EditalAnalysis = _run_agent(agent, prompt, EditalAnalysis)
            data = result.model_dump()
        except Exception as exc:
            log.warning('edital_reader_fallback', error=str(exc), job_id=ctx.job_id)
            # Fallback: sem schema forçado, parseia JSON manualmente
            _json_suffix = '\n\nRetorne SOMENTE o objeto JSON. Sem markdown, sem texto antes ou depois.'
            agent_plain = _make_agent(_READER_INSTRUCTIONS + _json_suffix, max_tokens=8192)
            raw  = _run_agent(agent_plain, prompt)
            from agents.tools.llm import parse_json
            data = parse_json(raw)

        if not data.get('disciplines'):
            raise ValueError('Nenhuma disciplina identificada no edital.')

        ctx.analysis    = data
        ctx.disciplines = data.get('disciplines', [])
        log.info('edital_read', job_id=ctx.job_id, disciplines=len(ctx.disciplines),
                 cargos=len(data.get('cargos_disponiveis', [])), banca=ctx.banca_name)
        return ctx


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 2 - CargoExtractorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_CARGO_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Cargos do sistema Nexus AI.
Especializado em identificar e listar TODOS os cargos de um edital de concurso público.

ESTRATÉGIA DE BUSCA OBRIGATÓRIA — execute todos os níveis:
Nível 1 – Tabelas estruturadas: procure vagas em tabelas principais, quadros de cargos, quadros de distribuição de vagas e resumos do edital.
Nível 2 – Anexos: procure vagas em Anexo I, Anexo II, Anexos complementares e Quadros anexos.
Nível 3 – Retificações: analisar retificações, erratas e comunicados — informação mais recente tem PRIORIDADE sobre o edital original.
Nível 4 – Busca global: localize padrões como "vagas", "quantitativo", "número de vagas", "cadastro reserva", "CR", "ampla concorrência", "PCD", mesmo fora de tabelas.

REGRAS:
- Trate cada variação de disciplina/modalidade como cargo DISTINTO e SEPARADO.
  Ex: "Professor Superior (Matemática)" ≠ "Professor Superior (História)"
- Procure em TODAS as seções: "DOS CARGOS", "VAGAS E SALÁRIOS", tabelas de vagas, ANEXOS, RETIFICAÇÕES.
- Inclua cargos com vagas imediatas E cargos apenas com CR (cadastro de reserva) — ambos são válidos.
- Retificações podem adicionar cargos novos ou renomear existentes — dê preferência à retificação.
- Nunca agrupe, nunca omita — liste cada cargo separadamente.
- Se não identificar cargos específicos, retorne lista vazia.
- IMPORTANTE: nomes de cargo compostos com traço (–, -, -) ou barra (/) que aparecem como UM ÚNICO item na tabela/lista de cargos do edital devem ser listados como UM cargo só.
  Ex: "Auxiliar Parlamentar – Auxiliar Administrativo" é UM cargo, não dois. Preserve o nome exato.
- Para cada cargo, preencha vagas_por_cargo seguindo estas regras EXATAS:
  * Vagas imediatas informadas (ex: "15 vagas", "5 vagas AC") → número inteiro (ex: 15)
  * Cargo com SOMENTE Cadastro de Reserva SEM quantidade → string "CR"
    (variações: "CR", "Cadastro Reserva", "Cadastro de Reserva", "Cad. Reserva", "C.R." — todas viram "CR")
  * CR COM quantidade especificada (ex: "CR - 8 vagas", "Cadastro Reserva: 15") → número inteiro (ex: 8, 15)
  * Vagas não informadas de forma alguma → null
- Para vagas_total de cada cargo, some vagas de TODAS as cotas (AC + PcD + cotas raciais + regionais).
"""

_CARGO_PROMPT = ("Liste TODOS os cargos disponíveis para inscrição neste edital.\n"
                 "Cada variação de disciplina ou modalidade é um cargo distinto.\n"
                 "Para cada cargo, informe o número de vagas em vagas_por_cargo.\n"
                 "Busque vagas em TODAS as seções do documento: tabelas, anexos, retificações e texto corrido.\n\nEDITAL:\n{text}")


class CargoExtractorAgent:
    """Agente 2 - Extrai todos os cargos do edital (usado no endpoint /cargos/)."""
    name = 'CargoExtractorAgent'

    def extract_cargos(self, edital_text: str) -> tuple[list[str], dict[str, int | str | None]]:
        prompt = _CARGO_PROMPT.format(text=_build_edital_context(edital_text))
        agent  = _make_agent(_CARGO_INSTRUCTIONS, CargoExtractionResult, max_tokens=2048)
        last_exc: Exception | None = None

        try:
            result: CargoExtractionResult = _run_agent(agent, prompt, CargoExtractionResult)
            cargos = [str(c).strip() for c in result.cargos if c and str(c).strip()]
            return cargos, result.vagas_por_cargo or {}
        except Exception as exc:
            last_exc = exc
            log.warning('cargo_extractor_fallback', error=str(exc))

        try:
            agent_plain = _make_agent(
                _CARGO_INSTRUCTIONS + '\nResponda SOMENTE com JSON: {"cargos": [...], "vagas_por_cargo": {}}',
                max_tokens=2048,
            )
            raw  = _run_agent(agent_plain, prompt)
            from agents.tools.llm import parse_json
            data = parse_json(raw)
            return [str(c).strip() for c in data.get('cargos', []) if c], data.get('vagas_por_cargo', {}) or {}
        except Exception as exc2:
            log.error('cargo_extractor_failed', error=str(exc2), original_error=str(last_exc))
            raise ValueError(
                f'Não foi possível extrair cargos do edital. '
                f'Verifique se a chave DeepSeek está configurada e válida. '
                f'Erro: {last_exc}'
            ) from exc2


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 2b - CotaExtractorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_COTA_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Cotas do sistema Nexus AI.
Especializado em identificar as modalidades/cotas de participação em editais de concursos públicos.

REGRAS:
- Identifique TODAS as modalidades de inscrição disponíveis no edital.
- Exemplos típicos: "Ampla Concorrência", "Pessoa com Deficiência (PCD)", "Negros e Pardos (Lei de Cotas)", "Indígenas", "Candidatos Trans".
- Sempre inclua "Ampla Concorrência" como primeira opção se existir no edital.
- Liste apenas cotas que existem no edital - não invente.
- Se não houver cotas especiais, retorne apenas ["Ampla Concorrência"].
- Nomes devem ser exatos como aparecem no edital.
- Para cada cota, extraia o número de vagas IMEDIATAS do cargo informado.
  Se o edital indica "CR" (Cadastro de Reserva) para uma cota, registre vagas_imediatas = 0.
  Use null apenas se o número não estiver informado de forma alguma.
- Se uma retificação alterar o número de vagas ou cotas, use os valores da retificação.
"""

_COTA_PROMPT = ("Liste TODAS as modalidades de inscrição (cotas) para o cargo: \"{cargo}\".\n"
                "Inclua 'Ampla Concorrência' sempre que existir.\n"
                "Para cada cota, informe quantas vagas imediatas existem para este cargo específico (null se não encontrar).\n\n"
                "EDITAL:\n{text}")


class CotaExtractorAgent:
    """Extrai as modalidades/cotas de participação do edital (usado no endpoint /cotas/)."""
    name = 'CotaExtractorAgent'

    def extract_cotas(self, edital_text: str, cargo: str = '') -> dict:
        """Returns {'cotas': [...], 'vagas_por_cota': {...}}."""
        prompt = _COTA_PROMPT.format(cargo=cargo or 'Geral', text=_build_edital_context(edital_text, max_chars=100_000))
        agent  = _make_agent(_COTA_INSTRUCTIONS, CotaExtractionResult, max_tokens=1024)

        try:
            result: CotaExtractionResult = _run_agent(agent, prompt, CotaExtractionResult)
            cotas = [str(c).strip() for c in result.cotas if c and str(c).strip()]
            vagas = {k: v for k, v in (result.vagas_por_cota or {}).items() if k in cotas}
            if not cotas:
                cotas = ['Ampla Concorrência']
            return {'cotas': cotas, 'vagas_por_cota': vagas}
        except Exception as exc:
            log.warning('cota_extractor_fallback', error=str(exc))
            try:
                agent_plain = _make_agent(
                    _COTA_INSTRUCTIONS + '\nResponda SOMENTE com JSON: {"cotas": [...], "vagas_por_cota": {...}}',
                    max_tokens=1024,
                )
                raw  = _run_agent(agent_plain, prompt)
                from agents.tools.llm import parse_json
                data  = parse_json(raw)
                cotas = [str(c).strip() for c in data.get('cotas', []) if c]
                vagas = data.get('vagas_por_cota', {})
                return {'cotas': cotas or ['Ampla Concorrência'], 'vagas_por_cota': vagas}
            except Exception:
                return {'cotas': ['Ampla Concorrência'], 'vagas_por_cota': {}}


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 2c - LocalidadeExtractorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_LOCALIDADE_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Localidades do sistema Nexus AI.
Especializado em identificar os municípios/localidades onde há vagas em editais de concursos públicos.

REGRAS:
- Identifique TODAS as localidades (cidades/municípios) onde há vagas para o cargo informado.
- Inclua o estado quando disponível (ex: "Curitiba/PR", "São Paulo/SP").
- Liste apenas localidades que aparecem explicitamente no edital - não invente.
- Se as vagas não forem distribuídas por localidade, retorne lista vazia.
- Para cada localidade, extraia o número de vagas IMEDIATAS para o cargo informado.
  Se o edital indica "CR" (Cadastro de Reserva) para uma localidade, registre vagas = 0.
  Use null apenas se o número não estiver informado de nenhuma forma.
- Não inclua regiões genéricas como "Interior" ou "Capital" a menos que seja o único dado disponível.
- Se uma retificação alterar a distribuição de vagas por localidade, use os valores da retificação.
"""

_LOCALIDADE_PROMPT = ("Liste TODAS as localidades (cidades/municípios) com vagas para o cargo: \"{cargo}\".\n"
                      "Para cada localidade, informe quantas vagas imediatas existem (null se não encontrar).\n"
                      "Se as vagas não forem distribuídas por localidade, retorne listas vazias.\n\n"
                      "EDITAL:\n{text}")


class LocalidadeExtractorAgent:
    """Extrai as localidades/municípios com vagas do edital (usado no endpoint /localidades/)."""
    name = 'LocalidadeExtractorAgent'

    def extract_localidades(self, edital_text: str, cargo: str = '') -> dict:
        """Returns {'localidades': [...], 'vagas_por_localidade': {...}}."""
        from agents.simulado.schemas import LocalidadeExtractionResult
        prompt = _LOCALIDADE_PROMPT.format(cargo=cargo or 'Geral', text=_build_edital_context(edital_text, max_chars=100_000))
        agent  = _make_agent(_LOCALIDADE_INSTRUCTIONS, LocalidadeExtractionResult, max_tokens=1024)

        try:
            result: LocalidadeExtractionResult = _run_agent(agent, prompt, LocalidadeExtractionResult)
            localidades = [str(l).strip() for l in result.localidades if l and str(l).strip()]
            vagas = {k: v for k, v in (result.vagas_por_localidade or {}).items() if k in localidades}
            return {'localidades': localidades, 'vagas_por_localidade': vagas}
        except Exception as exc:
            log.warning('localidade_extractor_fallback', error=str(exc))
            try:
                agent_plain = _make_agent(
                    _LOCALIDADE_INSTRUCTIONS + '\nResponda SOMENTE com JSON: {"localidades": [...], "vagas_por_localidade": {...}}',
                    max_tokens=1024,
                )
                raw  = _run_agent(agent_plain, prompt)
                from agents.tools.llm import parse_json
                data = parse_json(raw)
                localidades = [str(l).strip() for l in data.get('localidades', []) if l]
                vagas = data.get('vagas_por_localidade', {})
                return {'localidades': localidades, 'vagas_por_localidade': vagas}
            except Exception:
                return {'localidades': [], 'vagas_por_localidade': {}}


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 3 - ContentExtractorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_CONTENT_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Conteúdo Programático do sistema Nexus AI.
Filtra e refina o conteúdo programático exclusivo do cargo solicitado.

REGRAS CRÍTICAS:
- Cada cargo tem seu próprio conteúdo programático - NUNCA use disciplinas de um cargo para outro.
- Identifique o cargo exato na lista e retorne APENAS as disciplinas e tópicos dele.
- Se o campo disciplines_por_cargo já contiver o mapeamento para o cargo, use-o diretamente.
- Se não houver mapeamento pré-extraído, releia o EDITAL ORIGINAL para encontrar o conteúdo
  programático exclusivo daquele cargo.
- Se uma retificação alterar o conteúdo programático ou nome do cargo, use a versão da retificação.
"""

_CONTENT_PROMPT = """\
O candidato selecionou o cargo: "{cargo}"

Dados já extraídos do edital:
{analysis_json}

Cargos disponíveis: {cargos_list}

{edital_section}

Tarefas:
1. Identifique o cargo mais compatível com "{cargo}" na lista de cargos disponíveis.
2. Corrija o campo "cargo" para o nome exato do edital.
3. Se disciplines_por_cargo contiver o cargo, use EXATAMENTE aquelas disciplinas.
4. Caso contrário, busque no EDITAL ORIGINAL as disciplinas e tópicos EXCLUSIVOS desse cargo.
5. NUNCA misture conteúdo programático de cargos diferentes.
"""


class ContentExtractorAgent:
    """Agente 3 - Filtra o conteúdo programático pelo cargo selecionado."""
    name = 'ContentExtractorAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        if not ctx.cargo_hint:
            ctx.cargo_final = ctx.analysis.get('cargo', 'Cargo Geral')
            return ctx

        cargos = ctx.analysis.get('cargos_disponiveis') or [ctx.analysis.get('cargo', '')]

        # Atalho: se o mapeamento por cargo já foi extraído pelo EditalReaderAgent, use-o diretamente
        disciplines_por_cargo: dict = ctx.analysis.get('disciplines_por_cargo') or {}
        if disciplines_por_cargo:
            # Tenta match exato ou parcial (case-insensitive)
            cargo_lower = ctx.cargo_hint.lower()
            matched_key = next(
                (k for k in disciplines_por_cargo if k.lower() == cargo_lower),
                next((k for k in disciplines_por_cargo if cargo_lower in k.lower() or k.lower() in cargo_lower), None),
            )
            if matched_key:
                raw_discs = disciplines_por_cargo[matched_key]
                ctx.disciplines = [d if isinstance(d, dict) else d.model_dump() for d in raw_discs]
                ctx.cargo_final       = matched_key
                ctx.analysis['cargo'] = matched_key
                ctx.analysis['disciplines'] = ctx.disciplines
                log.info('content_extracted_from_map', job_id=ctx.job_id, cargo=ctx.cargo_final,
                         disciplines=len(ctx.disciplines))
                return ctx

        # Fallback: chama o LLM passando o texto do edital para extrair disciplinas do cargo
        edital_section = (
            f"EDITAL ORIGINAL (trecho):\n{ctx.edital_text[:25_000]}"
            if ctx.edital_text else ""
        )
        prompt = _CONTENT_PROMPT.format(
            cargo         = ctx.cargo_hint,
            analysis_json = json.dumps(ctx.analysis, ensure_ascii=False)[:6000],
            cargos_list   = ', '.join(f'"{c}"' for c in cargos),
            edital_section= edital_section,
        )
        agent = _make_agent(_CONTENT_INSTRUCTIONS, EditalAnalysis)

        try:
            result: EditalAnalysis = _run_agent(agent, prompt, EditalAnalysis)
            if result.disciplines:
                data = result.model_dump()
                ctx.analysis    = data
                ctx.disciplines = data['disciplines']
        except Exception as exc:
            log.warning('content_extractor_fallback', error=str(exc), job_id=ctx.job_id)

        ctx.cargo_final       = ctx.analysis.get('cargo') or ctx.cargo_hint or 'Cargo Geral'
        ctx.analysis['cargo'] = ctx.cargo_final
        log.info('content_extracted', job_id=ctx.job_id, cargo=ctx.cargo_final,
                 disciplines=len(ctx.disciplines))
        return ctx


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 4 - RequirementsExtractorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_REQUIREMENTS_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Requisitos do sistema Nexus AI.
Especializado em extrair informações objetivas de editais: vagas, salários, datas, taxas e links.
Procure em tabelas de vagas, seções de cronograma, taxas de inscrição e links oficiais.
Use valores exatos do edital - não arredonde, não estime.
Quando uma retificação alterar qualquer informação, use sempre o valor da retificação.
"""

_REQUIREMENTS_PROMPT = """\
Extraia as informações objetivas abaixo do edital para o cargo: "{cargo}"

Informações a extrair:
- Número do edital (ex: 001/2026)
- Vagas imediatas (número total AC+PcD+PPI)
- Cadastro de reserva (número total)
- Salário/vencimento inicial (valor exato com R$)
- Taxa de inscrição (valor exato com R$)
- Carga horária semanal
- Data prevista da prova objetiva
- Data limite para inscrição
- Data de resultado/gabarito
- Link oficial do site de inscrição
- Nome da empresa organizadora/banca executora

EDITAL:
{text}
"""


class RequirementsExtractorAgent:
    """Agente 4 - Extrai requisitos objetivos: vagas, salários, datas, taxas, links."""
    name = 'RequirementsExtractorAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        prompt = _REQUIREMENTS_PROMPT.format(
            cargo = ctx.cargo_final or ctx.analysis.get('cargo', 'Cargo Geral'),
            text  = _build_edital_context(ctx.edital_text),
        )
        agent = _make_agent(_REQUIREMENTS_INSTRUCTIONS, EditalMetadata)

        try:
            result: EditalMetadata = _run_agent(agent, prompt, EditalMetadata)
            ctx.edital_metadata = result.model_dump(exclude_none=True)
        except Exception as exc:
            log.warning('requirements_extractor_failed', error=str(exc), job_id=ctx.job_id)
            ctx.edital_metadata = {}

        log.info('requirements_extracted', job_id=ctx.job_id,
                 fields=list(ctx.edital_metadata.keys()))
        return ctx


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 5 - ScheduleExtractorAgent  (NOVO)
# ═══════════════════════════════════════════════════════════════════════════════

_SCHEDULE_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Extrator de Cronograma do sistema Nexus AI.
Especializado em identificar e extrair todos os eventos do cronograma de concursos públicos.

REGRAS:
- Extraia TODOS os eventos do cronograma, incluindo: inscrições, provas, gabaritos, resultados,
  recursos, homologação, convocação, posse e qualquer outro evento relevante.
- Se uma retificação alterar datas do cronograma original, use as datas da retificação.
- Use as datas exatas como aparecem no edital (não reformate).
- tipo: 'inscricao' (inscrição/taxa), 'prova' (aplicação de prova), 'gabarito' (divulgação),
  'resultado' (resultado/classificação/convocação), 'outro' (demais eventos).
- Ordene cronologicamente quando possível.
"""

_SCHEDULE_PROMPT = """\
Extraia o cronograma completo do concurso abaixo.
Inclua todos os eventos com suas respectivas datas.

EDITAL:
{text}
"""


class ScheduleExtractorAgent:
    """
    Agente 5 - Extrai o cronograma completo do concurso (NOVO).
    Saída: ctx.schedule_info (dict com lista de eventos)
    """
    name = 'ScheduleExtractorAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        prompt = _SCHEDULE_PROMPT.format(text=_build_edital_context(ctx.edital_text, max_chars=100_000))
        agent  = _make_agent(_SCHEDULE_INSTRUCTIONS, ScheduleInfo, max_tokens=2048)

        try:
            result: ScheduleInfo = _run_agent(agent, prompt, ScheduleInfo)
            ctx.schedule_info = result.model_dump()
        except Exception as exc:
            log.warning('schedule_extractor_failed', error=str(exc), job_id=ctx.job_id)
            ctx.schedule_info = {'events': []}

        events = len(ctx.schedule_info.get('events', []))
        log.info('schedule_extracted', job_id=ctx.job_id, events=events)
        return ctx


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 6 - BancaStyleAgent
# ═══════════════════════════════════════════════════════════════════════════════

class BancaStyleAgent:
    """Agente 6 - Carrega o perfil de estilo da banca (sem chamada LLM)."""
    name = 'BancaStyleAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        ctx.banca_style = get_style(ctx.banca_name)
        log.info('banca_style_loaded', banca=ctx.banca_name, job_id=ctx.job_id)
        return ctx


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 7 - BankSearchAgent
# ═══════════════════════════════════════════════════════════════════════════════

class BankSearchAgent:
    """
    Agente 7 - Busca questões no banco existente.

    Estratégia (ordem de qualidade):
      1. RAG via QuestionKnowledgeBase (PgVector ou coseno)
      2. ORM por disciplina + banca preferida
      3. ORM por palavras-chave dos tópicos
    """
    name = 'BankSearchAgent'

    def __init__(self, knowledge_base=None) -> None:
        self._kb = knowledge_base

    def run(self, ctx: AgentContext) -> AgentContext:
        used_ids: set = set()

        for disc in ctx.disciplines:
            name   = (disc.get('name') or '').strip()
            needed = max(1, disc.get('question_count') or 5)
            topics = disc.get('topics') or []

            found = self._search_disc(name, topics, ctx.banca_name, needed, used_ids)
            used_ids.update(q.id for q in found)
            ctx.bank_found[name] = found

        total = sum(len(v) for v in ctx.bank_found.values())
        log.info('bank_search_done', job_id=ctx.job_id, found=total,
                 needed=ctx.total_needed, gap=ctx.gap)
        return ctx

    def _search_disc(
        self,
        disc_name:  str,
        topics:     list[str],
        banca_name: str,
        needed:     int,
        used_ids:   set,
    ) -> list:
        from django.db.models import Q
        from quizzes.models import Question

        results:   list = []
        found_ids: set  = set(used_ids)

        # 1. RAG via Knowledge Base (PgVector ou coseno)
        if self._kb and self._kb.available:
            semantic = self._kb.search(
                discipline  = disc_name,
                topics      = topics,
                needed      = needed,
                exclude_ids = found_ids,
                banca_name  = banca_name,
            )
            results.extend(semantic)
            found_ids.update(q.id for q in semantic)

        # 2. ORM - mesma banca
        if len(results) < needed:
            gap     = needed - len(results)
            base_qs = (
                Question.objects
                .filter(is_active=True, discipline__name__icontains=disc_name)
                .exclude(id__in=found_ids)
                .select_related('discipline', 'banca')
                .prefetch_related('options')
            )
            if banca_name and banca_name.lower() not in ('não identificado', 'n/a', ''):
                banca_qs = list(base_qs.filter(banca__name__icontains=banca_name)[:gap])
                results.extend(banca_qs)
                found_ids.update(q.id for q in banca_qs)

        # 3. ORM - qualquer questão da disciplina
        if len(results) < needed:
            gap  = needed - len(results)
            rest = list(
                Question.objects
                .filter(is_active=True, discipline__name__icontains=disc_name)
                .exclude(id__in=found_ids)
                .select_related('discipline', 'banca')
                .prefetch_related('options')
                [:gap]
            )
            results.extend(rest)
            found_ids.update(q.id for q in rest)

        # 4. Palavras-chave dos tópicos
        if len(results) < needed and topics:
            gap     = needed - len(results)
            topic_q = Q()
            for topic in topics[:10]:
                words = [w for w in re.split(r'\W+', topic) if len(w) > 3][:4]
                for word in words:
                    topic_q |= Q(text__icontains=word)
                    topic_q |= Q(tags__name__icontains=word)
            if topic_q:
                extra = list(
                    Question.objects
                    .filter(is_active=True).filter(topic_q)
                    .exclude(id__in=found_ids)
                    .distinct()
                    .select_related('discipline', 'banca')
                    .prefetch_related('options')
                    [:gap]
                )
                results.extend(extra)

        return results[:needed]


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 8 - QuestionGeneratorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_GEN_INSTRUCTIONS = """\
Você é o Agente Gerador de Questões do sistema Nexus AI.
Cria questões originais e inéditas para concursos públicos brasileiros.
Excelência técnica, pedagogia sólida e fidelidade ao estilo da banca.

REGRAS ABSOLUTAS:
1. Exatamente 5 alternativas (A, B, C, D, E)
2. Exatamente 1 alternativa correta
3. Questões 100% originais - nunca reproduza questões conhecidas
4. Cada questão aborda um tópico diferente dos já cobertos
5. Distratores plausíveis e tecnicamente fundamentados
6. Compatibilidade com o cargo e nível do concurso
7. Justificativa clara e precisa da resposta correta
"""

_GEN_PROMPT = """\
Crie exatamente {count} questões de múltipla escolha para:
- Concurso:   {concurso}
- Cargo:      {cargo}
- Disciplina: {discipline}
- Banca:      {banca}

Diretrizes de estilo da banca:
{banca_style}

Conteúdo programático da disciplina:
{topics}

Tópicos JÁ ABORDADOS (NÃO repita):
{covered_topics}
"""


class QuestionGeneratorAgent:
    """
    Agente 8 - Gera questões para lacunas via Agno Agent + DeepSeek.

    - Agno Agent com output_schema=QuestionsBatch (Pydantic validado)
    - Geração paralela: até 3 disciplinas simultâneas (ThreadPoolExecutor)
    - Batches de 20 questões por chamada
    - Memória de tópicos cobertos (evita repetição entre batches)
    """
    name = 'QuestionGeneratorAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        discs_with_gap = [
            d for d in ctx.disciplines
            if (d.get('question_count') or 5) - len(ctx.bank_found.get(d.get('name', ''), [])) > 0
        ]

        if not discs_with_gap:
            log.info('generator_skip', job_id=ctx.job_id, reason='banco_completo')
            ctx.generated = {d.get('name', ''): [] for d in ctx.disciplines}
            return ctx

        workers = min(_MAX_WORKERS, len(discs_with_gap))
        with ThreadPoolExecutor(max_workers=workers) as executor:
            futures = {
                executor.submit(self._generate_disc, disc, ctx): disc
                for disc in discs_with_gap
            }
            for future in as_completed(futures):
                disc = futures[future]
                name = (disc.get('name') or '').strip()
                try:
                    ctx.generated[name] = future.result()
                except Exception as exc:
                    log.error('generator_disc_error', discipline=name, error=str(exc),
                              job_id=ctx.job_id)
                    ctx.generated[name]         = []
                    ctx.generation_errors[name] = str(exc)

        total_gen = sum(len(v) for v in ctx.generated.values())
        log.info('generator_done', job_id=ctx.job_id, total_generated=total_gen)
        return ctx

    def _generate_disc(self, disc: dict, ctx: AgentContext) -> list[dict]:
        name   = (disc.get('name') or '').strip()
        needed = max(1, disc.get('question_count') or 5)
        topics = disc.get('topics') or []
        gap    = needed - len(ctx.bank_found.get(name) or [])
        if gap <= 0:
            return []

        all_qs:    list[dict] = []
        remaining = gap
        agent     = _make_agent(_GEN_INSTRUCTIONS, QuestionsBatch, max_tokens=8192,
                                temperature=0.4)

        while remaining > 0:
            batch       = min(remaining, _BATCH_SIZE)
            covered     = ctx.memory.covered_topics(name)
            topics_str  = '\n'.join(f'- {t}' for t in (topics or ['Conteúdo geral']))
            covered_str = '\n'.join(f'- {t}' for t in covered[-15:]) or 'Nenhum ainda.'

            prompt = _GEN_PROMPT.format(
                count          = batch,
                concurso       = ctx.concurso,
                cargo          = ctx.cargo_final or 'Cargo Geral',
                discipline     = name,
                banca          = ctx.banca_name or 'Banca Geral',
                banca_style    = ctx.banca_style or DEFAULT_BANCA_STYLE,
                topics         = topics_str,
                covered_topics = covered_str,
            )

            try:
                result: QuestionsBatch = _run_agent(agent, prompt, QuestionsBatch)
                new_qs = [q.model_dump() for q in result.questions[:batch]]

                all_qs.extend(new_qs)
                for q in new_qs:
                    t = q.get('topic', '') if isinstance(q, dict) else getattr(q, 'topic', '')
                    if t:
                        ctx.memory.add_covered_topic(name, t)

            except Exception as exc:
                log.error('generator_batch_error', discipline=name, error=str(exc))
                break

            remaining -= batch

        return all_qs


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 9 - ValidatorAgent
# ═══════════════════════════════════════════════════════════════════════════════

class ValidatorAgent:
    """Agente 9 - Validação estrutural das questões geradas (sem LLM)."""
    name = 'ValidatorAgent'
    _VALID_LETTERS = {'A', 'B', 'C', 'D', 'E'}

    def run(self, ctx: AgentContext) -> AgentContext:
        total_ok = total_drop = 0

        for disc_name, questions in ctx.generated.items():
            ok: list[dict] = []
            for q in questions:
                q_dict = q if isinstance(q, dict) else (q.model_dump() if hasattr(q, 'model_dump') else {})
                err = self._validate(q_dict)
                if err:
                    total_drop += 1
                    log.debug('question_dropped', discipline=disc_name, reason=err)
                else:
                    ok.append(q_dict)
                    total_ok += 1
            ctx.validated[disc_name] = ok

        log.info('validator_done', job_id=ctx.job_id, ok=total_ok, dropped=total_drop)
        return ctx

    def _validate(self, q: dict) -> str | None:
        text = (q.get('text') or '').strip()
        if not text or len(text) < 20:
            return f'enunciado inválido ({len(text)} chars)'

        opts = q.get('options') or []
        if len(opts) != 5:
            return f'{len(opts)} alternativas (esperado 5)'

        seen_letters: set = set()
        for i, opt in enumerate(opts):
            opt_d    = opt if isinstance(opt, dict) else (opt.model_dump() if hasattr(opt, 'model_dump') else {})
            letter   = (opt_d.get('letter') or '').strip().upper()
            opt_text = (opt_d.get('text') or '').strip()
            if not opt_text:
                return f'alternativa {i + 1} inválida'
            if letter:
                if letter not in self._VALID_LETTERS:
                    return f'letra inválida: {letter}'
                if letter in seen_letters:
                    return f'letra duplicada: {letter}'
                seen_letters.add(letter)

        opt_texts = [(o.get('text') if isinstance(o, dict) else getattr(o, 'text', '')).strip().lower()
                     for o in opts]
        if len(set(opt_texts)) < len(opt_texts):
            return 'alternativas duplicadas'

        correct = [o for o in opts
                   if (o.get('is_correct') if isinstance(o, dict) else getattr(o, 'is_correct', False))]
        if len(correct) != 1:
            return f'{len(correct)} corretas (esperado 1)'

        ca = (q.get('correct_answer') or '').strip().upper()
        if not ca or ca not in self._VALID_LETTERS:
            return f'correct_answer inválido: {ca!r}'

        return None


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 10 - PedagogicalReviewerAgent
# ═══════════════════════════════════════════════════════════════════════════════

_REVIEWER_INSTRUCTIONS = """\
Você é o Agente Revisor Pedagógico do sistema Nexus AI.
Especialista em avaliação da qualidade pedagógica de questões de concurso público.

Avalie cada questão e reprove se houver:
- Ambiguidade no enunciado
- Mais de uma alternativa defensável como correta
- Distratores obviamente incorretos (qualidade baixa)
- Enunciado confuso ou mal formulado
- Gabarito incorreto

Aprove questões corretas, claras e bem formuladas. Seja criterioso mas justo.
"""

_REVIEWER_PROMPT = """\
Revise as questões abaixo para o cargo "{cargo}" - banca "{banca}":

{questions_json}

Para cada questão, informe: índice (0-based), aprovada (true/false), e problema se reprovada.
"""


class PedagogicalReviewerAgent:
    """Agente 10 - Revisão pedagógica das questões via Agno Agent."""
    name = 'PedagogicalReviewerAgent'

    _MIN_QUESTIONS_FOR_REVIEW = 5

    def run(self, ctx: AgentContext) -> AgentContext:
        total_gen = sum(len(v) for v in ctx.validated.values())
        if total_gen < self._MIN_QUESTIONS_FOR_REVIEW:
            log.info('reviewer_skip', job_id=ctx.job_id, reason='poucas_questoes',
                     total=total_gen)
            return ctx

        reviewed_ok = reviewed_drop = 0
        for disc_name, questions in ctx.validated.items():
            if not questions:
                continue
            approved         = self._review_batch(questions, ctx)
            dropped          = len(questions) - len(approved)
            ctx.validated[disc_name] = approved
            reviewed_ok   += len(approved)
            reviewed_drop += dropped

        log.info('reviewer_done', job_id=ctx.job_id, approved=reviewed_ok,
                 dropped=reviewed_drop)
        return ctx

    def _review_batch(self, questions: list[dict], ctx: AgentContext) -> list[dict]:
        questions_light = [
            {
                'index':          i,
                'text':           q.get('text', '')[:300],
                'options':        [{'letter': o.get('letter'), 'text': o.get('text', '')[:150]}
                                   for o in (q.get('options') or [])],
                'correct_answer': q.get('correct_answer', ''),
            }
            for i, q in enumerate(questions)
        ]

        prompt = _REVIEWER_PROMPT.format(
            cargo          = ctx.cargo_final or 'Geral',
            banca          = ctx.banca_name or 'Banca Geral',
            questions_json = json.dumps(questions_light, ensure_ascii=False),
        )
        agent = _make_agent(_REVIEWER_INSTRUCTIONS, ReviewBatch, max_tokens=4096)

        try:
            result: ReviewBatch = _run_agent(agent, prompt, ReviewBatch)
            rejected = {r.index for r in result.reviews if not r.approved}
            return [q for i, q in enumerate(questions) if i not in rejected]
        except Exception as exc:
            log.warning('reviewer_fallback', error=str(exc), job_id=ctx.job_id)
            return questions  # aprova tudo em caso de erro


# ─── Localidade helpers ───────────────────────────────────────────────────────

_UF_NAMES: dict[str, str] = {
    'AC': 'Acre', 'AL': 'Alagoas', 'AM': 'Amazonas', 'AP': 'Amapá',
    'BA': 'Bahia', 'CE': 'Ceará', 'DF': 'Distrito Federal', 'ES': 'Espírito Santo',
    'GO': 'Goiás', 'MA': 'Maranhão', 'MG': 'Minas Gerais', 'MS': 'Mato Grosso do Sul',
    'MT': 'Mato Grosso', 'PA': 'Pará', 'PB': 'Paraíba', 'PE': 'Pernambuco',
    'PI': 'Piauí', 'PR': 'Paraná', 'RJ': 'Rio de Janeiro', 'RN': 'Rio Grande do Norte',
    'RO': 'Rondônia', 'RR': 'Roraima', 'RS': 'Rio Grande do Sul', 'SC': 'Santa Catarina',
    'SE': 'Sergipe', 'SP': 'São Paulo', 'TO': 'Tocantins',
}


def _parse_localidade(localidade_hint: str) -> tuple[str, str]:
    """Retorna (city_name, state_code) de 'Cidade/UF' ou 'Cidade'."""
    if '/' in localidade_hint:
        parts = localidade_hint.rsplit('/', 1)
        city  = parts[0].strip()
        state = parts[1].strip().upper()[:2]
        return city, state
    return localidade_hint.strip(), ''


def _state_name_from_code(state_code: str) -> str:
    return _UF_NAMES.get(state_code.upper(), '')


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 11 - AssemblerAgent
# ═══════════════════════════════════════════════════════════════════════════════

class AssemblerAgent:
    """Agente 11 - Persiste o simulado completo no banco de dados (sem LLM)."""
    name = 'AssemblerAgent'

    def __init__(self, knowledge_base=None) -> None:
        self._kb = knowledge_base

    def run(self, ctx: AgentContext) -> AgentContext:
        if ctx.user is None:
            raise ValueError('AssemblerAgent: ctx.user não foi definido.')
        ctx.assembly_report = self._assemble(ctx, ctx.user)
        return ctx

    def _assemble(self, ctx: AgentContext, user) -> dict:
        from django.db import transaction
        from django.utils.text import slugify
        from quizzes.models import (
            Banca, Discipline, Option, Question,
            Quiz, QuizDiscipline, QuizLocality, QuizNature, QuizQuestion,
        )

        with transaction.atomic():
            nature_obj = self._get_or_create_nature(ctx.concurso)
            banca_obj  = self._get_or_create_banca(ctx.banca_name, ctx.banca_sigla, slugify)

            all_questions: list = []
            disc_summary:  list = []
            used_ids:      set  = set()

            for disc in ctx.disciplines:
                name     = (disc.get('name') or '').strip()
                needed   = max(1, disc.get('question_count') or 5)
                disc_obj = self._get_or_create_discipline(name, slugify)

                bank_qs = [q for q in (ctx.bank_found.get(name) or []) if q.id not in used_ids]
                used_ids.update(q.id for q in bank_qs)

                saved_gen: list = []
                for q_data in (ctx.validated.get(name) or []):
                    saved = self._save_question(q_data, disc_obj, nature_obj, banca_obj, user)
                    if saved and saved.id not in used_ids:
                        saved_gen.append(saved)
                        used_ids.add(saved.id)
                        if self._kb:
                            try:
                                self._kb.index_question(saved)
                            except Exception:
                                pass

                disc_total = bank_qs + saved_gen
                all_questions.extend(disc_total)
                disc_summary.append({
                    'name':          name,
                    'needed':        needed,
                    'found_in_bank': len(bank_qs),
                    'generated':     len(saved_gen),
                    'total':         len(disc_total),
                })

            if not all_questions:
                raise ValueError('Nenhuma questão disponível para montar o simulado.')

            concurso = ctx.analysis.get('concurso', 'Concurso Público')
            # Remove o texto "Edital (de Abertura) nº" mas preserva o número (ex: 001/2025)
            concurso = re.sub(r'\s*[-–-]?\s*Edital\s+(?:de\s+)?(?:Abertura\s+)?(?:n[°º]?\.?\s*)', ' ', concurso, flags=re.IGNORECASE).strip()
            concurso = re.sub(r'\s{2,}', ' ', concurso).strip()
            concurso = re.sub(r'\s*[-–-]+\s*$', '', concurso).strip()
            cargo    = ctx.cargo_final or ctx.analysis.get('cargo', '')

            orgao_raw = (ctx.analysis.get('orgao') or '').strip()
            _invalid  = {'não identificado', 'nao identificado', '', 'prefeitura', 'município', 'municipio'}
            orgao_ok  = orgao_raw and orgao_raw.lower() not in _invalid

            # Título = "Órgão - Concurso" quando o órgão está disponível
            if orgao_ok:
                # Evita duplicar o nome do órgão se ele já estiver embutido no campo concurso
                if orgao_raw.lower() not in concurso.lower():
                    title = f'{orgao_raw} - {concurso}'
                else:
                    title = concurso
            else:
                title = concurso

            from django.utils.dateparse import parse_date
            from django.utils import timezone as tz
            from datetime import datetime as _dt

            def _aware_date(date_str):
                d = parse_date(date_str)
                return tz.make_aware(_dt(d.year, d.month, d.day)) if d else None

            quiz = Quiz.objects.create(
                creator            = user,
                created_by         = user,
                updated_by         = user,
                title              = title[:255],
                description        = (
                    f'Simulado gerado automaticamente pelo Nexus AI. '
                    f'Cargo: {ctx.cargo_final}. '
                    f'Banca: {ctx.banca_name or "Não identificada"}.'
                ),
                cargo              = ctx.cargo_final,
                orgao              = ctx.analysis.get('orgao', ''),
                edital             = (ctx.edital_metadata or {}).get('edital_number', ''),
                nature             = nature_obj,
                banca              = banca_obj,
                status             = 'published',
                visibility         = ctx.visibility,
                is_active          = True,
                is_indeterminate   = ctx.is_indeterminate,
                start_date         = _aware_date(ctx.start_date) if ctx.start_date else None,
                end_date           = _aware_date(ctx.end_date)   if ctx.end_date   else None,
                allowed_attempts   = ctx.allowed_attempts,
                time_limit_minutes = ctx.time_limit_minutes,
                scoring_mode       = ctx.scoring_mode,
            )

            for idx, question in enumerate(all_questions):
                QuizQuestion.objects.create(quiz=quiz, question=question, order_index=idx)

            # ── Localidade escolhida pelo usuário ──────────────────────────────
            if ctx.localidade_hint:
                city_name, state_code = _parse_localidade(ctx.localidade_hint)
                QuizLocality.objects.create(
                    quiz                = quiz,
                    city_name           = city_name,
                    state_code          = state_code,
                    state_name          = _state_name_from_code(state_code),
                    immediate_vacancies = ctx.localidade_vagas or 0,
                )

            for ds in disc_summary:
                if ds['total'] == 0:
                    continue
                disc_obj = self._get_or_create_discipline(ds['name'], slugify)
                if disc_obj:
                    QuizDiscipline.objects.get_or_create(
                        quiz=quiz, discipline=disc_obj,
                        defaults={'question_count': ds['total']},
                    )

            total_needed = sum(d['needed']        for d in disc_summary)
            total_bank   = sum(d['found_in_bank'] for d in disc_summary)
            total_gen    = sum(d['generated']     for d in disc_summary)
            adherence    = min(100, round((len(all_questions) / max(total_needed, 1)) * 100))

            meta = ctx.edital_metadata or {}

            return {
                'simulado_id':           str(quiz.id),
                'simulado_title':        quiz.title,
                'concurso':              ctx.analysis.get('concurso', 'Não identificado'),
                'orgao':                 ctx.analysis.get('orgao',    'Não identificado'),
                'banca':                 ctx.analysis.get('banca',    'Não identificado'),
                'cargo':                 ctx.cargo_final,
                'escolaridade':          ctx.analysis.get('escolaridade', 'Não identificado'),
                'total_questoes':        len(all_questions),
                'total_declarado':       total_needed,
                'total_banco':           total_bank,
                'total_geradas':         total_gen,
                'aderencia_pct':         adherence,
                'disciplines':           disc_summary,
                'generation_errors':     dict(ctx.generation_errors),
                'schedule_info':         ctx.schedule_info,
                # Dados objetivos do concurso
                'edital_number':         meta.get('edital_number'),
                'vagas_imediatas':       meta.get('vagas_imediatas'),
                'cadastro_reserva':      meta.get('cadastro_reserva'),
                'salario':               meta.get('salario'),
                'taxa_inscricao':        meta.get('taxa_inscricao'),
                'carga_horaria':         meta.get('carga_horaria'),
                'data_prova':            meta.get('data_prova'),
                'data_limite_inscricao': meta.get('data_limite_inscricao'),
                'data_resultado':        meta.get('data_resultado'),
                'link_inscricao':        meta.get('link_inscricao'),
                'organizadora':          meta.get('organizadora'),
            }

    # ── Helpers ──────────────────────────────────────────────────────────────

    @staticmethod
    def _unique_slug(manager, base_slug: str) -> str:
        slug, n = base_slug, 1
        while manager.filter(slug=slug).exists():
            slug = f'{base_slug}-{n}'; n += 1
        return slug

    @classmethod
    def _get_or_create_discipline(cls, name: str, slugify_fn):
        from quizzes.models import Discipline
        name = (name or '').strip()[:100]
        if not name or name.lower() == 'não identificado':
            return None
        obj = Discipline.all_objects.filter(name__iexact=name).first()
        if obj:
            if getattr(obj, 'deleted_at', None):
                obj.deleted_at = None
                obj.save(update_fields=['deleted_at'])
            return obj
        slug = cls._unique_slug(Discipline.all_objects, slugify_fn(name)[:98])
        return Discipline.objects.create(name=name, slug=slug)

    @staticmethod
    def _get_or_create_nature(concurso_name: str):
        """
        Matches the concurso name against active QuizNature types in the DB.
        Never creates new types - only uses what's registered.
        Falls back to 'Outros' or the first active type if nothing matches.
        """
        import unicodedata
        from quizzes.models import QuizNature

        def normalize(s: str) -> str:
            s = s.lower().strip()
            return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode()

        # Palavras-chave que identificam cada tipo (checadas contra o nome do concurso)
        TYPE_KEYWORDS: dict[str, list[str]] = {
            'enem':                   ['enem'],
            'vestibular tradicional': ['vestibular'],
            'seletivo':               ['seletivo', 'processo seletivo'],
            'certificacao':           ['certifica'],
            'concurso publico':       ['concurso', 'prefeitura', 'governo', 'tribunal',
                                       'policia', 'militar', 'ministerio', 'federal',
                                       'estadual', 'municipal', 'camara', 'senado'],
            'outros':                 [],  # fallback
        }

        normalized_concurso = normalize(concurso_name or '')

        # Carrega todos os tipos ativos do banco
        active_natures = list(QuizNature.objects.filter(is_active=True))
        if not active_natures:
            # Nenhum tipo cadastrado — nada a combinar
            return None

        # Tenta combinar cada tipo do banco com o nome do concurso via palavras-chave
        fallback = None
        outros = None
        for nature in active_natures:
            key = normalize(nature.name)
            if key == 'outros':
                outros = nature
                continue
            if fallback is None:
                fallback = nature  # first active type as last resort

            keywords = TYPE_KEYWORDS.get(key, [normalize(nature.name)])
            if any(kw in normalized_concurso for kw in keywords):
                return nature

        # Sem correspondência — prefere 'Outros' se cadastrado, senão o primeiro ativo
        return outros or fallback

    @classmethod
    def _get_or_create_banca(cls, name: str, sigla: str, slugify_fn):
        from quizzes.models import Banca, ScoringRule
        name = (name or '').strip()[:100]
        if not name or name.lower() in ('não identificado', 'n/a', ''):
            return None

        # 1. Busca exata (case-insensitive)
        obj = Banca.all_objects.filter(name__iexact=name).first()

        # 2. Busca por sigla (se fornecida e sem match exato)
        if not obj and sigla:
            obj = Banca.all_objects.filter(sigla__iexact=sigla.strip()).first()

        if obj:
            if getattr(obj, 'deleted_at', None):
                obj.deleted_at = None
                obj.save(update_fields=['deleted_at'])
            return obj

        # 4. Cria nova banca com sigla derivada e regra Padrão
        effective_sigla = (sigla or '').strip()[:20]
        if not effective_sigla:
            effective_sigla = cls._derive_sigla(name)

        default_rule = ScoringRule.objects.filter(name='Padrão', is_system=True).first()
        slug = cls._unique_slug(Banca.all_objects, slugify_fn(name)[:98])
        return Banca.objects.create(
            name         = name,
            slug         = slug,
            sigla        = effective_sigla,
            scoring_rule = default_rule,
        )

    @staticmethod
    def _derive_sigla(name: str) -> str:
        """
        Extrai a sigla explícita do nome da banca.
        A sigla deve estar presente no nome - nunca é gerada a partir de iniciais.

        Padrões suportados (em ordem de prioridade):
          1. Após traço/dash: "Instituto X – IJK"  → "IJK"
          2. Em parênteses:   "Centro de Seleção (CESPE)" → "CESPE"
          3. Antes de barra:  "CESPE/CEBRASPE" → "CESPE"
          4. Palavra isolada em maiúsculo no final do nome
        """
        # 1. Sigla após traço (–, -, -)  no final: "... – IJK"
        m = re.search(r'[-–-]\s*([A-Z]{2,15})\s*$', name)
        if m:
            return m.group(1)[:20]

        # 2. Sigla entre parênteses: "(CESPE)"
        m = re.search(r'\(([A-Z]{2,15})\)', name)
        if m:
            return m.group(1)[:20]

        # 3. Sigla antes de barra: "CESPE/CEBRASPE"
        if '/' in name:
            candidate = name.split('/')[0].strip()
            if re.match(r'^[A-Z]{2,15}$', candidate):
                return candidate[:20]

        # 4. Última palavra em maiúsculo isolada (ex: nome termina em "CESPE")
        last = name.split()[-1] if name.split() else ''
        clean = re.sub(r'[^A-Za-z]', '', last)
        if clean and clean.isupper() and 2 <= len(clean) <= 15:
            return clean[:20]

        # Não encontrou sigla explícita - retorna vazio
        return ''

    @classmethod
    def _get_or_create_tag(cls, topic: str, slugify_fn) -> object | None:
        from quizzes.models import Tag
        name = (topic or '').strip()[:100]
        if not name:
            return None
        obj = Tag.all_objects.filter(name__iexact=name).first()
        if obj:
            if getattr(obj, 'deleted_at', None):
                obj.deleted_at = None
                obj.save(update_fields=['deleted_at'])
            return obj
        slug = cls._unique_slug(Tag.all_objects, slugify_fn(name)[:98])
        return Tag.objects.create(name=name, slug=slug)

    @classmethod
    def _save_question(cls, q: dict, disc_obj, nature_obj, banca_obj, user):
        from django.utils.text import slugify as _slugify
        from quizzes.models import Option, Question
        text = (q.get('text') or '').strip()
        if not text:
            return None
        if Question.objects.filter(text__iexact=text).exists():
            return None
        question = Question.objects.create(
            text       = text,
            type       = 'multiple_choice',
            is_active  = True,
            nature     = nature_obj,
            discipline = disc_obj,
            banca      = banca_obj,
            created_by = user,
            updated_by = user,
        )
        for i, opt in enumerate(q.get('options') or []):
            opt_d = opt if isinstance(opt, dict) else (opt.model_dump() if hasattr(opt, 'model_dump') else {})
            Option.objects.create(
                question    = question,
                text        = (opt_d.get('text') or '').strip(),
                is_correct  = bool(opt_d.get('is_correct', False)),
                order_index = i,
            )
        # Cria/atribui tag do tópico gerado pelo LLM
        topic = (q.get('topic') or '').strip()
        if topic:
            try:
                tag_obj = cls._get_or_create_tag(topic, _slugify)
                if tag_obj:
                    question.tags.add(tag_obj)
            except Exception:
                pass  # tag é extra - não quebra o fluxo
        return question


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 12 - FeedbackAnalysisAgent  (NOVO)
# ═══════════════════════════════════════════════════════════════════════════════

_FEEDBACK_INSTRUCTIONS = """\
Você é o Agente de Análise de Desempenho do sistema Nexus AI.
Especialista em análise pedagógica de resultados de simulados de concursos públicos.

Analise o desempenho do candidato e forneça:
1. Nível geral de preparação
2. Disciplinas com melhor desempenho
3. Disciplinas que precisam de atenção
4. Tópicos específicos com mais erros
5. Recomendações práticas de estudo
6. Resumo personalizado e motivador

Seja específico, objetivo e encorajador.
"""

_FEEDBACK_PROMPT = """\
Analise o desempenho do candidato neste simulado:

Simulado: {title}
Cargo: {cargo}
Banca: {banca}
Pontuação: {score:.1f}% ({correct}/{total} questões)

Desempenho por disciplina:
{disc_breakdown}

Questões com erro (primeiras {n_errors}):
{error_questions}
"""


class FeedbackAnalysisAgent:
    """
    Agente 12 - Análise de desempenho do candidato (NOVO).

    Gera feedback personalizado baseado no resultado do simulado.
    """
    name = 'FeedbackAnalysisAgent'

    def analyze(
        self,
        title:           str,
        cargo:           str,
        banca:           str,
        score_pct:       float,
        correct:         int,
        total:           int,
        disc_breakdown:  list[dict],
        error_questions: list[str],
    ) -> FeedbackAnalysis:
        disc_text = '\n'.join(
            f'- {d["discipline"]}: {d["correct"]}/{d["total"]} ({d["pct"]:.0f}%)'
            for d in disc_breakdown[:10]
        )
        errors_text = '\n'.join(f'- {q[:100]}' for q in error_questions[:8]) or 'N/A'

        prompt = _FEEDBACK_PROMPT.format(
            title         = title,
            cargo         = cargo,
            banca         = banca,
            score         = score_pct,
            correct       = correct,
            total         = total,
            disc_breakdown= disc_text,
            n_errors      = min(8, len(error_questions)),
            error_questions = errors_text,
        )
        agent = _make_agent(_FEEDBACK_INSTRUCTIONS, FeedbackAnalysis, max_tokens=2048,
                            temperature=0.3)

        try:
            return _run_agent(agent, prompt, FeedbackAnalysis)
        except Exception as exc:
            log.warning('feedback_agent_failed', error=str(exc))
            return FeedbackAnalysis(
                nivel_geral        = 'intermediário',
                resumo             = f'Você acertou {correct} de {total} questões ({score_pct:.0f}%).',
                recomendacoes      = ['Continue estudando com foco nas disciplinas com menor desempenho.'],
            )


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 13 - CandidateAssistantAgent  (NOVO)
# ═══════════════════════════════════════════════════════════════════════════════

_ASSISTANT_INSTRUCTIONS = """\
Você é o Nexus AI, assistente especializado em concursos públicos brasileiros.
Responda dúvidas do candidato com precisão, clareza e de forma amigável.

Foco em:
- Conteúdo do edital e requisitos do cargo
- Dicas de estudo e preparação
- Legislação e matérias do conteúdo programático
- Cronograma e datas importantes
- Estratégias para a prova

Seja objetivo, direto e encorajador.
Cite referências do edital quando relevante.
"""

_ASSISTANT_PROMPT = """\
Contexto do candidato:
- Concurso: {concurso}
- Cargo: {cargo}
- Banca: {banca}

Trecho relevante do edital:
{edital_excerpt}

Pergunta do candidato:
{question}
"""


class CandidateAssistantAgent:
    """
    Agente 13 - Assistente conversacional do candidato (NOVO).

    Responde dúvidas sobre o edital, conteúdo programático e estratégias de estudo.
    """
    name = 'CandidateAssistantAgent'

    def answer(
        self,
        question:      str,
        concurso:      str = '',
        cargo:         str = '',
        banca:         str = '',
        edital_excerpt: str = '',
    ) -> AssistantResponse:
        prompt = _ASSISTANT_PROMPT.format(
            concurso       = concurso or 'Não especificado',
            cargo          = cargo or 'Não especificado',
            banca          = banca or 'Não especificada',
            edital_excerpt = edital_excerpt[:3000] if edital_excerpt else 'Não disponível',
            question       = question,
        )
        agent = _make_agent(_ASSISTANT_INSTRUCTIONS, AssistantResponse, max_tokens=1024,
                            temperature=0.3)

        try:
            return _run_agent(agent, prompt, AssistantResponse)
        except Exception as exc:
            log.warning('assistant_agent_failed', error=str(exc))
            return AssistantResponse(
                resposta   = 'Desculpe, não consegui processar sua pergunta no momento. Tente novamente.',
                referencias= [],
                sugestoes  = [],
            )
