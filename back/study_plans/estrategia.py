"""Limpeza do texto de estratégia do plano de estudos.

A IA às vezes escreve totais e médias de horas na estratégia ("O plano
totaliza 300 horas ... 21 horas semanais"). Esses números são recalculados
por ajustar_horas e ficam diferentes do resumo e da tabela do plano (HML-03).
Aqui saem as frases com essas contas; o restante da estratégia fica igual.
As revisões de 24 horas continuam: elas não são carga horária.
"""
import re

_HORAS = r'\d+(?:[.,]\d+)?\s*(?:h|hs|horas?)\b'
_CARGA = re.compile(
    rf'{_HORAS}\s*(?:semanais|semanal|por semana|di[áa]rias|di[áa]ria|por dia|no total|totais|de estudo)'
    rf'|(?:totaliza\w*|total de|soma\w*|carga hor[áa]ria\w*(?:\s+total)?(?:\s+de)?|m[ée]dia de)\s*{_HORAS}',
    re.IGNORECASE,
)
_FIM_DE_FRASE = re.compile(r'(?<=[.!?])\s+')


def limpar_estrategia(texto: str | None) -> str:
    """Remove da estratégia as frases que citam total ou média de horas."""
    if not texto:
        return texto or ''
    paragrafos = []
    for paragrafo in str(texto).split('\n'):
        frases = [f for f in _FIM_DE_FRASE.split(paragrafo) if not _CARGA.search(f)]
        paragrafos.append(' '.join(frases).strip())
    return '\n'.join(paragrafos).strip()
