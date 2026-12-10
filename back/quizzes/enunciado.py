"""Enunciado nunca leva as alternativas (pedido do Danilo, 09/12/2026).

Questões vindas da importação por IA (PDF de prova) e do gerador de
simulados às vezes chegam com "(A) ... (B) ... (C) ..." colado no fim do
enunciado, e a tela mostrava as alternativas duas vezes.

`remover_alternativas_do_enunciado` corta o enunciado no marcador da
alternativa A só quando TODAS as alternativas da questão aparecem ali, em
ordem e com o mesmo texto. Na dúvida, devolve o texto como veio.
"""
import re
import unicodedata

_LETRAS = 'ABCDEFGHIJ'
_PREFIXO_COMPARADO = 40


def _marcador(letra: str) -> re.Pattern:
    # "(A)", "[A]", "A)", "a)", "A.", "A -", "A:" no início, após espaço ou pontuação.
    return re.compile(
        r'(?:(?<=^)|(?<=[\s:;,.?!\"“”]))'
        r'(?:[\(\[]\s*' + letra + r'\s*[\)\]]|' + letra + r'\s*[\)\.\-–—:](?=\s))',
        re.IGNORECASE,
    )


def _norm(texto: str) -> str:
    t = unicodedata.normalize('NFKC', texto or '').lower()
    t = re.sub(r'\s+', ' ', t)
    return t.strip(' \t\n.;,:')


_LETRA_NA_FRENTE = re.compile(r'^\s*(?:[\(\[]\s*[A-Ja-j]\s*[\)\]]|[A-Ja-j]\s*[\)\.\-–—:](?=\s))\s*')


def _texto_da_alternativa(opcao) -> str:
    if isinstance(opcao, dict):
        t = opcao.get('text') or ''
    elif hasattr(opcao, 'text'):
        t = opcao.text or ''
    else:
        t = opcao or ''
    # Alternativa cadastrada como "(A) texto": compara sem a letra.
    return _LETRA_NA_FRENTE.sub('', t, count=1)


def _confere(trecho: str, alternativa: str) -> bool:
    a, b = _norm(trecho), _norm(alternativa)
    if not a or not b:
        return False
    n = min(len(b), _PREFIXO_COMPARADO)
    return a[:n] == b[:n]


def remover_alternativas_do_enunciado(texto: str, alternativas) -> str:
    """Tira do fim do enunciado as alternativas que já estão nas opções."""
    if not texto:
        return texto
    opcoes = [_texto_da_alternativa(o).strip() for o in (alternativas or [])]
    if len(opcoes) < 2 or len(opcoes) > len(_LETRAS) or not all(opcoes):
        return texto

    marcadores = [_marcador(_LETRAS[i]) for i in range(len(opcoes))]
    for inicio in marcadores[0].finditer(texto):
        if inicio.start() == 0:
            continue  # o enunciado inteiro não pode ser só alternativas
        pos = inicio.end()
        ok = True
        for k in range(len(opcoes)):
            if k + 1 < len(opcoes):
                prox = None
                for m in marcadores[k + 1].finditer(texto, pos):
                    if _confere(texto[pos:m.start()], opcoes[k]):
                        prox = m
                        break
                if prox is None:
                    ok = False
                    break
                pos = prox.end()
            else:
                resto = texto[pos:]
                # A última alternativa tem que fechar o enunciado.
                if not _confere(resto, opcoes[k]) or len(_norm(resto)) > len(_norm(opcoes[k])) + 15:
                    ok = False
        if ok:
            cortado = texto[:inicio.start()].rstrip()
            if _norm(cortado):
                return cortado
    return texto
