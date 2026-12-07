"""
Editais AI views - análise inteligente de editais de concurso público.

POST /api/simulados/ai/editais/analisar/         - upload + análise de perfil
POST /api/simulados/ai/editais/<session_id>/chat/ - chat conversacional
"""
from __future__ import annotations

import json
import math
import os
import uuid

from django.core.cache import cache
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from agents.views import _extract_pdfs_text, _validate_pdfs

_SESSION_TTL    = 60 * 60 * 3   # 3 horas
_SESSION_PREFIX = 'edital_chat:'


def _session_key(sid: str) -> str:
    return f'{_SESSION_PREFIX}{sid}'


def _get_session(sid: str, user_id) -> dict | None:
    s = cache.get(_session_key(sid))
    if not s or str(s.get('user_id')) != str(user_id):
        return None
    return s


def _deepseek_client():
    from openai import OpenAI
    api_key = os.environ.get('DEEPSEEK_API_KEY', '')
    if not api_key:
        try:
            from django.conf import settings as _s
            api_key = getattr(_s, 'DEEPSEEK_API_KEY', '')
        except Exception:
            pass
    return OpenAI(api_key=api_key, base_url='https://api.deepseek.com')


# ── Exibição do nível de escolaridade ──────────────────────────────────────────

_EDU_DISPLAY = {
    'fund_incompleto':    'Ensino Fundamental Incompleto',
    'fund_completo':      'Ensino Fundamental Completo',
    'medio_incompleto':   'Ensino Médio Incompleto',
    'medio_completo':     'Ensino Médio Completo',
    'medio_tecnico':      'Ensino Médio Técnico',
    'profissionalizante': 'Curso Profissionalizante',
    'tecnologo':          'Tecnólogo',
    'graduacao_bach':     'Graduação (Bacharelado)',
    'graduacao_lic':      'Graduação (Licenciatura)',
    'segunda_graduacao':  'Segunda Graduação',
    'mba':                'MBA',
    'especializacao':     'Pós-Graduação (Especialização)',
    'residencia':         'Residência',
    'mestrado':           'Mestrado',
    'doutorado':          'Doutorado',
    'pos_doutorado':      'Pós-Doutorado',
}


def _build_profile_text(user) -> str:
    lines = []
    try:
        p = user.profile
        if p.education_level:
            lines.append(f'Escolaridade atual: {_EDU_DISPLAY.get(p.education_level, p.education_level)}')
        if p.city:
            lines.append(f'Cidade: {p.city}{f"/{p.state}" if p.state else ""}')
        if p.pcd:
            lines.append('PCD: Sim')
        if p.raca_cor and p.raca_cor != 'nao_informado':
            from accounts.models import RACA_COR_CHOICES
            lines.append(f'Raça/Cor: {dict(RACA_COR_CHOICES).get(p.raca_cor, p.raca_cor)}')
        try:
            formations = list(p.academic_formations.filter(
                status__in=['concluido', 'em_andamento'])[:5])
            if formations:
                fl = '; '.join(
                    f'{f.get_level_display()} em {f.course_name}'
                    for f in formations if f.course_name
                )
                if fl:
                    lines.append(f'Formações acadêmicas: {fl}')
        except Exception:
            pass
        try:
            prof = p.professional_profile
            if prof.main_area:
                lines.append(f'Área de atuação: {prof.main_area}')
        except Exception:
            pass
    except Exception:
        pass
    return '\n'.join(lines) if lines else 'Perfil não preenchido'


# ── Coordenadas de cidades brasileiras ────────────────────────────────────────

_COORDS: dict[str, tuple[float, float]] = {
    'são paulo': (-23.5505, -46.6333), 'sao paulo': (-23.5505, -46.6333),
    'rio de janeiro': (-22.9068, -43.1729),
    'brasília': (-15.7801, -47.9292), 'brasilia': (-15.7801, -47.9292),
    'salvador': (-12.9714, -38.5014),
    'fortaleza': (-3.7319, -38.5267),
    'belo horizonte': (-19.9245, -43.9352),
    'manaus': (-3.1190, -60.0217),
    'curitiba': (-25.4290, -49.2671),
    'recife': (-8.0539, -34.8811),
    'porto alegre': (-30.0346, -51.2177),
    'goiânia': (-16.6864, -49.2643), 'goiania': (-16.6864, -49.2643),
    'belém': (-1.4558, -48.5039), 'belem': (-1.4558, -48.5039),
    'são luís': (-2.5387, -44.2826), 'sao luis': (-2.5387, -44.2826),
    'maceió': (-9.6658, -35.7353), 'maceio': (-9.6658, -35.7353),
    'natal': (-5.7945, -35.2110),
    'teresina': (-5.0892, -42.8019),
    'campo grande': (-20.4697, -54.6201),
    'joão pessoa': (-7.1195, -34.8450), 'joao pessoa': (-7.1195, -34.8450),
    'aracaju': (-10.9472, -37.0731),
    'porto velho': (-8.7612, -63.9004),
    'cuiabá': (-15.6014, -56.0979), 'cuiaba': (-15.6014, -56.0979),
    'macapá': (0.0349, -51.0694), 'macapa': (0.0349, -51.0694),
    'rio branco': (-9.9754, -67.8249),
    'boa vista': (2.8195, -60.6714),
    'palmas': (-10.2491, -48.3243),
    'florianópolis': (-27.5954, -48.5480), 'florianopolis': (-27.5954, -48.5480),
    'vitória': (-20.3155, -40.3128), 'vitoria': (-20.3155, -40.3128),
    'bacabal': (-4.2283, -44.7906),
    'imperatriz': (-5.5261, -47.4918),
    'caxias': (-4.8600, -43.3553),
    'timon': (-5.0942, -42.8342),
    'pinheiro': (-2.5219, -45.0825),
    'campinas': (-22.9056, -47.0608),
    'santos': (-23.9618, -46.3322),
    'ribeirão preto': (-21.1775, -47.8103), 'ribeirao preto': (-21.1775, -47.8103),
    'uberlândia': (-18.9186, -48.2772), 'uberlandia': (-18.9186, -48.2772),
    'joinville': (-26.3044, -48.8487),
    'londrina': (-23.3106, -51.1628),
    'blumenau': (-26.9190, -49.0661),
    'floriano': (-6.7700, -43.0214),
    'sobral': (-3.6886, -40.3495),
    'juazeiro do norte': (-7.2131, -39.3149),
    'caruaru': (-8.2834, -35.9761),
    'petrolina': (-9.3983, -40.5010),
    'vitória da conquista': (-14.8609, -40.8442), 'vitoria da conquista': (-14.8609, -40.8442),
    'feira de santana': (-12.2664, -38.9663),
    'mossoró': (-5.1877, -37.3442), 'mossoro': (-5.1877, -37.3442),
    'anápolis': (-16.3279, -48.9530), 'anapolis': (-16.3279, -48.9530),
    'dourados': (-22.2231, -54.8051),
    'rondonópolis': (-16.4717, -54.6361), 'rondonopolis': (-16.4717, -54.6361),
    'marabá': (-5.3686, -49.1178), 'maraba': (-5.3686, -49.1178),
    'santarém': (-2.4448, -54.7082), 'santarem': (-2.4448, -54.7082),
    'caxias do sul': (-29.1681, -51.1796),
    'pelotas': (-31.7654, -52.3376),
    'santa maria': (-29.6842, -53.8069),
    'chapecó': (-27.0988, -52.6182), 'chapeco': (-27.0988, -52.6182),
    'ponta grossa': (-25.0945, -50.1633),
    'cascavel': (-24.9578, -53.4572),
    'foz do iguaçu': (-25.5479, -54.5882), 'foz do iguacu': (-25.5479, -54.5882),
    'sorocaba': (-23.5015, -47.4526),
    'piracicaba': (-22.7248, -47.6476),
    'bauru': (-22.3246, -49.0756),
    'parnaíba': (-2.9039, -41.7739), 'parnaiba': (-2.9039, -41.7739),
    'picos': (-7.0772, -41.4676),
    'campina grande': (-7.2306, -35.8811),
    'governador valadares': (-18.8510, -41.9494),
    'montes claros': (-16.7286, -43.8614),
    'ipatinga': (-19.4679, -42.5361),
    'juiz de fora': (-21.7642, -43.3503),
    'divinópolis': (-20.1389, -44.8819), 'divinopolis': (-20.1389, -44.8819),
    'sinop': (-11.8631, -55.5050),
    'ji-paraná': (-10.8814, -61.9494), 'ji-parana': (-10.8814, -61.9494),
    'ariquemes': (-9.9122, -63.0361),
    'cruzeiro do sul': (-7.6333, -72.6667),
    'tabatinga': (-4.2500, -69.9167),
    'arapiraca': (-9.7528, -36.6611),
    'itabaiana': (-10.6800, -37.4250),
    'juazeiro': (-9.4272, -40.5023),
    'barreiras': (-12.1525, -44.9937),
    'paulo afonso': (-9.4007, -38.2169),
    'ilhéus': (-14.7940, -39.0303), 'ilheus': (-14.7940, -39.0303),
    'porto seguro': (-16.4441, -39.0649),
    'eunápolis': (-16.3766, -39.5797), 'eunapolis': (-16.3766, -39.5797),
    'patos': (-7.0178, -37.2817),
    'caicó': (-6.4578, -37.0972), 'caico': (-6.4578, -37.0972),
    'parauapebas': (-6.0710, -49.9017),
    'castanhal': (-1.2942, -47.9265),
    'altamira': (-3.2031, -52.2060),
    'tucuruí': (-3.7669, -49.6733), 'tucurui': (-3.7669, -49.6733),
    'novo hamburgo': (-29.6783, -51.1306),
    'gravataí': (-29.9444, -50.9811), 'gravata': (-29.9444, -50.9811),
    'criciúma': (-28.6779, -49.3688), 'criciuma': (-28.6779, -49.3688),
    'itajaí': (-26.9067, -48.6618), 'itajai': (-26.9067, -48.6618),
    'niterói': (-22.8833, -43.1036), 'niteroi': (-22.8833, -43.1036),
    'nova iguaçu': (-22.7592, -43.4511), 'nova iguacu': (-22.7592, -43.4511),
    'duque de caxias': (-22.7856, -43.3117),
    'osasco': (-23.5329, -46.7918),
    'jundiaí': (-23.1857, -46.8977), 'jundiai': (-23.1857, -46.8977),
    'mogi das cruzes': (-23.5232, -46.1862),
    'sorocaba': (-23.5015, -47.4526),
    'aparecida de goiânia': (-16.8233, -49.2450), 'aparecida de goiania': (-16.8233, -49.2450),
    'luziânia': (-16.2531, -47.9508), 'luziania': (-16.2531, -47.9508),
    'rio verde': (-17.7979, -50.9260),
    'jataí': (-17.8800, -51.7133), 'jatai': (-17.8800, -51.7133),
    'ananindeua': (-1.3656, -48.3722),
    'barcarena': (-1.5133, -48.6233),
    'açailândia': (-4.9461, -47.5025), 'acailandia': (-4.9461, -47.5025),
    'presidente dutra': (-5.2919, -44.4891),
    'santa inês': (-3.6586, -45.3808), 'santa ines': (-3.6586, -45.3808),
    'pedreiras': (-4.5664, -44.5869),
    'viana': (-3.2208, -44.9997),
    'barreirinhas': (-2.7531, -42.8239),
    'chapadinha': (-3.7424, -43.3588),
    'balsas': (-7.5330, -46.0358),
    'codó': (-4.4567, -43.8869), 'codo': (-4.4567, -43.8869),
    'paço do lumiar': (-2.5486, -44.1113), 'paco do lumiar': (-2.5486, -44.1113),
    'corumbá': (-19.0097, -57.6502), 'corumba': (-19.0097, -57.6502),
    'três lagoas': (-20.7847, -51.7006), 'tres lagoas': (-20.7847, -51.7006),
    'várzea grande': (-15.6469, -56.1319), 'varzea grande': (-15.6469, -56.1319),
    'uruguaiana': (-29.7546, -57.0889),
    'rio grande': (-32.0333, -52.0000),
    'tubarão': (-28.4667, -49.0139), 'tubarao': (-28.4667, -49.0139),
    'bagé': (-31.3311, -54.1050), 'bage': (-31.3311, -54.1050),
    'itumbiara': (-18.4161, -49.2147),
    'caldas novas': (-17.7435, -48.6275),
    'catalão': (-18.1717, -47.9461), 'catalao': (-18.1717, -47.9461),
    'formosa': (-15.5342, -47.3347),
    'camaçari': (-12.6997, -38.3243), 'camacari': (-12.6997, -38.3243),
    'ilhéus': (-14.7940, -39.0303),
    'jequié': (-13.8567, -40.0847), 'jequie': (-13.8567, -40.0847),
    'palmas': (-10.2491, -48.3243),
    'taguatinga': (-15.8317, -48.0536),
    'ceilândia': (-15.8169, -48.1069), 'ceilandia': (-15.8169, -48.1069),
    'samambaia': (-15.8831, -48.0750),
    'planaltina': (-15.6175, -47.6508),
    'gama': (-16.0133, -48.0625),
    'sobradinho': (-15.6531, -47.7856),
    'rorainópolis': (0.9399, -60.4286), 'rorainopolis': (0.9399, -60.4286),
    'parintins': (-2.6278, -56.7358),
    'itacoatiara': (-3.1436, -58.4442),
    'tefé': (-3.3700, -64.7100), 'tefe': (-3.3700, -64.7100),
    'oiapoque': (3.8442, -51.8333),
    'laranjal do jari': (-0.8040, -52.4605),
    'cacoal': (-11.4339, -61.4475),
    'vilhena': (-12.7408, -60.1467),
    'guajará-mirim': (-10.7833, -65.3500), 'guajara-mirim': (-10.7833, -65.3500),
    'feijó': (-8.1700, -70.3500), 'feijo': (-8.1700, -70.3500),
    'tarauacá': (-8.1667, -70.7667), 'tarauaca': (-8.1667, -70.7667),
    'sena madureira': (-9.0667, -68.6667),
    'xapuri': (-10.6500, -68.5000),
    'brasiléia': (-11.0167, -68.7500), 'brasileia': (-11.0167, -68.7500),
    'caracaraí': (1.8167, -61.1333), 'caracarai': (1.8167, -61.1333),
    'pacaraima': (4.4800, -61.1500),
    'alto alegre': (2.9906, -61.3119),
    'mucajaí': (2.4519, -60.9267), 'mucajai': (2.4519, -60.9267),
}


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    R   = 6371.0
    p1  = math.radians(lat1)
    p2  = math.radians(lat2)
    dp  = math.radians(lat2 - lat1)
    dl  = math.radians(lon2 - lon1)
    a   = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * R * math.asin(math.sqrt(a)))


def _travel_time(km: int) -> str:
    if km < 2:
        return 'Sua cidade'
    total_min = int(km / 80 * 60)
    h, m = divmod(total_min, 60)
    return f'{h}h{m:02d}' if h else f'{m}min'


def _city_key(name: str) -> str:
    return name.lower().split('/')[0].strip()


def _add_distances(cargos: list, user_city: str) -> list:
    if not user_city:
        return cargos
    user_key   = _city_key(user_city)
    user_coord = _COORDS.get(user_key)
    for cargo in cargos:
        for c in cargo.get('cidades', []):
            key  = _city_key(c.get('cidade', ''))
            coord = _COORDS.get(key)
            if user_coord and coord:
                km = _haversine(*user_coord, *coord)
                c['distancia_km']   = km
                c['tempo_estimado'] = _travel_time(km)
    return cargos


# ── AI: compatibility analysis ─────────────────────────────────────────────────

_COMPAT_SYSTEM = (
    'Você é especialista em análise de editais de concursos públicos brasileiros. '
    'Retorne SOMENTE JSON válido, sem markdown nem explicações.'
)

_COMPAT_PROMPT = """\
PERFIL DO CANDIDATO:
{profile}

REGRAS DE COMPATIBILIDADE:
- Inclua cargos onde o candidato PODE se inscrever com sua escolaridade atual.
- Para cargos com formação específica, verifique formação acadêmica compatível.
- Inclua cargos de nível INFERIOR à escolaridade do candidato.
- Em caso de dúvida sobre compatibilidade, INCLUA o cargo.
- Busque vagas em TODAS as seções: tabelas principais, Anexo I, Anexo II, retificações e texto corrido.
- Retificações têm PRECEDÊNCIA sobre o edital original — use sempre o valor mais recente.
- Some vagas de todas as cotas (AC + PcD + cotas raciais) para obter vagas_total.

Retorne um JSON com esta estrutura exata:
{{
  "orgao": "nome completo do órgão",
  "concurso": "título/número do concurso",
  "banca": "banca organizadora",
  "cargos": [
    {{
      "cargo": "nome exato do cargo",
      "escolaridade": "escolaridade exigida",
      "requisitos": "outros requisitos ou null",
      "salario": "R$ X.XXX,XX ou null",
      "carga_horaria": "Xh semanais ou null",
      "vagas_total": 10,
      "cidades": [
        {{ "cidade": "nome", "estado": "UF", "vagas": 5 }}
      ]
    }}
  ]
}}

EDITAL:
{edital}
"""


def _parse_json(content: str) -> dict:
    content = content.strip()
    if content.startswith('```'):
        parts = content.split('```')
        content = parts[1] if len(parts) > 1 else content
        if content.startswith('json\n'):
            content = content[5:]
        content = content.strip().rstrip('`').strip()
    return json.loads(content)


def _analyze_edital(edital_text: str, profile_text: str) -> dict:
    client = _deepseek_client()
    prompt = _COMPAT_PROMPT.format(
        profile=profile_text,
        edital=edital_text[:150_000],
    )
    resp = client.chat.completions.create(
        model='deepseek-chat',
        messages=[
            {'role': 'system', 'content': _COMPAT_SYSTEM},
            {'role': 'user',   'content': prompt},
        ],
        temperature=0.1,
        max_tokens=4096,
    )
    return _parse_json(resp.choices[0].message.content)


# ── IA: saudação inicial ─────────────────────────────────────────────────────────

_GREETING_SYSTEM = (
    'Você é o Nexus AI, assistente especializado em concursos públicos. '
    'Apresente os resultados de forma natural, amigável e direta. '
    'Máximo 3 parágrafos curtos. Sem markdown. Não use travessão (-) nas respostas.'
)

_GREETING_PROMPT = """\
Análise concluída. Dados:
Órgão: {orgao}
Concurso: {concurso}
Banca: {banca}
Cargos compatíveis encontrados: {n_cargos}
Lista: {cargos_list}
Cidade do candidato: {user_city}

Apresente os resultados de forma conversacional. Mencione quantos cargos foram encontrados,\
 destaque o mais vantajoso (maior salário ou mais vagas). Se houver cidade próxima do candidato,\
 mencione. Convide a fazer perguntas sobre o edital."""


def _generate_greeting(result: dict, user_city: str) -> str:
    try:
        client = _deepseek_client()
        cargos = result.get('cargos', [])
        names  = ', '.join(c.get('cargo', '') for c in cargos[:5])
        resp   = client.chat.completions.create(
            model='deepseek-chat',
            messages=[
                {'role': 'system', 'content': _GREETING_SYSTEM},
                {'role': 'user',   'content': _GREETING_PROMPT.format(
                    orgao=result.get('orgao', 'Não identificado'),
                    concurso=result.get('concurso', 'Não identificado'),
                    banca=result.get('banca', 'Não identificada'),
                    n_cargos=len(cargos),
                    cargos_list=names or 'nenhum compatível',
                    user_city=user_city or 'Não informada',
                )},
            ],
            temperature=0.4,
            max_tokens=400,
        )
        return resp.choices[0].message.content.strip()
    except Exception:
        cargos = result.get('cargos', [])
        n = len(cargos)
        if not n:
            return 'Analisei o edital, mas não encontrei cargos compatíveis com seu perfil atual.'
        names = ', '.join(c.get('cargo', '') for c in cargos[:3])
        return (
            f'Analisei o edital e encontrei {n} cargo{"s" if n > 1 else ""} '
            f'compatível{"is" if n > 1 else ""} com seu perfil: {names}.\n\n'
            'Posso responder qualquer dúvida sobre o edital, cargos, disciplinas, '
            'cronograma ou estratégias de estudo. Também posso criar um simulado '
            'personalizado para qualquer um desses cargos. Qual é sua dúvida?'
        )


# ── IA: chat ─────────────────────────────────────────────────────────────────────

_CHAT_SYSTEM = """\
Você é o Nexus AI, assistente especializado em concursos públicos brasileiros.

CONTEXTO DO EDITAL ANALISADO:
Órgão: {orgao}
Concurso: {concurso}
Banca: {banca}
Cargos compatíveis: {cargos_summary}
Cidade do candidato: {user_city}

TRECHO DO EDITAL (para consulta):
---
{edital_excerpt}
---

INSTRUÇÕES:
- Responda com base no edital e informações fornecidas.
- Se a informação não estiver no edital, diga isso claramente.
- Seja objetivo, claro e amigável.
- Sugira criar um simulado quando for contextualmente apropriado (não em toda mensagem).
- Se o usuário aceitar criar simulado, diga que vai mostrar as opções de cargo.
- Responda em português de forma conversacional e natural.
- Nunca use travessão (-) nas respostas. Use vírgula, dois pontos ou ponto quando necessário.
"""


def _chat_response(session: dict, user_message: str) -> str:
    client  = _deepseek_client()
    cargos  = session.get('cargos', [])
    summary = '; '.join(
        f'{c.get("cargo")} - {c.get("salario") or "salário N/A"}, '
        f'{c.get("vagas_total") or "?"} vagas, {c.get("carga_horaria") or "CH N/A"}'
        for c in cargos[:8]
    )
    system = _CHAT_SYSTEM.format(
        orgao          = session.get('orgao', 'N/A'),
        concurso       = session.get('concurso', 'N/A'),
        banca          = session.get('banca', 'N/A'),
        cargos_summary = summary or 'Nenhum cargo compatível',
        user_city      = session.get('user_city', 'Não informada'),
        edital_excerpt = session.get('edital_text', '')[:8000],
    )

    history  = session.get('history', [])
    messages = [{'role': 'system', 'content': system}]
    messages.extend(history[-14:])
    messages.append({'role': 'user', 'content': user_message})

    resp = client.chat.completions.create(
        model='deepseek-chat',
        messages=messages,
        temperature=0.4,
        max_tokens=1024,
    )
    return resp.choices[0].message.content.strip()


# ═══════════════════════════════════════════════════════════════════════════════
# POST /analisar/
# ═══════════════════════════════════════════════════════════════════════════════

class EditalAnalisarView(APIView):
    """
    Recebe um ou mais PDFs do edital, analisa com IA levando em conta o perfil
    do usuário e retorna session_id + cargos compatíveis + mensagem inicial.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        edital_files, err = _validate_pdfs(request)
        if err:
            return err

        try:
            edital_text = _extract_pdfs_text(edital_files)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=400)

        profile_text = _build_profile_text(request.user)

        user_city = ''
        try:
            p = request.user.profile
            user_city = f'{p.city}/{p.state}' if p.city and p.state else p.city or ''
        except Exception:
            pass

        try:
            result = _analyze_edital(edital_text, profile_text)
        except Exception as exc:
            return Response(
                {'detail': f'Erro ao analisar o edital: {exc}'},
                status=500,
            )

        result['cargos'] = _add_distances(result.get('cargos', []), user_city)

        greeting = _generate_greeting(result, user_city)

        session_id = str(uuid.uuid4())
        cache.set(_session_key(session_id), {
            'user_id':    str(request.user.pk),
            'orgao':      result.get('orgao', ''),
            'concurso':   result.get('concurso', ''),
            'banca':      result.get('banca', ''),
            'cargos':     result.get('cargos', []),
            'user_city':  user_city,
            'edital_text': edital_text[:20000],
            'history':    [],
        }, _SESSION_TTL)

        return Response({
            'session_id':      session_id,
            'orgao':           result.get('orgao', ''),
            'concurso':        result.get('concurso', ''),
            'banca':           result.get('banca', ''),
            'cargos':          result.get('cargos', []),
            'initial_message': greeting,
        })


# ═══════════════════════════════════════════════════════════════════════════════
# POST /analisar/<session_id>/chat/
# ═══════════════════════════════════════════════════════════════════════════════

class EditalChatView(APIView):
    """Chat conversacional sobre o edital já analisado."""
    permission_classes = [IsAuthenticated]

    def post(self, request, session_id):
        session = _get_session(session_id, request.user.pk)
        if not session:
            return Response({'detail': 'Sessão não encontrada ou expirada.'}, status=404)

        message = (request.data.get('message') or '').strip()
        if not message:
            return Response({'detail': 'Mensagem obrigatória.'}, status=400)

        try:
            reply = _chat_response(session, message)
        except Exception as exc:
            return Response({'detail': f'Erro ao processar: {exc}'}, status=500)

        history = session.get('history', [])
        history.append({'role': 'user',      'content': message})
        history.append({'role': 'assistant', 'content': reply})
        session['history'] = history[-20:]
        cache.set(_session_key(session_id), session, _SESSION_TTL)

        return Response({'reply': reply})
