from study_plans.agent import PLAN_SYSTEM, ajustar_horas


def _plano():
    return {
        'total_hours': 320,
        'daily_hours': 3.0,
        'weekly_hours': 18.0,
        'disciplines': [
            {'name': 'Português', 'total_hours': 60, 'weekly_hours': 4},
            {'name': 'Dir. Administrativo', 'total_hours': 56, 'weekly_hours': 3.5},
            {'name': 'Administração Pública', 'total_hours': 32, 'weekly_hours': 1},
            {'name': 'Legislação', 'total_hours': 28, 'weekly_hours': 1},
        ],
    }


def test_disciplinas_terminam_no_mesmo_numero_de_semanas():
    plano = ajustar_horas(_plano())
    semanas = {d['total_hours'] / d['weekly_hours'] for d in plano['disciplines']}
    assert len(semanas) == 1


def test_totais_do_plano_batem_com_as_disciplinas():
    plano = ajustar_horas(_plano())
    assert plano['total_hours'] == sum(d['total_hours'] for d in plano['disciplines'])
    assert plano['weekly_hours'] == 9.5
    assert plano['daily_hours'] == 1.5


def test_sem_horas_nao_altera():
    plano = {'disciplines': [{'name': 'X', 'total_hours': 0, 'weekly_hours': 0}], 'total_hours': 10}
    assert ajustar_horas(plano)['total_hours'] == 10


def test_valores_invalidos_viram_zero():
    plano = {'disciplines': [
        {'name': 'A', 'total_hours': '40', 'weekly_hours': '4'},
        {'name': 'B', 'total_hours': None, 'weekly_hours': 'abc'},
    ]}
    plano = ajustar_horas(plano)
    assert plano['disciplines'][0]['total_hours'] == 40
    assert plano['disciplines'][1]['total_hours'] == 0


def test_prompt_pede_ciclo_e_simulados_no_nexus():
    assert 'CICLO DE ESTUDOS' in PLAN_SYSTEM
    assert 'simulados no Nexus' in PLAN_SYSTEM
    assert 'Nao invente' in PLAN_SYSTEM
