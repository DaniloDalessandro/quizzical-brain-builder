"""Tira as bancas e perguntas repetidas que já existem (Danilo, 29/12/2026).

Prepara o banco para as constraints da 0052. Nada é apagado fisicamente:

- perguntas com o mesmo enunciado: fica uma (a ativa, a usada em simulado e a
  mais antiga têm preferência, nesta ordem) e as outras vão para a lixeira
  (deleted_at). Os simulados e as respostas que usavam a repetida continuam
  apontando para ela e funcionando;
- bancas com o mesmo nome: perguntas e simulados passam para a que fica. O
  simulado só muda de banca se a regra de pontuação for a mesma, para não
  alterar nota já dada.

Cada item excluído vira uma linha na Auditoria do sistema.
"""
from collections import defaultdict

from django.db import migrations
from django.db.models import Count, Q
from django.utils import timezone


def _grupos_repetidos(qs, chave):
    grupos = defaultdict(list)
    for pk, valor in qs.annotate(_chave=chave).values_list('pk', '_chave'):
        grupos[valor].append(pk)
    return [pks for pks in grupos.values() if len(pks) > 1]


def unir_bancas(apps, auditar):
    from quizzes.unicidade import chave_nome

    Banca = apps.get_model('quizzes', 'Banca')
    Question = apps.get_model('quizzes', 'Question')
    Quiz = apps.get_model('quizzes', 'Quiz')
    ativas = Banca._base_manager.filter(deleted_at__isnull=True)
    total = 0
    for pks in _grupos_repetidos(ativas, chave_nome()):
        bancas = list(Banca._base_manager.filter(pk__in=pks))
        usos = {
            b.pk: Question._base_manager.filter(banca_id=b.pk).count() + Quiz._base_manager.filter(banca_id=b.pk).count()
            for b in bancas
        }
        fica, *saem = sorted(bancas, key=lambda b: (not b.is_active, -usos[b.pk], b.created_at))
        for b in saem:
            Question._base_manager.filter(banca_id=b.pk).update(banca_id=fica.pk)
            if b.scoring_rule_id == fica.scoring_rule_id:
                Quiz._base_manager.filter(banca_id=b.pk).update(banca_id=fica.pk)
            Banca._base_manager.filter(pk=b.pk).update(deleted_at=timezone.now())
            auditar('question_updated', f'Banca repetida "{b.name}" ({b.pk}) unida a "{fica.name}" ({fica.pk})')
            total += 1
    return total


def excluir_questoes_repetidas(apps, auditar):
    from quizzes.unicidade import chave_enunciado

    Question = apps.get_model('quizzes', 'Question')
    ativas = Question._base_manager.filter(deleted_at__isnull=True)
    total = 0
    for pks in _grupos_repetidos(ativas, chave_enunciado()):
        questoes = list(
            Question._base_manager.filter(pk__in=pks)
            .annotate(simulados=Count('quiz_questions', filter=Q(quiz_questions__quiz__deleted_at__isnull=True)))
        )
        fica, *saem = sorted(questoes, key=lambda q: (not q.is_active, not q.simulados, q.created_at))
        for q in saem:
            Question._base_manager.filter(pk=q.pk).update(deleted_at=timezone.now())
            auditar('question_deleted', f'Pergunta repetida ({q.pk}), igual a {fica.pk}: {q.text[:200]}')
            total += 1
    return total


def limpar(apps, schema_editor):
    AuditLog = apps.get_model('accounts', 'AuditLog')

    def auditar(acao, detalhes):
        AuditLog.objects.create(user_name='Sistema', action=acao, module='perguntas', details=detalhes)

    bancas = unir_bancas(apps, auditar)
    questoes = excluir_questoes_repetidas(apps, auditar)
    print(f'\n  [0051] Repetidas: {bancas} banca(s) unida(s), {questoes} pergunta(s) excluída(s).')


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0050_importacao_questoes'),
        ('accounts', '0038_acentos_nos_textos'),
    ]

    operations = [
        migrations.RunPython(limpar, migrations.RunPython.noop),
    ]
