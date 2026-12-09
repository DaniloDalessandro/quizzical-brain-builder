"""
Agente de IA para geração de planos de estudo — DeepSeek.

Fluxo via PDF:
  1. analyze_edital(pdf_bytes)        → cargos identificados no edital
  2. generate_study_plan(pdf_bytes, cargo) → dict pronto para salvar no banco

Fluxo via simulado (sem PDF):
  generate_plan_from_quiz(quiz_data)  → dict pronto para salvar no banco
"""

import json
import logging
import re

import requests
from django.conf import settings

from .estrategia import limpar_estrategia

logger = logging.getLogger(__name__)

DEEPSEEK_URL = 'https://api.deepseek.com/v1/chat/completions'
MODEL = 'deepseek-chat'


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    try:
        import pypdf
        from io import BytesIO
        reader = pypdf.PdfReader(BytesIO(pdf_bytes))
        pages = []
        for page in reader.pages:
            text = page.extract_text() or ''
            pages.append(text)
        full = '\n'.join(pages)
        # Limita a ~150k chars (DeepSeek suporta 64k tokens ≈ 200k chars em português)
        return full[:150_000]
    except Exception as e:
        logger.error('Falha ao extrair texto do PDF: %s', e)
        return ''


def _call_deepseek(messages: list, temperature: float = 0.1) -> str:
    api_key = getattr(settings, 'DEEPSEEK_API_KEY', None)
    if not api_key:
        raise ValueError('DEEPSEEK_API_KEY nao configurada')

    resp = requests.post(
        DEEPSEEK_URL,
        headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
        json={'model': MODEL, 'messages': messages, 'temperature': temperature, 'max_tokens': 16384},
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()['choices'][0]['message']['content']


def _parse_json(text: str) -> dict | list:
    text = text.strip()
    # Remove blocos markdown caso o modelo os inclua na resposta
    text = re.sub(r'^```(?:json)?\s*', '', text)
    text = re.sub(r'\s*```$', '', text)
    return json.loads(text)


# ─── Etapa 1: Analisa o edital e extrai os cargos ────────────────────────────

ANALYZE_SYSTEM = """Voce e um especialista em analise de editais de concursos publicos brasileiros.
Ao receber o texto de um edital, identifique TODOS os cargos/vagas listados no concurso.
Retorne APENAS um JSON valido no seguinte formato (sem texto adicional):
{
  "concurso": "Nome do concurso",
  "orgao": "Nome do orgao/instituicao",
  "cargos": [
    {
      "cargo": "Nome exato do cargo",
      "escolaridade": "Nivel de escolaridade exigido",
      "vagas": 10
    }
  ]
}

Regras:
- Inclua todos os cargos encontrados no edital
- Se houver sub-cargos ou especialidades, liste cada um separadamente
- Nao invente cargos que nao estejam no edital
- vagas pode ser null se nao especificado"""

ANALYZE_USER_TMPL = """Analise o seguinte edital e extraia todos os cargos/vagas:

{text}"""


def analyze_edital(pdf_bytes: bytes) -> dict:
    """Retorna {concurso, orgao, cargos: [{cargo, escolaridade, vagas}]}."""
    text = _extract_pdf_text(pdf_bytes)
    if not text.strip():
        raise ValueError('Nao foi possivel extrair texto do PDF. Verifique se o arquivo e valido.')

    messages = [
        {'role': 'system', 'content': ANALYZE_SYSTEM},
        {'role': 'user', 'content': ANALYZE_USER_TMPL.format(text=text)},
    ]
    raw = _call_deepseek(messages)
    result = _parse_json(raw)
    if not isinstance(result, dict) or 'cargos' not in result:
        raise ValueError('Resposta inesperada do agente de analise')
    return result


# ─── Etapa 2: Gera o plano de estudos completo ───────────────────────────────

PLAN_SYSTEM = """Voce e um especialista em educacao e preparacao para concursos publicos brasileiros.
Sua tarefa e criar um plano de estudos completo e detalhado para um candidato.

Analise o edital fornecido e gere um plano de estudos para o cargo especificado.

Retorne APENAS um JSON valido no seguinte formato (sem markdown, sem texto adicional):
{
  "title": "Plano de Estudos - [Nome do Concurso] - [Cargo]",
  "concurso": "Nome do concurso",
  "orgao": "Nome do orgao",
  "cargo": "Cargo selecionado",
  "strategy": "Descricao da estrategia geral de estudos em 2-3 paragrafos",
  "total_hours": 300,
  "daily_hours": 3.0,
  "weekly_hours": 21.0,
  "disciplines": [
    {
      "name": "Nome da Disciplina",
      "priority": 1,
      "order": 1,
      "from_edital": true,
      "total_hours": 60,
      "weekly_hours": 5.0,
      "recommendation": "Recomendacao especifica para esta disciplina",
      "topics": [
        {
          "name": "Nome do topico",
          "order": 1,
          "from_edital": true
        }
      ]
    }
  ]
}

Regras IMPORTANTES:
- priority: 1=Alta, 2=Media, 3=Baixa
- from_edital=true: conteudo encontrado diretamente no edital
- from_edital=false: conteudo sugerido pela IA para aprofundamento
- Para CADA disciplina do edital, expanda com subtopicos detalhados
- Adicione topicos sugeridos (from_edital=false) alem dos do edital
- Calcule horas proporcionais a importancia de cada disciplina
- total_hours deve ser a soma das horas de todas as disciplinas
- A recomendacao de cada disciplina e especifica daquela disciplina (nao repita frases genericas em todas)
- A estrategia geral segue o CICLO DE ESTUDOS (nunca cronograma por dia da semana): as disciplinas giram numa fila em blocos de 1h a 1h30, as de prioridade alta aparecem duas vezes por volta; em cada bloco 30% teoria e 70% questoes; revisoes de 24h, 7 dias e 30 dias; simulado completo no NexusIA a cada 30 dias e nas ultimas semanas
- Toda pratica de questoes e feita em simulados no NexusIA (nunca mande resolver questoes em outro lugar)
- As revisoes sao feitas pelas marcacoes, pelo caderno de erros e por simulados no NexusIA; nunca recomende resumos longos nem mapas mentais
- Na estrategia, nao escreva horas por dia, por semana nem totais (esses numeros ja aparecem no plano e sao recalculados)
- Nao invente estatisticas, percentuais de cobranca ou numeros que nao estejam no edital
- weekly_hours do plano = soma das weekly_hours das disciplinas; daily_hours = media diaria (weekly_hours / 6)
- Todas as disciplinas terminam juntas: total_hours da disciplina = weekly_hours da disciplina x numero de semanas do plano
- Gere entre 8 e 20 topicos por disciplina para ser abrangente"""

PLAN_USER_TMPL = """Edital:
{text}

Cargo selecionado: {cargo}

Gere um plano de estudos completo e detalhado para este cargo."""

PLAN_FROM_QUIZ_TMPL = """Informacoes do simulado:
{context}

Cargo: {cargo}

Com base nessas informacoes, gere um plano de estudos completo e detalhado.
Expanda cada disciplina com subtopicos abrangentes.
Adicione tambem conteudos sugeridos (from_edital=false) para aprofundamento alem das disciplinas listadas."""


FRASE_CALCULO = ('Resolva muitas questões de cálculo. A prática constante é fundamental '
                 'para ganhar velocidade, precisão e fixação do conteúdo.')
FRASE_SIMULADO = ('Após concluir esta disciplina, faça um simulado no NexusIA para avaliar '
                  'sua evolução e identificar os conteúdos que precisam ser reforçados.')
_RE_CALCULO = re.compile(r'matem|racioc|estat[ií]st|contab|f[ií]sic|financ', re.IGNORECASE)


def completar_recomendacoes(plano: dict) -> dict:
    """Frases fixas das dicas saem do código, não da IA.

    A IA colocava a frase de cálculo em todas as disciplinas. Aqui ela só entra
    nas disciplinas de cálculo, e a do simulado no NexusIA entra em todas.
    """
    for d in plano.get('disciplines') or []:
        if not isinstance(d, dict):
            continue
        rec = str(d.get('recommendation') or '').strip()
        for frase in (FRASE_CALCULO, FRASE_SIMULADO):
            rec = rec.replace(frase, '')
        rec = re.sub(r'Resolva muitas quest[õo]es de c[áa]lculo[^.]*\.(\s*A pr[áa]tica constante[^.]*\.)?', '', rec, flags=re.IGNORECASE)
        rec = re.sub(r'Ap[óo]s concluir esta disciplina[^.]*\.', '', rec, flags=re.IGNORECASE)
        partes = [' '.join(rec.split())]
        if _RE_CALCULO.search(str(d.get('name') or '')):
            partes.append(FRASE_CALCULO)
        partes.append(FRASE_SIMULADO)
        d['recommendation'] = ' '.join(p for p in partes if p)
    return plano


def _arredonda_meia(valor: float) -> float:
    return round(valor * 2) / 2


def ajustar_horas(plano: dict) -> dict:
    """Deixa as horas coerentes: todas as disciplinas cabem no mesmo número de semanas.

    A IA costuma devolver total_hours e weekly_hours que não fecham (ex.: 32 h a
    1 h por semana num plano de 16 semanas). Aqui as semanas do plano saem da
    soma das horas totais dividida pela soma das horas semanais, e cada
    disciplina recebe total = horas por semana x semanas.
    """
    disciplinas = [d for d in plano.get('disciplines') or [] if isinstance(d, dict)]

    def _num(v):
        try:
            return max(float(v or 0), 0.0)
        except (TypeError, ValueError):
            return 0.0

    soma_semanal = sum(_num(d.get('weekly_hours')) for d in disciplinas)
    soma_total = sum(_num(d.get('total_hours')) for d in disciplinas)
    if not disciplinas or soma_semanal <= 0 or soma_total <= 0:
        return plano

    semanas = max(round(soma_total / soma_semanal), 1)
    for d in disciplinas:
        semanal = _num(d.get('weekly_hours'))
        d['weekly_hours'] = max(_arredonda_meia(semanal), 0.5) if semanal > 0 else 0.0
        total = round(d['weekly_hours'] * semanas, 1)
        d['total_hours'] = int(total) if total.is_integer() else total

    soma_semanal = sum(d['weekly_hours'] for d in disciplinas)
    plano['weekly_hours'] = soma_semanal
    plano['daily_hours'] = _arredonda_meia(soma_semanal / 6) or 0.5
    plano['total_hours'] = sum(d['total_hours'] for d in disciplinas)
    return plano


def finalizar_plano(plano: dict) -> dict:
    """Horas coerentes, dicas com as frases fixas e estratégia sem contas de horas."""
    plano = completar_recomendacoes(ajustar_horas(plano))
    plano['strategy'] = limpar_estrategia(plano.get('strategy'))
    return plano


def generate_study_plan(pdf_bytes: bytes, cargo: str) -> dict:
    """Retorna dict pronto para salvar como StudyPlan + disciplinas + tópicos."""
    text = _extract_pdf_text(pdf_bytes)
    if not text.strip():
        raise ValueError('Nao foi possivel extrair texto do PDF.')

    messages = [
        {'role': 'system', 'content': PLAN_SYSTEM},
        {'role': 'user', 'content': PLAN_USER_TMPL.format(text=text, cargo=cargo)},
    ]
    raw = _call_deepseek(messages, temperature=0.2)
    result = _parse_json(raw)
    if not isinstance(result, dict) or 'disciplines' not in result:
        raise ValueError('Resposta inesperada do agente de geracao de plano')
    return finalizar_plano(result)


def generate_plan_from_quiz(quiz_data: dict) -> dict:
    """Gera plano a partir dos metadados do simulado, sem PDF."""
    cargo = quiz_data.get('cargo', '').strip()
    if not cargo:
        raise ValueError('O simulado nao possui cargo cadastrado.')

    lines = []
    if quiz_data.get('title'):
        lines.append(f'Simulado: {quiz_data["title"]}')
    if quiz_data.get('orgao'):
        lines.append(f'Orgao/Instituicao: {quiz_data["orgao"]}')
    if quiz_data.get('nature_name'):
        lines.append(f'Tipo de concurso: {quiz_data["nature_name"]}')
    if quiz_data.get('banca_name') or quiz_data.get('banca_sigla'):
        banca = quiz_data.get('banca_sigla') or quiz_data.get('banca_name')
        lines.append(f'Banca organizadora: {banca}')
    if quiz_data.get('description'):
        lines.append(f'Descricao: {quiz_data["description"]}')
    disciplines = quiz_data.get('discipline_names', [])
    if disciplines:
        lines.append(f'Disciplinas cobradas no simulado: {", ".join(disciplines)}')

    context = '\n'.join(lines) if lines else f'Simulado para o cargo: {cargo}'

    messages = [
        {'role': 'system', 'content': PLAN_SYSTEM},
        {'role': 'user', 'content': PLAN_FROM_QUIZ_TMPL.format(context=context, cargo=cargo)},
    ]
    raw = _call_deepseek(messages, temperature=0.2)
    result = _parse_json(raw)
    if not isinstance(result, dict) or 'disciplines' not in result:
        raise ValueError('Resposta inesperada do agente de geracao de plano')
    return finalizar_plano(result)
