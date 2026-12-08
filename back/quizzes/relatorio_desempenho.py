"""Relatório de desempenho em PDF (dados estruturados).

GET /api/simulados/<quiz_id>/relatorio-desempenho/

Os números (notas, acertos por disciplina, evolução) saem do banco. A IA só
escreve o diagnóstico, os pontos fortes e críticos e dá o TÓPICO de cada
questão errada, deduzido pelo enunciado (o banco só guarda a disciplina).
Os próximos passos seguem o método do plano de estudo (estudo reverso,
revisão 24 h / 7 d / 30 d, simulados no NexusIA) e saem do código.
"""

import json
import logging
import re
import unicodedata

from django.core.cache import cache
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import perm_required
from .feedback_views import _get_deepseek_key
from .models import Participation, Quiz

logger = logging.getLogger(__name__)

CORTE_DOMINA = 75
CORTE_REVISAR = 60
MAX_TOPICOS = 8
CACHE_SEGUNDOS = 7 * 24 * 3600

_STOP = {'e', 'de', 'da', 'do', 'das', 'dos', 'a', 'o', 'em', 'no', 'na', 'para', 'com'}


def _tokens(nome: str) -> set:
    base = unicodedata.normalize('NFKD', nome or '').encode('ascii', 'ignore').decode().lower()
    return {t[:6] for t in re.findall(r'[a-z0-9]+', base) if t not in _STOP}


def casar_disciplina(nome: str, nomes_simulado: list) -> str:
    """Leva a disciplina gravada na questão para o nome usado no simulado.

    Ex.: "Raciocínio Lógico Matemático" e "Matemática e Raciocínio Lógico"
    viram uma disciplina só na tabela.
    """
    if not nome:
        return 'Sem disciplina'
    alvo = _tokens(nome)
    melhor, nota = None, 0.0
    for candidato in nomes_simulado:
        tk = _tokens(candidato)
        if not tk or not alvo:
            continue
        jac = len(alvo & tk) / len(alvo | tk)
        if jac > nota:
            melhor, nota = candidato, jac
    return melhor if melhor and nota >= 0.5 else nome


_MINUSC = {'a', 'o', 'e', 'da', 'de', 'do', 'das', 'dos', 'em', 'na', 'no', 'para', 'por', 'com'}


def nome_legivel(nome: str) -> str:
    """CAIXA ALTA do banco vira título dentro das frases (siglas ficam)."""
    if not nome or nome != nome.upper():
        return nome
    partes = []
    for i, w in enumerate(nome.lower().split()):
        if not re.search(r'[aeiouáéíóúâêôãõà]', w):
            partes.append(w.upper())
        elif i > 0 and w in _MINUSC:
            partes.append(w)
        else:
            partes.append(w[:1].upper() + w[1:])
    return ' '.join(partes)


def situacao(pct: int) -> str:
    if pct >= CORTE_DOMINA:
        return 'Domina'
    if pct >= CORTE_REVISAR:
        return 'Revisar'
    return 'Prioridade'


def _pct(score, total) -> int:
    return int(round(score / total * 100)) if total else 0


def _limpar_texto(texto: str, limite: int = 400) -> str:
    sem_tags = re.sub(r'<[^>]+>', ' ', texto or '')
    return ' '.join(sem_tags.split())[:limite]


def montar_dados(quiz, participacoes: list) -> dict:
    """Parte determinística do relatório (sem IA)."""
    nomes_simulado = [qd.discipline.name for qd in quiz.quiz_disciplines.all()]
    tentativas = []
    for p in participacoes:
        respostas = list(p.answers.all())
        tempo = int((p.end_time - p.start_time).total_seconds()) if p.end_time else None
        tentativas.append({
            'numero': p.attempt_number,
            'data': p.end_time.isoformat() if p.end_time else None,
            'acertos': sum(1 for a in respostas if a.is_correct),
            'questoes': quiz.question_count or len(respostas),
            'nota': _pct(p.score, p.total_points),
            'tempo_segundos': tempo,
        })

    ultima = participacoes[-1]
    por_disc: dict = {}
    erradas = []
    for a in ultima.answers.all():
        disc = casar_disciplina(
            a.question.discipline.name if a.question.discipline else '', nomes_simulado,
        )
        s = por_disc.setdefault(disc, {'acertos': 0, 'total': 0})
        s['total'] += 1
        s['acertos'] += 1 if a.is_correct else 0
        if not a.is_correct:
            erradas.append({'disciplina': disc, 'enunciado': _limpar_texto(a.question.text)})

    disciplinas = []
    for nome, s in por_disc.items():
        pct = _pct(s['acertos'], s['total'])
        disciplinas.append({**s, 'nome': nome, 'pct': pct, 'situacao': situacao(pct)})
    disciplinas.sort(key=lambda d: (-d['pct'], d['nome']))

    notas = [t['nota'] for t in tentativas]
    return {
        'simulado': {
            'titulo': quiz.title,
            'banca': quiz.banca.name if quiz.banca else None,
            'questoes': quiz.question_count,
            'disciplinas': len(nomes_simulado) or len(disciplinas),
        },
        'resumo': {
            'nota_ultima': notas[-1],
            'evolucao': notas[-1] - notas[0] if len(notas) > 1 else None,
            'media': int(round(sum(notas) / len(notas))),
            'tentativas': len(notas),
            'acertos_ultima': tentativas[-1]['acertos'],
            'questoes': tentativas[-1]['questoes'],
        },
        'tentativas': tentativas,
        'disciplinas': disciplinas,
        '_erradas': erradas,
    }


PROMPT_IA = """Voce analisa o resultado de um simulado de concurso publico para o relatorio em PDF do NexusIA.
Responda APENAS um JSON valido, sem markdown:
{"diagnostico": "3 a 4 frases", "pontos_fortes": ["..."], "pontos_criticos": ["..."], "topicos": [{"n": 1, "topico": "..."}]}

Regras:
- "topicos": para CADA questao errada (campo n), o topico do edital que ela cobra, deduzido pelo enunciado, em 2 a 6 palavras (ex.: "Regra de tres", "Crase", "Atos administrativos"). Questoes do mesmo assunto recebem exatamente o mesmo nome de topico.
- pontos_fortes e pontos_criticos: no maximo 3 itens cada, frases curtas e concretas, usando so os numeros dos dados.
- Nao invente numeros nem estatisticas. Nao comente o tempo de prova. Nao use emoji. Nao assine o texto.
- Toda pratica de questoes e feita em simulados no NexusIA; nunca sugira cronograma por dia da semana.
- Tom de professor: direto, construtivo, em portugues do Brasil."""


def _chamar_ia(dados: dict) -> dict | None:
    chave = _get_deepseek_key()
    if not chave:
        return None
    import requests

    entrada = {
        'simulado': dados['simulado'],
        'resumo': dados['resumo'],
        'disciplinas': [{k: d[k] for k in ('nome', 'acertos', 'total', 'pct')} for d in dados['disciplinas']],
        'questoes_erradas': [{'n': i + 1, **q} for i, q in enumerate(dados['_erradas'][:60])],
    }
    try:
        resp = requests.post(
            'https://api.deepseek.com/v1/chat/completions',
            headers={'Authorization': f'Bearer {chave}', 'Content-Type': 'application/json'},
            json={
                'model': 'deepseek-chat',
                'messages': [
                    {'role': 'system', 'content': PROMPT_IA},
                    {'role': 'user', 'content': json.dumps(entrada, ensure_ascii=False)},
                ],
                'response_format': {'type': 'json_object'},
                'temperature': 0.2,
                'max_tokens': 2048,
            },
            timeout=90,
        )
        resp.raise_for_status()
        conteudo = resp.json()['choices'][0]['message']['content']
        resultado = json.loads(conteudo)
        return resultado if isinstance(resultado, dict) else None
    except Exception:
        logger.exception('[relatorio-desempenho] falha na IA')
        return None


def _sem_emoji(texto) -> str:
    return re.sub(r'[\U0001F000-\U0001FAFF☀-➿️]', '', str(texto or '')).strip()


def aplicar_ia(dados: dict, ia: dict | None) -> dict:
    """Junta a resposta da IA aos dados e conta os erros por tópico."""
    ia = ia or {}
    erradas = dados.pop('_erradas', [])
    nomes = {}
    for item in ia.get('topicos') or []:
        try:
            n = int(item.get('n'))
        except (TypeError, ValueError, AttributeError):
            continue
        topico = _sem_emoji(item.get('topico'))[:80]
        if topico:
            nomes[n] = topico[:1].upper() + topico[1:]

    sit = {d['nome']: d['situacao'] for d in dados['disciplinas']}
    contagem: dict = {}
    for i, q in enumerate(erradas, start=1):
        chave = (q['disciplina'], nomes.get(i) or 'Revisar as questões erradas')
        contagem[chave] = contagem.get(chave, 0) + 1
    ordem = {'Prioridade': 0, 'Revisar': 1, 'Domina': 2}
    topicos = [
        {'disciplina': d, 'topico': t, 'erros': n, 'situacao': sit.get(d, 'Revisar')}
        for (d, t), n in contagem.items()
    ]
    topicos.sort(key=lambda x: (ordem.get(x['situacao'], 1), -x['erros'], x['topico']))
    dados['o_que_estudar'] = topicos[:MAX_TOPICOS]

    def _lista(chave):
        return [_sem_emoji(x) for x in (ia.get(chave) or []) if _sem_emoji(x)][:3]

    diag = _sem_emoji(ia.get('diagnostico'))
    if not diag:
        r = dados['resumo']
        diag = f"Você acertou {r['acertos_ultima']} de {r['questoes']} questões ({r['nota_ultima']}%) na última tentativa."
        fracas = [d['nome'] for d in dados['disciplinas'] if d['situacao'] == 'Prioridade']
        if fracas:
            diag += f" A prioridade agora é {', '.join(nome_legivel(f) for f in fracas)}."
    dados['diagnostico'] = diag
    dados['pontos_fortes'] = _lista('pontos_fortes')
    dados['pontos_criticos'] = _lista('pontos_criticos')
    dados['proximos_passos'] = proximos_passos(dados)
    return dados


def proximos_passos(dados: dict) -> list:
    abaixo = [d for d in sorted(dados['disciplinas'], key=lambda d: d['pct']) if d['pct'] < CORTE_DOMINA]
    passos = []
    if abaixo:
        foco = nome_legivel(abaixo[0]['nome'])
        tops = [t['topico'] for t in dados.get('o_que_estudar', []) if t['disciplina'] == abaixo[0]['nome']][:2]
        assunto = f"só de {' e '.join(t.lower() for t in tops)}" if tops else 'só nos pontos em que errou'
        passos.append(('Hoje', f'Estudo reverso em {foco}: veja a teoria {assunto} e feche com um simulado de 20 questões no NexusIA.'))
    else:
        passos.append(('Hoje', 'Todas as disciplinas estão acima de 75%. Avance no ciclo com teoria nova e um simulado no NexusIA.'))
    passos.append(('Em 24 h', 'Releia o caderno de erros desta prova antes da matéria nova.'))
    mix = [nome_legivel(d['nome']) for d in (abaixo[:2] or dados['disciplinas'][:2])]
    passos.append(('Em 7 dias', f"Simulado misto no NexusIA com 20 questões de {' e '.join(mix)}."))
    passos.append(('Em 30 dias', f'Refaça este simulado completo no NexusIA. Meta: {CORTE_DOMINA}% ou mais.'))
    return [{'quando': q, 'texto': t} for q, t in passos]


class RelatorioDesempenhoView(APIView):
    """GET /api/simulados/<quiz_id>/relatorio-desempenho/"""
    permission_classes = [perm_required('view_own_reports')]

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects.select_related('banca')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Simulado não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        participacoes = list(
            Participation.objects
            .filter(quiz_id=quiz_id, user=request.user, completed=True)
            .prefetch_related('answers__question__discipline')
            .order_by('attempt_number')
        )
        if not participacoes:
            return Response(
                {'detail': 'Faça pelo menos uma tentativa para gerar o relatório.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        chave = f'relatorio-desempenho:{participacoes[-1].id}:{len(participacoes)}'
        pronto = cache.get(chave)
        if pronto:
            return Response(pronto)

        dados = montar_dados(quiz, participacoes)
        ia = _chamar_ia(dados)
        dados = aplicar_ia(dados, ia)
        if ia:  # sem IA, tenta de novo no próximo download
            cache.set(chave, dados, CACHE_SEGUNDOS)
        return Response(dados)
