"""Tira as alternativas que ficaram coladas no enunciado (Danilo, 09/12/2026).

Algumas questões do banco (importação por IA e gerador de simulados) foram
salvas com "(A) ... (B) ..." no fim do enunciado. Corta o enunciado no
marcador da alternativa A só quando todas as alternativas da questão estão
ali, em ordem e com o mesmo texto (ver quizzes/enunciado.py). Só o texto do
enunciado muda; alternativas, respostas e vínculos ficam iguais. O texto
antigo vai para o log da migração.
"""
import logging

from django.db import migrations

logger = logging.getLogger(__name__)


def limpar(apps, schema_editor):
    from quizzes.enunciado import remover_alternativas_do_enunciado

    Question = apps.get_model('quizzes', 'Question')
    Option = apps.get_model('quizzes', 'Option')

    alteradas = 0
    qs = Question._base_manager.filter(text__iregex=r'[\(\[]?\s*a\s*[\)\]\.\-:]').only('id', 'text')
    for q in qs.iterator(chunk_size=500):
        opcoes = list(
            Option._base_manager
            .filter(question_id=q.id, deleted_at__isnull=True)
            .order_by('order_index')
            .values_list('text', flat=True)
        )
        novo = remover_alternativas_do_enunciado(q.text, opcoes)
        if novo != q.text:
            logger.warning('[0048] Questão %s: enunciado antigo=%r', q.id, q.text)
            Question._base_manager.filter(pk=q.pk).update(text=novo)
            alteradas += 1
    print(f'\n  [0048] Enunciados sem alternativas: {alteradas} questão(ões) corrigida(s).')


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0047_limpar_questoes_imagem_prod'),
    ]

    operations = [
        migrations.RunPython(limpar, migrations.RunPython.noop),
    ]
