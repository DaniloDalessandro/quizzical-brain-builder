r"""Bancas e perguntas únicas (pedido do Danilo, 29/12/2026).

Uma só regra de comparação para tela, API, importações, IA e banco de dados
(as constraints de Question e Banca usam estas mesmas expressões SQL):

- pergunta: enunciado igual, sem diferenciar maiúsculas nem espaços extras
  (acento conta);
- banca: nome igual, sem diferenciar maiúsculas, acentos nem espaços extras.
  A sigla também não se repete, conferida no cadastro e nas criações automáticas.

Registros excluídos (deleted_at preenchido) não contam.
"""
import re

from django.db.models import F, Func, TextField, Value
from django.db.models.functions import MD5, Lower, Trim

COM_ACENTO = 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ'
SEM_ACENTO = 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'

CONSTRAINT_ENUNCIADO = 'question_enunciado_unico'
CONSTRAINT_BANCA = 'banca_nome_unico'

ENUNCIADO_REPETIDO = 'Já existe uma questão com este enunciado no banco.'
BANCA_REPETIDA = 'Já existe uma banca com este nome.'


def _sem_espacos_extras(expressao):
    return Trim(Func(
        expressao, Value(r'[\s\u00a0]+'), Value(' '), Value('g'),
        function='REGEXP_REPLACE', output_field=TextField(),
    ))


def chave_enunciado(expressao='text'):
    """Resumo (md5) do enunciado normalizado: o texto inteiro não cabe num índice."""
    return MD5(Lower(_sem_espacos_extras(F(expressao) if isinstance(expressao, str) else expressao)))


def chave_nome(expressao='name'):
    return Lower(Func(
        _sem_espacos_extras(F(expressao) if isinstance(expressao, str) else expressao),
        Value(COM_ACENTO), Value(SEM_ACENTO),
        function='TRANSLATE', output_field=TextField(),
    ))


def _valor(texto):
    return Value(texto or '', output_field=TextField())


# ─── Perguntas ────────────────────────────────────────────────────────────────

def questoes_com_enunciado(texto, qs=None):
    """Questões (não excluídas, salvo se `qs` disser outra coisa) com este enunciado."""
    from .models import Question
    qs = Question.objects.all() if qs is None else qs
    return qs.annotate(_chave=chave_enunciado()).filter(_chave=chave_enunciado(_valor(texto)))


# ─── Bancas ───────────────────────────────────────────────────────────────────

_SIGLA_NO_NOME = re.compile(r'(?:\(\s*([^\s()]{2,20})\s*\)|\s[-–—]\s*([^\s()]{2,20}))\s*$')


def sigla_no_nome(nome) -> str:
    """Sigla escrita no fim do nome: "Fundação X (FX)" ou "Fundação X - FX"."""
    achado = _SIGLA_NO_NOME.search(nome or '')
    return (achado.group(1) or achado.group(2)) if achado else ''


def bancas_com_nome(nome, qs=None):
    from .models import Banca
    qs = Banca.objects.all() if qs is None else qs
    return qs.annotate(_chave=chave_nome()).filter(_chave=chave_nome(_valor(nome)))


def bancas_com_sigla(sigla, qs=None):
    from .models import Banca
    qs = Banca.objects.all() if qs is None else qs
    if not (sigla or '').strip():
        return qs.none()
    return qs.annotate(_chave_sigla=chave_nome('sigla')).filter(_chave_sigla=chave_nome(_valor(sigla)))


def achar_banca(nome, sigla=''):
    """
    Banca já cadastrada para este nome: pelo nome, pela sigla informada, pela
    sigla escrita no nome ou quando o "nome" é só a sigla ("FGV"). As ativas têm
    preferência sobre as excluídas; quem chama decide se recupera uma excluída.
    """
    from .models import Banca
    ordem = (F('deleted_at').desc(nulls_first=True), 'created_at')
    todas = Banca.all_objects.order_by(*ordem)
    obj = bancas_com_nome(nome, todas).first()
    for candidata in (sigla, sigla_no_nome(nome), nome):
        if obj is not None:
            break
        obj = bancas_com_sigla(candidata, todas).first()
    return obj


def sigla_livre(sigla: str) -> str:
    """A própria sigla ou, se outra banca já a usa, com sufixo -2, -3..."""
    base = (sigla or '').strip()[:20]
    livre, n = base, 2
    while livre and bancas_com_sigla(livre).exists():
        livre = f'{base[:16]}-{n}'
        n += 1
    return livre
