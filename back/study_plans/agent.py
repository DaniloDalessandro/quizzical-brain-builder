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
- Se a disciplina envolve calculos (Matematica, Estatistica, Contabilidade, Fisica, Raciocinio Logico), adicione na recomendacao: "Resolva muitas questoes de calculo. A pratica constante e fundamental para ganhar velocidade, precisao e fixacao do conteudo."
- Para TODAS as disciplinas, adicione ao final da recomendacao: "Apos concluir esta disciplina, realize um simulado no Nexus para avaliar sua evolucao e identificar os conteudos que precisam ser reforcados."
- A estrategia geral deve incluir informacoes sobre cronograma, revisoes e simulados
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
    return result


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
    return result
