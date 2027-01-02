"""
Schemas Pydantic para outputs estruturados dos agentes AGNO.

Garantem tipagem forte, validação automática e parsing seguro das respostas LLM.
"""

from __future__ import annotations

from typing import Optional, Union

from pydantic import BaseModel, Field


# ── Edital ────────────────────────────────────────────────────────────────────


class DisciplineInfo(BaseModel):
    name: str = Field(description="Nome exato da disciplina conforme o edital")
    question_count: int = Field(
        default=0,
        description="Número oficial de questões no quadro de provas do edital (0 se o edital não informar; nunca estime)",
    )
    topics: list[str] = Field(
        default_factory=list,
        description="Conteúdo programático real (mínimo 3, máximo 12 tópicos)",
    )
    peso: float = Field(
        default=1.0,
        description="Peso (pontos) de CADA questão desta disciplina no quadro de provas do cargo. 1 se o edital não informar.",
    )


class GrupoProva(BaseModel):
    """Grupo/bloco da prova objetiva quando o edital dá o número de questões só por grupo."""

    nome: str = Field(description="Nome do grupo ou bloco como no edital (ex.: 'Grupo I', 'Conhecimentos Básicos')")
    total_questoes: int = Field(default=0, description="Total de questões do grupo no quadro de provas (0 se não informado)")
    disciplinas: list[str] = Field(
        default_factory=list,
        description="Nomes das disciplinas que o edital lista dentro desse grupo, na ordem do edital",
    )


_GRUPOS_DESC = (
    "Preencha SÓ quando o quadro da prova objetiva informar o número de questões por GRUPO/BLOCO "
    "e não por disciplina (ex.: 'Grupo I: 25 questões - Direito Constitucional, Direito Administrativo'; "
    "'Conhecimentos Básicos: 50 itens'). Um item por grupo, com o total e as disciplinas do grupo. "
    "Lista vazia quando o quadro já dá o número de cada disciplina."
)


class MateriaDoBloco(BaseModel):
    materia: str = Field(description="Nome exato da matéria do catálogo; nome usual e curto só se nenhuma servir")
    topicos: list[int] = Field(default_factory=list, description="Números dos tópicos dessa matéria")


class MateriasDoBloco(BaseModel):
    """Conteúdo de um bloco genérico ("Conhecimentos Específicos") separado por matéria."""

    materias: list[MateriaDoBloco] = Field(default_factory=list)


class EditalAnalysis(BaseModel):
    """Estrutura completa extraída do edital pelo EditalReaderAgent."""

    concurso: str = Field(
        default="Concurso Público",
        description=(
            "Apenas o título/número do concurso - ex: 'Concurso Público 001/2025', 'Processo Seletivo 002/2026'. "
            "NÃO inclua o nome do órgão aqui (isso vai em 'orgao')."
        ),
    )
    orgao: str = Field(
        default="Não identificado",
        description=(
            "Nome COMPLETO e OFICIAL da instituição que abre o concurso (não a banca organizadora). "
            "Geralmente aparece no cabeçalho do edital, antes de 'CONCURSO PÚBLICO'. "
            "Exemplos: 'Prefeitura Municipal de Alto Alegre', 'Câmara Municipal de São Paulo', "
            "'Governo do Estado do Pará', 'Universidade Federal de Minas Gerais'. "
            "Inclua sempre o nome completo com a cidade/estado quando aplicável."
        ),
    )
    banca: str = Field(default="Não identificado", description="Nome completo da banca organizadora")
    banca_sigla: str = Field(default="", description="Sigla/acrônimo da banca (ex: CESPE, FGV, FCC, VUNESP). Vazio se não identificado.")
    cargo: str = Field(default="Não identificado", description="Cargo principal ou selecionado")
    escolaridade: str = Field(default="Não identificado", description="Nível de escolaridade exigido")
    cargos_disponiveis: list[str] = Field(
        default_factory=list,
        description="Todos os cargos - cada variação de disciplina/modalidade como item SEPARADO",
    )
    total_questoes: int = Field(
        default=0,
        description=(
            "Total oficial de questões da prova objetiva do cargo (campo 'cargo'), como está no quadro de provas "
            "do edital. 0 se o edital não informar."
        ),
    )
    disciplines: list[DisciplineInfo] = Field(
        default_factory=list,
        description="Disciplinas do cargo principal (campo 'cargo'). ATENÇÃO: cada cargo pode ter conteúdo programático diferente.",
    )
    num_alternativas: int = Field(
        default=5,
        description="Número de alternativas por questão da prova objetiva (ex.: 4 para A-D, 5 para A-E).",
    )
    duracao_minutos: Optional[int] = Field(
        default=None,
        description=(
            "Duração da prova objetiva do cargo, em minutos (ex.: 4h → 240), SÓ se o edital disser. "
            "Null se o edital não informar - nunca estime."
        ),
    )
    duracao_trecho: str = Field(
        default="",
        description=(
            "Trecho do edital, copiado literalmente, que informa a duração da prova "
            "(ex.: 'A prova objetiva terá duração de 3 horas'). Vazio se não houver."
        ),
    )
    pontuacao_minima: Optional[float] = Field(
        default=None,
        description=(
            "Pontuação mínima na prova objetiva para não ser eliminado, em PONTOS "
            "(ex.: 'mínimo de 50 pontos' → 50). Se o edital der a nota mínima em PERCENTUAL, deixe null "
            "e preencha pontuacao_minima_percentual. Null se não informado."
        ),
    )
    pontuacao_minima_percentual: Optional[float] = Field(
        default=None,
        description=(
            "Nota mínima da prova objetiva quando o edital a dá em percentual "
            "(ex.: 'acertar no mínimo 50% das questões' → 50). Null se não informado."
        ),
    )
    regras_eliminatorias: list[str] = Field(
        default_factory=list,
        description=(
            "Regras de PONTUAÇÃO que eliminam na prova objetiva, além da nota mínima "
            "(ex.: 'zerar qualquer disciplina elimina', 'mínimo de 30% em cada disciplina'). "
            "NÃO inclua regras de conduta (faltar, documento, celular, horário). Lista vazia se não houver."
        ),
    )
    grupos: list[GrupoProva] = Field(default_factory=list, description=_GRUPOS_DESC)
    disciplines_por_cargo: dict[str, list[DisciplineInfo]] = Field(
        default_factory=dict,
        description=(
            "Mapeamento cargo → disciplinas para CADA cargo distinto do edital. "
            "Chave = nome exato do cargo (igual a cargos_disponiveis). "
            "Valor = lista de DisciplineInfo com o conteúdo programático EXCLUSIVO daquele cargo. "
            "Preencha sempre que o edital definir disciplinas por cargo - omita apenas se todos os cargos "
            "compartilharem exatamente o mesmo conteúdo programático."
        ),
    )


class EditalMetadata(BaseModel):
    """Dados extraídos pelo RequirementsExtractorAgent - vagas, salários, datas, links."""

    edital_number: Optional[str] = Field(default=None, description="Número do edital (ex: 001/2026)")
    vagas_imediatas: Optional[int] = Field(default=None, description="Total de vagas imediatas (AC + PcD + PPI)")
    cadastro_reserva: Optional[int] = Field(default=None, description="Vagas em cadastro de reserva")
    salario: Optional[str] = Field(default=None, description="Vencimento inicial (ex: R$ 6.914,37)")
    taxa_inscricao: Optional[str] = Field(default=None, description="Taxa de inscrição (ex: R$ 145,00)")
    carga_horaria: Optional[str] = Field(default=None, description="Carga horária semanal (ex: 40h)")
    data_prova: Optional[str] = Field(default=None, description="Data prevista para a prova objetiva")
    data_limite_inscricao: Optional[str] = Field(default=None, description="Data limite para inscrição")
    data_resultado: Optional[str] = Field(default=None, description="Data prevista de resultado")
    link_inscricao: Optional[str] = Field(default=None, description="URL oficial para inscrição")
    organizadora: Optional[str] = Field(default=None, description="Empresa organizadora / banca executora")


# ── Quadro de provas ──────────────────────────────────────────────────────────

class QuadroDisciplina(BaseModel):
    name: str = Field(description="Nome da disciplina exatamente como no quadro de provas")
    question_count: int = Field(default=0, description="Número de questões da disciplina no quadro (0 se não informado)")
    peso: float = Field(default=0, description="Peso (pontos) de cada questão da disciplina no quadro (0 se não informado)")


class QuadroProvas(BaseModel):
    """Quadro de provas (prova objetiva) de UM cargo, lido pelo EditalCheckAgent."""

    cargo: str = Field(default="", description="Nome do cargo (ou grupo de cargos) a que o quadro se refere")
    total_questoes: int = Field(default=0, description="Total de questões da prova objetiva do cargo (0 se não informado)")
    disciplinas: list[QuadroDisciplina] = Field(
        default_factory=list,
        description="Disciplinas da prova objetiva do cargo, com o número de questões de cada uma",
    )
    grupos: list[GrupoProva] = Field(default_factory=list, description=_GRUPOS_DESC)
    trecho: str = Field(default="", description="Trecho do edital (cópia literal curta) onde o quadro aparece")


# ── Cargos ────────────────────────────────────────────────────────────────────

class CargoExtractionResult(BaseModel):
    """Resultado do CargoExtractorAgent - lista completa de todos os cargos."""

    cargos: list[str] = Field(
        default_factory=list,
        description="Lista de cargos - cada disciplina/modalidade como item distinto",
    )
    vagas_por_cargo: dict[str, Optional[Union[int, str]]] = Field(
        default_factory=dict,
        description=(
            "Vagas imediatas por cargo. Valores possíveis:\n"
            "- Número inteiro (ex: 15): quando o edital especifica quantidade de vagas imediatas\n"
            "- String 'CR': quando o cargo tem APENAS Cadastro de Reserva sem quantidade especificada\n"
            "- String 'CR-N' ou número inteiro: quando o edital menciona CR com quantidade (ex: 'CR - 8 vagas' → 8)\n"
            "- null: quando não há informação alguma sobre vagas para o cargo"
        ),
    )


# ── Cotas ─────────────────────────────────────────────────────────────────────

class CotaExtractionResult(BaseModel):
    """Resultado do CotaExtractorAgent - modalidades/cotas de participação."""

    cotas: list[str] = Field(
        default_factory=list,
        description="Lista de cotas - ex: 'Ampla Concorrência', 'PCD', 'Negros e Pardos'",
    )
    vagas_por_cota: dict[str, Optional[int]] = Field(
        default_factory=dict,
        description="Vagas imediatas por cota (apenas para o cargo atual) - ex: {'Ampla Concorrência': 25, 'PCD': 2}. null se não especificado.",
    )


# ── Localidades ───────────────────────────────────────────────────────────────

class LocalidadeExtractionResult(BaseModel):
    """Resultado do LocalidadeExtractorAgent - localidades das vagas."""

    localidades: list[str] = Field(
        default_factory=list,
        description="Lista de localidades/municípios onde há vagas - ex: 'Curitiba/PR', 'São Paulo/SP', 'Brasília/DF'",
    )
    vagas_por_localidade: dict[str, Optional[int]] = Field(
        default_factory=dict,
        description="Vagas imediatas por localidade para o cargo atual - null se não especificado.",
    )


# ── Questões ─────────────────────────────────────────────────────────────────

class QuestionOption(BaseModel):
    text: str = Field(description="Texto da alternativa")
    is_correct: bool = Field(description="True apenas para a alternativa correta")
    letter: str = Field(description="Letra identificadora: A, B, C, D ou E")


class GeneratedQuestion(BaseModel):
    text: str = Field(description="Enunciado completo da questão (mínimo 20 chars)")
    options: list[QuestionOption] = Field(description="Exatamente o número de alternativas pedido no prompt (ex.: 4 = A-D, 5 = A-E)")
    correct_answer: str = Field(description="Letra da alternativa correta")
    difficulty: str = Field(default="medium", description="Dificuldade: easy | medium | hard")
    topic: str = Field(default="", description="Tópico específico abordado")
    justification: str = Field(default="", description="Justificativa técnica da resposta correta")


class QuestionsBatch(BaseModel):
    """Wrapper para list de questões geradas - necessário para response_model do AGNO."""

    questions: list[GeneratedQuestion] = Field(default_factory=list)


# ── Revisão pedagógica ────────────────────────────────────────────────────────

class QuestionReview(BaseModel):
    """Avaliação de uma questão pelo PedagogicalReviewerAgent."""

    index: int = Field(description="Índice da questão na lista (0-based)")
    approved: bool = Field(description="True se aprovada, False se reprovada")
    issue: Optional[str] = Field(default=None, description="Descrição do problema se reprovada")


class ReviewBatch(BaseModel):
    """Resultado da revisão pedagógica de um batch de questões."""

    reviews: list[QuestionReview] = Field(default_factory=list)


# ── Cronograma ────────────────────────────────────────────────────────────────

class ScheduleEvent(BaseModel):
    """Um evento do cronograma do concurso."""

    evento: str = Field(description="Nome do evento (ex: Inscrições, Prova, Gabarito, Resultado)")
    data: Optional[str] = Field(default=None, description="Data ou período (ex: 10/03/2025 ou 10 a 20/03/2025)")
    tipo: str = Field(
        default='outro',
        description="Categoria: 'inscricao' | 'prova' | 'gabarito' | 'resultado' | 'outro'",
    )
    observacao: Optional[str] = Field(default=None, description="Observação adicional se houver")


class ScheduleInfo(BaseModel):
    """Cronograma completo extraído do edital."""

    events: list[ScheduleEvent] = Field(
        default_factory=list,
        description="Eventos em ordem cronológica",
    )


# ── Feedback e auto-aprendizado ───────────────────────────────────────────────

class FeedbackAnalysis(BaseModel):
    """Análise de desempenho do candidato pelo FeedbackAgent."""

    nivel_geral: str = Field(
        default="intermediário",
        description="Nível geral: 'iniciante' | 'intermediário' | 'avançado'",
    )
    disciplinas_fortes: list[str] = Field(
        default_factory=list,
        description="Disciplinas com melhor desempenho",
    )
    disciplinas_fracas: list[str] = Field(
        default_factory=list,
        description="Disciplinas que precisam de atenção",
    )
    pontos_atencao: list[str] = Field(
        default_factory=list,
        description="Tópicos específicos com mais erros",
    )
    recomendacoes: list[str] = Field(
        default_factory=list,
        description="Recomendações práticas de estudo (máx. 5)",
    )
    resumo: str = Field(
        default="",
        description="Parágrafo de feedback personalizado para o candidato",
    )


# ── Assistente do Candidato ───────────────────────────────────────────────────

class AssistantResponse(BaseModel):
    """Resposta do Agente Assistente do Candidato."""

    resposta: str = Field(description="Resposta direta e completa à pergunta do candidato")
    referencias: list[str] = Field(
        default_factory=list,
        description="Referências do edital ou legislação mencionadas (se aplicável)",
    )
    sugestoes: list[str] = Field(
        default_factory=list,
        description="Sugestões de próximos passos ou tópicos para estudar",
    )
