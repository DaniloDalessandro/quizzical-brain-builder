"""
PDFTool - extração de texto de arquivos PDF.

Tenta pdfplumber primeiro (melhor para layouts complexos, multi-coluna, tabelas),
cai para pypdf se falhar.

Valida o resultado e lança ValueError descritivo se o PDF não for selecionável.
"""

from __future__ import annotations

import hashlib
import io

from agents.core.logging import get_logger

log = get_logger(__name__)

_MIN_CHARS = 100

# O mesmo edital passa por várias etapas (cargos, cotas, localidades, geração).
# O texto extraído fica em cache pelo hash do PDF para não reprocessar o arquivo.
_CACHE_PREFIX = 'pdf_text:'
_CACHE_TTL    = 60 * 60 * 2  # 2h


def _cache():
    try:
        from django.core.cache import cache
        return cache
    except Exception:
        return None


class PDFTool:
    """
    Ferramenta de extração de texto de PDFs.

    Uso:
        tool = PDFTool()
        text = tool.extract(file_bytes)
    """

    def extract(self, file_bytes: bytes) -> str:
        """
        Extrai texto do PDF.
        Lança ValueError se o texto extraído for insuficiente (PDF escaneado/imagem).
        """
        key   = _CACHE_PREFIX + hashlib.sha256(file_bytes).hexdigest()
        cache = _cache()
        if cache is not None:
            try:
                cached = cache.get(key)
            except Exception as exc:
                log.warning('pdf_cache_get_falhou', error=str(exc))
                cached = None
            if cached:
                log.info('pdf_extracted', chars=len(cached), cache=True)
                return cached

        text = self._try_pdfplumber(file_bytes) or self._try_pypdf(file_bytes)
        stripped = (text or '').strip()

        log.info('pdf_extracted', chars=len(stripped))

        if not stripped or len(stripped) < _MIN_CHARS:
            snippet = stripped[:120] if stripped else '(vazio)'
            raise ValueError(
                f'Não foi possível extrair texto do PDF ({len(stripped)} chars). '
                f'Verifique se o arquivo contém texto selecionável (não é imagem escaneada). '
                f'Trecho: {snippet!r}'
            )

        # Detecta extração quebrada (retorno de erro interno)
        if stripped.startswith('[Erro') or stripped.startswith('[Instale'):
            raise ValueError(f'Erro na extração do PDF: {stripped[:200]}')

        if cache is not None:
            try:
                cache.set(key, stripped, timeout=_CACHE_TTL)
            except Exception as exc:
                log.warning('pdf_cache_set_falhou', error=str(exc))
        return stripped

    # ── Backends ─────────────────────────────────────────────────────────────

    def _try_pdfplumber(self, file_bytes: bytes) -> str | None:
        try:
            import pdfplumber
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                pages = []
                for page in pdf.pages:
                    pages.append(page.extract_text() or '')
                    # Libera os objetos da página: sem isso o pdfplumber guarda todas
                    # na memória (edital de 143 páginas: pico de ~700 MB → ~30 MB).
                    page.close()
                text  = '\n'.join(p for p in pages if p.strip())
                if len(text.strip()) >= _MIN_CHARS:
                    log.debug('pdf_backend', backend='pdfplumber', chars=len(text))
                    return text
        except ImportError:
            log.debug('pdf_backend', backend='pdfplumber', status='not_installed')
        except Exception as exc:
            log.warning('pdf_backend_error', backend='pdfplumber', error=str(exc))
        return None

    def _try_pypdf(self, file_bytes: bytes) -> str:
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            pages  = [p.extract_text() for p in reader.pages if p.extract_text()]
            text   = '\n'.join(pages)
            log.debug('pdf_backend', backend='pypdf', chars=len(text))
            return text
        except ImportError:
            return '[Instale pdfplumber ou pypdf: pip install pdfplumber pypdf]'
        except Exception as exc:
            return f'[Erro ao extrair PDF: {exc}]'
