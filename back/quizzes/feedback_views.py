import os

from django.conf import settings as django_settings
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status

from accounts.permissions import perm_required
from .models import Quiz, Participation


def _get_deepseek_key() -> str:
    """Lê DEEPSEEK_API_KEY de todas as fontes possíveis."""
    # 1. Variável de ambiente do SO (definida antes de iniciar o servidor)
    key = os.environ.get('DEEPSEEK_API_KEY', '')
    if key:
        return key
    # 2. Django settings (carregada via python-decouple em settings.py)
    key = getattr(django_settings, 'DEEPSEEK_API_KEY', '')
    if key:
        return key
    # 3. Read .env directly as last resort
    try:
        base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        env_path = os.path.join(base, '.env')
        with open(env_path, encoding='utf-8', errors='replace') as f:
            for line in f:
                line = line.strip()
                if line.startswith('DEEPSEEK_API_KEY='):
                    return line.split('=', 1)[1].strip()
    except Exception:
        pass
    return ''


class UserPerformanceView(APIView):
    """GET /api/simulados/<quiz_id>/meu-desempenho/"""
    permission_classes = [perm_required('view_own_reports')]

    def get(self, request, quiz_id):
        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Simulado não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        participations = (
            Participation.objects
            .filter(quiz_id=quiz_id, user=request.user, completed=True)
            .prefetch_related(
                'answers__question__discipline',
                'answers__question__nature',
                'answers__selected_option',
            )
            .order_by('attempt_number')
        )

        parts_data = []
        for p in participations:
            answers_qs = list(p.answers.select_related('question__discipline', 'question__nature').all())
            time_secs  = int((p.end_time - p.start_time).total_seconds()) if p.end_time else None
            correct    = sum(1 for a in answers_qs if a.is_correct)
            wrong      = sum(1 for a in answers_qs if a.selected_option_id and not a.is_correct)
            answered   = len(answers_qs)
            unanswered = max(0, quiz.question_count - answered)
            pct        = round((p.score / p.total_points * 100) if p.total_points > 0 else 0, 1)

            answers_data = [
                {
                    'question_id':     str(a.question_id),
                    'question_text':   a.question.text[:300],
                    'discipline_name': a.question.discipline.name if a.question.discipline else None,
                    'nature_name':     a.question.nature.name     if a.question.nature     else None,
                    'is_correct':      a.is_correct,
                }
                for a in answers_qs
            ]

            parts_data.append({
                'id':              str(p.id),
                'attempt_number':  p.attempt_number,
                'score':           p.score,
                'total_points':    p.total_points,
                'percentage':      pct,
                'correct_count':   correct,
                'wrong_count':     wrong,
                'unanswered_count': unanswered,
                'time_seconds':    time_secs,
                'completed_at':    p.end_time,
                'answers':         answers_data,
            })

        return Response({
            'quiz': {
                'id':             str(quiz.id),
                'title':          quiz.title,
                'question_count': quiz.question_count,
                'nature_name':    quiz.nature.name if quiz.nature else None,
                'banca_name':     quiz.banca.name  if quiz.banca  else None,
                'disciplines':    [
                    {'name': d.discipline.name, 'question_count': d.question_count}
                    for d in quiz.quiz_disciplines.all()
                ],
            },
            'has_completed':   len(parts_data) > 0,
            'completed_count': len(parts_data),
            'participations':  parts_data,
        })


def _build_performance_summary(quiz_dict, participations):
    lines = [
        f'Simulado: {quiz_dict["title"]}',
        f'Total de questoes: {quiz_dict["question_count"]}',
    ]
    if quiz_dict.get('nature_name'):
        lines.append(f'Tipo/Natureza: {quiz_dict["nature_name"]}')
    if quiz_dict.get('banca_name'):
        lines.append(f'Banca: {quiz_dict["banca_name"]}')
    if quiz_dict.get('disciplines'):
        disc_str = ', '.join(
            f'{d["name"]} ({d["question_count"]}Q)' for d in quiz_dict['disciplines']
        )
        lines.append(f'Disciplinas: {disc_str}')

    lines.append(f'\nTotal de tentativas concluidas: {len(participations)}')

    disc_stats: dict = {}
    question_stats: dict = {}

    for p in participations:
        ts = p.get('time_seconds')
        time_str = f' | Tempo: {ts // 60}m {ts % 60}s' if ts else ''
        lines.append(
            f'\nTentativa #{p["attempt_number"]}: '
            f'Nota {p["score"]:g}/{p["total_points"]:g} ({p["percentage"]}%) | '
            f'Acertos: {p["correct_count"]} | Erros: {p["wrong_count"]} | '
            f'Em branco: {p["unanswered_count"]}{time_str}'
        )
        for a in p.get('answers', []):
            disc = a.get('discipline_name') or 'Sem disciplina'
            if disc not in disc_stats:
                disc_stats[disc] = {'correct': 0, 'total': 0}
            disc_stats[disc]['total']   += 1
            disc_stats[disc]['correct'] += 1 if a['is_correct'] else 0

            qid = a['question_id']
            if qid not in question_stats:
                question_stats[qid] = {
                    'text':      a['question_text'][:120],
                    'discipline': disc,
                    'correct':   0,
                    'attempts':  0,
                }
            question_stats[qid]['attempts'] += 1
            question_stats[qid]['correct']  += 1 if a['is_correct'] else 0

    if disc_stats:
        lines.append('\nDesempenho por disciplina:')
        for disc, s in sorted(
            disc_stats.items(),
            key=lambda x: x[1]['correct'] / x[1]['total'] if x[1]['total'] else 0,
        ):
            pct = round(s['correct'] / s['total'] * 100) if s['total'] else 0
            lines.append(f'  - {disc}: {pct}% de acertos ({s["correct"]}/{s["total"]})')

    always_wrong = [
        q for q in question_stats.values()
        if q['attempts'] > 1 and q['correct'] == 0
    ]
    if always_wrong:
        lines.append('\nQuestoes sempre erradas (nunca acertou em multiplas tentativas):')
        for q in always_wrong[:5]:
            lines.append(f'  - [{q["discipline"]}] {q["text"]}...')

    improved = [
        q for q in question_stats.values()
        if q['attempts'] > 1 and 0 < q['correct'] < q['attempts']
    ]
    if improved:
        lines.append('\nQuestoes com evolucao (acertou em tentativas recentes):')
        for q in improved[:3]:
            lines.append(f'  - [{q["discipline"]}] {q["text"]}...')

    return '\n'.join(lines)


class FeedbackChatView(APIView):
    """POST /api/simulados/<quiz_id>/feedback/"""
    permission_classes = [perm_required('view_own_reports')]

    def post(self, request, quiz_id):
        import requests as req

        message = (request.data.get('message') or '').strip()
        history = request.data.get('history') or []

        if not message:
            return Response({'detail': 'Mensagem vazia.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            quiz = (
                Quiz.objects
                .select_related('nature', 'banca')
                .prefetch_related('quiz_disciplines__discipline')
                .get(pk=quiz_id)
            )
        except Quiz.DoesNotExist:
            return Response({'detail': 'Simulado nao encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        participations = (
            Participation.objects
            .filter(quiz_id=quiz_id, user=request.user, completed=True)
            .prefetch_related('answers__question__discipline', 'answers__question__nature')
            .order_by('attempt_number')
        )

        if not participations.exists():
            return Response(
                {
                    'detail': (
                        'Realize pelo menos uma tentativa para receber '
                        'uma analise personalizada de desempenho.'
                    )
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        parts_list = []
        for p in participations:
            answers_raw = list(
                p.answers.select_related('question__discipline', 'question__nature').all()
            )
            time_secs  = int((p.end_time - p.start_time).total_seconds()) if p.end_time else None
            correct    = sum(1 for a in answers_raw if a.is_correct)
            wrong      = sum(1 for a in answers_raw if a.selected_option_id and not a.is_correct)
            answered   = len(answers_raw)
            unanswered = max(0, quiz.question_count - answered)
            pct        = round((p.score / p.total_points * 100) if p.total_points > 0 else 0, 1)

            parts_list.append({
                'attempt_number':  p.attempt_number,
                'score':           p.score,
                'total_points':    p.total_points,
                'percentage':      pct,
                'correct_count':   correct,
                'wrong_count':     wrong,
                'unanswered_count': unanswered,
                'time_seconds':    time_secs,
                'completed_at':    str(p.end_time),
                'answers': [
                    {
                        'question_id':     str(a.question_id),
                        'question_text':   a.question.text[:300],
                        'discipline_name': a.question.discipline.name if a.question.discipline else None,
                        'nature_name':     a.question.nature.name     if a.question.nature     else None,
                        'is_correct':      a.is_correct,
                    }
                    for a in answers_raw
                ],
            })

        quiz_dict = {
            'title':          quiz.title,
            'question_count': quiz.question_count,
            'nature_name':    quiz.nature.name if quiz.nature else None,
            'banca_name':     quiz.banca.name  if quiz.banca  else None,
            'disciplines': [
                {'name': d.discipline.name, 'question_count': d.question_count}
                for d in quiz.quiz_disciplines.all()
            ],
        }
        summary = _build_performance_summary(quiz_dict, parts_list)

        system_prompt = (
            'Voce e um coach e professor especialista em preparacao para concursos publicos, '
            'com anos de experiencia acompanhando candidatos em suas trajetorias de aprovacao.\n\n'
            'Analise os dados como um professor experiente que genuinamente quer ajudar o candidato a evoluir: '
            'seja amigavel, motivador, profissional e educacional.\n\n'
            'TOM E ESTILO:\n'
            '- Reconheca o esforco e celebre os avancoes, mesmo que pequenos\n'
            '- Em vez de "seu desempenho esta abaixo", diga "ha uma otima oportunidade de evolucao aqui"\n'
            '- Use os dados reais mas enquadre sempre de forma construtiva e humana\n'
            '- Cada recomendacao deve responder: qual e o proximo passo mais importante?\n'
            '- Transmita confianca de que a aprovacao e alcancavel com o esforco certo\n\n'
            'ESTRUTURA OBRIGATORIA (use exatamente estas secoes, nesta ordem):\n'
            '## Diagnostico Geral\n'
            '## Pontos Fortes\n'
            '## Pontos Criticos\n'
            '## O que Estudar Agora\n'
            '## Plano de Acao\n\n'
            'REGRAS TECNICAS:\n'
            '- Use os dados reais fornecidos: percentuais, disciplinas, evolucao entre tentativas\n'
            '- Seja especifico: cite disciplinas e percentuais concretos\n'
            '- Use **negrito** para destacar dados numericos importantes\n'
            '- Maximo de 5 bullets por secao para manter clareza\n'
            '- Linguagem clara e acessivel\n'
            '- O Plano de Acao segue o ciclo de estudos: nada de cronograma por dia da semana; '
            'use estudo reverso nas disciplinas abaixo de 75%, revisoes em 24 h, 7 dias e 30 dias '
            'e pratique sempre em simulados no NexusIA\n'
            '- Nao use emoji, nao assine o texto e nao comente o tempo de prova\n\n'
            f'DADOS DO CANDIDATO:\n{summary}'
        )

        messages = [{'role': 'system', 'content': system_prompt}]
        for h in (history or [])[-12:]:
            if h.get('role') in ('user', 'assistant') and h.get('content'):
                messages.append({'role': h['role'], 'content': h['content']})
        messages.append({'role': 'user', 'content': message})

        api_key = _get_deepseek_key()
        if not api_key:
            return Response(
                {'detail': 'DEEPSEEK_API_KEY não encontrada. Adicione ao arquivo .env e reinicie o servidor.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        try:
            resp = req.post(
                'https://api.deepseek.com/v1/chat/completions',
                headers={
                    'Authorization': f'Bearer {api_key}',
                    'Content-Type': 'application/json',
                },
                json={'model': 'deepseek-chat', 'messages': messages, 'max_tokens': 2048},
                timeout=90,
            )
            resp.raise_for_status()
            ai_text = resp.json()['choices'][0]['message']['content']
        except Exception as exc:
            return Response(
                {'detail': f'Erro ao contatar a IA: {exc}'},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({'response': ai_text})
