"""
Perfis de estilo por banca examinadora.

Cada entrada descreve as características de redação de questões da banca,
usado como instrução de estilo para o QuestionGeneratorAgent.
"""

BANCA_STYLES: dict[str, str] = {
    'CESPE': (
        'Assertivas diretas e curtas. Rigor técnico e terminologia precisa. '
        'Foco em literalidade da lei/norma. 5 alternativas objetivas. '
        'Frequente uso de "é correto afirmar que" e "NÃO é correto".'
    ),
    'CEBRASPE': (
        'Mesma abordagem do CESPE. Assertivas concisas com rigor conceitual elevado. '
        'Cobra interpretação literal e aplicação direta de conceitos.'
    ),
    'FCC': (
        'Questões longas com texto motivador extenso. '
        'Ênfase em gramática formal e interpretação textual. '
        'Cinco alternativas sempre presentes. Linguagem rebuscada e formal.'
    ),
    'FGV': (
        'Textos motivadores elaborados com questões interpretativas. '
        'Raciocínio analítico e correlação de informações. '
        'Questões de múltipla escolha com 5 alternativas plausíveis.'
    ),
    'CESGRANRIO': (
        'Teoria aplicada à prática profissional. '
        'Questões técnicas e bem estruturadas. '
        'Contexto real do mercado ou setor público. 5 alternativas.'
    ),
    'VUNESP': (
        'Questões práticas e objetivas. Linguagem acessível sem ambiguidade. '
        'Enunciados claros. Foco em aplicabilidade do conhecimento.'
    ),
    'IBFC': (
        'Conteúdo programático seguido rigorosamente. '
        'Questões diretas e objetivas com 5 alternativas.'
    ),
    'AOCP': (
        'Questões diretas e objetivas. '
        'Conteúdo técnico-específico do cargo. 5 alternativas.'
    ),
    'FEPESE': (
        'Questões claras e objetivas. '
        'Foco em conhecimentos regionais e técnicos da área.'
    ),
    'FAFIPA': (
        'Questões objetivas seguindo conteúdo programático padrão. '
        'Foco em concursos estaduais.'
    ),
    'IDECAN': (
        'Questões objetivas e diretas. '
        'Conteúdo programático seguido com rigor. 5 alternativas.'
    ),
    'FUNDEP': (
        'Questões claras com enunciados objetivos. '
        'Foco em conhecimentos técnicos e legislação aplicada.'
    ),
}

DEFAULT_BANCA_STYLE = (
    'Questões de múltipla escolha com exatamente 5 alternativas (A, B, C, D, E). '
    'Enunciado claro e objetivo. Uma única alternativa correta. '
    'Distratores plausíveis e tecnicamente fundamentados. '
    'Linguagem formal e precisa.'
)


def get_style(banca_name: str) -> str:
    """Retorna o perfil de estilo da banca ou o estilo padrão."""
    name_upper = (banca_name or '').upper()
    for key, style in BANCA_STYLES.items():
        if key in name_upper:
            return style
    return DEFAULT_BANCA_STYLE
