"""
O simulado da DPE/RN (HML, 09/12/2026) falhou no último passo com
"value too long for type character varying(200)": o título "Órgão - Concurso"
passava de 200 caracteres e o código cortava em 255. _cabe corta cada campo no
tamanho da coluna.
"""
from agents.simulado.agents import _cabe
from quizzes.models import Quiz, QuizLocality

LONGO = ('Defensoria Pública do Estado do Rio Grande do Norte - Concurso Público para '
         'provimento de vagas e formação de cadastro de reserva no cargo de Defensor Público '
         'Substituto da Defensoria Pública do Estado do Rio Grande do Norte, regido pelo edital')


def test_titulo_longo_cabe_na_coluna_e_termina_em_palavra_inteira():
    t = _cabe(LONGO, Quiz, 'title')
    assert len(LONGO) > 200 and len(t) <= 200
    assert t.endswith('…') and LONGO.startswith(t[:-1])
    assert LONGO[len(t) - 1] == ' '


def test_texto_curto_fica_igual_e_espacos_sao_normalizados():
    assert _cabe('  Prefeitura de  Paulínia \n', Quiz, 'title') == 'Prefeitura de Paulínia'
    assert _cabe(None, Quiz, 'edital') == ''


def test_cada_campo_usa_o_proprio_limite():
    assert len(_cabe('x' * 80, Quiz, 'edital')) == 50
    assert len(_cabe(LONGO, QuizLocality, 'city_name')) <= 200
