"""
Management command: importar_cursos
Importa cursos a partir de um arquivo CSV ou JSON para o catálogo.

Uso:
    python manage.py importar_cursos --arquivo cursos.csv
    python manage.py importar_cursos --arquivo cursos.json

Formato CSV (com cabeçalho):
    nome,nivel_formacao,grau_academico
    Engenharia Civil,SUPERIOR,BACHARELADO
    Pedagogia,SUPERIOR,LICENCIATURA
    Gestão de Projetos,MBA,

Formato JSON:
    [{"nome": "Engenharia Civil", "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"}, ...]

O processo é idempotente: executar novamente não cria duplicatas.
Niveis válidos: TECNICO, SUPERIOR, ESPECIALIZACAO, MBA, MESTRADO, DOUTORADO, POS_DOUTORADO
Graus válidos (apenas SUPERIOR): BACHARELADO, LICENCIATURA, TECNOLOGO
"""
import csv
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from accounts.models import Curso, NivelFormacao, GrauAcademico, _normalize_nome

NIVEIS_VALIDOS = {c.value for c in NivelFormacao}
GRAUS_VALIDOS  = {c.value for c in GrauAcademico}


class Command(BaseCommand):
    help = 'Importa cursos para o catálogo de forma idempotente'

    def add_arguments(self, parser):
        parser.add_argument(
            '--arquivo', '-f',
            type=str,
            default=None,
            help='Caminho para o arquivo CSV ou JSON de cursos',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Simula a importação sem gravar no banco',
        )

    def handle(self, *args, **options):
        arquivo = options['arquivo']
        dry_run = options['dry_run']

        if arquivo:
            path = Path(arquivo)
            if not path.exists():
                raise CommandError(f'Arquivo não encontrado: {arquivo}')
            if path.suffix.lower() == '.json':
                cursos_raw = self._ler_json(path)
            elif path.suffix.lower() == '.csv':
                cursos_raw = self._ler_csv(path)
            else:
                raise CommandError('Formato não suportado. Use .csv ou .json')
        else:
            # Sem arquivo → importa lista de exemplo embutida
            cursos_raw = CURSOS_EXEMPLO

        criados = 0
        ignorados = 0
        erros = 0

        for item in cursos_raw:
            nome  = str(item.get('nome', '')).strip()
            nivel = str(item.get('nivel_formacao', '')).strip().upper()
            grau  = str(item.get('grau_academico', '') or '').strip().upper()

            if not nome or not nivel:
                self.stderr.write(f'  IGNORADO (dados incompletos): {item}')
                erros += 1
                continue

            if nivel not in NIVEIS_VALIDOS:
                self.stderr.write(f'  IGNORADO (nível inválido "{nivel}"): {nome}')
                erros += 1
                continue

            # Grau só é válido para SUPERIOR; ignora para outros níveis
            if nivel != 'SUPERIOR':
                grau = ''
            elif grau and grau not in GRAUS_VALIDOS:
                self.stderr.write(f'  IGNORADO (grau inválido "{grau}"): {nome}')
                erros += 1
                continue

            nome_norm = _normalize_nome(nome)
            if not nome_norm:
                erros += 1
                continue

            if dry_run:
                existe = Curso.objects.filter(
                    nome_normalizado=nome_norm, nivel_formacao=nivel, grau_academico=grau,
                ).exists()
                status = 'JÁ EXISTE' if existe else 'SERIA CRIADO'
                self.stdout.write(f'  [{status}] {nome} ({nivel}{f"/{grau}" if grau else ""})')
                if not existe:
                    criados += 1
                else:
                    ignorados += 1
                continue

            _, created = Curso.objects.get_or_create(
                nome_normalizado=nome_norm,
                nivel_formacao=nivel,
                grau_academico=grau,
                defaults={'nome': nome, 'ativo': True},
            )
            if created:
                criados += 1
                self.stdout.write(f'  CRIADO: {nome} ({nivel}{f"/{grau}" if grau else ""})')
            else:
                ignorados += 1

        prefixo = '[DRY-RUN] ' if dry_run else ''
        self.stdout.write(self.style.SUCCESS(
            f'\n{prefixo}Resultado: {criados} criados, {ignorados} já existentes, {erros} erros.'
        ))


    def _ler_csv(self, path: Path):
        rows = []
        with open(path, encoding='utf-8-sig') as f:
            reader = csv.DictReader(f)
            for row in reader:
                rows.append(row)
        return rows

    def _ler_json(self, path: Path):
        with open(path, encoding='utf-8') as f:
            return json.load(f)


# Lista embutida para popular rapidamente sem arquivo externo
CURSOS_EXEMPLO = [
    # TECNICO
    {"nome": "Administração",             "nivel_formacao": "TECNICO"},
    {"nome": "Agropecuária",              "nivel_formacao": "TECNICO"},
    {"nome": "Enfermagem",                "nivel_formacao": "TECNICO"},
    {"nome": "Informática",               "nivel_formacao": "TECNICO"},
    {"nome": "Logística",                 "nivel_formacao": "TECNICO"},
    {"nome": "Mecânica",                  "nivel_formacao": "TECNICO"},
    {"nome": "Segurança do Trabalho",     "nivel_formacao": "TECNICO"},

    # SUPERIOR — Bacharelado
    {"nome": "Administração",             "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Arquitetura e Urbanismo",   "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Ciência da Computação",     "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Ciências Contábeis",        "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Ciências Econômicas",       "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Direito",                   "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Educação Física",           "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Enfermagem",                "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia Ambiental",      "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia Civil",          "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia de Computação",  "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia de Produção",    "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia Elétrica",       "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Engenharia Mecânica",       "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Farmácia",                  "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Fisioterapia",              "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Medicina",                  "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Medicina Veterinária",      "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Nutrição",                  "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Odontologia",               "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Psicologia",                "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Serviço Social",            "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},
    {"nome": "Sistemas de Informação",    "nivel_formacao": "SUPERIOR", "grau_academico": "BACHARELADO"},

    # SUPERIOR — Licenciatura
    {"nome": "Ciências Biológicas",       "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Educação Física",           "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Filosofia",                 "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Física",                    "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Geografia",                 "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "História",                  "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Letras",                    "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Matemática",                "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Pedagogia",                 "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},
    {"nome": "Química",                   "nivel_formacao": "SUPERIOR", "grau_academico": "LICENCIATURA"},

    # SUPERIOR — Tecnólogo
    {"nome": "Análise e Desenvolvimento de Sistemas", "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},
    {"nome": "Gestão de Recursos Humanos",            "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},
    {"nome": "Gestão Financeira",                     "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},
    {"nome": "Logística",                             "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},
    {"nome": "Marketing",                             "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},
    {"nome": "Redes de Computadores",                 "nivel_formacao": "SUPERIOR", "grau_academico": "TECNOLOGO"},

    # ESPECIALIZACAO
    {"nome": "Docência para Educação Básica",         "nivel_formacao": "ESPECIALIZACAO"},
    {"nome": "Direito Público",                       "nivel_formacao": "ESPECIALIZACAO"},
    {"nome": "Engenharia de Segurança do Trabalho",   "nivel_formacao": "ESPECIALIZACAO"},
    {"nome": "Gestão Pública",                        "nivel_formacao": "ESPECIALIZACAO"},
    {"nome": "Saúde Pública",                         "nivel_formacao": "ESPECIALIZACAO"},

    # MBA
    {"nome": "Gestão de Pessoas",     "nivel_formacao": "MBA"},
    {"nome": "Gestão de Projetos",    "nivel_formacao": "MBA"},
    {"nome": "Gestão Empresarial",    "nivel_formacao": "MBA"},
    {"nome": "Gestão Financeira",     "nivel_formacao": "MBA"},
    {"nome": "Marketing Digital",     "nivel_formacao": "MBA"},

    # MESTRADO
    {"nome": "Administração",         "nivel_formacao": "MESTRADO"},
    {"nome": "Ciência da Computação", "nivel_formacao": "MESTRADO"},
    {"nome": "Direito",               "nivel_formacao": "MESTRADO"},
    {"nome": "Educação",              "nivel_formacao": "MESTRADO"},
    {"nome": "Engenharia de Produção","nivel_formacao": "MESTRADO"},

    # DOUTORADO
    {"nome": "Administração",         "nivel_formacao": "DOUTORADO"},
    {"nome": "Ciência da Computação", "nivel_formacao": "DOUTORADO"},
    {"nome": "Direito",               "nivel_formacao": "DOUTORADO"},
    {"nome": "Educação",              "nivel_formacao": "DOUTORADO"},
    {"nome": "Engenharia de Produção","nivel_formacao": "DOUTORADO"},

    # POS_DOUTORADO
    {"nome": "Administração",         "nivel_formacao": "POS_DOUTORADO"},
    {"nome": "Ciência da Computação", "nivel_formacao": "POS_DOUTORADO"},
]
