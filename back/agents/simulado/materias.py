"""
AGENTE 6b - MateriaAgent

O edital traz "Conhecimentos Específicos" com o conteúdo programático do cargo.
Este agente separa esse conteúdo nas matérias do catálogo, para o BankSearchAgent
buscar em cada matéria e o gerador gravar cada questão na matéria dela. O bloco
continua com o nome do edital no simulado.
"""

from agents.core.context import AgentContext
from agents.core.logging import get_logger
from agents.simulado import agents as A
from agents.simulado.schemas import MateriasDoBloco
from quizzes.disciplina_generica import nome_generico

log = get_logger(__name__)

_MATERIAS_INSTRUCTIONS = """\
Você separa o conteúdo programático de um cargo de concurso público nas matérias de um banco de questões.

REGRAS:
- Cada tópico vai para UMA matéria. Distribua todos os tópicos, pelo número.
- Use o nome EXATO de uma matéria do catálogo sempre que ela cobrir o tópico.
- Só quando nenhuma do catálogo servir, dê o nome curto e usual da matéria (ex.: "Enfermagem").
- Nunca use nome de bloco, como "Conhecimentos Específicos" ou "Conhecimentos Gerais".
- Prefira a matéria da área do cargo: "Auditoria" de um cargo da saúde não é auditoria contábil.
- Não use certificações (ex.: PMP, CCNA, AWS) para tópicos de concurso se houver a matéria geral.
"""

_MATERIAS_PROMPT = """\
Cargo: {cargo}
Bloco do edital: {bloco}

TÓPICOS:
{topicos}

CATÁLOGO DE MATÉRIAS:
{catalogo}
"""


class MateriaAgent:
    """Agente 6b - Divide os blocos genéricos do edital nas matérias do banco."""
    name = 'MateriaAgent'

    def run(self, ctx: AgentContext) -> AgentContext:
        catalogo = None
        for disc in ctx.disciplines:
            name   = (disc.get('name') or '').strip()
            topics = [t for t in (disc.get('topics') or []) if (t or '').strip()]
            # Atualidades tem regra própria: só do banco e só dos últimos anos
            if not topics or not A.disciplina_generica(name) or A.disciplina_atualidades(name):
                continue
            if catalogo is None:
                catalogo = self._catalogo()
            materias = self._dividir(name, topics, catalogo, ctx)
            if materias:
                disc['materias'] = materias
            log.info('materias_do_bloco', job_id=ctx.job_id, discipline=name,
                     materias={m['name']: len(m['topics']) for m in materias})
        return ctx

    @staticmethod
    def _catalogo() -> list[str]:
        from quizzes.models import Discipline
        nomes = Discipline.objects.filter(is_active=True).values_list('name', flat=True)
        return [n for n in nomes if not nome_generico(n)]

    def _dividir(self, bloco: str, topics: list[str], catalogo: list[str], ctx: AgentContext) -> list[dict]:
        oficiais  = {A._norm_nome(n): n for n in catalogo}
        materias: dict[str, list[str]] = {}
        faltam    = dict(enumerate(topics, start=1))

        for item in self._perguntar(bloco, topics, catalogo, ctx):
            proposto = ' '.join((item.materia or '').split())[:100]
            nome     = oficiais.get(A._norm_nome(proposto)) or proposto.upper()
            if not nome or nome_generico(nome):
                continue
            for n in item.topicos:
                if n in faltam:
                    materias.setdefault(nome, []).append(faltam.pop(n))

        # IA fora do ar ou tópico esquecido: vale o nome da matéria escrito no tópico
        for n, topico in list(faltam.items()):
            nome = materia_no_topico(topico, catalogo)
            if nome:
                materias.setdefault(nome, []).append(faltam.pop(n))
        if faltam:
            log.warning('materias_topicos_sem_materia', job_id=ctx.job_id, discipline=bloco,
                        topicos=list(faltam.values())[:10])
        return [{'name': nome, 'topics': tops} for nome, tops in materias.items()]

    @staticmethod
    def _perguntar(bloco: str, topics: list[str], catalogo: list[str], ctx: AgentContext) -> list:
        prompt = _MATERIAS_PROMPT.format(
            cargo    = ctx.cargo_final or ctx.cargo_hint or 'não informado',
            bloco    = bloco,
            topicos  = '\n'.join(f'{i}. {t}' for i, t in enumerate(topics, start=1)),
            catalogo = '\n'.join(f'- {n}' for n in catalogo),
        )
        try:
            agent = A._make_agent(_MATERIAS_INSTRUCTIONS, MateriasDoBloco, max_tokens=4096)
            return A._run_agent(agent, prompt, MateriasDoBloco).materias
        except Exception as exc:
            log.warning('materias_fallback', job_id=ctx.job_id, discipline=bloco, error=str(exc)[:300])
            return []


def materia_no_topico(topico: str, catalogo: list[str]) -> str | None:
    """Matéria do catálogo cujo nome inteiro aparece no tópico; a de nome mais completo ganha."""
    palavras = A._tokens_nome(topico)
    achadas  = [(len(t), n) for n in catalogo if (t := A._tokens_nome(n)) and t <= palavras]
    return max(achadas)[1] if achadas else None
