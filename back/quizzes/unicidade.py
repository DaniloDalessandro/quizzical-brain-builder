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

from django.db.models import F, Func, Q, TextField, Value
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


# ─── Bancas de um simulado ────────────────────────────────────────────────────

# Mesma organizadora com dois nomes: o CESPE virou CEBRASPE.
_MESMA_BANCA = ({'cespe', 'cebraspe'},)


def _palavras_banca(*textos) -> set:
    return {p for t in textos for p in re.split(r'\W+', (t or '').lower()) if p}


def q_banca_nexus(prefixo='banca__'):
    """Filtro da banca Nexus, a do próprio sistema: NEXUS, NEXUSAI, NEXUS IA..."""
    return Q(**{f'{prefixo}name__istartswith': 'nexus'})


def banca_nexus():
    """
    Banca do próprio sistema, para a questão sem banca conhecida: nenhuma fica
    sem banca (pedido do Danilo, 29/12/2026). Recupera ou cria, se faltar.
    """
    from .models import Banca, ScoringRule
    todas = Banca.all_objects.filter(q_banca_nexus(''))
    obj = todas.filter(deleted_at__isnull=True).order_by('-is_active', 'created_at').first() or todas.first()
    if obj is None:
        return Banca.objects.create(
            name='NEXUSAI', sigla=sigla_livre('NEXUS'),
            scoring_rule=ScoringRule.objects.filter(name='Padrão').first(),
        )
    if obj.is_deleted:
        obj.restore()
    return obj


def bancas_do_simulado(nome, sigla='') -> tuple[set, set]:
    """
    (ids da banca do edital, ids da banca Nexus): só destas saem as questões do
    simulado (pedido do Danilo, 29/12/2026). Banca do edital desconhecida ou
    ainda não cadastrada = primeiro conjunto vazio.
    """
    from .models import Banca
    nexus = set(Banca.objects.filter(q_banca_nexus('')).values_list('id', flat=True))
    edital = set()
    if (nome or '').strip().lower() not in ('', 'não identificado', 'n/a'):
        achada = achar_banca(nome, sigla)
        if achada is not None:
            edital.add(achada.id)
        palavras = _palavras_banca(nome, sigla)
        for nomes in _MESMA_BANCA:
            if palavras & nomes:
                edital.update(b.id for b in Banca.objects.all()
                              if _palavras_banca(b.name, b.sigla) & nomes)
    return edital, nexus - edital
