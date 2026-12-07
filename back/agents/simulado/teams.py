"""
Agno Teams do sistema Nexus AI.

Define dois times especializados que agrupam os agentes logicamente:

  AnalysisTeam   - coordena a extração completa do edital:
                   EditalReader + CargoExtractor + ContentExtractor +
                   Requirements + Schedule + BancaStyle

  GenerationTeam - coordena geração e validação das questões:
                   QuestionGenerator + Validator + PedagogicalReviewer

Os times usam Agno Team no modo 'coordinate', onde um agente coordenador
(LLM) decide como distribuir tarefas entre os membros.

Para o pipeline principal do Orchestrator, os agentes são chamados
sequencialmente para garantir ordem determinística e controle de progresso.
Os Times são expostos para uso direto quando uma resposta integrada é necessária
(ex: endpoint de análise rápida de edital).
"""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

from agents.core.logging import get_logger

if TYPE_CHECKING:
    from agents.simulado.knowledge import QuestionKnowledgeBase

log = get_logger(__name__)

_MODEL_ID = 'deepseek-chat'


def _get_api_key() -> str:
    key = os.environ.get('DEEPSEEK_API_KEY') or ''
    if not key:
        try:
            from django.conf import settings as _s
            key = getattr(_s, 'DEEPSEEK_API_KEY', '')
        except Exception:
            pass
    if key:
        os.environ['DEEPSEEK_API_KEY'] = key
    return key


# ── Analysis Team ─────────────────────────────────────────────────────────────

def build_analysis_team():
    """
    Cria o Agno Team de análise de editais.

    Membros:
      - EditalReaderAgent  - lê e estrutura o edital
      - CargoExtractorAgent - lista todos os cargos
      - ScheduleExtractorAgent - extrai o cronograma

    Modo: coordinate - o coordenador distribui tarefas entre os membros.
    """
    from agno.agent import Agent
    from agno.models.deepseek import DeepSeek
    from agno.team.team import Team

    api_key = _get_api_key()

    def _deepseek(max_tokens=4096, temperature=0.0):
        return DeepSeek(id=_MODEL_ID, api_key=api_key, max_tokens=max_tokens,
                        temperature=temperature)

    # Agentes membros
    edital_reader = Agent(
        name         = 'Leitor de Edital',
        model        = _deepseek(8192),
        instructions = (
            'Especialista em ler editais de concursos públicos brasileiros. '
            'Extrai: concurso, órgão, banca, cargo, escolaridade, cargos disponíveis e '
            'conteúdo programático completo com disciplinas e tópicos.'
        ),
        markdown = False,
    )

    cargo_extractor = Agent(
        name         = 'Extrator de Cargos',
        model        = _deepseek(2048),
        instructions = (
            'Especialista em identificar e listar TODOS os cargos de editais. '
            'Cada variação de disciplina/modalidade é um cargo distinto. '
            'Retorna lista completa sem agrupar.'
        ),
        markdown = False,
    )

    schedule_extractor = Agent(
        name         = 'Extrator de Cronograma',
        model        = _deepseek(2048),
        instructions = (
            'Especialista em extrair cronogramas de concursos públicos. '
            'Identifica e lista todos os eventos: inscrições, provas, gabaritos, '
            'resultados, recursos e demais datas importantes.'
        ),
        markdown = False,
    )

    coordinator = Agent(
        name         = 'Coordenador de Análise',
        model        = _deepseek(4096),
        instructions = (
            'Você coordena a análise completa de editais de concurso público. '
            'Distribua o edital recebido para os especialistas e consolide '
            'as informações em um relatório completo.'
        ),
        markdown = False,
    )

    team = Team(
        name        = 'AnalysisTeam',
        members     = [edital_reader, cargo_extractor, schedule_extractor],
        mode        = 'coordinate',
        model       = _deepseek(4096),
        instructions= [
            'Analise o edital fornecido usando os especialistas disponíveis.',
            'Extraia: estrutura da prova, todos os cargos e cronograma completo.',
            'Consolide as informações e apresente de forma organizada.',
        ],
        markdown = False,
    )

    return team


def build_generation_team(knowledge_base: 'QuestionKnowledgeBase | None' = None):
    """
    Cria o Agno Team de geração de questões.

    Membros:
      - QuestionGeneratorAgent - gera questões originais
      - ValidatorAgent         - valida estrutura
      - ReviewerAgent          - revisão pedagógica

    Modo: coordinate - o coordenador garante qualidade final.
    """
    from agno.agent import Agent
    from agno.models.deepseek import DeepSeek
    from agno.team.team import Team

    api_key = _get_api_key()

    def _deepseek(max_tokens=8192, temperature=0.0):
        return DeepSeek(id=_MODEL_ID, api_key=api_key, max_tokens=max_tokens,
                        temperature=temperature)

    generator = Agent(
        name         = 'Gerador de Questões',
        model        = _deepseek(8192, temperature=0.4),
        instructions = (
            'Especialista em criar questões de múltipla escolha para concursos públicos. '
            'Cria questões originais com 5 alternativas (A-E), gabarito correto e justificativa.'
        ),
        markdown = False,
    )

    reviewer = Agent(
        name         = 'Revisor Pedagógico',
        model        = _deepseek(4096),
        instructions = (
            'Especialista em avaliação pedagógica de questões de concurso público. '
            'Aprova questões claras e objetivas. '
            'Reprova questões ambíguas, com múltiplas respostas defensáveis ou gabarito incorreto.'
        ),
        markdown = False,
    )

    team = Team(
        name        = 'GenerationTeam',
        members     = [generator, reviewer],
        mode        = 'coordinate',
        model       = _deepseek(4096),
        instructions= [
            'Gere questões de alta qualidade para concursos públicos.',
            'O Gerador cria as questões e o Revisor verifica a qualidade.',
            'Garanta que as questões finais estejam corretas, claras e pedagógicas.',
        ],
        markdown = False,
    )

    return team


# ── Uso direto dos times ──────────────────────────────────────────────────────

def analyze_edital_with_team(edital_text: str) -> dict:
    """
    Usa o AnalysisTeam para analisar um edital e retornar dados consolidados.
    Útil para análise rápida sem o pipeline completo do Orchestrator.
    """
    team = build_analysis_team()
    prompt = (
        f'Analise o edital de concurso público abaixo e extraia:\n'
        f'1. Estrutura completa da prova (disciplinas, cargo, banca, orgão)\n'
        f'2. Todos os cargos disponíveis\n'
        f'3. Cronograma completo com todas as datas\n\n'
        f'EDITAL:\n{edital_text[:50_000]}'
    )

    try:
        response = team.run(prompt)
        return {
            'status': 'ok',
            'content': response.content if response else '',
        }
    except Exception as exc:
        log.warning('analysis_team_failed', error=str(exc))
        return {'status': 'error', 'error': str(exc)}
