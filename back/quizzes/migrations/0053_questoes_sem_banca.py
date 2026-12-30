"""Toda pergunta sem banca recebe uma (Danilo, 29/12/2026).

Banca real só quando a origem mostra com segurança:
- prova do ENEM (no concurso ou no começo do enunciado): INEP;
- outra pergunta do mesmo concurso e ano tem banca, e é uma só: a mesma.
As demais ficam com a banca do próprio sistema, NEXUSAI (confirmado por ele).
Quem também não tinha concurso nem ano recebe NEXUS e 2026 (Danilo, 30/12/2026).
Em Atualidades o ano fica vazio: o simulado só usa as recentes, e 2026 faria uma
questão antiga passar por nova.
A Auditoria registra quantas foram para cada banca e quantas ganharam concurso e ano.
"""
import re
from collections import Counter, defaultdict

from django.db import migrations

_ENEM_CONCURSO = re.compile(r'\bENEM\b', re.IGNORECASE)
_ENEM_ENUNCIADO = re.compile(r'^\W*ENEM\W+(?:19|20)\d\d\b', re.IGNORECASE)
_LOTE = 1000
CONCURSO_NEXUS, ANO_NEXUS = 'NEXUS', 2026


def _banca_nexus(apps):
    Banca = apps.get_model('quizzes', 'Banca')
    ScoringRule = apps.get_model('quizzes', 'ScoringRule')
    todas = Banca._base_manager.filter(name__istartswith='nexus').order_by('created_at')
    obj = todas.filter(deleted_at__isnull=True).order_by('-is_active', 'created_at').first() or todas.first()
    if obj is None:
        return Banca.objects.create(
            name='NEXUSAI', slug='nexusai', sigla='NEXUS',
            scoring_rule=ScoringRule.objects.filter(name='Padrão').first(),
        )
    if obj.deleted_at is not None:
        Banca._base_manager.filter(pk=obj.pk).update(deleted_at=None, is_active=True)
    return obj


def preencher_concurso_e_ano(questoes):
    """Só mexe nas que não têm concurso nem ano. Devolve (alteradas, sem ano por serem de Atualidades)."""
    vazias = questoes.filter(concurso='', ano__isnull=True)
    atualidades = vazias.filter(discipline__name__icontains='atualidade').update(concurso=CONCURSO_NEXUS)
    # As de Atualidades já têm concurso aqui, então ficam fora
    return atualidades + vazias.update(concurso=CONCURSO_NEXUS, ano=ANO_NEXUS), atualidades


def preencher(apps, schema_editor):
    from quizzes.unicidade import chave_nome

    Banca = apps.get_model('quizzes', 'Banca')
    Question = apps.get_model('quizzes', 'Question')
    AuditLog = apps.get_model('accounts', 'AuditLog')
    ativas = Question._base_manager.filter(deleted_at__isnull=True)
    sem_banca = list(ativas.filter(banca__isnull=True).values_list('pk', 'text', 'concurso', 'ano'))
    if not sem_banca:
        return

    inep = Banca._base_manager.filter(deleted_at__isnull=True, sigla__iexact='INEP').first()
    da_prova = defaultdict(set)
    com_banca = (
        ativas.filter(banca__isnull=False, banca__deleted_at__isnull=True, ano__isnull=False).exclude(concurso='')
        .annotate(_concurso=chave_nome('concurso')).values_list('_concurso', 'ano', 'banca_id').distinct()
    )
    for concurso, ano, banca_id in com_banca:
        da_prova[concurso, ano].add(banca_id)
    chaves = dict(
        ativas.filter(banca__isnull=True).annotate(_concurso=chave_nome('concurso')).values_list('pk', '_concurso')
    )

    destino, nexus = defaultdict(list), None
    for pk, texto, concurso, ano in sem_banca:
        if inep and (_ENEM_CONCURSO.search(concurso or '') or _ENEM_ENUNCIADO.search(texto or '')):
            destino[inep.pk].append(pk)
            continue
        bancas = da_prova.get((chaves.get(pk), ano), set()) if concurso and ano else set()
        if len(bancas) == 1:
            destino[next(iter(bancas))].append(pk)
            continue
        nexus = nexus or _banca_nexus(apps)
        destino[nexus.pk].append(pk)

    totais = Counter()
    com_2026 = atualidades = 0
    for banca_id, pks in destino.items():
        for i in range(0, len(pks), _LOTE):
            totais[banca_id] += Question._base_manager.filter(pk__in=pks[i:i + _LOTE], banca__isnull=True).update(
                banca_id=banca_id)
            if nexus and banca_id == nexus.pk:
                alteradas, sem_ano = preencher_concurso_e_ano(
                    Question._base_manager.filter(pk__in=pks[i:i + _LOTE], banca_id=banca_id))
                com_2026 += alteradas - sem_ano
                atualidades += sem_ano
    nomes = dict(Banca._base_manager.filter(pk__in=totais).values_list('pk', 'name'))
    resumo = ', '.join(f'{nomes[pk]}: {n}' for pk, n in totais.most_common())
    resumo += (f'. Também sem concurso e sem ano: {com_2026} com concurso {CONCURSO_NEXUS} e ano {ANO_NEXUS}, '
               f'{atualidades} de Atualidades só com o concurso')
    AuditLog.objects.create(
        user_name='Sistema', action='question_updated', module='perguntas',
        details=f'Perguntas sem banca receberam uma. {resumo}',
    )
    print(f'\n  [0053] Perguntas sem banca preenchidas. {resumo}')


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0052_bancas_e_questoes_unicas'),
        ('accounts', '0038_acentos_nos_textos'),
    ]

    operations = [
        migrations.RunPython(preencher, migrations.RunPython.noop),
    ]
