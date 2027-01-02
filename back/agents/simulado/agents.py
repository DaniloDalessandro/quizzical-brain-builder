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

from agents.core.context import TEMPO_DO_EDITAL, AgentContext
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

# Cada questão gerada ocupa ~430 tokens de saída; com 20 por chamada a resposta
# estourava o limite de 8192 tokens e o JSON vinha cortado (disciplina inteira perdida).
_BATCH_SIZE  = 8
_MIN_BATCH   = 2
# Folga gerada a mais por disciplina: a revisão pedagógica reprova algumas questões
# e o excesso é cortado depois (PedagogicalReviewerAgent), fechando o total do edital.
_SURPLUS_PCT = 0.35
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


# Cabeçalhos do conteúdo programático (normalmente em anexo, no fim do edital)
_CONTEUDO_MARKERS = [
    'CONTEÚDO PROGRAMÁTICO', 'CONTEÚDOS PROGRAMÁTICOS', 'CONTEUDO PROGRAMATICO',
    'CONHECIMENTOS GERAIS', 'OBJETOS DE AVALIAÇÃO', 'OBJETO DE AVALIAÇÃO',
    # regras da prova objetiva (nº de alternativas, pontuação mínima)
    'alternativas (A', 'DA PROVA OBJETIVA',
]

# Cabeçalhos do quadro de provas (nº de questões). Lidos antes de tudo: sem eles a leitura
# não acha a distribuição da prova (ex.: DPE/RN, quadro 7.1 na posição ~106 mil).
_QUADRO_CARGO_MARKERS = [
    'NÚMERO DE QUESTÕES', 'Nº DE QUESTÕES', 'N° DE QUESTÕES', 'QUANTIDADE DE QUESTÕES',
    'TOTAL DE QUESTÕES', 'QUANTIDADE DE ITENS', 'NÚMERO DE ITENS', 'QUADRO DE PROVAS', 'QUADRO DAS PROVAS',
    # Cebraspe: cabeçalho "PROVA/TIPO | GRUPO | ÁREA DE CONHECIMENTO | NÚMERO DE QUESTÕES",
    # que o PDF costuma quebrar em linhas fora de ordem
    'PROVA/TIPO', 'ÁREA DE CONHECIMENTO',
]
_QUADRO_CARGO_WINDOW_CHARS = 4_000
_QUADRO_CARGO_MAX_WINDOWS  = 4
# Edital de um cargo só cita o cargo o tempo todo: as janelas do cargo não ajudam e
# o conteúdo programático (anexo) passa a ter prioridade, com janela maior.
_CARGO_MENCOES_UBIQUO      = 12
_CONTEUDO_WINDOW_UBIQUO    = 30_000

_CARGO_BASE_CHARS     = 60_000   # início do edital: órgão, banca, quadro de provas
_CARGO_WINDOW_CHARS   = 7_000    # trecho lido a partir de cada menção ao cargo
_CONTEUDO_WINDOW_CHARS = 5_000   # trecho lido a partir de cada cabeçalho de conteúdo


def _flex_pattern(term: str) -> re.Pattern | None:
    """
    Regex tolerante para achar um termo no texto extraído do PDF.

    O pdfplumber costuma colar palavras ("ASSISTENTEADMINISTRATIVO",
    "Médico-Esp.") - por isso espaços e pontuação entre as palavras são opcionais.
    """
    words = re.findall(r'\w+', term or '')
    if not words:
        return None
    return re.compile(r'[\W_]*'.join(re.escape(w) for w in words), re.IGNORECASE)


def _build_cargo_context(text: str, cargo: str, max_chars: int = 120_000) -> str:
    """
    Contexto do edital focado no cargo escolhido.

    Editais grandes trazem o conteúdo programático em anexo, muito depois do
    limite lido pelo LLM (ex.: São Miguel do Araguaia/GO, 384 mil caracteres,
    conteúdo do cargo no Anexo IV por volta do caractere 264 mil). Aqui juntamos:
      1. o início do edital (órgão, banca e quadro de provas com nº de questões);
      2. os trechos a partir de cada menção ao cargo fora desse início
         (onde fica o conteúdo programático específico);
      3. os trechos dos cabeçalhos de conteúdo programático / conhecimentos gerais
         (disciplinas comuns a todos os cargos do mesmo nível).
    """
    if len(text) <= max_chars:
        return text
    pattern = _flex_pattern(cargo)
    if pattern is None:
        return _build_edital_context(text, max_chars=max_chars)

    # Metade do orçamento no máximo para o início; o resto para os trechos do cargo
    base_end = min(_CARGO_BASE_CHARS, max_chars // 2)
    windows: list[tuple[int, int, str]] = []

    def add(start: int, size: int, label: str) -> None:
        start = max(base_end, start - 200)
        end   = min(len(text), start + size)
        if end > start:
            windows.append((start, end, label))

    mencoes = list(pattern.finditer(text, base_end))
    ubiquo = len(mencoes) > _CARGO_MENCOES_UBIQUO
    for m in mencoes:
        add(m.start(), _CARGO_WINDOW_CHARS, f'CARGO: {cargo}')
    n_quadro = 0
    for marker in _QUADRO_CARGO_MARKERS:
        mp = _flex_pattern(marker)
        for m in mp.finditer(text, base_end):
            if n_quadro >= _QUADRO_CARGO_MAX_WINDOWS:
                break
            add(m.start(), _QUADRO_CARGO_WINDOW_CHARS, 'QUADRO')
            n_quadro += 1
    for marker in _CONTEUDO_MARKERS:
        mp = _flex_pattern(marker)
        tamanho = _CONTEUDO_WINDOW_UBIQUO if ubiquo else _CONTEUDO_WINDOW_CHARS
        for m in mp.finditer(text, base_end):
            add(m.start(), tamanho, marker)

    # Prioridade ao juntar janelas sobrepostas e ao gastar o orçamento:
    # quadro de provas > cargo > conteúdo (num edital de um cargo só: quadro > conteúdo > cargo)
    rank = {'QUADRO': 0, 'CARGO': 2 if ubiquo else 1}

    def prio(label: str) -> int:
        return rank.get('CARGO' if label.startswith('CARGO') else label, 1 if ubiquo else 2)

    windows.sort()
    merged: list[list] = []
    for start, end, label in windows:
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
            if prio(label) < prio(merged[-1][2]):
                merged[-1][2] = label
        else:
            merged.append([start, end, label])

    budget = max_chars - base_end
    chosen: list[list] = []
    for w in sorted(merged, key=lambda w: (prio(w[2]), w[0])):
        size = w[1] - w[0]
        if size <= budget:
            chosen.append(w)
            budget -= size

    # Sobrou orçamento: estica os trechos de conteúdo programático, do fim do edital para o
    # começo (o anexo com os tópicos de todas as disciplinas costuma ficar no fim).
    for w in sorted(chosen, key=lambda w: -w[0]):
        if budget <= 0:
            break
        if w[2] == 'QUADRO' or w[2].startswith('CARGO'):
            continue
        novo_fim = min(len(text), w[1] + budget)
        budget -= novo_fim - w[1]
        w[1] = novo_fim
    chosen.sort()
    unidos: list[list] = []
    for w in chosen:
        if unidos and w[0] <= unidos[-1][1]:
            unidos[-1][1] = max(unidos[-1][1], w[1])
        else:
            unidos.append(list(w))

    extra = ''.join(
        f'\n\n[...TRECHO ({label}, posição {start})...]\n{text[start:end]}'
        for start, end, label in unidos
    )
    return (text[:base_end] + extra)[:max_chars]

def _cabe(valor, model, campo: str) -> str:
    """
    Corta o texto no tamanho da coluna do banco (CharField max_length), na última
    palavra inteira, com reticências. Sem isso o Postgres recusa o simulado inteiro
    no último passo ("value too long for type character varying(200)"), como
    aconteceu com o título do edital da DPE/RN.
    """
    texto = re.sub(r'\s+', ' ', str(valor or '')).strip()
    limite = model._meta.get_field(campo).max_length
    if not limite or len(texto) <= limite:
        return texto
    corte = texto[:limite - 1]
    if ' ' in corte[limite // 2:]:
        corte = corte[:corte.rfind(' ')]
    return corte.rstrip(' ,;:-–') + '…'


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
- question_count: número oficial de questões da disciplina, copiado do quadro de provas do edital.
  NUNCA estime nem distribua proporcionalmente: se o edital não informar, use 0.
- total_questoes: total de questões da prova objetiva do cargo, copiado do quadro de provas (0 se não informado).
  Só disciplinas da prova OBJETIVA entram em "disciplines" (redação/discursiva/títulos ficam de fora).
- topics: conteúdo programático real (mínimo 3, máximo 12 por disciplina). Cada tópico é curto
  (até 12 palavras). Com mais de 8 disciplinas, no máximo 8 tópicos por disciplina: a resposta
  inteira precisa caber, senão o JSON é cortado e a leitura se perde.
- grupos: só quando o quadro da prova objetiva der o número de questões por GRUPO/BLOCO e não por
  disciplina (ex.: "Grupo I – 25 questões: Direito Constitucional; Direito Administrativo").
  Um item por grupo com nome, total_questoes e a lista de disciplinas do grupo. Nesse caso liste
  TODAS as disciplinas de todos os grupos em "disciplines", com question_count 0 (nunca estime) e
  os tópicos do conteúdo programático de cada uma. Vazio quando o quadro já dá o número de cada disciplina.
  A tabela do quadro pode continuar na página seguinte, depois do cabeçalho repetido
  ("PROVA/TIPO GRUPO ÁREA DE CONHECIMENTO..."): as disciplinas que aparecem logo depois desse
  cabeçalho, antes da próxima prova (ex.: discursiva), ainda são do último grupo.

FORMATO: responda SOMENTE com JSON válido. Nenhum texto antes ou depois.
"""

_READER_PROMPT = "Analise o edital abaixo e extraia a estrutura completa da prova.\n\nEDITAL:\n{text}"

_READER_CARGO_PROMPT = """\
Analise o edital abaixo e extraia a estrutura da prova.

O candidato escolheu o cargo: "{cargo}".
- Em "cargo", use o nome exato desse cargo no edital.
- Em "disciplines", liste SOMENTE as disciplinas da prova objetiva DESSE cargo, com o número
  de questões do quadro de provas em que esse cargo aparece (os quadros agrupam cargos do mesmo nível).
- Em "total_questoes", o total de questões da prova objetiva desse cargo no mesmo quadro.
  A soma das disciplinas tem que bater com esse total. Não estime números que não estejam no edital (use 0).
- Em cada disciplina, "peso" = pontos de cada questão dessa disciplina no quadro do cargo (coluna Peso).
- Preencha também as regras da prova objetiva: "num_alternativas" (ex.: "4 alternativas (A, B, C e D)" → 4),
  "duracao_minutos" do período do cargo (ex.: 4h → 240) com o trecho do edital em "duracao_trecho"
  (se o edital não disser a duração, deixe null - nunca estime),
  "pontuacao_minima" em pontos para não ser eliminado, ou "pontuacao_minima_percentual" quando o
  edital der a nota mínima em % (ex.: "50% de acertos" → 50), e "regras_eliminatorias" com as outras
  regras de PONTUAÇÃO que eliminam na prova objetiva (ex.: "zerar qualquer disciplina elimina");
  regras de conduta (faltar, documento, celular) não entram.
- Os tópicos de cada disciplina vêm do conteúdo programático (normalmente em anexo):
  disciplinas comuns pelo bloco do nível de escolaridade do cargo; conhecimentos específicos
  pelo bloco com o nome do cargo. Não invente tópicos que não estejam no texto.
- Se o quadro da prova objetiva só der o número de questões por GRUPO ou BLOCO (ex.: "Grupo I – 25
  questões", "Conhecimentos Básicos – 50 itens") e listar as disciplinas de cada grupo, preencha
  "grupos" (nome, total_questoes e disciplinas de cada grupo) e liste em "disciplines" TODAS as
  disciplinas de TODOS os grupos, com question_count 0 e os tópicos de cada uma.
  "total_questoes" é a soma dos grupos.
- "disciplines_por_cargo" pode ficar vazio.

O texto abaixo traz o início do edital e os trechos relevantes do restante (marcados com [...TRECHO...]).

EDITAL:
{text}"""

_READER_ATTEMPTS = 2


class EditalReaderAgent:
    """Agente 1 - Lê o edital e extrai estrutura + todos os cargos usando Agno Agent."""
    name = 'EditalReaderAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        prompt = self.build_prompt(ctx.edital_text, ctx.cargo_hint)

        data: dict = {}
        for attempt in range(1, _READER_ATTEMPTS + 1):
            data = self._read(prompt, ctx.job_id)
            if data.get('disciplines'):
                break
            log.warning('edital_reader_sem_disciplinas', job_id=ctx.job_id, tentativa=attempt)

        pelo_quadro = False
        if not data.get('disciplines') and ctx.cargo_hint:
            data, pelo_quadro = self._pelo_quadro(ctx, data)

        if not data.get('disciplines'):
            raise ValueError('Nenhuma disciplina identificada no edital.')

        if ctx.cargo_hint:
            # Leitura já focada no cargo: o ContentExtractor não precisa refazer
            ctx.cargo_focus_read = True
        if pelo_quadro:
            log.info('edital_reader_pelo_quadro', job_id=ctx.job_id, disciplines=len(data['disciplines']))
        ctx.analysis    = data
        ctx.disciplines = data.get('disciplines', [])
        log.info('edital_read', job_id=ctx.job_id, disciplines=len(ctx.disciplines),
                 cargos=len(data.get('cargos_disponiveis', [])), banca=ctx.banca_name)
        return ctx

    @staticmethod
    def _pelo_quadro(ctx: AgentContext, data: dict) -> tuple[dict, bool]:
        """
        Última tentativa quando a leitura completa não trouxe disciplinas: lê só o quadro de
        provas do cargo (resposta curta, sem tópicos). Edital com muitas disciplinas, como a
        DPE/RN (12 disciplinas de Direito, 4 grupos), às vezes estoura o limite de saída do
        modelo na leitura completa e o JSON vem cortado. O quadro dá as disciplinas, os
        números e os grupos; sem tópicos, as questões seguem o nome da disciplina.
        """
        quadro = EditalCheckAgent._ler_quadro(ctx, ctx.cargo_hint)
        if not quadro:
            return data, False
        discs = [
            {'name': d['name'].strip(), 'question_count': int(d.get('question_count') or 0),
             'topics': [], 'peso': float(d.get('peso') or 0) or 1.0}
            for d in quadro.get('disciplinas') or [] if (d.get('name') or '').strip()
        ]
        grupos = quadro.get('grupos') or []
        if grupos:
            discs = repartir_por_grupo(discs, grupos)
        if not discs:
            return data, False
        novo = dict(data or {})
        novo['disciplines'] = discs
        novo['grupos'] = grupos or novo.get('grupos') or []
        if not novo.get('total_questoes'):
            novo['total_questoes'] = int(quadro.get('total_questoes') or 0) or _total_grupos(grupos)
        return novo, True

    @staticmethod
    def build_prompt(edital_text: str, cargo_hint: str = '') -> str:
        if cargo_hint:
            return _READER_CARGO_PROMPT.format(
                cargo=cargo_hint, text=_build_cargo_context(edital_text, cargo_hint),
            )
        return _READER_PROMPT.format(text=edital_text[:65_000])

    @staticmethod
    def _read(prompt: str, job_id: str) -> dict:
        agent = _make_agent(_READER_INSTRUCTIONS, EditalAnalysis, max_tokens=8192)
        estruturado: dict = {}
        try:
            result: EditalAnalysis = _run_agent(agent, prompt, EditalAnalysis)
            estruturado = result.model_dump()
            if estruturado.get('disciplines'):
                return estruturado
            # Com o schema forçado o modelo às vezes devolve "disciplines": [] quando o
            # edital não traz o quadro de questões (ex.: UFF 212/2016). Sem disciplinas o
            # job inteiro falhava; a leitura livre costuma listá-las (com 0 questões,
            # que o montador completa).
            log.warning('edital_reader_schema_sem_disciplinas', job_id=job_id)
        except Exception as exc:
            log.warning('edital_reader_fallback', error=str(exc), job_id=job_id)
        # Fallback: sem schema forçado, parseia JSON manualmente
        _json_suffix = '\n\nRetorne SOMENTE o objeto JSON. Sem markdown, sem texto antes ou depois.'
        agent_plain = _make_agent(_READER_INSTRUCTIONS + _json_suffix, max_tokens=8192)
        try:
            raw = _run_agent(agent_plain, prompt)
        except Exception as exc:
            log.warning('edital_reader_plain_falhou', error=str(exc), job_id=job_id)
            return estruturado
        from agents.tools.llm import parse_json
        try:
            data = parse_json(raw)
        except ValueError as exc:  # JSON cortado ou inválido: fica com a leitura estruturada
            log.warning('edital_reader_plain_json_invalido', error=str(exc)[:200], job_id=job_id)
            return estruturado
        if not isinstance(data, dict) or not data.get('disciplines'):
            return estruturado
        # Mantém os campos que a leitura estruturada já trouxe e usa as disciplinas da livre.
        junto = {**estruturado, **{k: v for k, v in data.items() if v not in (None, '', [], {})}}
        try:
            return EditalAnalysis.model_validate(junto).model_dump()  # mesmos campos/defaults do schema
        except Exception:
            return junto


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

        # Leitura já focada no cargo (EditalReader com cargo_hint): disciplinas já são do cargo
        if ctx.cargo_focus_read and ctx.disciplines:
            nome = (ctx.analysis.get('cargo') or '').strip()
            if not nome or nome.lower() in ('não identificado', 'nao identificado'):
                nome = ctx.cargo_hint
            ctx.cargo_final       = nome
            ctx.analysis['cargo'] = nome
            log.info('content_extracted_focused', job_id=ctx.job_id, cargo=ctx.cargo_final,
                     disciplines=len(ctx.disciplines))
            return ctx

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
                # O total lido era do cargo principal: o EditalCheck confere o deste cargo
                ctx.analysis['total_questoes'] = 0
                log.info('content_extracted_from_map', job_id=ctx.job_id, cargo=ctx.cargo_final,
                         disciplines=len(ctx.disciplines))
                return ctx

        # Fallback: chama o LLM passando o texto do edital para extrair disciplinas do cargo
        edital_section = (
            f"EDITAL ORIGINAL (trechos):\n{_build_cargo_context(ctx.edital_text, ctx.cargo_hint, max_chars=60_000)}"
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
# AGENTE 3b - EditalCheckAgent (confere o quadro de provas do cargo)
# ═══════════════════════════════════════════════════════════════════════════════
#
# Regra (Danilo, 07/12/2026): todo edital é conferido antes de montar o simulado.
# O simulado segue o quadro de provas do cargo: número de questões de cada
# disciplina e total da prova objetiva. Nada de estimativa: se o edital não
# fecha a conta, o simulado não é criado.

_QUADRO_MARKERS = [
    'QUADRO DE PROVAS', 'QUADRO DAS PROVAS', 'DAS PROVAS', 'PROVA OBJETIVA', 'PROVAS OBJETIVAS',
    'NÚMERO DE QUESTÕES', 'NUMERO DE QUESTOES', 'Nº DE QUESTÕES', 'N° DE QUESTÕES', 'NO DE QUESTÕES',
    'QUANTIDADE DE QUESTÕES', 'TOTAL DE QUESTÕES', 'QUANTIDADE DE ITENS', 'NÚMERO DE ITENS',
    # Cebraspe: o PDF quebra o cabeçalho "NÚMERO DE QUESTÕES" em linhas ("NÚMERO DE / PROVA/TIPO ...")
    'PROVA/TIPO', 'ÁREA DE CONHECIMENTO',
]
_QUADRO_WINDOW_CHARS = 5_000
_CHECK_ATTEMPTS      = 2

_CHECK_INSTRUCTIONS = _EDITAL_CONTEXT_RULES + """\
Você é o Agente Conferente do Quadro de Provas do sistema Nexus AI.
Sua única tarefa é copiar, do edital, o quadro da PROVA OBJETIVA de um cargo:
as disciplinas, o número de questões de cada uma e o total de questões.

REGRAS:
- Copie os números exatamente como estão no edital. NUNCA estime, arredonde ou distribua.
- Os quadros costumam agrupar cargos pelo nível de escolaridade ou por código: use o quadro em que o cargo aparece.
- Só a prova OBJETIVA: redação, prova discursiva, prática, títulos e TAF ficam de fora.
- Se o número de uma disciplina não estiver no edital, use 0. Se o total não estiver, use 0.
- Retificações têm precedência sobre o edital original.
- Em "trecho", copie a linha/tabela do edital de onde tirou os números (no máximo 400 caracteres).
- Se o quadro só der o número de questões por GRUPO/BLOCO (ex.: "Grupo I – 25 questões"), preencha
  "grupos" com nome, total e as disciplinas de cada grupo, e liste essas disciplinas em "disciplinas"
  com question_count 0. Não reparta o total do grupo.
  A tabela do quadro pode continuar na página seguinte, depois do cabeçalho repetido
  ("PROVA/TIPO GRUPO ÁREA DE CONHECIMENTO..."): as disciplinas que aparecem logo depois desse
  cabeçalho, antes da próxima prova (ex.: discursiva), ainda são do último grupo.
"""

_CHECK_PROMPT = """\
Cargo: "{cargo}"

Disciplinas que já identificamos para esse cargo (podem estar com números errados):
{disciplinas}

Copie do edital abaixo o quadro da prova objetiva DESSE cargo.

EDITAL:
{text}"""


def _norm_nome(s: str) -> str:
    import unicodedata
    s = unicodedata.normalize('NFD', (s or '').lower()).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


_STOPWORDS_NOME = {'de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'no', 'na', 'nos', 'nas', 'para'}


def _tokens_nome(s: str) -> set[str]:
    return {w for w in _norm_nome(s).split() if w not in _STOPWORDS_NOME and len(w) > 1}


def _mesma_disciplina(a: str, b: str) -> bool:
    """Compara nomes de disciplina tolerando variações ("Língua Portuguesa" x "Portuguesa")."""
    na, nb = _norm_nome(a), _norm_nome(b)
    if not na or not nb:
        return False
    if na == nb or na in nb or nb in na:
        return True
    ta, tb = _tokens_nome(a), _tokens_nome(b)
    if not ta or not tb:
        return False
    return len(ta & tb) / min(len(ta), len(tb)) >= 0.6


def problemas_estrutura(disciplines: list[dict], total: int) -> list[str]:
    """
    O que impede o simulado de seguir o edital. Lista vazia = estrutura conferida.

    - toda disciplina precisa do número oficial de questões (> 0);
    - o total da prova objetiva precisa estar no edital;
    - a soma das disciplinas tem que ser igual a esse total.
    """
    if not disciplines:
        return ['nenhuma disciplina da prova objetiva foi identificada']
    problemas = []
    for d in disciplines:
        if int(d.get('question_count') or 0) <= 0:
            problemas.append(f'a disciplina "{(d.get("name") or "").strip()}" está sem o número de questões')
    soma = sum(int(d.get('question_count') or 0) for d in disciplines)
    if int(total or 0) <= 0:
        problemas.append('o total de questões da prova objetiva não foi encontrado')
    elif soma != int(total):
        problemas.append(f'a soma das disciplinas ({soma}) não bate com o total da prova ({int(total)})')
    return problemas


AVISO_DIVISAO_ESTIMADA = (
    'Divisão por disciplina estimada: o edital informa só o total por grupo.'
)


def _total_grupos(grupos: list[dict]) -> int:
    return sum(int(g.get('total_questoes') or 0) for g in grupos or [])


def repartir_por_grupo(disciplines: list[dict], grupos: list[dict]) -> list[dict]:
    """
    Edital que só dá o total por grupo (ex.: DPE/RN, Cebraspe: "Grupo I – 25 questões:
    Constitucional, Administrativo, Princípios Institucionais"). Decisão do Danilo (09/12/2026):
    o total do grupo fica exatamente o do edital e é repartido igualmente entre as disciplinas
    do grupo que vieram sem número; o resto vai para as primeiras (25 entre 3 → 9, 8, 8).

    Disciplinas que já têm número ficam como estão (o que sobra do grupo é repartido entre as
    outras). Disciplinas listadas no grupo e ausentes em `disciplines` entram sem tópicos.
    As repartidas ganham "estimada": True; todas as do grupo ganham "grupo": <nome>.
    """
    discs = [dict(d) for d in disciplines]
    for g in grupos or []:
        nome_g = (g.get('nome') or '').strip()
        total_g = int(g.get('total_questoes') or 0)
        nomes = [n.strip() for n in (g.get('disciplinas') or []) if (n or '').strip()]
        if total_g <= 0 or not nomes:
            continue
        membros: list[int] = []
        for nome in nomes:
            idx = next((i for i, d in enumerate(discs)
                        if i not in membros and _norm_nome(d.get('name', '')) == _norm_nome(nome)), None)
            if idx is None:
                idx = next((i for i, d in enumerate(discs)
                            if i not in membros and not d.get('grupo')
                            and _mesma_disciplina(d.get('name', ''), nome)), None)
            if idx is None:
                discs.append({'name': nome, 'question_count': 0, 'topics': [], 'peso': 1.0})
                idx = len(discs) - 1
            membros.append(idx)
        for i in membros:
            discs[i]['grupo'] = nome_g
        sem_numero = [i for i in membros if int(discs[i].get('question_count') or 0) <= 0]
        resto = total_g - sum(int(discs[i].get('question_count') or 0) for i in membros)
        if not sem_numero or resto < len(sem_numero):
            continue  # nada a repartir, ou o grupo não comporta: a checagem aponta
        base, sobra = divmod(resto, len(sem_numero))
        for pos, i in enumerate(sem_numero):
            discs[i]['question_count'] = base + (1 if pos < sobra else 0)
            discs[i]['estimada'] = True
    return discs


def problemas_grupos(disciplines: list[dict], grupos: list[dict]) -> list[str]:
    """A soma das disciplinas de cada grupo tem que ser igual ao total do grupo."""
    problemas = []
    for g in grupos or []:
        nome_g = (g.get('nome') or '').strip()
        total_g = int(g.get('total_questoes') or 0)
        if total_g <= 0 or not g.get('disciplinas'):
            continue
        soma = sum(int(d.get('question_count') or 0) for d in disciplines if d.get('grupo') == nome_g)
        if soma != total_g:
            problemas.append(f'o {nome_g} soma {soma} questões, mas o edital dá {total_g}')
    return problemas


def mensagem_estrutura_nao_conferida(cargo: str, problemas: list[str], total: int,
                                     n_disciplinas: int = 0) -> str:
    """
    Motivo da recusa para o usuário. Quando nenhuma disciplina tem número de
    questões no edital (ex.: Cebraspe, que só dá o total por bloco: "Conhecimentos
    Básicos 50 itens, Específicos 70"), não adianta pedir o "edital completo".
    """
    sem_numero = [p for p in problemas if 'sem o número de questões' in p]
    if n_disciplinas and len(sem_numero) >= n_disciplinas:
        total_txt = f'{int(total)} questões' if int(total or 0) > 0 else 'o total de questões'
        return (
            f'O edital traz {total_txt} do cargo "{cargo}" só por bloco de conhecimentos e não diz '
            'quantas questões cada disciplina tem. Sem esse número o simulado não teria a mesma '
            'distribuição da prova, por isso não foi criado.'
        )
    return (
        f'Não foi possível conferir o número de questões do cargo "{cargo}" no edital: '
        f'{"; ".join(problemas)}. O simulado não foi criado para não ficar diferente da prova. '
        'Envie o edital completo (com o quadro de provas, anexos e retificações) e tente novamente.'
    )


def _build_quadro_context(text: str, cargo: str, max_chars: int = 100_000) -> str:
    """Início do edital + trechos do quadro de provas e das menções ao cargo."""
    if len(text) <= max_chars:
        return text
    base_end = min(40_000, max_chars // 3)
    windows: list[tuple[int, int, str]] = []

    def add(start: int, size: int, label: str) -> None:
        start = max(base_end, start - 300)
        end   = min(len(text), start + size)
        if end > start:
            windows.append((start, end, label))

    for marker in _QUADRO_MARKERS:
        mp = _flex_pattern(marker)
        if mp:
            for m in mp.finditer(text, base_end):
                add(m.start(), _QUADRO_WINDOW_CHARS, 'QUADRO')
    cargo_pattern = _flex_pattern(cargo)
    if cargo_pattern:
        for m in cargo_pattern.finditer(text, base_end):
            add(m.start(), 2_500, 'CARGO')

    windows.sort()
    merged: list[list] = []
    for start, end, label in windows:
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
            if label == 'QUADRO':
                merged[-1][2] = label
        else:
            merged.append([start, end, label])

    budget = max_chars - base_end
    chosen: list[list] = []
    for w in [w for w in merged if w[2] == 'QUADRO'] + [w for w in merged if w[2] != 'QUADRO']:
        size = w[1] - w[0]
        if size <= budget:
            chosen.append(w)
            budget -= size
    chosen.sort()
    extra = ''.join(
        f'\n\n[...TRECHO ({label}, posição {start})...]\n{text[start:end]}'
        for start, end, label in chosen
    )
    return (text[:base_end] + extra)[:max_chars]


class EditalCheckAgent:
    """
    Agente 3b - Confere se a estrutura da prova bate com o edital.

    1. Se a leitura já trouxe o total da prova e a soma das disciplinas bate, aprova.
    2. Senão, relê só o quadro de provas do cargo e corrige os números
       (disciplinas que não estão no quadro saem; as que faltam entram).
    3. Se mesmo assim não fechar, o job falha com o motivo: o simulado
       nunca é criado com número de questões diferente do edital.
    """
    name = 'EditalCheckAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        cargo = ctx.cargo_final or ctx.cargo_hint or ctx.analysis.get('cargo', '')
        total = int(ctx.analysis.get('total_questoes') or 0)
        grupos = ctx.analysis.get('grupos') or []
        if grupos:
            ctx.disciplines = repartir_por_grupo(ctx.disciplines, grupos)
            ctx.analysis['disciplines'] = ctx.disciplines
            if total <= 0:
                total = _total_grupos(grupos)
        problemas = problemas_estrutura(ctx.disciplines, total) + problemas_grupos(ctx.disciplines, grupos)
        if not problemas:
            self._aprovar(ctx, total, 'leitura do edital', '', grupos)
            return ctx

        log.warning('edital_check_divergente', job_id=ctx.job_id, cargo=cargo, problemas=problemas)
        total_visto = total
        for tentativa in range(1, _CHECK_ATTEMPTS + 1):
            quadro = self._ler_quadro(ctx, cargo)
            if not quadro:
                continue
            discs  = self.aplicar_quadro(ctx.disciplines, quadro)
            total_q = int(quadro.get('total_questoes') or 0)
            grupos_q = quadro.get('grupos') or grupos
            if grupos_q:
                discs = repartir_por_grupo(discs, grupos_q)
                if total_q <= 0:
                    total_q = _total_grupos(grupos_q)
            total_visto = max(total_visto, total_q)
            problemas = problemas_estrutura(discs, total_q) + problemas_grupos(discs, grupos_q)
            if not problemas:
                ctx.disciplines = discs
                ctx.analysis['disciplines']    = discs
                ctx.analysis['total_questoes'] = total_q
                ctx.analysis['grupos']         = grupos_q
                self._aprovar(ctx, total_q, 'quadro de provas', quadro.get('trecho') or '', grupos_q)
                return ctx
            log.warning('edital_check_quadro_divergente', job_id=ctx.job_id, tentativa=tentativa,
                        problemas=problemas)

        raise ValueError(mensagem_estrutura_nao_conferida(cargo, problemas, total_visto,
                                                          len(ctx.disciplines)))

    @staticmethod
    def aplicar_quadro(disciplines: list[dict], quadro: dict) -> list[dict]:
        """Ajusta as disciplinas aos números do quadro, preservando os tópicos já extraídos."""
        itens = [q for q in (quadro.get('disciplinas') or []) if (q.get('name') or '').strip()]
        if not itens:
            # Quadro só com o total: mantém as disciplinas e deixa a soma ser conferida
            return [dict(d) for d in disciplines]
        nomes = [d.get('name', '') for d in disciplines]
        par: dict[int, int] = {}          # índice no quadro -> índice em disciplines
        usados: set[int] = set()

        def casar(criterio) -> None:
            for qi, item in enumerate(itens):
                if qi in par:
                    continue
                for di, nome in enumerate(nomes):
                    if di not in usados and criterio(nome, item['name']):
                        par[qi] = di
                        usados.add(di)
                        break

        casar(lambda a, b: _norm_nome(a) == _norm_nome(b))
        casar(_mesma_disciplina)
        # Sobras: nomes longos x curtos ("Realidade Étnica, Social... de Goiás" x "Realidade de Goiás")
        casar(lambda a, b: len(_tokens_nome(a) & _tokens_nome(b)) >= 2)

        resultado: list[dict] = []
        for qi, item in enumerate(itens):
            nova = dict(disciplines[par[qi]]) if qi in par else {'name': item['name'].strip(), 'topics': []}
            nova['question_count'] = int(item.get('question_count') or 0)
            if float(item.get('peso') or 0) > 0:
                nova['peso'] = float(item['peso'])
            resultado.append(nova)
        for i, d in enumerate(disciplines):
            if i not in usados:
                log.info('edital_check_disciplina_fora_do_quadro', discipline=d.get('name'))
        return resultado

    @staticmethod
    def _aprovar(ctx: AgentContext, total: int, fonte: str, trecho: str,
                 grupos: list[dict] | None = None) -> None:
        estimadas = [(d.get('name') or '').strip() for d in ctx.disciplines if d.get('estimada')]
        ctx.total_edital = total
        ctx.verificacao_edital = {
            'conferido':    True,
            'total_edital': total,
            'disciplinas':  {(d.get('name') or '').strip(): int(d.get('question_count') or 0)
                             for d in ctx.disciplines},
            'fonte':        fonte,
            'trecho':       (trecho or '')[:400],
            'grupos':       [{'nome': g.get('nome'), 'total_questoes': int(g.get('total_questoes') or 0),
                              'disciplinas': list(g.get('disciplinas') or [])} for g in grupos or []],
            'estimada':     bool(estimadas),
            'disciplinas_estimadas': estimadas,
            'aviso':        AVISO_DIVISAO_ESTIMADA if estimadas else '',
        }
        log.info('edital_check_ok', job_id=ctx.job_id, total=total, fonte=fonte)

    @staticmethod
    def _ler_quadro(ctx: AgentContext, cargo: str) -> dict | None:
        from agents.simulado.schemas import QuadroProvas
        disciplinas = '\n'.join(
            f'- {(d.get("name") or "").strip()}: {int(d.get("question_count") or 0)} questões'
            for d in ctx.disciplines
        ) or '- (nenhuma)'
        prompt = _CHECK_PROMPT.format(
            cargo=cargo, disciplinas=disciplinas,
            text=_build_quadro_context(ctx.edital_text or '', cargo),
        )
        try:
            agent  = _make_agent(_CHECK_INSTRUCTIONS, QuadroProvas, max_tokens=2048)
            result = _run_agent(agent, prompt, QuadroProvas)
            return result.model_dump()
        except Exception as exc:
            log.warning('edital_check_fallback', error=str(exc)[:300], job_id=ctx.job_id)
        try:
            agent_plain = _make_agent(
                _CHECK_INSTRUCTIONS + '\nResponda SOMENTE com JSON: '
                '{"cargo": "", "total_questoes": 0, "disciplinas": [{"name": "", "question_count": 0, "peso": 0}], "trecho": ""}',
                max_tokens=2048,
            )
            from agents.tools.llm import parse_json
            data = parse_json(_run_agent(agent_plain, prompt))
            return QuadroProvas.model_validate(data).model_dump() if isinstance(data, dict) else None
        except Exception as exc:
            log.warning('edital_check_falhou', error=str(exc)[:300], job_id=ctx.job_id)
            return None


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

# Palavras genéricas que não identificam a disciplina
_DISC_STOPWORDS = {
    'conhecimentos', 'conhecimento', 'gerais', 'geral', 'especificos', 'específicos',
    'noções', 'nocoes', 'basicas', 'básicas', 'estado', 'município', 'municipio',
    'social', 'sociais', 'para', 'sobre', 'área', 'area', 'atuação', 'atuacao',
}


def _disc_words(disc_name: str) -> list[str]:
    """Palavras que identificam a disciplina (ex.: 'Raciocínio', 'Lógico', 'Matemático')."""
    words = [w for w in re.split(r'[\W_]+', disc_name or '') if len(w) > 3]
    return [w for w in words if w.lower() not in _DISC_STOPWORDS][:6]


# ── Relevância das questões do banco ─────────────────────────────────────────
# Teste com 3 editais (07/12/2026): o banco trazia questões de outro cargo
# ("Conhecimentos Específicos" casava com qualquer cargo) e de lei orgânica de
# outro município. Agora a questão do banco só entra se casar com o conteúdo
# programático da disciplina e não citar outro município/órgão.

_TOPIC_STOPWORDS = {
    'sobre', 'entre', 'outros', 'outras', 'geral', 'gerais', 'nocoes', 'admini', 'nocao', 'concei',
    'basico', 'basica', 'princi', 'aplica', 'legisl', 'federa', 'public', 'munici',
    'estadu', 'nacion', 'brasil', 'caract', 'elemen', 'aspect', 'sistem', 'proces',
    'estrut', 'organi', 'funcao', 'funcoe', 'funcio', 'atuali', 'altera', 'redaca',
    'artigo', 'capitu', 'titulo', 'inciso', 'confor', 'acordo', 'seguin', 'assina',
    'altern', 'corret', 'incorr', 'afirma', 'questa', 'texto', 'abaixo', 'acima',
    'consid', 'respei', 'respec', 'quanto', 'segund', 'parte', 'forma', 'formas',
    'tipos', 'modelo', 'objeti', 'especi', 'conhec', 'pratic', 'teoria', 'teoric',
    'demais', 'normas', 'norma', 'regras', 'regra', 'termos', 'lei', 'leis',
}

_STEM_LEN = 6

_DISC_LOCAL_RE = re.compile(
    r'munic|lei organica|realidade|regional|estatuto d[oe]s? servidor'
)

_LUGAR_RE = re.compile(
    r'(?i:munic[íi]pio|prefeitura(?:\s+municipal)?|c[âa]mara\s+municipal|'
    r'lei\s+org[âa]nica(?:\s+do\s+munic[íi]pio)?)'
    r'\s+(?i:de|do|da)\s+'
    r"([A-ZÀ-Ý][\wÀ-ÿ'-]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\wÀ-ÿ'-]*){0,4})"
)

_LUGAR_GENERICO = {
    'prefeitura', 'municipal', 'municipio', 'camara', 'estado', 'governo', 'concurso', 'publico',
    'edital', 'cargo', 'secretaria', 'gerais', 'geral', 'federal', 'estadual', 'universidade',
    'instituto', 'fundacao', 'tribunal', 'regional', 'justica', 'conselho', 'policia', 'civil',
    'militar', 'assembleia', 'legislativa', 'ministerio', 'banco', 'nacional', 'brasil', 'sao',
    'santa', 'santo', 'processo', 'seletivo', 'abertura', 'especificos', 'conhecimentos',
}


def _tokens_lugar(s: str) -> set[str]:
    return {t for t in _tokens_nome(s) if not t.isdigit() and len(t) > 2} - _LUGAR_GENERICO


def _radicais(texto: str) -> set[str]:
    """Radicais (6 primeiras letras, sem acento) das palavras significativas."""
    out = set()
    for w in _norm_nome(texto).split():
        if len(w) < 5 or w.isdigit():
            continue
        r = w[:_STEM_LEN]
        if r not in _TOPIC_STOPWORDS:
            out.add(r)
    return out


def disciplina_generica(nome: str) -> bool:
    """'Conhecimentos Específicos (do Cargo)', 'Conhecimentos Gerais': o nome não diz o conteúdo."""
    from quizzes.disciplina_generica import nome_generico
    return nome_generico(nome) or not _disc_words(nome)


def cotas(total: int, pesos: list[int]) -> list[int]:
    """Divide `total` na proporção dos pesos; o que sobra vai para as maiores frações."""
    soma = sum(pesos)
    if total <= 0 or soma <= 0:
        return [0] * len(pesos)
    exatas = [total * p / soma for p in pesos]
    partes = [int(e) for e in exatas]
    ordem  = sorted(range(len(pesos)), key=lambda i: partes[i] - exatas[i])
    for i in ordem[:total - sum(partes)]:
        partes[i] += 1
    return partes


def disciplina_local(nome: str, lugares: str = '') -> bool:
    """Legislação municipal, realidade local etc.: o banco tem a de outros lugares."""
    n = _norm_nome(nome)
    if _DISC_LOCAL_RE.search(n):
        return True
    lugar = _tokens_lugar(lugares)
    return bool(lugar and (_tokens_nome(nome) & lugar))


def cita_outro_lugar(texto: str, lugares: str) -> bool:
    """A questão cita município/prefeitura/câmara/lei orgânica que não é a do edital."""
    permitidos = _tokens_nome(lugares)
    for m in _LUGAR_RE.finditer(texto or ''):
        citado = _tokens_lugar(m.group(1))
        if citado and not citado <= permitidos:
            return True
    return False


def questao_relevante(texto_questao: str, disc_name: str, topics: list[str], minimo: int = 2) -> bool:
    """
    A questão do banco trata do conteúdo programático da disciplina?
    Exige pelo menos `minimo` radicais em comum com os tópicos (1 se a lista for curta).
    Sem tópicos, só vale para disciplina com nome específico.
    """
    alvo = set()
    for t in topics or []:
        alvo |= _radicais(t)
    if not alvo:
        return not disciplina_generica(disc_name)
    comuns = alvo & _radicais(texto_questao)
    return len(comuns) >= (1 if len(alvo) <= 3 else minimo)


def tema_repetido(a: set, b: set, limite: float = 0.6) -> bool:
    """Quase a mesma questão: a maior parte dos radicais é igual (Jaccard)."""
    if not a or not b:
        return False
    return len(a & b) / len(a | b) >= limite


_NORMA_RE = re.compile(
    r'\b(?:lei(?: complementar)?|decreto(?:-lei)?|nbc\s*t\w*|nbc\s*tsp|cpc|instrucao normativa)'
    r'\s*(?:n[oº°]?\s*)?(\d[\d.]*(?:\s*\d+)?)'
)


def normas_citadas(texto: str) -> set[str]:
    """Normas citadas no enunciado ('lei 4320', 'nbc t 11'), para limitar repetição."""
    n = _norm_nome(texto)
    out = set()
    for m in _NORMA_RE.finditer(n):
        tipo = re.sub(r'\s+', ' ', n[m.start():m.start(1)]).strip()
        tipo = re.sub(r'\s+n[oº°]?$', '', tipo)
        numero = re.sub(r'\D', '', m.group(1))
        out.add(f'{tipo} {numero}')
    return out


def _nome_disciplina(q) -> str:
    disc = getattr(q, 'discipline', None)
    return (getattr(disc, 'name', '') or '') if disc is not None else ''


def mesma_disciplina_do_banco(disc_edital: str, disc_questao: str) -> bool:
    """
    A disciplina gravada na questão do banco é compatível com a do edital?
    Reteste (07/12/2026): em "Conhecimentos Específicos" entravam questões de
    Raciocínio Lógico, Atualidades, Português e "Realidade de Goiás".
    - disciplina do edital com nome: a da questão tem que ter o mesmo assunto no nome;
    - disciplina genérica: só questões também de disciplina genérica.
    """
    if not disc_questao:
        return disciplina_generica(disc_edital)
    if disciplina_generica(disc_edital):
        return disciplina_generica(disc_questao)
    if _norm_nome(disc_edital) == _norm_nome(disc_questao) or _mesma_disciplina(disc_edital, disc_questao):
        return True
    a = {w[:_STEM_LEN] for w in _norm_nome(' '.join(_disc_words(disc_edital))).split()}
    b = {w[:_STEM_LEN] for w in _norm_nome(' '.join(_disc_words(disc_questao))).split()}
    return bool(a & b)


def _texto_para_relevancia(q) -> str:
    partes = [getattr(q, 'text', '') or '']
    try:
        partes.extend(t.name for t in q.tags.all())
    except Exception:
        pass
    disc = getattr(q, 'discipline', None)
    if disc is not None:
        partes.append(getattr(disc, 'name', '') or '')
    return ' '.join(partes)


def _lugares_do_edital(ctx: AgentContext) -> str:
    a = ctx.analysis or {}
    return ' '.join(filter(None, [
        a.get('orgao', ''), a.get('concurso', ''), ctx.localidade_hint,
        (ctx.edital_metadata or {}).get('orgao', '') if isinstance(ctx.edital_metadata, dict) else '',
    ]))


def _bancas_do_simulado(ctx: AgentContext) -> tuple[set, set]:
    from quizzes.unicidade import bancas_do_simulado
    return bancas_do_simulado(ctx.banca_name, ctx.banca_sigla)


# Atualidades vem só do banco, com prova dos últimos 2 anos (pedido do Danilo,
# 29/12/2026): a IA errava datas e números dos fatos recentes.
_ANOS_ATUALIDADES = 2


def disciplina_atualidades(nome: str) -> bool:
    """'Atualidades', 'Conhecimentos Gerais e Atualidades', 'Atualidades / Cultura'..."""
    return 'atualidade' in _norm_nome(nome)


def _ano_minimo_atualidades() -> int:
    from django.utils import timezone
    return timezone.localdate().year - _ANOS_ATUALIDADES


def conferir_atualidades(ctx: AgentContext) -> None:
    """Falta questão recente de Atualidades: para antes de gerar o resto, dizendo o que cadastrar."""
    for d in ctx.disciplines:
        name = (d.get('name') or '').strip()
        if not disciplina_atualidades(name):
            continue
        needed = max(1, d.get('question_count') or 5)
        tem = len(ctx.bank_found.get(name) or [])
        if tem < needed:
            banca = ctx.banca_sigla or ctx.banca_name
            de_quem = f'da banca {banca} ou da NEXUS' if banca else 'da banca NEXUS'
            raise ValueError(
                f'O edital pede {needed} questões de "{name}", mas o banco tem só {tem} que servem '
                f'({de_quem}, prova de {_ano_minimo_atualidades()} em diante, com {ctx.num_alternativas} alternativas). '
                f'Cadastre mais {needed - tem} em Banco de Perguntas, com o ano da prova preenchido, e tente novamente.'
            )


class BankSearchAgent:
    """
    Agente 7 - Busca questões no banco existente.

    Estratégia (ordem de qualidade):
      1. RAG via QuestionKnowledgeBase (PgVector ou coseno)
      2. ORM por disciplina
      3. ORM por palavras-chave dos tópicos

    Só entram questões da banca do edital e, para o que faltar, da banca Nexus
    (pedido do Danilo, 29/12/2026). De outra banca ou sem banca, nunca: o que
    ainda faltar é gerado. Atualidades segue as mesmas bancas (escolha do Danilo),
    só dos últimos anos, e não é gerada: se faltar, conferir_atualidades() para.

    Toda questão encontrada passa pelo filtro de relevância: tem que casar com o
    conteúdo programático da disciplina e não citar outro município/órgão.
    Disciplinas locais (legislação municipal, realidade regional) não usam o banco:
    o que faltar é gerado. Blocos genéricos ("Conhecimentos Específicos") usam o
    banco pelas matérias que o MateriaAgent separou; sem matérias, são gerados.
    """
    name = 'BankSearchAgent'

    # Quantas candidatas buscar por vaga (o filtro de relevância descarta parte)
    _POOL = 6
    # Questões do banco que citam a mesma norma (ex.: Lei 4.320) por disciplina
    _MAX_POR_NORMA = 2

    def __init__(self, knowledge_base=None) -> None:
        self._kb = knowledge_base

    def run(self, ctx: AgentContext) -> AgentContext:
        used_ids: set = set()
        lugares = _lugares_do_edital(ctx)
        bancas  = list(_bancas_do_simulado(ctx))

        for disc in ctx.disciplines:
            name   = (disc.get('name') or '').strip()
            needed = max(1, disc.get('question_count') or 5)
            topics = disc.get('topics') or []

            # Genérica ("Conhecimentos Específicos"): o nome é igual para todos os
            # cargos e o banco trazia contabilidade para Agente Administrativo
            # (reteste 2, 07/12/2026). Sem matérias, são sempre geradas.
            # Com as matérias do cargo (MateriaAgent), a busca é em cada matéria.
            atualidades = disciplina_atualidades(name)
            if disc.get('materias') and not atualidades:
                found = self._search_materias(disc['materias'], bancas, needed, used_ids,
                                              n_alt=ctx.num_alternativas, lugares=lugares)
                used_ids.update(q.id for q in found)
                ctx.bank_found[name] = found
                continue
            if not atualidades and (disciplina_local(name, lugares) or disciplina_generica(name)):
                log.info('bank_search_pulado', job_id=ctx.job_id, discipline=name,
                         motivo='local' if disciplina_local(name, lugares) else 'generica')
                ctx.bank_found[name] = []
                continue

            found = self._search_disc(name, topics, bancas, needed, used_ids,
                                      n_alt=ctx.num_alternativas, lugares=lugares)
            used_ids.update(q.id for q in found)
            ctx.bank_found[name] = found

        total = sum(len(v) for v in ctx.bank_found.values())
        log.info('bank_search_done', job_id=ctx.job_id, found=total,
                 da_banca_nexus=sum(q.banca_id in bancas[1] for v in ctx.bank_found.values() for q in v),
                 needed=ctx.total_needed, gap=ctx.gap)
        return ctx

    def _search_materias(self, materias: list[dict], bancas: list[set], needed: int, used_ids: set,
                         n_alt: int, lugares: str) -> list:
        """
        Busca o bloco matéria por matéria. Cada uma tem uma cota pelo nº de tópicos
        do edital: a matéria com muita questão no banco não toma o lugar das outras,
        e o que faltar em cada uma é gerado.
        """
        found: list = []
        usados = set(used_ids)
        for m, cota in zip(materias, cotas(needed, [len(m['topics']) for m in materias])):
            achadas: list = []
            if cota and not disciplina_local(m['name'], lugares):
                achadas = self._search_disc(m['name'], m['topics'], bancas, cota, usados,
                                            n_alt=n_alt, lugares=lugares, exata=True)
            usados.update(q.id for q in achadas)
            found.extend(achadas)
            m['cota'], m['achadas'] = cota, len(achadas)
        return found

    @staticmethod
    def aceita(q, disc_name: str, topics: list[str], lugares: str, exata: bool = False) -> bool:
        texto = _texto_para_relevancia(q)
        if lugares and cita_outro_lugar(getattr(q, 'text', '') or '', lugares):
            return False
        if exata:
            # Matéria do catálogo: "Direito Administrativo" não aceita "Direito Civil"
            if _norm_nome(disc_name) != _norm_nome(_nome_disciplina(q)):
                return False
        elif not mesma_disciplina_do_banco(disc_name, _nome_disciplina(q)):
            return False
        if disciplina_atualidades(disc_name):
            # Fato recente não repete as palavras do conteúdo programático ("política, economia...")
            return True
        if disciplina_generica(disc_name):
            # "Conhecimentos Específicos" de outro cargo: só com conteúdo bem parecido
            return questao_relevante(texto, disc_name, topics, minimo=3)
        return questao_relevante(texto, disc_name, topics)

    def _search_disc(
        self,
        disc_name:  str,
        topics:     list[str],
        bancas:     list[set] | None,   # em ordem de preferência; None = qualquer banca
        needed:     int,
        used_ids:   set,
        n_alt:      int = 5,
        lugares:    str = '',
        exata:      bool = False,       # disc_name é uma matéria do catálogo
    ) -> list:
        from django.db.models import Count, Q
        from quizzes.models import Question

        # Só questões com o nº de alternativas do edital (ex.: 4 = A-D)
        def _com_n_alt(qs):
            return qs.annotate(_n_opts=Count('options', distinct=True)).filter(_n_opts=n_alt)

        results:   list = []
        found_ids: set  = set(used_ids)
        pool = needed * self._POOL

        radicais_aceitos: list[set] = []
        contagem_normas: dict[str, int] = {}

        def adicionar(candidatas) -> None:
            for q in candidatas:
                if len(results) >= needed:
                    return
                if q.id in found_ids:
                    continue
                found_ids.add(q.id)
                if not self.aceita(q, disc_name, topics, lugares, exata):
                    continue
                # Tema repetido (Lei 4.320 em 4 questões): fica de fora, o gerador cobre
                texto = getattr(q, 'text', '') or ''
                r = _radicais(texto)
                if any(tema_repetido(r, outro) for outro in radicais_aceitos):
                    continue
                normas = normas_citadas(texto)
                if any(contagem_normas.get(nm, 0) >= self._MAX_POR_NORMA for nm in normas):
                    continue
                for nm in normas:
                    contagem_normas[nm] = contagem_normas.get(nm, 0) + 1
                radicais_aceitos.append(r)
                results.append(q)

        def _qs(filtro):
            return (
                _com_n_alt(Question.objects.filter(is_active=True).filter(filtro))
                .exclude(id__in=found_ids)
                .distinct()
                .select_related('discipline', 'banca')
                .prefetch_related('options', 'tags')
            )

        # Disciplina genérica ("Conhecimentos Específicos"): o nome casa com
        # questões de qualquer cargo, então só a busca por tópicos vale.
        por_nome = not disciplina_generica(disc_name)

        # Palavras-chave dos tópicos - só em disciplinas com nome parecido
        # (em genéricas, em qualquer disciplina: o filtro de relevância decide).
        # Sem esse filtro a busca varria o banco inteiro: em HML, "Raciocínio
        # Lógico-Matemático" puxou questões de Python ("estruturas", "sequências").
        disc_q = Q()
        por_disc = Q(discipline__name__iexact=disc_name) if exata else Q(discipline__name__icontains=disc_name)
        if exata:
            disc_q = por_disc
        else:
            for word in _disc_words(disc_name):
                disc_q |= Q(discipline__name__icontains=word)
        topic_q = Q()
        if disc_q or not por_nome:
            for topic in (topics or [])[:10]:
                for word in [w for w in re.split(r'\W+', topic) if len(w) > 3][:4]:
                    topic_q |= Q(text__icontains=word)
                    topic_q |= Q(tags__name__icontains=word)

        # Esgota a banca do edital antes de passar para a Nexus
        for ids in ([None] if bancas is None else bancas):
            if ids is not None and not ids:
                continue
            banca_q = Q() if ids is None else Q(banca_id__in=ids)

            if disciplina_atualidades(disc_name):
                if len(results) < needed:
                    adicionar(_qs(banca_q & Q(discipline__name__icontains='atualidade',
                                              ano__gte=_ano_minimo_atualidades())).order_by('-ano', 'id'))
                continue

            # 1. RAG via Knowledge Base (PgVector ou coseno)
            if len(results) < needed and self._kb and self._kb.available:
                semantic = self._kb.search(
                    discipline  = disc_name,
                    topics      = topics,
                    needed      = pool,
                    exclude_ids = found_ids,
                    banca_ids   = ids,
                )
                adicionar([q for q in semantic if len(q.options.all()) == n_alt])

            # 2. ORM - questões da disciplina
            if por_nome and len(results) < needed:
                adicionar(_qs(banca_q & por_disc)[:pool])

            # 3. ORM - palavras-chave dos tópicos
            if topic_q and len(results) < needed:
                adicionar(_qs(banca_q & disc_q & topic_q)[:pool])

        return results[:needed]


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 8 - QuestionGeneratorAgent
# ═══════════════════════════════════════════════════════════════════════════════

_GEN_INSTRUCTIONS = """\
Você é o Agente Gerador de Questões do sistema Nexus AI.
Cria questões originais e inéditas para concursos públicos brasileiros.
Excelência técnica, pedagogia sólida e fidelidade ao estilo da banca.

REGRAS ABSOLUTAS:
1. Exatamente o número de alternativas pedido (segue o edital: 4 = A-D, 5 = A-E)
2. Exatamente 1 alternativa correta
3. Questões 100% originais - nunca reproduza questões conhecidas
4. Cada questão aborda um tópico diferente dos já cobertos
5. Distratores plausíveis e tecnicamente fundamentados
6. Compatibilidade com o cargo e nível do concurso
7. Justificativa clara e precisa da resposta correta
8. Texto puro, sem markdown: nada de **, __ ou #. Para destacar uma palavra, use aspas ("palavra")
9. O enunciado não cita a banca nem o concurso ("a banca X costuma cobrar..."): vá direto ao assunto
"""

_GEN_PROMPT = """\
Crie exatamente {count} questões de múltipla escolha, cada uma com EXATAMENTE {n_alt} alternativas ({letras}), para:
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


# Atualidades como tópico de outra disciplina (ex.: "Conhecimentos Gerais"), que é
# gerada: a IA não consulta notícias, então só usa fatos que conhece bem.
_GEN_ATUALIDADES = """
Regras para ATUALIDADES (hoje é {hoje}):
- Crie questões novas sobre fatos e temas recentes de relevância nacional ou internacional: política,
  economia, sociedade, ciência, tecnologia, meio ambiente, saúde e cultura, dentro do conteúdo do edital
- Use apenas fatos reais que você conhece com certeza. Nunca invente acontecimento, número, lei, data ou nome
- Situe o fato no tempo pelo ano, só quando tiver certeza dele. Mês, percentual, valor e placar de votação ficam
  de fora se houver qualquer dúvida. Não use "atual", "atualmente", "recentemente" ou "neste ano"
- Confira se o enunciado não se contradiz (ex.: dizer que um índice "subiu" e que "já vinha sendo mantido")
- Não pergunte quem ocupa um cargo hoje nem o valor vigente de um índice: isso pode ter mudado
- Na falta de fatos recentes seguros, cobre causas, conceitos e consequências de temas que seguem em debate
"""


def _hoje() -> str:
    from django.utils import timezone
    return timezone.localdate().strftime('%d/%m/%Y')


_MD_BOLD = re.compile(r'\*\*(.+?)\*\*|__(.+?)__', re.DOTALL)


def _sem_markdown(texto: str) -> str:
    """A tela mostra o texto puro: '**palavra**' aparecia com os asteriscos."""
    if not texto:
        return texto
    texto = _MD_BOLD.sub(lambda m: f'“{m.group(1) or m.group(2)}”', texto)
    return texto.replace('**', '')


def _limpar_questao_banco(question) -> None:
    """Questão do banco salva antes da limpeza de markdown: tira os ** no próprio registro."""
    if '**' in (question.text or '') or '__' in (question.text or ''):
        from quizzes.unicidade import questoes_com_enunciado
        limpo = _sem_markdown(question.text)
        # Sem os ** pode ficar igual a outra questão do banco: aí o texto fica como está.
        if not questoes_com_enunciado(limpo).exclude(pk=question.pk).exists():
            question.text = limpo
            question.save(update_fields=['text'])
    for o in question.options.all():
        if '**' in (o.text or '') or '__' in (o.text or ''):
            o.text = _sem_markdown(o.text)[:500]
            o.save(update_fields=['text'])


def _limpar_questao(q: dict) -> dict:
    q['text'] = _sem_markdown(q.get('text') or '')
    for o in q.get('options') or []:
        if isinstance(o, dict):
            o['text'] = _sem_markdown(o.get('text') or '')
    if q.get('justification'):
        q['justification'] = _sem_markdown(q['justification'])
    return q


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

    def _generate_disc(self, disc: dict, ctx: AgentContext, gap: int | None = None) -> list[dict]:
        name   = (disc.get('name') or '').strip()
        needed = max(1, disc.get('question_count') or 5)
        topics = disc.get('topics') or []
        if gap is None:
            gap = needed - len(ctx.bank_found.get(name) or [])
        if gap <= 0:
            return []
        if disc.get('materias'):
            return self._generate_materias(name, disc['materias'], ctx, gap)

        target     = gap + max(1, round(gap * _SURPLUS_PCT))
        all_qs:    list[dict] = []
        remaining  = target
        batch_size = _BATCH_SIZE
        # Chamadas suficientes para cobrir o alvo + folga para repor falhas/descartes
        max_calls  = -(-target // _BATCH_SIZE) + 5
        last_error = ''
        agent      = _make_agent(_GEN_INSTRUCTIONS, QuestionsBatch, max_tokens=8192,
                                 temperature=0.4)
        validator  = ValidatorAgent()

        for _ in range(max_calls):
            if remaining <= 0:
                break
            batch       = min(remaining, batch_size)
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
                n_alt          = ctx.num_alternativas,
                letras         = ', '.join('ABCDE'[:ctx.num_alternativas]),
            )
            if any(disciplina_atualidades(t) for t in topics):
                prompt += _GEN_ATUALIDADES.format(hoje=_hoje())

            try:
                result: QuestionsBatch = _run_agent(agent, prompt, QuestionsBatch)
            except Exception as exc:
                # Resposta cortada/inválida: tenta de novo com lote menor em vez de desistir
                last_error = str(exc)
                log.warning('generator_batch_error', discipline=name, batch=batch, error=last_error[:300])
                batch_size = max(_MIN_BATCH, batch_size // 2)
                continue

            new_qs = [_limpar_questao(q.model_dump()) for q in result.questions[:batch]]
            # Só conta as que vão passar no ValidatorAgent, para repor as descartadas
            new_qs = [q for q in new_qs if validator._validate(q, ctx.num_alternativas) is None]
            all_qs.extend(new_qs)
            remaining -= len(new_qs)
            for q in new_qs:
                t = q.get('topic', '')
                if t:
                    ctx.memory.add_covered_topic(name, t)

        if len(all_qs) < gap:
            log.warning('generator_incompleto', discipline=name, needed=gap,
                        generated=len(all_qs), error=last_error[:300])
            if not all_qs:
                raise RuntimeError(
                    f'Nenhuma questão gerada para "{name}"'
                    + (f': {last_error[:200]}' if last_error else '.')
                )

        return all_qs

    def _generate_materias(self, bloco: str, materias: list[dict], ctx: AgentContext, gap: int) -> list[dict]:
        """Gera o que falta em cada matéria do bloco e marca a matéria de cada questão."""
        faltas = [max(0, m.get('cota', 0) - m.get('achadas', 0)) for m in materias]
        partes = cotas(gap, faltas if sum(faltas) else [len(m['topics']) for m in materias])
        pedidos = [(m, n) for m, n in zip(materias, partes) if n > 0]
        erros: list[str] = []

        def gerar(pedido):
            m, n = pedido
            try:
                qs = self._generate_disc({'name': m['name'], 'topics': m['topics']}, ctx, gap=n)
            except Exception as exc:
                log.warning('generator_materia_error', discipline=bloco, materia=m['name'], error=str(exc)[:300])
                erros.append(str(exc))
                return []
            return [{**q, 'materia': m['name']} for q in qs]

        with ThreadPoolExecutor(max_workers=_MAX_WORKERS) as executor:
            grupos = list(executor.map(gerar, pedidos))
        if not any(grupos):
            raise RuntimeError(f'Nenhuma questão gerada para "{bloco}"' + (f': {erros[0][:200]}' if erros else '.'))
        # A cota de cada matéria primeiro; a folga vai no fim, só para repor as reprovadas
        return ([q for (_, n), qs in zip(pedidos, grupos) for q in qs[:n]]
                + [q for (_, n), qs in zip(pedidos, grupos) for q in qs[n:]])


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
                err = self._validate(q_dict, ctx.num_alternativas)
                if err:
                    total_drop += 1
                    log.debug('question_dropped', discipline=disc_name, reason=err)
                else:
                    ok.append(q_dict)
                    total_ok += 1
            ctx.validated[disc_name] = ok

        log.info('validator_done', job_id=ctx.job_id, ok=total_ok, dropped=total_drop)
        return ctx

    def _validate(self, q: dict, n_alt: int = 5) -> str | None:
        text = (q.get('text') or '').strip()
        if not text or len(text) < 20:
            return f'enunciado inválido ({len(text)} chars)'

        opts = q.get('options') or []
        if len(opts) != n_alt:
            return f'{len(opts)} alternativas (o edital pede {n_alt})'
        validas = set('ABCDE'[:n_alt])

        seen_letters: set = set()
        for i, opt in enumerate(opts):
            opt_d    = opt if isinstance(opt, dict) else (opt.model_dump() if hasattr(opt, 'model_dump') else {})
            letter   = (opt_d.get('letter') or '').strip().upper()
            opt_text = (opt_d.get('text') or '').strip()
            if not opt_text:
                return f'alternativa {i + 1} inválida'
            if letter:
                if letter not in validas:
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
- Fato, data, número ou lei que você sabe estar errado, ou enunciado que se contradiz
  (não reprove só porque o fato é recente ou você não o conhece)

Aprove questões corretas, claras e bem formuladas. Seja criterioso mas justo.
"""

_REVIEW_CHUNK      = 10
_REVIEW_TEXT_MAX   = 3_000
_REVIEW_OPTION_MAX = 800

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
            self._trim_to_needed(ctx)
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
        self._trim_to_needed(ctx)
        return ctx

    @staticmethod
    def _trim_to_needed(ctx: AgentContext) -> None:
        """Corta a folga gerada a mais: cada disciplina fica com o nº de questões do edital."""
        for d in ctx.disciplines:
            name   = (d.get('name') or '').strip()
            needed = max(1, d.get('question_count') or 5)
            gap    = max(0, needed - len(ctx.bank_found.get(name) or []))
            qs     = ctx.validated.get(name)
            if qs and len(qs) > gap:
                ctx.validated[name] = qs[:gap]

    def _review_batch(self, questions: list[dict], ctx: AgentContext) -> list[dict]:
        """Revisa em blocos; cada bloco que falhar é aprovado como está."""
        approved: list[dict] = []
        for start in range(0, len(questions), _REVIEW_CHUNK):
            approved.extend(self._review_chunk(questions[start:start + _REVIEW_CHUNK], ctx))
        return approved

    def _review_chunk(self, questions: list[dict], ctx: AgentContext) -> list[dict]:
        # Texto completo: antes o enunciado era cortado em 300 caracteres e as
        # alternativas em 150, e o revisor reprovava as questões "por estarem truncadas"
        # (12 de 31 aprovadas no edital de São Miguel do Araguaia/GO).
        questions_light = [
            {
                'index':          i,
                'text':           (q.get('text') or '')[:_REVIEW_TEXT_MAX],
                'options':        [{'letter': o.get('letter'), 'text': (o.get('text') or '')[:_REVIEW_OPTION_MAX]}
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
            for r in result.reviews:
                if not r.approved:
                    log.info('reviewer_reprovou', index=r.index, issue=(r.issue or '')[:200])
            return [q for i, q in enumerate(questions) if i not in rejected]
        except Exception as exc:
            log.warning('reviewer_fallback', error=str(exc), job_id=ctx.job_id)
            return questions  # aprova tudo em caso de erro


# ═══════════════════════════════════════════════════════════════════════════════
# AGENTE 10b - GapFillerAgent
# ═══════════════════════════════════════════════════════════════════════════════

def _texto_chave(texto) -> str:
    return ' '.join((texto or '').lower().split())


def _enunciado_ocupado(q, bancas: set) -> bool:
    """
    O enunciado gerado já está no banco numa questão que não serve para este
    simulado (inativa, de outra banca ou com outro nº de alternativas). Como o enunciado é único,
    a gerada não pode ser salva: conta como falta e outra é gerada no lugar.
    """
    from quizzes.enunciado import remover_alternativas_do_enunciado
    from quizzes.unicidade import questoes_com_enunciado
    q = q if isinstance(q, dict) else q.model_dump()
    opcoes = q.get('options') or []
    texto = remover_alternativas_do_enunciado((q.get('text') or '').strip(), opcoes)
    existente = questoes_com_enunciado(texto).prefetch_related('options').first()
    return existente is not None and not (
        existente.is_active and existente.banca_id in bancas
        and len(existente.options.all()) == len(opcoes)
    )


def deduplicar(ctx: AgentContext) -> None:
    """
    Tira o que o montador descartaria, para a contagem de faltas bater com o que
    será salvo: questão do banco repetida em outra disciplina, questão gerada com
    o mesmo enunciado de outra (do banco ou gerada). Antes a contagem dizia que
    não faltava nada, o montador descartava a repetida e o job falhava com 9 de 10.
    """
    vistos_ids: set = set()
    vistos_txt: set = set()
    bancas = set().union(*_bancas_do_simulado(ctx))
    for d in ctx.disciplines:
        name = (d.get('name') or '').strip()
        banco = []
        for q in ctx.bank_found.get(name) or []:
            chave = _texto_chave(getattr(q, 'text', ''))
            if q.id in vistos_ids or (chave and chave in vistos_txt):
                continue
            vistos_ids.add(q.id)
            vistos_txt.add(chave)
            banco.append(q)
        if name in ctx.bank_found:
            ctx.bank_found[name] = banco
    for d in ctx.disciplines:
        name = (d.get('name') or '').strip()
        if name not in ctx.validated:
            continue
        geradas = []
        for q in ctx.validated.get(name) or []:
            chave = _texto_chave(q.get('text') if isinstance(q, dict) else getattr(q, 'text', ''))
            if not chave or chave in vistos_txt or _enunciado_ocupado(q, bancas):
                continue
            vistos_txt.add(chave)
            geradas.append(q)
        ctx.validated[name] = geradas


def faltas_por_disciplina(ctx: AgentContext) -> list[tuple[dict, int]]:
    """Disciplinas que ainda não têm o nº de questões do edital (banco + geradas)."""
    deduplicar(ctx)
    faltas = []
    for d in ctx.disciplines:
        name   = (d.get('name') or '').strip()
        needed = max(1, d.get('question_count') or 5)
        tem    = len(ctx.bank_found.get(name) or []) + len(ctx.validated.get(name) or [])
        if tem < needed:
            faltas.append((d, needed - tem))
    return faltas


class GapFillerAgent:
    """
    Agente 10b - Garante o número exato de questões do edital em cada disciplina.

    Depois da revisão pedagógica pode faltar questão (reprovadas, lote que falhou).
    Gera de novo só o que falta, com revisão, por algumas rodadas; na última
    rodada aceita as que passam no ValidatorAgent. Se ainda faltar (IA fora do ar),
    falha o job em vez de salvar um simulado incompleto.
    """
    name = 'GapFillerAgent'
    _RODADAS_COM_REVISAO = 3

    def run(self, ctx: AgentContext) -> AgentContext:
        gerador  = QuestionGeneratorAgent()
        revisor  = PedagogicalReviewerAgent()
        for rodada in range(self._RODADAS_COM_REVISAO + 1):
            faltas = faltas_por_disciplina(ctx)
            if not faltas:
                return ctx
            revisar = rodada < self._RODADAS_COM_REVISAO
            log.info('gap_filler_rodada', job_id=ctx.job_id, rodada=rodada + 1, revisar=revisar,
                     faltas={(d.get('name') or ''): n for d, n in faltas})
            for disc, falta in faltas:
                name = (disc.get('name') or '').strip()
                try:
                    novas = gerador._generate_disc(disc, ctx, gap=falta)
                except Exception as exc:
                    log.warning('gap_filler_erro', discipline=name, error=str(exc)[:300])
                    ctx.generation_errors[name] = str(exc)
                    continue
                if revisar and novas:
                    novas = revisor._review_batch(novas, ctx)
                ctx.validated.setdefault(name, []).extend(novas[:falta])

        faltas = faltas_por_disciplina(ctx)
        if faltas:
            detalhe = ', '.join(f'{(d.get("name") or "")}: faltam {n}' for d, n in faltas)
            raise ValueError(f'Não foi possível gerar todas as questões do edital ({detalhe}). Tente novamente.')
        return ctx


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

def _peso_valido(valor) -> float:
    """Peso de uma questão vindo do edital: número positivo (até 10); senão 1."""
    try:
        peso = float(valor)
    except (TypeError, ValueError):
        return 1.0
    return peso if 0 < peso <= 10 else 1.0


def _num(v) -> float | None:
    try:
        return float(v) if v is not None and v != '' else None
    except (TypeError, ValueError):
        return None


def _duracao_no_trecho(t: str, duracao: int) -> bool:
    """O trecho fala da mesma duração (240 → '4 horas', '4h', '240 minutos')."""
    h, m = divmod(duracao, 60)
    pads = [rf'\b{duracao}\s*min']
    if m == 0:
        pads.append(rf'\b{h}\s*(?:\w+\s+)?(?:h\b|horas?\b)')
    else:
        pads += [rf'\b{h}\s*h\s*{m:02d}', rf'\b{h}\s*(?:\w+\s+)?horas?\s+e\s+{m}\b']
    return any(re.search(p, t) for p in pads)


def duracao_tem_fonte(trecho: str, edital_text: str, duracao: int | None = None) -> bool:
    """
    A duração tem fonte no edital? Vale o trecho citado (se existir no texto) ou,
    na falta dele, a duração escrita perto de "duração" no edital.
    """
    edital = _norm_nome(edital_text)
    t = _norm_nome(trecho)
    if (len(t) >= 8 and re.search(r'dura', t) and re.search(r'\d', t)
            and re.search(r'hora|min|\dh', t) and t in edital
            and (not duracao or _duracao_no_trecho(t, int(duracao)))):
        return True
    if not duracao:
        return False
    formas = [rf'\b{duracao}\s*min']
    h, m = divmod(int(duracao), 60)
    if m == 0:
        formas.append(rf'\b{h}\s*(?:\w+\s+)?(?:h\b|horas?\b)')
    else:
        formas.append(rf'\b{h}\s*h\s*{m:02d}')
        formas.append(rf'\b{h}\s*(?:\w+\s+)?horas?\s+e\s+{m}\b')
    perto = rf'dura\w*\W+(?:\w+\W+){{0,8}}?(?:{"|".join(formas)})'
    return re.search(perto, edital) is not None


def nome_banca_curto(name: str, sigla: str = '', limite: int = 100) -> str:
    """
    Nome da banca que cabe no campo (100). Nomes oficiais longos ("Fundação para o
    Vestibular da Universidade Estadual Paulista ... - Fundação VUNESP") eram
    cortados no meio da sigla.
    """
    name = re.sub(r'\s+', ' ', (name or '').strip())
    if len(name) <= limite:
        return name
    sigla = (sigla or '').strip()
    partes = [p.strip() for p in re.split(r'\s[-–—]\s|\(|\)', name) if p.strip()]
    curtas = [p for p in partes if len(p) <= limite]
    if sigla:
        com_sigla = [p for p in curtas if sigla.lower() in p.lower()]
        if com_sigla:
            return min(com_sigla, key=len)
    if curtas and len(curtas) > 1:
        return curtas[0]
    corte = name[:limite - 1].rsplit(' ', 1)[0]
    return corte + '…'


_REGRA_PROVA_RE = re.compile(r'pont|nota|acert|\bzer|disciplin|quest|%|percent|minim')
_REGRA_CONDUTA_RE = re.compile(
    r'comparec|document|celular|eletronic|aparelho|ausen|atras|portao|portoes|caneta|'
    r'identifica|fiscal|sala|relogio|bone|calculadora|consulta|cartao'
)


def regra_de_pontuacao(regra: str) -> bool:
    """Só regras de pontuação/eliminação da prova objetiva (não de conduta no dia)."""
    n = _norm_nome(regra)
    return bool(_REGRA_PROVA_RE.search(n)) and not _REGRA_CONDUTA_RE.search(n)


def regras_do_edital(ctx: AgentContext, disc_summary: list[dict]) -> dict:
    """
    Regras da prova objetiva lidas do edital, para gravar no simulado:
    nº de alternativas, duração, pontuação mínima (em pontos) e pesos.
    A pontuação mínima só vale se for coerente com o total de pontos.
    """
    total = sum(d['total'] * d.get('peso', 1.0) for d in disc_summary)
    a = ctx.analysis or {}

    minima = _num(a.get('pontuacao_minima'))
    if minima is not None and not (0 < minima <= total):
        minima = None
    if minima is None:
        # "50% de acertos/dos pontos" → converte para pontos do simulado
        pct = _num(a.get('pontuacao_minima_percentual'))
        if pct is not None and 0 < pct <= 100:
            minima = round(total * pct / 100, 2)
            if float(minima).is_integer():
                minima = int(minima)

    duracao = _num(a.get('duracao_minutos'))
    duracao = int(duracao) if duracao else None
    if duracao is not None and not (10 <= duracao <= 600):
        duracao = None
    # Sem o trecho do edital que diz a duração, não vale (o modelo inventava 4h)
    if duracao is not None and not duracao_tem_fonte(a.get('duracao_trecho') or '', ctx.edital_text or '', duracao):
        log.warning('duracao_sem_fonte', job_id=ctx.job_id, duracao=duracao)
        duracao = None

    eliminatorias = [str(r).strip()[:200] for r in (a.get('regras_eliminatorias') or [])
                     if str(r).strip() and regra_de_pontuacao(str(r))][:5]

    return {
        'num_alternativas': ctx.num_alternativas,
        'duracao_minutos':  duracao,
        'pontuacao_minima': minima,
        'regras_eliminatorias': eliminatorias,
        'pontuacao_total':  int(total) if float(total).is_integer() else round(total, 2),
        'pesos':            {d['name']: d.get('peso', 1.0) for d in disc_summary},
        'questoes':         {d['name']: d['total'] for d in disc_summary},
    }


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
            nature_obj = self._get_or_create_nature(
                ' '.join(filter(None, [ctx.concurso, ctx.analysis.get('orgao', '')])),
            )
            banca_obj  = self._get_or_create_banca(ctx.banca_name, ctx.banca_sigla, slugify)
            bancas     = set().union(*_bancas_do_simulado(ctx))

            all_questions: list = []
            disc_summary:  list = []
            used_ids:      set  = set()
            pesos_questoes: dict = {}
            discs_questoes: dict = {}

            for disc in ctx.disciplines:
                name     = (disc.get('name') or '').strip()
                needed   = max(1, disc.get('question_count') or 5)
                peso     = _peso_valido(disc.get('peso'))
                disc_obj = self._get_or_create_discipline(name, slugify)

                bank_qs = [q for q in (ctx.bank_found.get(name) or []) if q.id not in used_ids]
                used_ids.update(q.id for q in bank_qs)
                for q in bank_qs:
                    _limpar_questao_banco(q)

                saved_gen: list = []
                for q_data in (ctx.validated.get(name) or []):
                    # Bloco genérico: a questão fica na matéria dela, não em "Conhecimentos Específicos"
                    materia = q_data.get('materia') if isinstance(q_data, dict) else None
                    disc_da_questao = self._get_or_create_discipline(materia, slugify) if materia else disc_obj
                    saved = self._save_question(q_data, disc_da_questao, nature_obj, banca_obj, user, bancas)
                    if saved and saved.id not in used_ids:
                        saved_gen.append(saved)
                        used_ids.add(saved.id)
                        if self._kb:
                            try:
                                self._kb.index_question(saved)
                            except Exception:
                                pass

                disc_total = (bank_qs + saved_gen)[:needed]
                if len(disc_total) < needed:
                    raise ValueError(
                        f'Disciplina "{name}" ficou com {len(disc_total)} de {needed} questões '
                        'exigidas pelo edital. Tente novamente.'
                    )
                all_questions.extend(disc_total)
                pesos_questoes.update({q.id: peso for q in disc_total})
                discs_questoes.update({q.id: disc_obj for q in disc_total})
                disc_summary.append({
                    'name':          name,
                    'peso':          peso,
                    'needed':        needed,
                    'found_in_bank': len(bank_qs),
                    'generated':     len(saved_gen),
                    'total':         len(disc_total),
                })

            if not all_questions:
                raise ValueError('Nenhuma questão disponível para montar o simulado.')
            # Última trava: o total tem que ser o da prova objetiva do edital
            if ctx.total_edital and len(all_questions) != ctx.total_edital:
                raise ValueError(
                    f'O simulado ficou com {len(all_questions)} questões, mas o edital prevê '
                    f'{ctx.total_edital} para o cargo. Tente novamente.'
                )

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

            regras = regras_do_edital(ctx, disc_summary)

            quiz = Quiz.objects.create(
                creator            = user,
                created_by         = user,
                updated_by         = user,
                title              = _cabe(title, Quiz, 'title'),
                description        = (
                    f'Simulado gerado automaticamente pelo Nexus AI. '
                    f'Cargo: {ctx.cargo_final}. '
                    f'Banca: {nome_banca_curto(ctx.banca_name, ctx.banca_sigla) or "Não identificada"}.'
                    + (f' {AVISO_DIVISAO_ESTIMADA}' if ctx.verificacao_edital.get('estimada') else '')
                ),
                cargo              = _cabe(ctx.cargo_final, Quiz, 'cargo'),
                orgao              = _cabe(ctx.analysis.get('orgao', ''), Quiz, 'orgao'),
                edital             = _cabe((ctx.edital_metadata or {}).get('edital_number', ''), Quiz, 'edital'),
                nature             = nature_obj,
                banca              = banca_obj,
                status             = 'published',
                visibility         = ctx.visibility,
                is_active          = True,
                is_indeterminate   = ctx.is_indeterminate,
                start_date         = _aware_date(ctx.start_date) if ctx.start_date else None,
                end_date           = _aware_date(ctx.end_date)   if ctx.end_date   else None,
                allowed_attempts   = ctx.allowed_attempts,
                time_limit_minutes = (regras['duracao_minutos'] if ctx.time_limit_minutes == TEMPO_DO_EDITAL
                                      else ctx.time_limit_minutes),
                scoring_mode       = ctx.scoring_mode,
                nota_minima        = regras['pontuacao_minima'],
                regras_edital      = regras,
            )

            for idx, question in enumerate(all_questions):
                QuizQuestion.objects.create(
                    quiz=quiz, question=question, order_index=idx,
                    peso=pesos_questoes.get(question.id, 1.0),
                    discipline=discs_questoes.get(question.id),
                )

            # ── Localidade escolhida pelo usuário ──────────────────────────────
            if ctx.localidade_hint:
                city_name, state_code = _parse_localidade(ctx.localidade_hint)
                QuizLocality.objects.create(
                    quiz                = quiz,
                    city_name           = _cabe(city_name, QuizLocality, 'city_name'),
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
                        defaults={'question_count': ds['total'], 'peso': ds['peso']},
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
                'total_declarado':       ctx.total_edital or total_needed,
                'verificacao_edital':    dict(ctx.verificacao_edital),
                'aviso_divisao':         ctx.verificacao_edital.get('aviso') or '',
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
        from quizzes.disciplina_generica import nome_generico
        from quizzes.models import Discipline
        name = (name or '').strip()[:100]
        if not name or name.lower() == 'não identificado':
            return None
        obj = Discipline.all_objects.filter(name__iexact=name).first()
        if not obj:
            # "Raciocínio Lógico-Matemático" = "Raciocínio Lógico Matemático"
            chave = _norm_nome(name)
            primeira = (_disc_words(name) or [name.split()[0]])[0]
            for cand in Discipline.all_objects.filter(name__icontains=primeira[:5]):
                if _norm_nome(cand.name) == chave:
                    obj = cand
                    break
        # O bloco do edital ("Conhecimentos Específicos") precisa existir para o simulado,
        # mas fica inativo: não aparece para escolher no cadastro de questões.
        bloco = nome_generico(name)
        if obj:
            if getattr(obj, 'deleted_at', None):
                obj.deleted_at = None
                obj.is_active  = obj.is_active and not bloco
                obj.save(update_fields=['deleted_at', 'is_active'])
            return obj
        slug = cls._unique_slug(Discipline.all_objects, slugify_fn(name)[:98])
        return Discipline.objects.create(name=name, slug=slug, is_active=not bloco)

    @staticmethod
    def _get_or_create_nature(concurso_name: str):
        """
        Matches the concurso name against active QuizNature types in the DB.
        Falls back to 'Outros'. Never picks an unrelated type: if nothing matches
        (ex.: HML só tinha "Programação"), usa/cria "Concurso Público" ou "Outros".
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

        def singular(s: str) -> str:
            return ' '.join(w[:-1] if len(w) > 3 and w.endswith('s') else w for w in s.split())

        normalized_concurso = normalize(concurso_name or '')

        # Tenta combinar cada tipo ativo do banco com o nome do concurso via palavras-chave
        outros = None
        concurso_like = None
        for nature in QuizNature.objects.filter(is_active=True):
            key = normalize(nature.name)
            if key == 'outros':
                outros = nature
                continue
            # "Concursos Públicos" → "concurso publico" (bate com as palavras-chave)
            keywords = TYPE_KEYWORDS.get(key) or TYPE_KEYWORDS.get(singular(key)) or [key, singular(key)]
            if 'concurso' in singular(key) and concurso_like is None:
                concurso_like = nature
            if any(kw in normalized_concurso for kw in keywords):
                return nature

        # Sem correspondência: concurso de órgão público é "Concurso Público" mesmo
        # que o nome não diga; depois 'Outros'. Nunca um tipo qualquer como "Programação":
        # se não houver nenhum dos dois cadastrado, cria.
        if concurso_like:
            return concurso_like
        eh_concurso = any(kw in normalized_concurso for kw in TYPE_KEYWORDS['concurso publico'])
        if outros and not eh_concurso:
            return outros
        nome = 'Concurso Público' if eh_concurso else 'Outros'
        existente = QuizNature.all_objects.filter(name__iexact=nome).first()
        if existente:
            return existente
        return QuizNature.objects.create(name=nome, color='#2563eb' if eh_concurso else '#6b7280')

    @classmethod
    def _get_or_create_banca(cls, name: str, sigla: str, slugify_fn):
        from quizzes.models import Banca, ScoringRule
        from quizzes.unicidade import achar_banca, sigla_livre
        name = nome_banca_curto(name, sigla)
        if not name or name.lower() in ('não identificado', 'n/a', ''):
            return None

        # Busca pelo nome e, sem resultado, pela sigla (ver quizzes/unicidade.py)
        obj = achar_banca(name, sigla)

        if obj:
            campos = []
            if getattr(obj, 'deleted_at', None):
                obj.deleted_at = None
                campos.append('deleted_at')
            # Nome gravado cortado em 100 caracteres ("... Fundação VU"): troca pelo curto
            if len(obj.name) >= 100 and len(name) < 100 and \
                    not Banca.all_objects.filter(name__iexact=name).exclude(pk=obj.pk).exists():
                obj.name = name
                campos.append('name')
            if campos:
                obj.save(update_fields=campos)
            return obj

        # Cria nova banca com sigla derivada e regra Padrão
        effective_sigla = (sigla or '').strip()[:20]
        if not effective_sigla:
            effective_sigla = cls._derive_sigla(name)

        default_rule = ScoringRule.objects.filter(name='Padrão', is_system=True).first()
        slug = cls._unique_slug(Banca.all_objects, slugify_fn(name)[:98])
        return Banca.objects.create(
            name         = name,
            slug         = slug,
            sigla        = sigla_livre(effective_sigla),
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
    def _save_question(cls, q: dict, disc_obj, nature_obj, banca_obj, user, bancas: set | None = None):
        from django.utils.text import slugify as _slugify
        from quizzes.enunciado import remover_alternativas_do_enunciado
        from quizzes.models import Option, Question
        from quizzes.unicidade import banca_nexus, questoes_com_enunciado
        # Enunciado nunca leva as alternativas (elas vão em Option).
        text = remover_alternativas_do_enunciado((q.get('text') or '').strip(), q.get('options') or [])
        if not text:
            return None
        existente = questoes_com_enunciado(text).prefetch_related('options').first()
        if existente:
            # Mesma questão já está no banco: reaproveita (antes voltava None e a
            # disciplina ficava com menos questões que o edital). Inativa, de outra
            # banca ou com outro nº de alternativas não serve, e o enunciado não se repete no banco:
            # deduplicar() já tirou esses casos e o GapFiller gerou outra no lugar.
            n_opts = len((q.get('options') or []))
            banca_ok = bancas is None or existente.banca_id in bancas
            if existente.is_active and banca_ok and len(existente.options.all()) == n_opts:
                return existente
            return None
        question = Question.objects.create(
            text       = text,
            type       = 'multiple_choice',
            is_active  = True,
            nature     = nature_obj,
            discipline = disc_obj,
            banca      = banca_obj or banca_nexus(),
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
