from study_plans.estrategia import limpar_estrategia

QA = (
    'A estratégia adotada é o Ciclo de Estudos, com blocos de 1h a 1h30. '
    'As revisões são programadas para 24 horas, 7 dias e 30 dias após o estudo de cada tópico. '
    'O plano totaliza 300 horas, distribuídas ao longo de 15 semanas, com média de 21 horas semanais '
    'e 3,5 horas diárias (considerando 6 dias de estudo por semana).'
)


def test_tira_frase_com_total_e_media_de_horas():
    limpo = limpar_estrategia(QA)
    assert '300 horas' not in limpo
    assert '21 horas semanais' not in limpo
    assert 'diárias' not in limpo


def test_mantem_ciclo_e_revisoes_de_24_horas():
    limpo = limpar_estrategia(QA)
    assert 'blocos de 1h a 1h30' in limpo
    assert 'revisões são programadas para 24 horas, 7 dias e 30 dias' in limpo


def test_outras_formas_de_escrever_as_horas():
    for frase in (
        'Estude 20 h por semana.',
        'A carga horária total de 287 h está dividida entre as disciplinas.',
        'Reserve 3,5 h por dia.',
        'Isso soma 120 horas no total.',
    ):
        assert limpar_estrategia(f'Use o caderno de erros. {frase}') == 'Use o caderno de erros.'


def test_mantem_paragrafos_e_textos_vazios():
    assert limpar_estrategia('Primeiro.\nSegundo parágrafo.') == 'Primeiro.\nSegundo parágrafo.'
    assert limpar_estrategia('') == ''
    assert limpar_estrategia(None) == ''
