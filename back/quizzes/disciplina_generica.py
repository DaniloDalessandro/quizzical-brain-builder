"""
Disciplina genérica: nome de bloco do edital, não de matéria.

"Conhecimentos Específicos" muda de conteúdo a cada cargo. No banco, a questão
fica na matéria dela (Contabilidade Pública, Clínica Médica...); o bloco existe
só dentro do simulado, montado pelo conteúdo programático do cargo.
"""

import re
import unicodedata

MENSAGEM_DISCIPLINA_GENERICA = (
    '"{nome}" é um bloco do edital e muda de conteúdo a cada cargo. '
    'Informe a matéria da questão (ex.: Contabilidade Pública, Clínica Médica).'
)

_LIGACOES = {'a', 'as', 'ao', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'na', 'no', 'o', 'os', 'para'}

_PALAVRAS_GENERICAS = {
    'conhecimento', 'conhecimentos', 'nocao', 'nocoes',
    'especifico', 'especificos', 'especifica', 'especificas',
    'geral', 'gerais', 'basico', 'basicos', 'basica', 'basicas',
    'comum', 'comuns', 'complementar', 'complementares',
    'profissional', 'profissionais', 'tecnico', 'tecnicos',
    'cargo', 'cargos', 'funcao', 'emprego', 'area',
    'parte', 'prova', 'bloco', 'grupo', 'modulo', 'i', 'ii', 'iii', 'iv',
}


def nome_generico(nome: str) -> bool:
    """'Conhecimentos Específicos do Cargo', 'Conhecimentos Gerais'... Só palavras que não dizem a matéria."""
    sem_acento = unicodedata.normalize('NFD', (nome or '').lower()).encode('ascii', 'ignore').decode()
    palavras = [p for p in re.split(r'[^a-z0-9]+', sem_acento) if p and p not in _LIGACOES and not p.isdigit()]
    return bool(palavras) and all(p in _PALAVRAS_GENERICAS for p in palavras)
