"""
Importação de questões em lote: validação, gravação e desfazer.

As regras de cada questão são as do cadastro manual (QuestionImportSerializer
herda de QuestionCreateSerializer). Aqui ficam só as partes que dependem do
arquivo inteiro: buscar o catálogo pelo nome, achar enunciados repetidos e
gravar tudo em lote. O número de consultas não cresce com o número de linhas.
"""
import logging
import re
import unicodedata
from dataclasses import dataclass, field

from django.db import connection, transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action_direct
from core.caixa_alta import caixa_alta
from live_quiz.models import LiveQuizQuestion

from .disciplina_generica import MENSAGEM_DISCIPLINA_GENERICA, nome_generico
from .importacao_arquivos import COLUNAS_ALTERNATIVAS, LETRAS, LinhaArquivo, ler_arquivo
from .models import (
    Banca, Discipline, ImportacaoQuestoes, Option, Question, QuizNature, QuizQuestion,
    ScoringRule, Tag, UserAnswer, unique_slug,
)
from .serializers import QuestionImportSerializer
from .unicidade import achar_banca, sigla_livre, sigla_no_nome

logger = logging.getLogger(__name__)

_LOTE = 500
# Trava do Postgres (número arbitrário, só desta rotina): uma importação grava por vez.
_TRAVA_IMPORTACAO = 7_402_026
_TAMANHO_ENUNCIADO_RELATORIO = 300


class ImportacaoRecusada(Exception):
    """Nada foi gravado: a pessoa precisa rever o arquivo ou a escolha feita."""
    def __init__(self, mensagem, analise=None):
        super().__init__(mensagem)
        self.analise = analise


class FalhaAoGravar(Exception):
    """Erro inesperado durante a gravação. A transação foi desfeita."""


# ─── Comparação de textos ─────────────────────────────────────────────────────

def _chave_nome(texto) -> str:
    """Nome de catálogo sem diferenciar maiúsculas, acentos e espaços extras."""
    sem_acento = ''.join(
        c for c in unicodedata.normalize('NFKD', str(texto or '')) if not unicodedata.combining(c)
    )
    return ' '.join(sem_acento.casefold().split())


def _chave_enunciado(texto) -> str:
    """Enunciado sem diferenciar maiúsculas e espaços extras (acento conta)."""
    return ' '.join((texto or '').casefold().split())


_FORMATOS = {
    'multipla escolha': 'multiple_choice',
    'verdadeiro/falso': 'true_false',
    'verdadeiro ou falso': 'true_false',
}
_ATIVO = {'': True, 'sim': True, 'nao': False}
_VERDADEIRO_FALSO = ('Verdadeiro', 'Falso')

# NUL e "meio caractere" vindos do JSON: o banco não aceita nenhum dos dois.
_CARACTERE_INVALIDO = re.compile('[\x00\ud800-\udfff]')


# ─── Catálogo ─────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class Faltante:
    """Item do catálogo citado no arquivo que não existe no banco."""
    tipo: str
    nome: str


class Catalogo:
    """Tipos, disciplinas, bancas e tags carregados de uma vez, buscados pelo nome."""
    MODELOS = {'tipo': QuizNature, 'disciplina': Discipline, 'banca': Banca, 'tags': Tag}
    CRIAVEIS = ('disciplina', 'banca', 'tags')

    def __init__(self):
        self._itens = {}
        for tipo, modelo in self.MODELOS.items():
            nomes = {}
            for obj in modelo.objects.order_by('-is_active', 'created_at'):
                nomes.setdefault(_chave_nome(obj.name), []).append(obj)
            self._itens[tipo] = nomes
        # "FGV" no arquivo é a banca de sigla FGV, não uma banca nova.
        self._siglas = {}
        for obj in Banca.objects.order_by('-is_active', 'created_at'):
            if obj.sigla:
                self._siglas.setdefault(_chave_nome(obj.sigla), []).append(obj)

    def buscar(self, tipo, nome):
        """Devolve (objeto ou Faltante, mensagem de erro)."""
        achados = self._itens[tipo].get(_chave_nome(nome), [])
        if not achados and tipo == 'banca':
            achados = next(
                (self._siglas[c] for c in map(_chave_nome, (sigla_no_nome(nome.strip()), nome)) if c in self._siglas), [],
            )
        if achados:
            # "Pais" e "País" podem existir juntos: a grafia igual tem prioridade.
            exato = next((o for o in achados if o.name.casefold() == nome.strip().casefold()), None)
            obj = exato or achados[0]
            if not obj.is_active:
                return None, f'"{obj.name}" está inativo no cadastro'
            return obj, None
        if tipo not in self.CRIAVEIS:
            return None, f'"{nome.strip()}" não existe no cadastro'
        nome_final = ' '.join(caixa_alta(nome).split())
        limite = self.MODELOS[tipo]._meta.get_field('name').max_length
        if len(nome_final) > limite:
            return None, f'o nome passa de {limite} caracteres'
        return Faltante(tipo, nome_final), None


def _criar_faltantes(faltantes, user) -> dict:
    """Cria (ou recupera da lixeira) os itens que faltam. {chave: objeto}."""
    regra_padrao = ScoringRule.objects.filter(name='Padrão', is_system=True).first()
    criados = {}
    for faltante in faltantes:
        modelo = Catalogo.MODELOS[faltante.tipo]
        # O nome é único até entre os excluídos: criar de novo quebraria.
        if faltante.tipo == 'banca':
            obj = achar_banca(faltante.nome)
        else:
            obj = modelo.all_objects.filter(name__iexact=faltante.nome).first()
        if obj is not None:
            obj.deleted_at = None
            obj.is_active = True
            obj.updated_by = user
            obj.save()
        else:
            campos = {'name': faltante.nome, 'created_by': user}
            if faltante.tipo == 'banca':
                campos['sigla'] = sigla_livre(
                    sigla_no_nome(faltante.nome) or re.split(r'[/\s]', faltante.nome)[0] or faltante.nome
                )
                campos['scoring_rule'] = regra_padrao
            campos['slug'] = unique_slug(
                modelo.all_objects, faltante.nome, max_length=modelo._meta.get_field('slug').max_length,
            )
            obj = modelo.objects.create(**campos)
        criados[_chave_faltante(faltante)] = obj
    return criados


def _chave_faltante(faltante) -> tuple:
    return faltante.tipo, _chave_nome(faltante.nome)


# ─── Análise (prévia e revalidação) ───────────────────────────────────────────

@dataclass
class ItemAnalisado:
    linha: int
    enunciado: str
    disciplina: str
    tags: list
    correta: str
    motivos: list = field(default_factory=list)
    situacao: str = 'valida'
    dados: dict | None = None

    def resumo(self) -> dict:
        return {
            'linha': self.linha,
            'enunciado': self.enunciado[:_TAMANHO_ENUNCIADO_RELATORIO],
            'disciplina': self.disciplina,
            'tags': self.tags,
            'correta': self.correta,
            'situacao': self.situacao,
            'motivos': self.motivos,
        }


@dataclass
class Analise:
    itens: list
    faltantes: list

    def _da_situacao(self, situacao):
        return [i for i in self.itens if i.situacao == situacao]

    @property
    def validas(self):
        return self._da_situacao('valida')

    @property
    def totais(self) -> dict:
        return {
            'total': len(self.itens),
            'validas': len(self.validas),
            'erros': len(self._da_situacao('erro')),
            'repetidas': len(self._da_situacao('repetida')),
        }

    @property
    def nomes_faltantes(self) -> dict:
        nomes = {'disciplinas': [], 'bancas': [], 'tags': []}
        plural = {'disciplina': 'disciplinas', 'banca': 'bancas', 'tags': 'tags'}
        for f in self.faltantes:
            nomes[plural[f.tipo]].append(f.nome)
        return {k: sorted(v) for k, v in nomes.items()}


_COLUNA_DO_CAMPO = {
    'text': 'enunciado', 'type': 'formato', 'nature': 'tipo', 'discipline': 'disciplina',
    'banca': 'banca', 'concurso': 'concurso', 'ano': 'ano', 'tags': 'tags',
    'options': 'alternativas', 'is_active': 'ativo',
}


def _primeira_mensagem(detalhe) -> str:
    while isinstance(detalhe, (dict, list)) and detalhe:
        detalhe = next(iter(detalhe.values())) if isinstance(detalhe, dict) else detalhe[0]
    return str(detalhe)


class _Erros:
    """Um motivo por campo: o primeiro erro encontrado é o que ajuda a corrigir."""
    def __init__(self):
        self.por_campo = {}

    def add(self, campo, mensagem):
        self.por_campo.setdefault(campo, str(mensagem).rstrip('.'))

    def add_do_serializer(self, detalhes):
        for campo, detalhe in detalhes.items():
            if campo == 'options' and any(isinstance(d, dict) for d in detalhe):
                for indice, erro in enumerate(detalhe):
                    if erro:
                        self.add(COLUNAS_ALTERNATIVAS[indice], _primeira_mensagem(erro))
                continue
            coluna = _COLUNA_DO_CAMPO.get(campo, 'linha')
            if coluna == 'alternativas' and any(c.startswith('alternativa') for c in self.por_campo):
                continue
            self.add(coluna, _primeira_mensagem(detalhe))

    def mensagens(self, linha):
        return [
            f'Linha {linha}: {m}' if campo == 'linha' else f'Linha {linha}, {campo}: {m}'
            for campo, m in self.por_campo.items()
        ]


def _limpar(valores: dict, erros: _Erros) -> dict:
    limpos = {}
    for campo, valor in valores.items():
        textos = valor if isinstance(valor, list) else [valor]
        if any(_CARACTERE_INVALIDO.search(t) for t in textos):
            erros.add(campo, 'tem um caractere inválido')
            textos = [_CARACTERE_INVALIDO.sub('', t) for t in textos]
        textos = [t.replace('\r\n', '\n') for t in textos]
        limpos[campo] = textos if isinstance(valor, list) else textos[0]
    return limpos


def _alternativas(valores: dict, formato, erros: _Erros) -> list:
    """Textos das alternativas, já conferindo as que faltam."""
    if 'alternativas' in valores:                       # JSON
        textos = [t.strip() for t in valores['alternativas']]
    else:                                               # planilha
        textos = [(valores.get(c) or '').strip() for c in COLUNAS_ALTERNATIVAS]

    if formato == 'true_false':
        informadas = [_chave_nome(t) for t in textos if t]
        if informadas and informadas != ['verdadeiro', 'falso']:
            erros.add('alternativas', 'em Verdadeiro / Falso, deixe vazias ou use A = Verdadeiro e B = Falso')
        return list(_VERDADEIRO_FALSO)

    # Sem a E, a questão tem 4 alternativas. Se a E veio com erro, ela conta.
    if len(textos) == len(LETRAS) and not textos[-1] and COLUNAS_ALTERNATIVAS[-1] not in erros.por_campo:
        textos = textos[:-1]
    if len(textos) not in QuestionImportSerializer.TOTAIS_ALTERNATIVAS:
        erros.add('alternativas', 'informe 4 ou 5 alternativas')
    else:
        for coluna, texto in zip(COLUNAS_ALTERNATIVAS, textos):
            if not texto:
                erros.add(coluna, 'preencha a alternativa')
    return textos


def _analisar_linha(linha: LinhaArquivo, catalogo: Catalogo, serializer):
    """Valida uma linha sozinha. Devolve (item, erros, faltantes da linha)."""
    erros, faltantes = _Erros(), []
    for campo, mensagem in linha.erros:
        erros.add(campo, mensagem)
    valores = _limpar(linha.valores, erros)

    def texto(campo):
        return (valores.get(campo) or '').strip()

    dados = {}
    if texto('formato'):
        chave = re.sub(r'\s*/\s*', '/', _chave_nome(texto('formato')))
        if chave in _FORMATOS:
            dados['type'] = _FORMATOS[chave]
        else:
            erros.add('formato', 'use Múltipla Escolha ou Verdadeiro / Falso')
    else:
        erros.add('formato', 'preencha o campo')

    def buscar(tipo, nome):
        obj, erro = catalogo.buscar(tipo, nome)
        if erro:
            erros.add(tipo, erro)
        elif isinstance(obj, Faltante):
            faltantes.append(obj)
        return obj

    for tipo, campo in (('tipo', 'nature'), ('disciplina', 'discipline'), ('banca', 'banca')):
        if not texto(tipo):
            erros.add(tipo, 'preencha o campo')
            continue
        if tipo == 'disciplina' and nome_generico(texto(tipo)):
            erros.add(tipo, MENSAGEM_DISCIPLINA_GENERICA.format(nome=texto(tipo)))
            continue
        obj = buscar(tipo, texto(tipo))
        if obj is not None:
            dados[campo] = obj

    tags = valores.get('tags') or []
    if isinstance(tags, str):
        tags = tags.split(';')
    unicas = {}
    for tag in tags:
        if tag.strip():
            unicas.setdefault(_chave_nome(tag), tag.strip())   # repetida na mesma questão conta uma vez
    tags = list(unicas.values())
    if tags:
        dados['tags'] = [o for o in (buscar('tags', t) for t in tags) if o is not None]
    else:
        erros.add('tags', 'informe ao menos uma tag')

    formato = dados.get('type')
    alternativas = _alternativas(valores, formato, erros)
    if formato == 'true_false' or len(alternativas) in QuestionImportSerializer.TOTAIS_ALTERNATIVAS:
        letras = LETRAS[:len(alternativas)]
    else:
        letras = LETRAS
    correta = texto('correta').upper()
    if len(correta) != 1 or correta not in letras:
        erros.add('correta', f'use A {"ou" if len(letras) == 2 else "a"} {letras[-1]}')
        indice_correta = 0
    else:
        indice_correta = LETRAS.index(correta)
    dados['options'] = [
        {'text': t, 'is_correct': i == indice_correta, 'order_index': i} for i, t in enumerate(alternativas)
    ]

    ativo = _ATIVO.get(_chave_nome(texto('ativo')))
    if ativo is None:
        erros.add('ativo', 'use SIM ou NÃO')
    dados['is_active'] = ativo is not False

    for campo, nome in (('enunciado', 'text'), ('concurso', 'concurso'), ('ano', 'ano')):
        if texto(campo):
            dados[nome] = texto(campo)
        else:
            erros.add(campo, 'preencha o campo')

    validado = None
    try:
        validado = serializer.run_validation(dados)
    except ValidationError as exc:
        erros.add_do_serializer(exc.detail)

    disciplina = dados.get('discipline')
    item = ItemAnalisado(
        linha=linha.numero,
        enunciado=validado['text'] if validado else texto('enunciado'),
        disciplina=getattr(disciplina, 'name', None) or texto('disciplina'),
        tags=[getattr(t, 'name', None) or t.nome for t in dados.get('tags', [])] or tags,
        correta=(f'{correta}) {alternativas[indice_correta]}'
                 if 'correta' not in erros.por_campo and indice_correta < len(alternativas) else correta),
        dados=validado,
    )
    return item, erros, faltantes


def _enunciados_no_banco(chaves: set) -> set:
    """Quais destes enunciados já existem, em uma única consulta."""
    if not chaves:
        return set()
    textos = Question.objects.order_by().values_list('text', flat=True).iterator(chunk_size=2000)
    return {chave for chave in map(_chave_enunciado, textos) if chave in chaves}


def analisar(linhas, criar_faltantes=False) -> Analise:
    catalogo = Catalogo()
    serializer = QuestionImportSerializer()
    analisadas = [_analisar_linha(linha, catalogo, serializer) for linha in linhas]
    no_banco = _enunciados_no_banco({_chave_enunciado(i.enunciado) for i, _, _ in analisadas if i.enunciado})

    vistos, faltantes = {}, {}
    for item, erros, da_linha in analisadas:
        chave = _chave_enunciado(item.enunciado)
        repetida = None
        if chave in no_banco:
            repetida = 'já existe uma questão com este enunciado no banco'
        elif chave and chave in vistos:
            repetida = f'mesmo enunciado da linha {vistos[chave]}'

        if not erros.por_campo and not repetida:
            # O que falta só interessa se a questão puder entrar.
            for f in da_linha:
                faltantes.setdefault(_chave_faltante(f), f)
        if not criar_faltantes:
            for f in da_linha:
                erros.add(f.tipo, f'"{f.nome}" não existe no cadastro')

        item.situacao = 'erro' if erros.por_campo else 'repetida' if repetida else 'valida'
        if repetida:
            erros.add('enunciado', repetida)
        item.motivos = erros.mensagens(item.linha)
        if item.situacao == 'valida':
            vistos[chave] = item.linha
        else:
            item.dados = None
    return Analise([i for i, _, _ in analisadas], list(faltantes.values()))


# ─── Gravação ─────────────────────────────────────────────────────────────────

def _travar_importacoes():
    """Segura outra importação até esta terminar (vale até o fim da transação)."""
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s)', [_TRAVA_IMPORTACAO])


def _relatorio(analise: Analise) -> list:
    return [
        {
            'linha': i.linha,
            'enunciado': i.enunciado[:_TAMANHO_ENUNCIADO_RELATORIO],
            'situacao': 'inserida' if i.situacao == 'valida' else i.situacao,
            'motivo': '; '.join(i.motivos),
        }
        for i in analise.itens
    ]


def _gravar_questoes(importacao, analise: Analise, criados: dict, user) -> None:
    def resolver(valor):
        return criados[_chave_faltante(valor)] if isinstance(valor, Faltante) else valor

    questoes, opcoes, vinculos = [], [], []
    TagDaQuestao = Question.tags.through
    for item in analise.validas:
        d = item.dados
        # bulk_create não dispara o pre_save: a CAIXA ALTA do concurso é aplicada aqui.
        questao = Question(
            text=d['text'], type=d['type'], is_active=d['is_active'], points=1,
            nature=d['nature'], discipline=resolver(d['discipline']), banca=resolver(d['banca']),
            concurso=caixa_alta(d['concurso']), ano=d['ano'],
            created_by=user, importacao=importacao,
        )
        questoes.append(questao)
        opcoes += [
            Option(question=questao, **QuestionImportSerializer._campos_opcao(o, i))
            for i, o in enumerate(d['options'])
        ]
        vinculos += [
            TagDaQuestao(question_id=questao.pk, tag_id=pk)
            for pk in {resolver(t).pk for t in d['tags']}
        ]
    Question.objects.bulk_create(questoes, batch_size=_LOTE)
    Option.objects.bulk_create(opcoes, batch_size=_LOTE)
    TagDaQuestao.objects.bulk_create(vinculos, batch_size=_LOTE)


def _nome_arquivo(arquivo) -> str:
    return _CARACTERE_INVALIDO.sub('', arquivo.name or 'arquivo')[:255]


def importar(arquivo, user, chave, criar_faltantes=False, somente_validas=False):
    """
    Lê, valida de novo e grava o arquivo. Devolve (importacao, criada_agora).

    Tudo ou nada: um erro no meio desfaz questões, alternativas, tags e o que
    tiver sido criado no catálogo.
    """
    linhas = ler_arquivo(arquivo)
    nome = _nome_arquivo(arquivo)
    try:
        with transaction.atomic():
            _travar_importacoes()
            anterior = ImportacaoQuestoes.objects.filter(chave=chave).first()
            if anterior is not None:
                if anterior.criado_por_id != user.pk:
                    raise ImportacaoRecusada('Esta importação já foi usada. Envie o arquivo de novo.')
                return anterior, False

            analise = analisar(linhas, criar_faltantes)
            totais = analise.totais
            if not totais['validas']:
                raise ImportacaoRecusada('Nenhuma questão válida para importar.', analise)
            if (totais['erros'] or totais['repetidas']) and not somente_validas:
                raise ImportacaoRecusada(
                    'O arquivo tem linhas com erro ou repetidas. Escolha importar só as válidas ou corrija o arquivo.',
                    analise,
                )
            importacao = ImportacaoQuestoes.objects.create(
                chave=chave, arquivo_nome=nome,
                total=totais['total'], total_inseridas=totais['validas'],
                total_ignoradas=totais['repetidas'], total_erros=totais['erros'],
                relatorio=_relatorio(analise),
                criados=analise.nomes_faltantes if criar_faltantes else {},
                criado_por=user, atualizado_por=user,
            )
            criados = _criar_faltantes(analise.faltantes, user) if criar_faltantes else {}
            _gravar_questoes(importacao, analise, criados, user)
    except ImportacaoRecusada:
        raise
    except Exception as exc:
        logger.exception('importacao_questoes_falhou')
        ImportacaoQuestoes.objects.create(
            arquivo_nome=nome, status=ImportacaoQuestoes.STATUS_FALHOU, total=len(linhas),
            criado_por=user, atualizado_por=user,
        )
        raise FalhaAoGravar('Não foi possível gravar. Nenhuma questão foi importada.') from exc

    log_action_direct(
        user=user, action='questions_imported', module='perguntas',
        details=f'"{nome}" - {importacao.total_inseridas} de {importacao.total} questões',
    )
    return importacao, True


# ─── Desfazer ─────────────────────────────────────────────────────────────────

def questoes_em_uso():
    """Questões já respondidas ou que entraram em algum simulado ou quiz ao vivo."""
    da_questao = {'question_id': OuterRef('pk')}
    return Question.all_objects.filter(
        Q(Exists(UserAnswer.objects.filter(**da_questao)))
        | Q(Exists(QuizQuestion.objects.filter(**da_questao)))
        | Q(Exists(LiveQuizQuestion.objects.filter(**da_questao)))
    )


def desfazer(importacao_id, user) -> ImportacaoQuestoes:
    """Exclui (soft delete, como na tela) as questões da importação."""
    with transaction.atomic():
        importacao = ImportacaoQuestoes.objects.select_for_update().get(pk=importacao_id)
        if importacao.status != ImportacaoQuestoes.STATUS_CONCLUIDA:
            raise ImportacaoRecusada('Só dá para desfazer uma importação concluída.')
        # Trava as questões: ninguém as coloca em simulado no meio da conferência.
        ids = list(
            Question.all_objects.select_for_update().filter(importacao=importacao)
            .order_by('pk').values_list('pk', flat=True)
        )
        em_uso = questoes_em_uso().filter(importacao=importacao).count()
        if em_uso:
            raise ImportacaoRecusada(
                f'Não dá para desfazer: {em_uso} questão(ões) desta importação já foram respondidas ou usadas em simulado.'
            )
        agora = timezone.now()
        Option.objects.filter(question_id__in=ids).update(deleted_at=agora, updated_at=agora)
        Question.objects.filter(pk__in=ids).update(deleted_at=agora, updated_at=agora, updated_by=user)
        importacao.status = ImportacaoQuestoes.STATUS_DESFEITA
        importacao.atualizado_por = user
        importacao.save(update_fields=['status', 'atualizado_por', 'atualizado_em'])
    log_action_direct(
        user=user, action='questions_import_undone', module='perguntas',
        details=f'"{importacao.arquivo_nome}" - {importacao.total_inseridas} questões',
    )
    return importacao
