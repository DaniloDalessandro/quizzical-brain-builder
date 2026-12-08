"""Importação por IA: questão só de texto não leva imagem.

Um print/scan da questão (enunciado e alternativas) com a camada de texto por
cima não pode virar imagem da questão; uma figura de verdade continua entrando.
"""
import io

import fitz
from PIL import Image

from quizzes.ai_views import _extract_pdf


def _png(w=300, h=200, cor=(30, 120, 200)):
    buf = io.BytesIO()
    Image.new('RGB', (w, h), cor).save(buf, format='PNG')
    return buf.getvalue()


def _pdf(com_texto_sobre_imagem: bool, retangulo=(72, 150, 372, 350)) -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((72, 100), 'QUESTÃO 24 Observe a figura abaixo.', fontsize=11)
    rect = fitz.Rect(*retangulo)
    page.insert_image(rect, stream=_png(), keep_proportion=False)
    if com_texto_sobre_imagem:
        linhas = [
            'O mundo estava mudando e a artista sentia que também',
            'sua arte precisava de novos desafios para seguir adiante',
            'A) primeira alternativa da questão de exemplo aqui',
            'B) segunda alternativa da questão de exemplo aqui',
            'C) terceira alternativa da questão de exemplo aqui',
        ]
        for i, ln in enumerate(linhas):
            page.insert_text((rect.x0 + 5, rect.y0 + 20 + i * 30), ln, fontsize=9)
    page.insert_text((72, 400), 'A) opção um  B) opção dois', fontsize=11)
    out = doc.tobytes()
    doc.close()
    return out


def test_figura_de_verdade_continua_anexada():
    texto, imagens = _extract_pdf(_pdf(com_texto_sobre_imagem=False))
    assert list(imagens) == ['IMAGEM_1']
    assert '[IMAGEM_1]' in texto


def test_print_da_questao_com_texto_nao_vira_imagem():
    texto, imagens = _extract_pdf(_pdf(com_texto_sobre_imagem=True))
    assert imagens == {}
    assert '[IMAGEM_' not in texto
    assert 'primeira alternativa' in texto


def test_coluna_inteira_recortada_como_imagem_nao_entra():
    # Imagem alta e estreita ocupando mais da metade da página = print da questão
    _, imagens = _extract_pdf(
        _pdf(com_texto_sobre_imagem=False, retangulo=(72, 120, 272, 760)),
    )
    assert imagens == {}
