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
    question_count: int = Field(default=5, description="Número oficial de questões")
    topics: list[str] = Field(
        default_factory=list,
        description="Conteúdo programático real (mínimo 3, máximo 12 tópicos)",
    )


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
    disciplines: list[DisciplineInfo] = Field(
        default_factory=list,
        description="Disciplinas do cargo principal (campo 'cargo'). ATENÇÃO: cada cargo pode ter conteúdo programático diferente.",
    )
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
    options: list[QuestionOption] = Field(description="Exatamente 5 alternativas (A-E)")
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
