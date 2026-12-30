"""
Leitura e geração dos arquivos da importação de questões em lote.

Aqui o arquivo só vira linhas de texto: nenhuma regra de questão fica neste
módulo (ver importacao_questoes.py). Nada do arquivo é executado: fórmula vira
erro na linha, e planilha com macro é recusada.
"""
import csv
import io
import json
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime, time

from django.conf import settings

LETRAS = 'ABCDE'
COLUNAS_ALTERNATIVAS = [f'alternativa_{letra.lower()}' for letra in LETRAS]
COLUNAS = [
    'enunciado', 'formato', 'tipo', 'disciplina', 'banca', 'concurso', 'ano', 'tags',
    *COLUNAS_ALTERNATIVAS, 'correta', 'ativo',
]
COLUNAS_OPCIONAIS = {'alternativa_e', 'ativo'}   # questão de 4 alternativas não tem a E
EXTENSOES = ('.xlsx', '.csv', '.json')

# Um .xlsx é um zip: limite do conteúdo aberto, contra "zip bomb".
_MAX_DESCOMPACTADO = 100 * 1024 * 1024
# Planilha formatada até o fim da folha: para de procurar depois de tantas linhas vazias.
_MAX_LINHAS_VAZIAS = 1000


class ArquivoInvalido(Exception):
    """O arquivo inteiro não pode ser lido. A mensagem vai para a tela."""


@dataclass
class LinhaArquivo:
    numero: int
    valores: dict
    # Erros da leitura: lista de (campo, mensagem).
    erros: list = field(default_factory=list)


def max_questoes() -> int:
    return settings.IMPORTACAO_QUESTOES_MAX_QUESTOES


def ler_arquivo(arquivo) -> list[LinhaArquivo]:
    """Valida tamanho e conteúdo do upload e devolve as linhas."""
    nome = (arquivo.name or '').lower()
    extensao = next((e for e in EXTENSOES if nome.endswith(e)), None)
    if extensao is None:
        raise ArquivoInvalido('Formato não aceito. Envie um arquivo .xlsx, .csv ou .json.')
    limite_mb = settings.IMPORTACAO_QUESTOES_MAX_MB
    if arquivo.size > limite_mb * 1024 * 1024:
        raise ArquivoInvalido(f'O arquivo passa do limite de {limite_mb} MB.')
    arquivo.seek(0)
    dados = arquivo.read()
    if not dados.strip():
        raise ArquivoInvalido('O arquivo está vazio.')

    leitor = {'.xlsx': _ler_xlsx, '.csv': _ler_csv, '.json': _ler_json}[extensao]
    linhas = leitor(dados)
    if not linhas:
        raise ArquivoInvalido('O arquivo não tem nenhuma questão.')
    return linhas


def _conferir_limite(linhas):
    if len(linhas) > max_questoes():
        raise ArquivoInvalido(
            f'O arquivo passa do limite de {max_questoes()} questões. Divida em arquivos menores.'
        )


def _mapear_cabecalho(celulas) -> dict:
    """{coluna: posição}, conferindo se não falta nem repete coluna."""
    nomes = [str(c or '').strip().lower() for c in celulas]
    faltando = [c for c in COLUNAS if c not in nomes and c not in COLUNAS_OPCIONAIS]
    if faltando:
        raise ArquivoInvalido(
            'A primeira linha precisa ter o nome das colunas do modelo. Faltando: ' + ', '.join(faltando) + '.'
        )
    repetidas = sorted({n for n in nomes if n in COLUNAS and nomes.count(n) > 1})
    if repetidas:
        raise ArquivoInvalido('Coluna repetida no cabeçalho: ' + ', '.join(repetidas) + '.')
    return {c: nomes.index(c) for c in COLUNAS if c in nomes}


# ─── XLSX ─────────────────────────────────────────────────────────────────────

def _conferir_xlsx(dados: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(dados)) as pacote:
            itens = pacote.infolist()
            nomes = {i.filename.lower() for i in itens}
            if '[content_types].xml' not in nomes or 'xl/workbook.xml' not in nomes:
                raise ArquivoInvalido('O conteúdo do arquivo não é uma planilha .xlsx.')
            if sum(i.file_size for i in itens) > _MAX_DESCOMPACTADO:
                raise ArquivoInvalido('A planilha é grande demais depois de aberta.')
            if any('vbaproject' in n for n in nomes):
                raise ArquivoInvalido('Planilhas com macros não são aceitas. Salve como .xlsx sem macros.')
            for item in itens:
                if item.filename.lower().endswith(('.xml', '.rels')):
                    with pacote.open(item) as parte:
                        if b'<!DOCTYPE' in parte.read(4096).upper():
                            raise ArquivoInvalido('A planilha tem conteúdo não permitido.')
    except ArquivoInvalido:
        raise
    except Exception as exc:  # zip corrompido, cifrado ou truncado
        raise ArquivoInvalido('O conteúdo do arquivo não é uma planilha .xlsx.') from exc


def _celula_xlsx(celula):
    """(texto, erro) de uma célula, sem calcular nada."""
    valor = celula.value
    if valor is None:
        return '', None
    if celula.data_type == 'f':
        return '', 'a célula tem uma fórmula; formate como texto'
    if celula.data_type == 'e':
        return '', 'a célula tem um erro do Excel'
    if isinstance(valor, (datetime, date, time)):
        return '', 'o Excel transformou o valor em data; formate a célula como texto'
    if isinstance(valor, bool):
        return ('SIM' if valor else 'NÃO'), None
    if isinstance(valor, float):
        return (str(int(valor)) if valor.is_integer() else repr(valor)), None
    return str(valor), None


def _ler_xlsx(dados: bytes) -> list[LinhaArquivo]:
    _conferir_xlsx(dados)
    from openpyxl import load_workbook
    try:
        pasta = load_workbook(io.BytesIO(dados), read_only=True, data_only=False, keep_links=False)
        try:
            return _linhas_xlsx(pasta.worksheets[0])
        finally:
            pasta.close()
    except ArquivoInvalido:
        raise
    except Exception as exc:
        raise ArquivoInvalido('Não foi possível ler a planilha. Baixe o modelo e tente de novo.') from exc


def _linhas_xlsx(folha) -> list[LinhaArquivo]:
    # O tamanho declarado no arquivo pode estar errado: lê até onde houver linha.
    folha.reset_dimensions()
    posicoes, linhas, vazias = None, [], 0
    for numero, celulas in enumerate(folha.iter_rows(max_col=60), start=1):
        if posicoes is None:
            posicoes = _mapear_cabecalho([c.value for c in celulas])
            continue
        valores, erros = {}, []
        for coluna, posicao in posicoes.items():
            texto, erro = _celula_xlsx(celulas[posicao]) if posicao < len(celulas) else ('', None)
            valores[coluna] = texto
            if erro:
                erros.append((coluna, erro))
        if not erros and not any(v.strip() for v in valores.values()):
            vazias += 1
            if vazias > _MAX_LINHAS_VAZIAS:
                break
            continue
        vazias = 0
        linhas.append(LinhaArquivo(numero, valores, erros))
        _conferir_limite(linhas)
    if posicoes is None:
        raise ArquivoInvalido('A planilha está vazia.')
    return linhas


# ─── CSV ──────────────────────────────────────────────────────────────────────

def _decodificar(dados: bytes) -> str:
    if dados.startswith((b'\xff\xfe', b'\xfe\xff')):
        codificacoes = ('utf-16',)
    else:
        # cp1252 é o que o Excel em português grava em "CSV (separado por vírgulas)".
        codificacoes = ('utf-8-sig', 'cp1252')
    for codificacao in codificacoes:
        try:
            texto = dados.decode(codificacao)
        except UnicodeDecodeError:
            continue
        if '\x00' not in texto:
            return texto
    raise ArquivoInvalido('O conteúdo do arquivo não é texto.')


def _ler_csv(dados: bytes) -> list[LinhaArquivo]:
    texto = _decodificar(dados)
    primeira = texto.lstrip().split('\n', 1)[0]
    separador = max(';,\t', key=primeira.count)
    posicoes, linhas = None, []
    try:
        for numero, celulas in enumerate(csv.reader(io.StringIO(texto, newline=''), delimiter=separador, strict=True), start=1):
            if posicoes is None:
                posicoes = _mapear_cabecalho(celulas)
                total_colunas = len(celulas)
                continue
            if not any(c.strip() for c in celulas):
                continue
            valores = {c: celulas[p] if p < len(celulas) else '' for c, p in posicoes.items()}
            erros = []
            if len(celulas) > total_colunas and any(c.strip() for c in celulas[total_colunas:]):
                erros.append(('linha', f'há colunas a mais; coloque entre aspas o texto que tem "{separador}"'))
            linhas.append(LinhaArquivo(numero, valores, erros))
            _conferir_limite(linhas)
    except csv.Error as exc:
        raise ArquivoInvalido(
            'O .csv está com aspas ou separadores fora do lugar. '
            'Confira as aspas ou use a planilha .xlsx.'
        ) from exc
    return linhas


# ─── JSON ─────────────────────────────────────────────────────────────────────

_TEXTOS_JSON = ('enunciado', 'formato', 'tipo', 'disciplina', 'banca', 'concurso', 'correta')


def _ler_json(dados: bytes) -> list[LinhaArquivo]:
    try:
        conteudo = json.loads(dados.decode('utf-8-sig'))
    except UnicodeDecodeError as exc:
        raise ArquivoInvalido('O .json precisa estar em UTF-8.') from exc
    except json.JSONDecodeError as exc:
        raise ArquivoInvalido(f'O .json tem um erro de escrita na linha {exc.lineno}, coluna {exc.colno}.') from exc
    except (ValueError, RecursionError) as exc:
        raise ArquivoInvalido('Não foi possível ler o .json.') from exc
    questoes = conteudo.get('questoes') if isinstance(conteudo, dict) else None
    if not isinstance(questoes, list):
        raise ArquivoInvalido('O .json precisa ter a lista "questoes", como no modelo.')
    _conferir_limite(questoes)
    return [_linha_json(numero, q) for numero, q in enumerate(questoes, start=1)]


def _linha_json(numero: int, questao) -> LinhaArquivo:
    if not isinstance(questao, dict):
        return LinhaArquivo(numero, {}, [('linha', 'a questão precisa ser um objeto, como no modelo')])
    valores, erros = {}, []

    def ler(campo, valor):
        if valor is None:
            return ''
        if isinstance(valor, str):
            return valor
        if isinstance(valor, (int, float)) and not isinstance(valor, bool):
            return str(valor)
        erros.append((campo, 'use um texto'))
        return ''

    for campo in _TEXTOS_JSON:
        valores[campo] = ler(campo, questao.get(campo))
    valores['ano'] = ler('ano', questao.get('ano'))

    ativo = questao.get('ativo')
    valores['ativo'] = ('SIM' if ativo else 'NÃO') if isinstance(ativo, bool) else ler('ativo', ativo)

    for campo in ('tags', 'alternativas'):
        lista = questao.get(campo)
        if lista is None:
            lista = []
        if not isinstance(lista, list):
            erros.append((campo, 'use uma lista de textos'))
            lista = []
        valores[campo] = [ler(campo, item) for item in lista]
    return LinhaArquivo(numero, valores, erros)


# ─── Modelos para baixar ──────────────────────────────────────────────────────

EXEMPLOS = [
    {
        'enunciado': 'Qual protocolo converte nomes em endereços IP?',
        'formato': 'Múltipla Escolha', 'tipo': 'CERTIFICAÇÃO', 'disciplina': 'CCNA (200-301)',
        'banca': 'NEXUSAI', 'concurso': 'CCNA', 'ano': 2026, 'tags': ['PROTOCOLOS DE REDE'],
        'alternativas': ['DHCP', 'DNS', 'ARP', 'NTP', 'SNMP'], 'correta': 'B', 'ativo': True,
    },
    {
        'enunciado': 'Observe o comando abaixo:\n\nshow ip route\n\nO que ele mostra em um roteador?',
        'formato': 'Múltipla Escolha', 'tipo': 'CERTIFICAÇÃO', 'disciplina': 'CCNA (200-301)',
        'banca': 'NEXUSAI', 'concurso': 'CCNA', 'ano': 2026, 'tags': ['ROTEAMENTO', 'COMANDOS IOS'],
        'alternativas': [
            'A tabela de roteamento', 'A tabela ARP', 'A configuração salva', 'Os vizinhos CDP',
        ],
        'correta': 'A', 'ativo': True,
    },
]


def modelo_json() -> bytes:
    return json.dumps({'questoes': EXEMPLOS}, ensure_ascii=False, indent=2).encode('utf-8')


def modelo_xlsx() -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation

    pasta = Workbook()
    folha = pasta.active
    folha.title = 'Questões'
    folha.append(COLUNAS)
    for q in EXEMPLOS:
        alternativas = q['alternativas'] + [''] * (len(LETRAS) - len(q['alternativas']))
        folha.append([
            q['enunciado'], q['formato'], q['tipo'], q['disciplina'], q['banca'], q['concurso'], q['ano'],
            '; '.join(q['tags']), *alternativas, q['correta'], 'SIM' if q['ativo'] else 'NÃO',
        ])
    larguras = {'enunciado': 60, 'formato': 20, 'disciplina': 26, 'tags': 30}
    for indice, coluna in enumerate(COLUNAS, start=1):
        dimensao = folha.column_dimensions[get_column_letter(indice)]
        dimensao.width = larguras.get(coluna, 24 if coluna in COLUNAS_ALTERNATIVAS else 16)
        # Texto: evita que o Excel troque "1/2" por data ou "=x" por fórmula.
        dimensao.number_format = '@'
        cabecalho = folha.cell(row=1, column=indice)
        cabecalho.font = Font(bold=True, color='FFFFFF')
        cabecalho.fill = PatternFill('solid', fgColor='4F46E5')
        for linha in range(2, len(EXEMPLOS) + 2):
            celula = folha.cell(row=linha, column=indice)
            celula.number_format = '@'
            celula.alignment = Alignment(wrap_text=True, vertical='top')
    folha.freeze_panes = 'A2'
    ultima = max_questoes() + 1
    for coluna, opcoes in (
        ('formato', 'Múltipla Escolha,Verdadeiro / Falso'), ('correta', 'A,B,C,D,E'), ('ativo', 'SIM,NÃO'),
    ):
        letra = get_column_letter(COLUNAS.index(coluna) + 1)
        lista = DataValidation(type='list', formula1=f'"{opcoes}"', allow_blank=True)
        folha.add_data_validation(lista)
        lista.add(f'{letra}2:{letra}{ultima}')

    ajuda = pasta.create_sheet('Instruções')
    for texto in (
        'Apague as questões de exemplo antes de enviar.',
        'Não mude o nome das colunas. Só "ativo" (vazio = SIM) e "alternativa_e" podem ficar vazias.',
        'Múltipla Escolha: preencha 4 ou 5 alternativas, todas diferentes entre si. Com 4, deixe a alternativa_e vazia.',
        'Verdadeiro / Falso: deixe as alternativas vazias; correta A = Verdadeiro, B = Falso.',
        'correta: a letra da alternativa certa, de A a E (de A a D se a questão tiver 4).',
        'tags: separe por ponto e vírgula. Informe ao menos uma.',
        'tipo, disciplina, banca e tags são buscados pelo nome, sem diferenciar maiúsculas nem acentos.',
        'A banca também pode vir pela sigla já cadastrada (ex.: FGV).',
        'Enunciado que já existe no banco é ignorado.',
        f'Limites: {settings.IMPORTACAO_QUESTOES_MAX_MB} MB e {max_questoes()} questões por arquivo.',
    ):
        ajuda.append([texto])
    ajuda.column_dimensions['A'].width = 100

    saida = io.BytesIO()
    pasta.save(saida)
    return saida.getvalue()


# ─── Relatório ────────────────────────────────────────────────────────────────

def _sem_formula(valor) -> str:
    """Texto que o Excel leria como fórmula ganha um apóstrofo na frente."""
    texto = str(valor if valor is not None else '')
    if texto.lstrip().startswith(('=', '+', '-', '@')) or texto.startswith(('\t', '\r', '\n')):
        return "'" + texto
    return texto


SITUACOES = {'inserida': 'Inserida', 'repetida': 'Ignorada (repetida)', 'erro': 'Erro'}


def relatorio_csv(itens) -> bytes:
    saida = io.StringIO(newline='')
    escritor = csv.writer(saida, delimiter=';', quoting=csv.QUOTE_ALL)
    escritor.writerow(['linha', 'situacao', 'enunciado', 'motivo'])
    for item in itens:
        escritor.writerow([_sem_formula(v) for v in (
            item.get('linha'), SITUACOES.get(item.get('situacao'), item.get('situacao')),
            item.get('enunciado'), item.get('motivo'),
        )])
    return saida.getvalue().encode('utf-8-sig')
