"""
Importação de questões com IA (DeepSeek).

Fluxo:
  1. POST /api/simulados/questions/ai/import/                 – upload da prova + gabarito opcional
  2. GET  /api/simulados/questions/ai/import/{job_id}/status/ – consulta status do job
  3. POST /api/simulados/questions/ai/confirm/                 – salva questões revisadas
"""

import io
import json
import logging
import os
import re
import uuid

logger = logging.getLogger(__name__)

from django.conf import settings as django_settings
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.utils import timezone

from quizzes.enunciado import remover_alternativas_do_enunciado
from django.utils.text import slugify
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import perm_required

from .disciplina_generica import MENSAGEM_DISCIPLINA_GENERICA, nome_generico
from .models import Banca, Discipline, Option, Question, QuizNature, ScoringRule, Tag
from .unicidade import CONSTRAINT_ENUNCIADO, achar_banca, banca_nexus, questoes_com_enunciado, sigla_livre, sigla_no_nome

# ─── Armazenamento de jobs no Redis ──────────────────────────────────────────

_JOB_PREFIX  = 'ai_import_job:'
_FILE_PREFIX = 'ai_import_file:'
_GAB_PREFIX  = 'ai_import_gab:'
_JOB_TTL     = 3600  # 1 hora


def _job_key(job_id: str)  -> str: return f'{_JOB_PREFIX}{job_id}'
def _file_key(job_id: str) -> str: return f'{_FILE_PREFIX}{job_id}'
def _gab_key(job_id: str)  -> str: return f'{_GAB_PREFIX}{job_id}'


def _job_get(job_id: str) -> dict | None:
    return cache.get(_job_key(job_id))


def _job_set(job_id: str, data: dict) -> None:
    cache.set(_job_key(job_id), data, timeout=_JOB_TTL)


def _job_update(job_id: str, **kwargs) -> None:
    key  = _job_key(job_id)
    data = cache.get(key) or {}
    data.update(kwargs)
    cache.set(key, data, timeout=_JOB_TTL)


def _file_save(job_id: str, file_bytes: bytes) -> None:
    cache.set(_file_key(job_id), file_bytes, timeout=_JOB_TTL)


def _file_load(job_id: str) -> bytes | None:
    data = cache.get(_file_key(job_id))
    cache.delete(_file_key(job_id))
    return data


def _gab_save(job_id: str, gab_bytes: bytes) -> None:
    cache.set(_gab_key(job_id), gab_bytes, timeout=_JOB_TTL)


def _gab_load(job_id: str) -> bytes | None:
    data = cache.get(_gab_key(job_id))
    cache.delete(_gab_key(job_id))
    return data


# ─── Extração de texto e imagens de arquivos ────────────────────────────────

# Imagem com muitas palavras da camada de texto por cima (ou dentro) é um
# print/scan da questão (enunciado e alternativas), não uma figura: questão
# só de texto não leva imagem.
MAX_PALAVRAS_EM_FIGURA = 20


def _imagem_e_texto(page, rect) -> bool:
    """True se a área da imagem é, na prática, texto (print da questão)."""
    try:
        palavras = page.get_text('words', clip=rect)
    except Exception:
        return False
    if len(palavras) >= MAX_PALAVRAS_EM_FIGURA:
        return True
    # Coluna inteira da questão recortada como imagem (alta e estreita,
    # ocupando boa parte da página) também é print de texto.
    w = rect.x1 - rect.x0
    h = rect.y1 - rect.y0
    return h > page.rect.height * 0.5 and h > w * 1.6


# Palavras que indicam que a questão depende de uma figura de verdade.
_RE_FIGURA = re.compile(
    r'\b(figuras?|imagens?|gr[aá]ficos?|charges?|tirinhas?|quadrinhos?|hq|mapas?|'
    r'tabelas?|ilustra\w*|fotos?|fotografias?|desenhos?|cartuns?|esquemas?|'
    r'diagramas?|pinturas?|telas?|obras?|cartaz(es)?|an[uú]ncios?|propagandas?|'
    r'infogr[aá]ficos?|gravuras?|esculturas?|placas?|logotipos?|s[ií]mbolos?|'
    r'cenas?|cartografia|planta|croqui|circuitos?|retratad\w*|representad\w*)\b',
    re.IGNORECASE,
)


def _menciona_figura(text: str, options: list) -> bool:
    """True se a questão precisa da imagem (cita figura ou tem alternativa sem texto)."""
    for op in options:
        t = op.get('text') if isinstance(op, dict) else op
        if not (t or '').strip():
            return True
    limpo = re.sub(r'\[IMAGEM_\d+\]', ' ', text or '')
    return bool(_RE_FIGURA.search(limpo))


def _extract_pdf(file_bytes: bytes) -> tuple[str, dict[str, bytes]]:
    """
    Usa PyMuPDF para extrair texto e imagens embutidas de um PDF.
    Retorna (text_with_markers, images) onde:
      - text_with_markers: texto com marcadores [IMAGEM_N] no lugar das imagens
      - images: {'IMAGEM_1': <png_bytes>, ...}

    Usa page.get_text('blocks', sort=True) que respeita a ordem de leitura
    real do PDF (incluindo layouts multi-coluna), produzindo texto coerente.
    Fallback para pypdf se PyMuPDF não estiver instalado.
    """
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(stream=file_bytes, filetype='pdf')
        images: dict[str, bytes] = {}
        img_counter = 0
        pages_text: list[str] = []

        # Área mínima (pt²) para considerar uma imagem como conteúdo (ignora ícones decorativos)
        MIN_IMAGE_AREA = 4000

        for page in doc:
            page_w = page.rect.width
            page_h = page.rect.height

            # ── Coleta imagens significativas com posição vertical ────────────
            page_imgs: list[tuple[float, str]] = []  # (y_top, marker)
            seen_xrefs: set[int] = set()
            for img_info in page.get_images(full=True):
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                for rect in page.get_image_rects(xref):
                    w = rect.x1 - rect.x0
                    h = rect.y1 - rect.y0
                    area = w * h
                    # Ignora ícones minúsculos e imagens de fundo que cobrem a página toda
                    if area < MIN_IMAGE_AREA or area > page_w * page_h * 0.8:
                        continue
                    if _imagem_e_texto(page, rect):
                        continue
                    try:
                        base_img = doc.extract_image(xref)
                        img_bytes = base_img['image']
                        img_counter += 1
                        key = f'IMAGEM_{img_counter}'
                        images[key] = img_bytes
                        page_imgs.append((rect.y0, f'\n[{key}]\n'))
                        seen_xrefs.add(xref)
                    except Exception:
                        pass

            # ── Extrai texto com detecção de layout 2-colunas ────────────────
            # Para PDFs com 2 colunas lado a lado (ex: FGV), sort=True do PyMuPDF
            # pode intercalar blocos das colunas. A solução correta é separar
            # blocos pela coordenada X e processar coluna esquerda antes da direita.
            # Cada bloco: (x0, y0, x1, y1, text, block_no, block_type)
            text_items: list[tuple[float, float, str]] = []  # (col, y, text)
            try:
                blocks = page.get_text('blocks', sort=False)
                txt_blocks = [b for b in blocks if b[6] == 0 and b[4].strip()]

                # Detecta layout 2-colunas: verifica se blocos formam dois grupos
                # distintos de X (pouco sobreposição na zona central da página).
                col_flag = 0  # 0=single, 1=two-column
                if len(txt_blocks) >= 6:
                    x_mids = [(b[0] + b[2]) / 2 for b in txt_blocks]
                    center = [x for x in x_mids if page_w * 0.35 < x < page_w * 0.65]
                    if len(center) < max(2, len(x_mids) * 0.15):
                        col_flag = 1  # dois grupos claros, zona central vazia

                for b in txt_blocks:
                    text = b[4].strip()
                    if not text:
                        continue
                    x_mid = (b[0] + b[2]) / 2
                    if col_flag == 1:
                        # Coluna 0 (esquerda) antes de coluna 1 (direita)
                        col = 0 if x_mid < page_w / 2 else 1
                    else:
                        col = 0  # ordem natural por Y
                    text_items.append((col, b[1], text))

            except Exception:
                # fallback para dict se 'blocks' falhar
                raw = page.get_text('dict', flags=fitz.TEXT_PRESERVE_WHITESPACE)
                for block in raw.get('blocks', []):
                    if block.get('type') == 0:
                        y = block['bbox'][1]
                        lines = []
                        for line in block.get('lines', []):
                            ln = ' '.join(s['text'] for s in line.get('spans', [])).strip()
                            if ln:
                                lines.append(ln)
                        if lines:
                            text_items.append((0, y, '\n'.join(lines)))

            # Ordena: coluna → y; intercala marcadores de imagem na coluna 0
            img_items_col = [(0, y, marker) for y, marker in page_imgs]
            all_items_col = text_items + img_items_col
            all_items_col.sort(key=lambda x: (x[0], x[1]))
            page_parts = [text for _, _, text in all_items_col]

            if page_parts:
                pages_text.append('\n'.join(page_parts))

        doc.close()
        return '\n\n'.join(pages_text), images

    except ImportError:
        # fallback: pypdf (sem suporte a imagens)
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            pages = [p.extract_text() for p in reader.pages if p.extract_text()]
            return '\n'.join(pages), {}
        except Exception as exc:
            return f'[Erro ao extrair PDF: {exc}]', {}
    except Exception as exc:
        return f'[Erro ao extrair PDF: {exc}]', {}


def _extract_docx(file_bytes: bytes) -> tuple[str, dict[str, bytes]]:
    """Extrai texto e imagens embutidas de um DOCX."""
    try:
        from docx import Document
        from docx.oxml.ns import qn
        import zipfile

        doc = Document(io.BytesIO(file_bytes))
        images: dict[str, bytes] = {}
        img_counter = 0
        parts: list[str] = []

        # Mapear relações de imagem do documento
        img_rels: dict[str, bytes] = {}
        try:
            with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
                for name in zf.namelist():
                    if name.startswith('word/media/'):
                        img_rels[name] = zf.read(name)
        except Exception:
            pass

        for para in doc.paragraphs:
            # Verifica se parágrafo contém imagem (inline shape)
            has_image = para._element.findall('.//' + qn('a:blip')) or \
                        para._element.findall('.//' + qn('v:imagedata'))
            if has_image:
                # Tenta extrair a imagem pelo relacionamento
                for rel in doc.part.rels.values():
                    if 'image' in rel.reltype:
                        img_data = rel.target_part.blob
                        if img_data and img_data not in [v for v in images.values()]:
                            img_counter += 1
                            key = f'IMAGEM_{img_counter}'
                            images[key] = img_data
                            parts.append(f'\n[{key}]\n')
                            break
            elif para.text.strip():
                parts.append(para.text)

        return '\n'.join(parts), images
    except ImportError:
        return '[python-docx não instalado]', {}
    except Exception as exc:
        return f'[Erro ao extrair DOCX: {exc}]', {}


def _extract_xlsx(file_bytes: bytes) -> tuple[str, dict[str, bytes]]:
    try:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
        lines = []
        for ws in wb.worksheets:
            for row in ws.iter_rows(values_only=True):
                row_text = '\t'.join(str(c) if c is not None else '' for c in row)
                if row_text.strip():
                    lines.append(row_text)
        return '\n'.join(lines), {}
    except ImportError:
        return '[openpyxl não instalado]', {}
    except Exception as exc:
        return f'[Erro ao extrair XLSX: {exc}]', {}


def _is_image_file(filename: str) -> bool:
    return filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'))


def _extract_file(file_bytes: bytes, filename: str) -> tuple[str, dict[str, bytes]]:
    """Retorna (text, images_dict) para qualquer tipo de arquivo suportado."""
    fname = filename.lower()
    if fname.endswith('.pdf'):
        return _extract_pdf(file_bytes)
    if fname.endswith('.docx'):
        return _extract_docx(file_bytes)
    if fname.endswith(('.xlsx', '.xls', '.csv')):
        return _extract_xlsx(file_bytes)
    if _is_image_file(filename):
        # Arquivo de imagem direta - retorna marcador único
        return '[IMAGEM_1]\n', {'IMAGEM_1': file_bytes}
    try:
        return file_bytes.decode('utf-8', errors='replace'), {}
    except Exception:
        return '[arquivo binário não reconhecido]', {}


# ─── Deduplicação de questões ────────────────────────────────────────────────────

def _dedup_keys(text: str) -> list[str]:
    """
    Gera múltiplas chaves de deduplicação para resistir a variações entre runs do agente.

    Estratégia multi-chave:
      key_start : primeiros 120 chars (bom para questões sem texto-base prefixado)
      key_end   : últimos 150 chars (captura o enunciado único no final)
      key_mid   : 100 chars do meio
      key_core  : chaves do texto APÓS remover prefixos "Texto CÓDIGO:\n...\n\n"
                  (o prefixo varia entre runs; o enunciado puro é estável)

    Duplicata detectada se QUALQUER chave corresponder.
    """
    # Remove marcadores de imagem, separadores de coluna PDF e normaliza para lowercase
    raw_lower = re.sub(r'\[IMAGEM_\d+\]', '', (text or '')).lower()
    raw_lower = re.sub(r'\s*\|\s*', ' ', raw_lower)      # remove '|' de separadores de coluna PDF
    raw_lower = re.sub(r'[–—]', '-', raw_lower)           # normaliza en-dash/em-dash → hífen
    raw_lower = re.sub(r'\(\s+', '(', raw_lower)          # remove espaço interno após '('
    raw_lower = re.sub(r'\s+\)', ')', raw_lower)          # remove espaço interno antes de ')'
    raw_lower = raw_lower.strip()
    if not raw_lower:
        return []

    # Remove prefixo de texto-base ANTES de colapsar espaços (precisa dos \n)
    # Padrões: "Texto CG2A1BBB:\n...conteúdo...\n\n" ou "texto a:\n...\n\n"
    core_raw = re.sub(r'^(?:texto\s+\S+:.*?\n\n)+', '', raw_lower, flags=re.DOTALL).strip()

    # Agora normaliza espaços
    clean = re.sub(r'\s+', ' ', raw_lower)
    core  = re.sub(r'\s+', ' ', core_raw) if core_raw != raw_lower else clean

    keys = [
        clean[:120],                                                        # início completo
        clean[-150:] if len(clean) > 150 else '',                          # fim (enunciado único)
        clean[len(clean)//2 - 50:len(clean)//2 + 50] if len(clean) > 100 else '',  # meio
    ]

    # Chaves do enunciado limpo (sem prefixo de texto-base variável)
    if core != clean and len(core) >= 30:
        keys.append(core[:120])
        keys.append(core[-120:] if len(core) > 120 else core)
        if len(core) > 100:
            keys.append(core[len(core)//2 - 50:len(core)//2 + 50])

    return [k for k in keys if k]


def _build_dedup_set(texts: 'Iterable[str]') -> set[str]:
    """Constrói set de chaves de dedup a partir de textos existentes no banco."""
    keys: set[str] = set()
    for t in texts:
        keys.update(_dedup_keys(t or ''))
    return keys


def _is_dup(text: str, existing_keys: set[str]) -> bool:
    """Verifica se texto é duplicata comparando múltiplas chaves (qualquer match = duplicata)."""
    return any(k in existing_keys for k in _dedup_keys(text))


# ─── Auxiliares DeepSeek ─────────────────────────────────────────────────────────

def _get_api_key() -> str:
    key = os.environ.get('DEEPSEEK_API_KEY') or getattr(django_settings, 'DEEPSEEK_API_KEY', '')
    if not key:
        raise ValueError(
            'DEEPSEEK_API_KEY não configurada. '
            'Adicione ao .env: DEEPSEEK_API_KEY=sk-...'
        )
    return key


def _deepseek_post(payload: dict, timeout: int = 300) -> dict:
    import requests as http
    resp = http.post(
        'https://api.deepseek.com/v1/chat/completions',
        json=payload,
        headers={
            'Authorization': f'Bearer {_get_api_key()}',
            'Content-Type': 'application/json',
        },
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()


def _call_deepseek(prompt: str) -> str:
    """Chamada simples sem tool calling - fallback."""
    data = _deepseek_post({
        'model': 'deepseek-chat',
        'max_tokens': 16384,
        'temperature': 0,
        'messages': [
            {
                'role': 'system',
                'content': (
                    'Você é um especialista em provas e concursos públicos brasileiros. '
                    'Responda SOMENTE com JSON válido, sem markdown, sem texto adicional.'
                ),
            },
            {'role': 'user', 'content': prompt},
        ],
    })
    return data['choices'][0]['message']['content']


# ─── Nexus Agent - chamada de ferramentas ────────────────────────────────────────

_TOOLS = [
    {
        'type': 'function',
        'function': {
            'name': 'set_exam_info',
            'description': 'Registra os metadados gerais da prova (banca, ano, cargo, órgão).',
            'parameters': {
                'type': 'object',
                'properties': {
                    'banca':  {'type': 'string',  'description': 'Banca organizadora (ex: CESPE, FCC)'},
                    'year':   {'type': 'integer', 'description': 'Ano da prova'},
                    'cargo':  {'type': 'string',  'description': 'Cargo do concurso'},
                    'orgao':  {'type': 'string',  'description': 'Órgão/instituição'},
                },
            },
        },
    },
    {
        'type': 'function',
        'function': {
            'name': 'add_question',
            'description': (
                'Adiciona uma questão extraída da prova. '
                'Chame esta função UMA VEZ para CADA questão encontrada no documento.'
            ),
            'parameters': {
                'type': 'object',
                'required': ['number', 'text', 'type', 'options'],
                'properties': {
                    'number':   {'type': 'integer', 'description': 'Número da questão'},
                    'text':     {'type': 'string',  'description': 'Enunciado completo da questão. Se o enunciado contiver marcadores [IMAGEM_N], inclua-os exatamente como aparecem no documento.'},
                    'type':     {'type': 'string',  'enum': ['multiple_choice', 'true_false']},
                    'options': {
                        'type': 'array',
                        'description': 'Alternativas da questão',
                        'items': {
                            'type': 'object',
                            'required': ['text', 'is_correct'],
                            'properties': {
                                'text':       {'type': 'string',  'description': 'Texto da alternativa'},
                                'is_correct': {'type': 'boolean', 'description': 'É a alternativa correta?'},
                                'letter':     {'type': 'string',  'description': 'Letra (A, B, C, D, E)'},
                            },
                        },
                    },
                    'correct_answer': {'type': 'string',  'description': 'Letra ou texto da resposta correta'},
                    'discipline':     {'type': 'string',  'description': 'Disciplina/matéria'},
                    'banca':          {'type': 'string',  'description': 'Banca organizadora'},
                    'nature':         {'type': 'string',  'description': 'Tipo/natureza da prova. Seja específico: inclua o nome da instituição quando aplicável (ex: "Vestibular UEMA", "Vestibular USP", "Concurso TRF5", "Seletivo UFMA", "ENEM", "OAB", "Residência Médica HU"). NÃO usar matéria, legislação ou CLT.'},
                    'difficulty':     {'type': 'string',  'enum': ['easy', 'medium', 'hard'],
                                       'description': 'Dificuldade estimada'},
                    'confidence':     {'type': 'number',  'description': 'Confiança na extração (0.0 a 1.0)'},
                    'tags':           {'type': 'array',   'items': {'type': 'string'},
                                       'description': 'Palavras-chave relevantes'},
                    'notes':          {'type': 'string',  'description': 'Observações sobre a extração'},
                    'justification':  {'type': 'string',  'description': 'Justificativa da resposta correta'},
                },
            },
        },
    },
    {
        'type': 'function',
        'function': {
            'name': 'set_total_questions',
            'description': (
                'Declare o número total de questões que o documento contém. '
                'Chame esta função ANTES de começar a extração, logo após set_exam_info.'
            ),
            'parameters': {
                'type': 'object',
                'required': ['total'],
                'properties': {
                    'total': {
                        'type': 'integer',
                        'description': 'Número total de questões no documento (ex: 60, 120)',
                    },
                    'first_number': {
                        'type': 'integer',
                        'description': 'Número da primeira questão (geralmente 1, mas pode ser diferente)',
                    },
                    'last_number': {
                        'type': 'integer',
                        'description': 'Número da última questão',
                    },
                },
            },
        },
    },
    {
        'type': 'function',
        'function': {
            'name': 'register_shared_text',
            'description': (
                'Registra um texto-base compartilhado identificado por código '
                '(ex: "Texto CG2A1BBB", "TEXTO I", "Texto A"). '
                'Chame esta função ANTES de chamar add_question para as questões que usam esse texto.'
            ),
            'parameters': {
                'type': 'object',
                'required': ['code', 'content'],
                'properties': {
                    'code': {
                        'type': 'string',
                        'description': 'Código/identificador exato do texto conforme aparece no documento (ex: "CG2A1BBB", "TEXTO I", "Texto A")',
                    },
                    'content': {
                        'type': 'string',
                        'description': 'Conteúdo completo do texto base, incluindo título/cabeçalho se houver',
                    },
                },
            },
        },
    },
]

_AGENT_SYSTEM = """\
Você é o Nexus AI, um agente especialista em extração de questões de provas e concursos públicos brasileiros.

Sua missão: extrair COM PRECISÃO 100% das questões do documento fornecido.

⚠️ REGRAS ABSOLUTAS:
- Extraia SOMENTE questões presentes no documento. NUNCA invente ou complete com conhecimento próprio.
- NÃO pule nenhuma questão, independentemente do tamanho ou complexidade.
- Processe o documento INTEIRO, do início ao fim, em ordem numérica.

SEQUÊNCIA OBRIGATÓRIA DE EXECUÇÃO:
1. Leia o documento completamente antes de começar.
2. Chame set_exam_info com os metadados (banca, ano, cargo, órgão).
3. Chame set_total_questions declarando quantas questões o documento contém no total.
4. Para CADA questão (em ordem numérica crescente), chame add_question.
5. Verifique se extraiu todas as questões antes de encerrar.

INSTRUÇÕES DE EXTRAÇÃO:
A. TIPO DE QUESTÃO:
   - Certo/Errado, Verdadeiro/Falso, Sim/Não → type="true_false"
     options = [{"text":"Certo","is_correct":X,"letter":"C"},{"text":"Errado","is_correct":Y,"letter":"E"}]
   - Alternativas A/B/C/D/E → type="multiple_choice", extraia todas as letras e textos
   - Exatamente UMA opção is_correct: true por questão.

B. GABARITO: Se fornecido, use para is_correct/correct_answer. Sem gabarito → correct_answer="" e confidence=0.5.

C. CONTEXTOS COMPARTILHADOS: Texto-base antes de várias questões (ex: "Leia o texto", "Com base em"):
   - Inclua o texto-base COMPLETO no campo text de CADA questão que o utiliza.
   - Cada questão deve ser completamente autossuficiente — nunca omita o contexto.

D. TEXTOS CODIFICADOS (CESPE/CEBRASPE): Códigos como "CG2A1BBB", "TEXTO I", "Texto A":
   a) Chame register_shared_text com o código EXATO e o conteúdo completo.
   b) No text de CADA questão que usa esse código: "Texto {código}:\n{conteúdo}\n\n{enunciado}"
   c) Se a questão usa DOIS textos diferentes, inclua ambos antes do enunciado.

E. IMAGENS: Marcadores [IMAGEM_N] no texto representam figuras da questão.
   - Inclua o marcador EXATO no campo text onde a imagem aparece. Não remova nem altere.
   - Se o texto-base tiver [IMAGEM_N], inclua em TODAS as questões que usam esse texto-base.
   - Questão só de texto NÃO leva imagem: se o enunciado e as alternativas estão completos em
     texto e nada no enunciado cita figura, gráfico, mapa, tabela, charge, foto, obra etc.,
     REMOVA o marcador [IMAGEM_N] (ele é só um print da própria questão).
   - A imagem nunca substitui texto: transcreva sempre o enunciado e TODAS as alternativas em texto.

F. NATURE (tipo da prova): Seja específico com o nome da instituição:
   - ✅ "Vestibular UEMA", "Concurso TRF5", "ENEM", "OAB", "PM Maranhão"
   - ❌ "Vestibular" (genérico), "Direito do Trabalho" (é matéria, não tipo)
   Se um tipo da lista já cadastrada se encaixa, use o nome EXATO.

G. QUESTÕES DIFÍCEIS: Se uma questão está parcialmente legível ou contém imagens:
   - Extraia o máximo possível, marque confidence < 0.7, explique em notes.
   - NUNCA pule a questão — sempre chame add_question mesmo com conteúdo parcial.
"""


def _run_nexus_agent(
    exam_text: str,
    gabarito_section: str,
    on_question: 'callable[[dict], None]',
    on_progress: 'callable[[str], None]',
    existing_natures: 'list[str] | None' = None,
    user_prompt_prefix: str = '',
) -> 'tuple[dict, dict, int]':
    """
    Loop agêntico com tool calling.
    Chama on_question(q) para cada questão encontrada.
    Chama on_progress(msg) a cada iteração.
    Retorna (exam_info, shared_texts, total_declared).
    total_declared: total de questões que o agente declarou via set_total_questions (0 se não declarou).
    """
    user_content = exam_text
    if gabarito_section:
        user_content = gabarito_section + '\n\n' + user_content

    natures_hint = ''
    if existing_natures:
        natures_hint = (
            '\n\nTIPOS DE PROVA JÁ CADASTRADOS (use um destes sempre que possível, '
            'respeitando maiúsculas/minúsculas exatas):\n'
            + '\n'.join(f'- {n}' for n in existing_natures)
            + '\nSó crie um novo tipo se nenhum acima se encaixar.'
        )

    prompt = user_prompt_prefix or 'Extraia TODAS as questões deste documento:'
    messages = [
        {'role': 'system', 'content': _AGENT_SYSTEM},
        {'role': 'user',   'content': f'{prompt}{natures_hint}\n\n{user_content}'},
    ]

    exam_info:       dict = {}
    shared_texts:    dict = {}
    questions_found: int  = 0
    total_declared:  int  = 0
    max_iterations        = 500  # suporte a provas de até ~200 questões (CESPE denso)

    for iteration in range(max_iterations):
        on_progress(f'Processando... ({questions_found} questão(ões) extraída(s))')

        data   = _deepseek_post({
            'model':        'deepseek-chat',
            'temperature':  0,
            'max_tokens':   16384,
            'messages':     messages,
            'tools':        _TOOLS,
            'tool_choice':  'auto',
        }, timeout=180)

        choice  = data['choices'][0]
        message = choice['message']
        messages.append(message)

        tool_calls = message.get('tool_calls') or []
        if not tool_calls:
            # Agente encerrou - sem mais chamadas de ferramenta
            break

        tool_results = []
        for tc in tool_calls:
            fn  = tc['function']['name']
            raw_args = tc['function'].get('arguments', '{}')
            try:
                args = json.loads(raw_args)
            except json.JSONDecodeError:
                # Argumento truncado ou malformado — tenta extrair campos simples
                logger.warning('[AI Import] Tool call "%s" com JSON inválido (len=%d), pulando', fn, len(raw_args))
                tool_results.append({
                    'role':         'tool',
                    'tool_call_id': tc['id'],
                    'content':      '{"status":"error","message":"JSON inválido, por favor repita a chamada com argumentos válidos"}',
                })
                continue

            if fn == 'set_exam_info':
                exam_info = {
                    'banca': args.get('banca'),
                    'year':  str(args['year']) if args.get('year') else None,
                    'cargo': args.get('cargo'),
                    'orgao': args.get('orgao'),
                }
                result_content = '{"status":"ok"}'

            elif fn == 'set_total_questions':
                total_declared = int(args.get('total') or 0)
                logger.info('[AI Import] Agente declarou total=%d questões', total_declared)
                result_content = json.dumps({'status': 'ok', 'total': total_declared})

            elif fn == 'add_question':
                on_question(args)
                questions_found += 1
                result_content = json.dumps({'status': 'ok', 'number': args.get('number')})

            elif fn == 'register_shared_text':
                code    = (args.get('code') or '').strip()
                content = (args.get('content') or '').strip()
                if code and content:
                    shared_texts[code] = content
                result_content = '{"status":"ok"}'

            else:
                result_content = json.dumps({'status': 'error', 'message': f'Ferramenta desconhecida: {fn}'})

            tool_results.append({
                'role':         'tool',
                'tool_call_id': tc['id'],
                'content':      result_content,
            })

        messages.extend(tool_results)

        if choice.get('finish_reason') not in ('tool_calls', None):
            break

    return exam_info, shared_texts, total_declared


# ─── Gap detection & fill ─────────────────────────────────────────────────────

def _scan_question_numbers_in_text(text: str) -> set[int]:
    """
    Varre o texto e retorna todos os números que aparecem como marcadores de questão.
    Suporta: "01. ", "1. ", "1) ", "Questão 01", "QUESTÃO 01".
    Exclui números que aparecem claramente em contextos de instrução (ex: "7. Reserve...").
    """
    candidates: set[int] = set()
    patterns = [
        r'(?m)^[ \t]*(\d{1,3})[.)]\s+\S',    # "01. Texto" ou "1) Texto" no início da linha
        r'(?m)^[ \t]*[Qq]uestão\s+(\d{1,3})\b',  # "Questão 01"
        r'(?m)^[ \t]*QUESTÃO\s+(\d{1,3})\b',     # "QUESTÃO 01"
    ]
    for pat in patterns:
        for m in re.finditer(pat, text):
            n = int(m.group(1))
            if 1 <= n <= 300:
                candidates.add(n)
    return candidates


def _find_context_for_questions(text: str, question_numbers: list[int]) -> str:
    """
    Retorna um trecho do texto que cobre um grupo de questões ausentes.
    Busca cada número e expande o contexto ao redor de todos eles.
    """
    positions: list[tuple[int, int]] = []  # (start, end) de cada questão

    for num in question_numbers:
        # Tenta padrões variados, do mais específico ao mais genérico
        pats = [
            rf'(?m)^[ \t]*{num:02d}[.)]\s',
            rf'(?m)^[ \t]*{num}[.)]\s',
            rf'(?m)^[ \t]*[Qq]uestão\s+{num:02d}\b',
            rf'(?m)^[ \t]*[Qq]uestão\s+{num}\b',
            rf'(?m)^[ \t]*{num:02d}\s*$',
            rf'\b{num:02d}[.)]\s',
            rf'\b{num}[.)]\s',
        ]
        for pat in pats:
            m = re.search(pat, text)
            if m:
                start = max(0, m.start() - 800)    # inclui contexto/texto-base anterior
                end   = min(len(text), m.end() + 4000)  # cobre enunciado + alternativas
                positions.append((start, end))
                break

    if not positions:
        return ''

    # Une posições sobrepostas em um único intervalo
    positions.sort()
    merged_start = positions[0][0]
    merged_end   = positions[0][1]
    for s, e in positions[1:]:
        if s <= merged_end + 500:  # sobreposição ou próximo
            merged_end = max(merged_end, e)
        else:
            break  # questões muito distantes → usar apenas a primeira janela

    return text[merged_start:merged_end]


def _run_gap_fill_passes(
    exam_text: str,
    gabarito_section: str,
    found_questions: list[dict],
    total_declared: int,
    shared_texts: dict,
    existing_natures: list[str],
    on_progress: 'callable[[str], None]',
    max_passes: int = 3,
) -> tuple[list[dict], dict]:
    """
    Detecta questões faltando e executa passes direcionados de preenchimento de lacunas.
    Retorna (lista de questões adicionais encontradas, shared_texts atualizado).
    """
    extra_questions: list[dict] = []
    all_shared = dict(shared_texts)

    for pass_num in range(1, max_passes + 1):
        # Determina o conjunto de números já encontrados (incluindo extras dos passes anteriores)
        all_found_so_far = found_questions + extra_questions
        found_nums = {int(q.get('number', 0)) for q in all_found_so_far if q.get('number')}

        # Detecta números no texto que não foram extraídos
        text_nums    = _scan_question_numbers_in_text(exam_text)
        missing_nums = sorted(text_nums - found_nums)

        # Se declarou total, adiciona o range esperado como candidatos extras
        if total_declared > 0:
            max_found = max(found_nums) if found_nums else 0
            expected  = set(range(1, max(total_declared, max_found) + 1))
            missing_nums = sorted((expected | text_nums) - found_nums)

        if not missing_nums:
            logger.info('[AI Import] Gap-fill pass %d: nenhuma lacuna detectada', pass_num)
            break

        logger.info('[AI Import] Gap-fill pass %d: lacunas detectadas=%s', pass_num, missing_nums[:30])
        on_progress(f'Buscando questões faltando... ({len(missing_nums)} lacuna(s) detectada(s))')

        # Agrupa questões próximas (diferença ≤ 5) em um único contexto
        groups: list[list[int]] = []
        current_group: list[int] = [missing_nums[0]]
        for n in missing_nums[1:]:
            if n - current_group[-1] <= 5:
                current_group.append(n)
            else:
                groups.append(current_group)
                current_group = [n]
        groups.append(current_group)

        new_found_this_pass = 0
        for group in groups:
            context = _find_context_for_questions(exam_text, group)
            if not context or len(context.strip()) < 50:
                logger.warning('[AI Import] Gap-fill: contexto não encontrado para questões %s', group)
                continue

            nums_str = ', '.join(str(n) for n in group)
            prompt_prefix = (
                f'Extraia SOMENTE as questões número {nums_str} do trecho abaixo. '
                f'Não extraia outras questões além dessas. '
                f'O trecho pode conter partes de outras questões — ignore-as.'
            )

            gap_questions: list[dict] = []

            def _on_gap_question(q: dict):
                gap_questions.append(q)

            try:
                _, new_shared, _ = _run_nexus_agent(
                    exam_text        = context,
                    gabarito_section = gabarito_section,
                    on_question      = _on_gap_question,
                    on_progress      = lambda msg: None,
                    existing_natures = existing_natures,
                    user_prompt_prefix = prompt_prefix,
                )
                all_shared.update(new_shared)
                # Filtra apenas as questões que realmente faltavam
                for q in gap_questions:
                    qnum = int(q.get('number', 0))
                    if qnum in set(group):
                        extra_questions.append(q)
                        new_found_this_pass += 1
                        logger.info('[AI Import] Gap-fill: questão %d recuperada', qnum)
            except Exception as e:
                logger.warning('[AI Import] Gap-fill falhou para questões %s: %s', group, e)

        if new_found_this_pass == 0:
            logger.info('[AI Import] Gap-fill pass %d: nenhuma questão nova encontrada, encerrando', pass_num)
            break

    return extra_questions, all_shared


# ─── Prompt de extração ──────────────────────────────────────────────────────────

_PROMPT = """\
Você é um especialista em análise de provas e concursos públicos brasileiros.

Analise o documento abaixo e extraia TODAS as questões encontradas.

{gabarito_section}

Para cada questão retorne um objeto JSON com EXATAMENTE estes campos:
- number          : número da questão (inteiro)
- text            : enunciado completo
- type            : "multiple_choice" | "true_false"
- options         : lista de alternativas - [{{"text":"...", "is_correct":false, "letter":"A"}}]
- correct_answer  : letra/texto da resposta correta (ou null)
- discipline      : matéria cobrada na questão (ou "Não identificado"). Se a prova só trouxer o bloco
                    "Conhecimentos Específicos" ou "Conhecimentos Gerais", informe a matéria pelo conteúdo da questão
- banca           : banca organizadora (ou "Não identificado")
- nature          : tipo/natureza da prova - ex: "ENEM", "Concurso Público", "Seletivo", "Vestibular", "OAB" (não colocar matéria ou legislação)
- tags            : lista de strings com palavras-chave relevantes
- difficulty      : "easy" | "medium" | "hard" | null
- confidence      : float 0–1 representando confiança na extração
- status          : "ok" se confidence >= 0.7, caso contrário "review"
- notes           : observações sobre a extração (string, pode ser vazia)
- justification   : justificativa interna para a resposta escolhida

REGRAS:
• Se gabarito fornecido → use-o para is_correct e correct_answer.
• Se sem gabarito → responda você mesmo com base no seu conhecimento.
• Exatamente UMA opção is_correct: true por questão.
• Questões V/F → options: [{{"text":"Certo","is_correct":X}},{{"text":"Errado","is_correct":Y}}]
• Extraia TODAS as questões, mesmo parcialmente legíveis.
• Retorne SOMENTE JSON válido, sem texto antes ou depois.

Estrutura de resposta:
{{
  "exam_info": {{"banca":null,"year":null,"cargo":null,"orgao":null}},
  "questions": [ /* array de questões */ ]
}}

DOCUMENTO:
{exam_text}
"""

_GABARITO_BLOCK = """\
GABARITO FORNECIDO (use para definir as respostas corretas):
{gabarito_text}

"""


# ─── Divisão em chunks ───────────────────────────────────────────────────────────

_QUESTIONS_PER_CHUNK = 25   # questões por chamada DeepSeek (menor = mais preciso)
_CHUNK_CHARS         = 25_000  # limite de chars por chunk (fallback — 200q / 25 = 8 chunks)


def _split_exam_chunks(text: str) -> list[str]:
    """Divide o texto da prova em chunks respeitando fronteiras de questões.

    Suporta múltiplos formatos de numeração:
      - "1. " / "1) "  (concursos, vestibulares genéricos)
      - "QUESTÃO 01"   (ENEM, FUVEST, vestibulares federais)
      - "Questão 01"
    """
    # Tenta padrões do mais específico ao mais genérico e usa o que encontrar mais posições
    candidate_patterns = [
        r'(?m)^[ \t]*QUESTÃO\s+\d{1,3}',   # ENEM / vestibulares federais
        r'(?m)^[ \t]*Questão\s+\d{1,3}',   # variante com capitalização mista
        r'(?m)^[ \t]*\d{1,3}[.)]\s+',      # "1. " / "1) " - concursos tradicionais
    ]
    positions = []
    for pat in candidate_patterns:
        pos = [m.start() for m in re.finditer(pat, text)]
        if len(pos) > len(positions):
            positions = pos

    # Poucas questões detectadas → não precisa chunkar
    if len(positions) <= _QUESTIONS_PER_CHUNK:
        return [text]

    header = text[: positions[0]] if positions else ''
    chunks: list[str] = []

    for i in range(0, len(positions), _QUESTIONS_PER_CHUNK):
        start = positions[i]
        end   = positions[i + _QUESTIONS_PER_CHUNK] if (i + _QUESTIONS_PER_CHUNK) < len(positions) else len(text)
        prefix = header if i == 0 else ''
        chunks.append(prefix + text[start:end])

    return [c for c in chunks if c.strip()]


# ─── Recuperação de JSON truncado ───────────────────────────────────────────────

def _salvage_partial_json(raw: str) -> dict:
    """Extrai questões completas de um JSON possivelmente truncado."""
    exam_info: dict = {}
    ei_match = re.search(r'"exam_info"\s*:\s*(\{[^}]*\})', raw)
    if ei_match:
        try:
            exam_info = json.loads(ei_match.group(1))
        except Exception:
            pass

    questions: list = []
    q_start = raw.find('"questions"')
    search_from = raw.find('[', q_start) if q_start != -1 else 0

    depth, obj_start = 0, None
    for i in range(search_from, len(raw)):
        c = raw[i]
        if c == '{':
            if depth == 0:
                obj_start = i
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0 and obj_start is not None:
                try:
                    q = json.loads(raw[obj_start : i + 1])
                    if 'text' in q or 'number' in q:
                        questions.append(q)
                except Exception:
                    pass
                obj_start = None

    if not questions:
        raise ValueError(
            f'Não foi possível parsear nenhuma questão da resposta do agente. '
            f'Trecho recebido: {raw[:300]!r}'
        )
    return {'exam_info': exam_info, 'questions': questions}


# ─── Normalização de questões ────────────────────────────────────────────────

def _ano_valido(valor) -> 'int | None':
    """Ano da prova como inteiro (1950 até o ano que vem); senão None."""
    m = re.search(r'\b(19[5-9]\d|20\d\d)\b', str(valor or ''))
    if not m:
        return None
    ano = int(m.group(1))
    return ano if ano <= timezone.now().year + 1 else None


def _normalize_questions(
    questions: list[dict],
    exam_info: dict,
    images: 'dict[str, bytes] | None' = None,
) -> list[dict]:
    """
    Normaliza questões vindas tanto do tool calling quanto do JSON fallback.
    Se images é fornecido, detecta referências [IMAGEM_N] no texto e inclui
    image_ref e image_data (base64 data-URL) em cada questão que tiver imagem.

    Imagens compartilhadas: múltiplas questões podem referenciar a mesma
    IMAGEM_N. Cada uma receberá seu próprio image_ref/image_data correto.
    """
    import base64

    images = images or {}
    normalized = []
    seen_texts: set[str] = set()

    for i, q in enumerate(questions):
        confidence = float(q.get('confidence') or 0.85)
        # Enunciado nunca leva as alternativas (elas já vêm em options).
        text = remover_alternativas_do_enunciado((q.get('text') or '').strip(), q.get('options') or [])

        # Detecta TODAS as imagens referenciadas nesta questão
        # e usa a primeira com bytes disponíveis como preview.
        image_ref  = None
        image_data = None
        all_refs = [m[1:-1] for m in re.findall(r'\[IMAGEM_\d+\]', text)]
        for ref_key in all_refs:
            if ref_key in images:
                image_ref = ref_key
                img_bytes = images[ref_key]
                # Detecta extensão real a partir do cabeçalho dos bytes
                if img_bytes[:8] == b'\x89PNG\r\n\x1a\n':
                    ext = 'png'
                elif img_bytes[:2] in (b'\xff\xd8', b'\xff\xe0', b'\xff\xe1'):
                    ext = 'jpeg'
                else:
                    ext = 'png'
                b64 = base64.b64encode(img_bytes).decode()
                image_data = f'data:image/{ext};base64,{b64}'
                break  # usa a primeira imagem válida como preview

        # Questão só de texto não leva imagem: sem menção a figura no enunciado
        # e com todas as alternativas escritas, a imagem é print da própria
        # questão (enunciado/alternativas) e é descartada.
        if all_refs and not _menciona_figura(text, q.get('options') or []):
            logger.info('[AI Import] Imagem descartada (questão só de texto): número=%s', q.get('number'))
            image_ref = None
            image_data = None
            text = re.sub(r'\s*\[IMAGEM_\d+\]\s*', '\n', text).strip()

        # Deduplicação: inclui número da questão na chave para evitar falso-positivo
        # quando múltiplas questões compartilham um longo texto-base (ex: ENEM Q6-Q10).
        # Questões com textos-base compartilhados têm os mesmos primeiros N chars — sem o
        # número no prefixo, Q7-Q10 seriam removidas como duplicatas de Q6.
        clean_text = re.sub(r'\s+', ' ', re.sub(r'\[IMAGEM_\d+\]', '', text).lower().strip())
        q_number   = q.get('number') or (i + 1)
        dedup_key  = f'{q_number}|{clean_text[:250]}'
        if dedup_key and dedup_key in seen_texts:
            logger.info('[AI Import] Questão duplicada ignorada: número=%s', q.get('number'))
            continue
        if dedup_key:
            seen_texts.add(dedup_key)

        normalized.append({
            'id':             str(uuid.uuid4()),
            'number':         int(q.get('number') or i + 1),
            'text':           text,
            'type':           q.get('type') or 'multiple_choice',
            'options':        q.get('options') or [],
            'correct_answer': q.get('correct_answer') or '',
            'discipline':     q.get('discipline') or 'Não identificado',
            'banca':          q.get('banca') or (exam_info or {}).get('banca') or 'Não identificado',
            'concurso':       q.get('concurso') or (exam_info or {}).get('orgao') or '',
            'ano':            _ano_valido(q.get('ano') or (exam_info or {}).get('year')),
            'nature':         q.get('nature') or 'Não identificado',
            'format':         q.get('type') or 'multiple_choice',
            'tags':           q.get('tags') or [],
            'difficulty':     q.get('difficulty') or None,
            'confidence':     confidence,
            'status':         'review' if confidence < 0.7 else 'ok',
            'notes':          q.get('notes') or '',
            'justification':  q.get('justification') or '',
            'image_ref':      image_ref,
            'image_data':     image_data,
        })
    return normalized


# ─── Job processor ────────────────────────────────────────────────────────────

def _set_progress(job_id: str, progress: int, message: str):
    _job_update(job_id, progress=progress, message=message)


def _process_job(job_id: str):
    """
    Entry point chamado pela Celery task.
    Carrega bytes do Redis, executa extração e processamento.
    """
    try:
        exam_bytes        = _file_load(job_id)
        gabarito_bytes    = _gab_load(job_id)
        job               = _job_get(job_id) or {}
        exam_filename     = job.get('exam_filename', 'prova.pdf')
        gabarito_filename = job.get('gabarito_filename')

        if not exam_bytes:
            raise ValueError(
                'Arquivo da prova expirou no servidor. '
                'Reenvie o arquivo e tente novamente.'
            )

        _set_progress(job_id, 5, 'Nexus AI está analisando a estrutura da prova...')

        exam_text, exam_images = _extract_file(exam_bytes, exam_filename)
        exam_text = exam_text[:600_000]  # suporte a provas de até ~200 questões densas

        logger.info(
            '[AI Import] job=%s arquivo=%s chars=%d imagens=%d primeiros500=%r',
            job_id, exam_filename, len(exam_text), len(exam_images), exam_text[:500],
        )

        # Armazena imagens extraídas no job para uso posterior (confirmar)
        _job_update(job_id, images=exam_images)

        # ── Valida extração ──────────────────────────────────────────────────
        stripped = exam_text.strip()
        # Texto real = remove marcadores de imagem e espaços
        real_text = re.sub(r'\[IMAGEM_\d+\]', '', stripped).strip()
        if not stripped or len(stripped) < 60:
            raise ValueError(
                'Não foi possível extrair texto do arquivo. '
                'Verifique se o PDF contém texto selecionável (não é imagem/scaneado). '
                'Para PDFs escaneados converta com OCR antes de enviar.'
            )
        if len(real_text) < 60 and not exam_images:
            raise ValueError(
                'O arquivo parece não conter texto extraível. '
                'Verifique se o PDF não está corrompido ou protegido.'
            )

        _set_progress(job_id, 20, f'Texto extraído ({len(exam_images)} imagem(ns) encontrada(s))...')

        gabarito_section = ''
        if gabarito_bytes and gabarito_filename:
            gabarito_text, _ = _extract_file(gabarito_bytes, gabarito_filename)
            if gabarito_text.strip() and not gabarito_text.strip().startswith('['):
                gabarito_section = _GABARITO_BLOCK.format(gabarito_text=gabarito_text)

        _set_progress(job_id, 35, 'Mapeando campos do formulário...')

        all_questions: list = []
        exam_info:     dict = {}
        shared_texts:  dict = {}

        # ── Tenta abordagem agêntica (tool calling) ───────────────────────────
        existing_natures = list(
            QuizNature.objects.filter(is_active=True).values_list('name', flat=True)
        )

        try:
            _set_progress(job_id, 40, 'Nexus AI iniciando extração completa...')

            raw_questions: list[dict] = []

            def _on_question(q: dict):
                raw_questions.append(q)
                n = len(raw_questions)
                pct = min(40 + n, 78)
                _set_progress(job_id, pct,
                               f'Nexus AI extraindo questões... ({n} encontrada(s))')

            def _on_progress(msg: str):
                pass

            exam_info, shared_texts, total_declared = _run_nexus_agent(
                exam_text        = exam_text,
                gabarito_section = gabarito_section,
                on_question      = _on_question,
                on_progress      = _on_progress,
                existing_natures = existing_natures,
            )
            all_questions = raw_questions

            # Se o agente rodou sem erro mas não encontrou questões, força o fallback
            if not all_questions:
                raise ValueError('Agente tool-calling retornou 0 questões — acionando fallback JSON')

            # ── Passo de preenchimento de lacunas ─────────────────────────────
            _set_progress(job_id, 80, 'Verificando lacunas na extração...')

            extra_qs, updated_shared = _run_gap_fill_passes(
                exam_text        = exam_text,
                gabarito_section = gabarito_section,
                found_questions  = all_questions,
                total_declared   = total_declared,
                shared_texts     = shared_texts,
                existing_natures = existing_natures,
                on_progress      = lambda msg: _set_progress(job_id, 82, msg),
            )
            shared_texts = updated_shared

            if extra_qs:
                logger.info('[AI Import] Gap-fill recuperou %d questão(ões) adicionais', len(extra_qs))
                all_questions.extend(extra_qs)

        except Exception:
            logger.warning("Abordagem agêntica falhou, usando fallback JSON", exc_info=True)
            total_declared = 0
            # ── Fallback: abordagem JSON com chunking ─────────────────────────
            chunks = _split_exam_chunks(exam_text)
            total  = len(chunks)

            _set_progress(job_id, 40, f'Usando extração JSON ({total} parte(s))...')

            for idx, chunk in enumerate(chunks):
                pct = 42 + int((idx / total) * 40)
                _set_progress(job_id, pct, f'Extraindo questões... (parte {idx + 1}/{total})')
                prompt = _PROMPT.format(gabarito_section=gabarito_section, exam_text=chunk)
                raw    = _call_deepseek(prompt)
                result = _parse_response(raw)
                if not exam_info and result.get('exam_info'):
                    exam_info = result['exam_info']
                all_questions.extend(result.get('questions', []))

        # ── Merge por número: mantém a versão mais completa de cada questão ──
        # Resolve duplicatas de múltiplos passes ou do mesmo agente repetindo questões.
        by_number: dict[int, dict] = {}
        unnumbered: list[dict] = []
        for q in all_questions:
            num = int(q.get('number') or 0)
            if num == 0:
                unnumbered.append(q)
                continue
            existing_q = by_number.get(num)
            if existing_q is None:
                by_number[num] = q
            else:
                # Prefere a versão com mais texto (mais completa)
                if len(q.get('text', '')) > len(existing_q.get('text', '')):
                    by_number[num] = q
        all_questions = list(by_number.values()) + unnumbered

        if not all_questions:
            raise ValueError(
                'O agente não encontrou nenhuma questão no documento. '
                'Verifique se o arquivo enviado contém questões numeradas.'
            )

        _set_progress(job_id, 85, 'Validando informações extraídas...')

        all_questions = _normalize_questions(all_questions, exam_info, exam_images)

        _set_progress(job_id, 90, 'Verificando duplicatas no banco de questões...')

        # Marca questões que já existem no banco para aviso ao usuário.
        # Usa chave dupla (início + fim) para resistir a variações de texto compartilhado.
        existing_keys = _build_dedup_set(
            Question.all_objects.values_list('text', flat=True).iterator()
        )
        for q in all_questions:
            q['is_duplicate'] = _is_dup(q['text'], existing_keys)

        _set_progress(job_id, 95, 'Organizando questões para revisão...')

        final_result = {'exam_info': exam_info, 'questions': all_questions, 'shared_texts': shared_texts}

        _job_update(
            job_id,
            status   = 'done',
            progress = 100,
            message  = f'{len(all_questions)} pergunta(s) extraída(s) com sucesso.',
            result   = final_result,
        )

    except Exception as exc:
        _job_update(
            job_id,
            status  = 'error',
            message = f'Erro no processamento: {exc}',
            error   = str(exc),
        )


def _parse_response(raw: str) -> dict:
    """Fallback JSON parser - usado apenas se o tool calling falhar."""
    raw = raw.strip()
    raw = re.sub(r'^```(?:json)?\s*', '', raw)
    raw = re.sub(r'\s*```$',          '', raw)
    raw = raw.strip()

    start = raw.find('{')
    if start == -1:
        raise ValueError(f'Resposta do agente não contém JSON. Recebido: {raw[:200]!r}')

    end      = raw.rfind('}') + 1
    json_str = raw[start:end] if end > start else raw[start:]

    try:
        data = json.loads(json_str)
    except json.JSONDecodeError:
        data = _salvage_partial_json(json_str)

    exam_info = data.get('exam_info', {})
    questions = data.get('questions', [])

    normalized = _normalize_questions(questions, exam_info)
    return {'exam_info': exam_info, 'questions': normalized}


# ─── Views ────────────────────────────────────────────────────────────────────

_MAX_UPLOAD_BYTES = 20 * 1024 * 1024   # 20 MB
_ALLOWED_EXTENSIONS = {'.pdf', '.docx', '.xlsx', '.xls', '.csv',
                        '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}


class AiQuestionImportView(APIView):
    """POST /api/simulados/questions/ai/import/"""
    permission_classes = [perm_required('use_ai_questions')]

    def post(self, request):
        exam_file     = request.FILES.get('exam')
        gabarito_file = request.FILES.get('gabarito')

        if not exam_file:
            return Response(
                {'detail': 'Arquivo da prova é obrigatório.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        import os as _os
        ext = _os.path.splitext(exam_file.name.lower())[1]
        if ext not in _ALLOWED_EXTENSIONS:
            return Response(
                {'detail': f'Tipo de arquivo não suportado: {ext}. Use PDF, DOCX, XLSX ou imagem.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if exam_file.size and exam_file.size > _MAX_UPLOAD_BYTES:
            return Response(
                {'detail': 'O arquivo não pode ultrapassar 20 MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if gabarito_file:
            gab_ext = _os.path.splitext(gabarito_file.name.lower())[1]
            if gab_ext not in _ALLOWED_EXTENSIONS:
                return Response(
                    {'detail': f'Tipo de arquivo do gabarito não suportado: {gab_ext}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if gabarito_file.size and gabarito_file.size > _MAX_UPLOAD_BYTES:
                return Response(
                    {'detail': 'O arquivo do gabarito não pode ultrapassar 20 MB.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        job_id         = str(uuid.uuid4())
        exam_bytes     = exam_file.read()
        gabarito_bytes = gabarito_file.read() if gabarito_file else None
        gabarito_name  = gabarito_file.name   if gabarito_file else None

        # Persiste job state + bytes no Redis antes de despachar para a fila
        _job_set(job_id, {
            'status':            'pending',
            'progress':          0,
            'message':           'Aguardando processamento...',
            'result':            None,
            'error':             None,
            'images':            {},
            'created_at':        timezone.now().isoformat(),
            'user_id':           str(request.user.pk),
            'exam_filename':     exam_file.name,
            'gabarito_filename': gabarito_name,
        })
        _file_save(job_id, exam_bytes)
        if gabarito_bytes:
            _gab_save(job_id, gabarito_bytes)

        # Despacha task para o worker Celery via RabbitMQ
        from quizzes.tasks import run_ai_import_job
        run_ai_import_job.delay(job_id)

        return Response({'job_id': job_id}, status=status.HTTP_202_ACCEPTED)


class AiQuestionImportStatusView(APIView):
    """GET /api/simulados/questions/ai/import/{job_id}/status/"""
    permission_classes = [perm_required('use_ai_questions')]

    def get(self, request, job_id):
        job = _job_get(str(job_id))
        if not job:
            return Response({'detail': 'Job não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        # Verifica ownership - somente o criador pode consultar seu job
        if job.get('user_id') and str(job['user_id']) != str(request.user.pk):
            return Response({'detail': 'Não autorizado.'}, status=status.HTTP_403_FORBIDDEN)
        # Exclui campos internos da resposta
        serializable = {k: v for k, v in job.items() if k not in ('images', 'user_id', 'exam_filename', 'gabarito_filename')}
        serializable['images'] = {key: len(val) for key, val in job.get('images', {}).items()}
        return Response(serializable)


_QUESTAO_DUPLICADA = 'Questão duplicada: já existe no banco uma questão com texto idêntico.'


class AiQuestionConfirmView(APIView):
    """POST /api/simulados/questions/ai/confirm/"""
    permission_classes = [perm_required('use_ai_questions')]

    def post(self, request):
        questions_data = request.data.get('questions', [])
        job_id         = request.data.get('job_id')
        if not questions_data:
            return Response({'detail': 'Nenhuma pergunta enviada.'}, status=status.HTTP_400_BAD_REQUEST)

        # Recupera imagens do job no Redis - verifica ownership
        job_images: dict[str, bytes] = {}
        if job_id:
            job = _job_get(str(job_id)) or {}
            if job.get('user_id') and str(job['user_id']) == str(request.user.pk):
                job_images = job.get('images', {})

        saved, errors = [], []
        for q in questions_data:
            if q.get('userStatus') == 'removed' or q.get('status') == 'removed':
                continue
            try:
                with transaction.atomic():
                    qid = self._save_question(q, request.user, job_images)
                saved.append(qid)
            except IntegrityError as exc:
                logger.warning('ai_confirm_integridade: %s', exc)
                errors.append({
                    'number': q.get('number'),
                    'error': _QUESTAO_DUPLICADA if CONSTRAINT_ENUNCIADO in str(exc) else 'Não foi possível salvar a questão.',
                })
            except Exception as exc:
                errors.append({'number': q.get('number'), 'error': str(exc)})

        return Response({'saved_count': len(saved), 'error_count': len(errors), 'errors': errors})

    # ── helpers ──────────────────────────────────────────────────────────────

    @staticmethod
    def _get_or_create_discipline(name: str) -> Discipline | None:
        name = name.strip()
        if not name or name.lower() == 'não identificado':
            return None
        obj = Discipline.all_objects.filter(name__iexact=name).first()
        if obj:
            return obj
        return Discipline.objects.create(name=name, slug=slugify(name))

    @staticmethod
    def _get_or_create_nature(name: str) -> QuizNature:
        name = (name or '').strip()
        if not name or name.lower() == 'não identificado':
            name = 'Geral'
        obj = QuizNature.all_objects.filter(name__iexact=name).first()
        if obj:
            return obj
        return QuizNature.objects.create(name=name)

    @staticmethod
    def _get_default_scoring_rule() -> ScoringRule:
        """Retorna (ou cria) a regra de pontuação padrão do sistema."""
        rule = ScoringRule.objects.filter(is_system=True).first()
        if rule:
            return rule
        rule = ScoringRule.objects.filter(name='Padrão').first()
        if rule:
            return rule
        return ScoringRule.objects.create(
            name='Padrão',
            correct_points=1.0,
            wrong_points=0.0,
            blank_points=0.0,
            is_system=True,
        )

    @staticmethod
    def _get_or_create_banca(name: str) -> Banca | None:
        name = (name or '').strip()
        if not name or name.lower() == 'não identificado':
            return None
        name = ' '.join(name.split())
        obj = achar_banca(name)
        if obj:
            if obj.is_deleted:
                obj.restore()
            return obj
        # Sigla escrita no nome ou a primeira parte dele (antes de / ou espaço, max 20 chars)
        sigla = sigla_livre(sigla_no_nome(name) or name.split('/')[0].split(' ')[0])
        scoring_rule = AiQuestionConfirmView._get_default_scoring_rule()
        return Banca.objects.create(name=name, sigla=sigla, scoring_rule=scoring_rule)

    @staticmethod
    def _get_or_create_tag(name: str) -> Tag | None:
        name = name.strip()
        if not name:
            return None
        obj = Tag.all_objects.filter(name__iexact=name).first()
        if obj:
            return obj
        return Tag.objects.create(name=name, slug=slugify(name))

    _VALID_TYPES = {'multiple_choice', 'true_false'}

    def _save_question(self, q: dict, user, job_images: 'dict[str, bytes]' = None) -> str:
        text = re.sub(r'\[IMAGEM_\d+\]', '', (q.get('text') or '')).strip()
        text = remover_alternativas_do_enunciado(text, q.get('options') or [])
        if not text:
            raise ValueError('Enunciado vazio.')

        if questoes_com_enunciado(text, Question.all_objects.all()).exists():
            raise ValueError(_QUESTAO_DUPLICADA)

        q_type = q.get('type', 'multiple_choice')
        if q_type not in self._VALID_TYPES:
            q_type = 'multiple_choice'

        nome_disc = (q.get('discipline') or '').strip()
        if nome_generico(nome_disc):
            raise ValueError(MENSAGEM_DISCIPLINA_GENERICA.format(nome=nome_disc))
        discipline = self._get_or_create_discipline(nome_disc)
        nature     = self._get_or_create_nature(q.get('nature', ''))
        banca      = self._get_or_create_banca(q.get('banca', '')) or banca_nexus()

        tag_objs = [
            t for name in (q.get('tags') or [])
            if (t := self._get_or_create_tag(name))
        ]

        question = Question.objects.create(
            text=text,
            type=q_type,
            is_active=True,
            nature=nature,
            discipline=discipline,
            banca=banca,
            concurso=(q.get('concurso') or '').strip()[:200],
            ano=_ano_valido(q.get('ano')),
            created_by=user,
            updated_by=user,
        )

        # Salva imagem se a questão referencia uma
        image_ref = q.get('image_ref')
        if image_ref and job_images and image_ref in job_images:
            img_bytes = job_images[image_ref]
            filename = f'question_{question.id}_{image_ref.lower()}.png'
            question.image.save(filename, ContentFile(img_bytes), save=True)

        if tag_objs:
            question.tags.set(tag_objs)

        for i, opt in enumerate(q.get('options') or []):
            Option.objects.create(
                question=question,
                text=opt.get('text', '').strip(),
                is_correct=bool(opt.get('is_correct', False)),
                order_index=i,
            )

        return str(question.id)


# ═══════════════════════════════════════════════════════════════════════════════
# POST /questions/ai/explain/   - explicação de alternativa errada
# ═══════════════════════════════════════════════════════════════════════════════

class ExplainAnswerView(APIView):
    """
    Gera uma explicação curta sobre por que a alternativa escolhida está errada
    e por que a alternativa correta é a resposta certa.

    Body JSON:
        question_text:   str
        options:         [{ letter: str, text: str, is_correct: bool }]
        selected_letter: str   (ex: "A")
        correct_letter:  str   (ex: "D")
        discipline:      str | null
    Resposta:
        { explanation: str }
    """
    permission_classes = [perm_required('view_gabarito')]

    def post(self, request):
        question_text   = (request.data.get('question_text') or '').strip()
        options         = request.data.get('options') or []
        selected_letter = (request.data.get('selected_letter') or '').strip().upper()
        correct_letter  = (request.data.get('correct_letter') or '').strip().upper()
        discipline      = (request.data.get('discipline') or 'o conteúdo cobrado').strip()

        if not question_text or not options or not selected_letter or not correct_letter:
            return Response({'detail': 'question_text, options, selected_letter e correct_letter são obrigatórios.'}, status=400)

        # Monta lista de alternativas para o prompt
        opts_text = '\n'.join(
            f"  {o.get('letter', '?')}) {o.get('text', '').strip()}"
            for o in options
        )

        prompt = (
            f"Você é um professor especialista em concursos públicos brasileiros.\n\n"
            f"Questão:\n{question_text}\n\n"
            f"Alternativas:\n{opts_text}\n\n"
            f"O candidato marcou a alternativa {selected_letter}, mas a resposta correta é a alternativa {correct_letter}.\n\n"
            f"Explique em no máximo 3 frases curtas:\n"
            f"1. Por que a alternativa {selected_letter} está incorreta.\n"
            f"2. Por que a alternativa {correct_letter} é a resposta certa.\n\n"
            f"Responda em português, de forma direta e didática, sem repetir o enunciado. "
            f"Não use marcadores ou listas - escreva em texto corrido."
        )

        try:
            data = _deepseek_post({
                'model':       'deepseek-chat',
                'max_tokens':  300,
                'temperature': 0.3,
                'messages': [
                    {
                        'role':    'system',
                        'content': (
                            'Você é um professor especialista em concursos públicos brasileiros. '
                            'Responda apenas com o texto explicativo, sem prefixos como "Explicação:" ou similares.'
                        ),
                    },
                    {'role': 'user', 'content': prompt},
                ],
            }, timeout=30)
            explanation = data['choices'][0]['message']['content'].strip()
        except Exception as exc:
            logger.warning('explain_answer_failed: %s', exc)
            explanation = (
                f'A alternativa {selected_letter} não é a resposta correta para esta questão. '
                f'A alternativa {correct_letter} é a correta. '
                f'Revise os conceitos de {discipline} para melhorar seu desempenho.'
            )

        return Response({'explanation': explanation})
