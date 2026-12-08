"""Limpeza pedida pelo Danilo (07/12/2026), só em PRODUÇÃO.

Questões importadas do ENEM vieram com a página inteira (enunciado e
alternativas) como imagem. Decisão: "remova as questões com imagens, ajeite
tudo e cadastre de novo" + apagar todos os simulados.

- Toda questão com imagem (no enunciado ou em alguma alternativa), ativa ou
  já excluída, é apagada FISICAMENTE do banco (pedido do Danilo: "exclusão
  física"), com alternativas, respostas e vínculos (CASCADE) e os arquivos
  de imagem do volume. Não tem volta.
- Se ela já tem o enunciado e todas as alternativas escritos em texto, é
  recadastrada como questão nova, só texto (mesmos metadados, tags e
  alternativas, sem imagem). Questão só de texto não leva imagem.
- Sem texto suficiente, só é apagada.

- Simulados: exclusão lógica (deleted_at), restaurável pelo horário do log.
- Não roda em DEBUG (dev local) nem em homologação (ENVIRONMENT=homologation).
"""
import os

from django.conf import settings
from django.core.files.storage import default_storage
from django.db import migrations
from django.db.models import Q
from django.utils import timezone

APAGAR_SIMULADOS = True
MIN_CHARS_ENUNCIADO = 80

_CAMPOS_FORA = {'id', 'image', 'created_at', 'updated_at', 'deleted_at'}


def _ambiente_producao() -> bool:
    if settings.DEBUG:
        return False
    return os.environ.get('ENVIRONMENT', 'production').lower() not in {
        'homologation', 'hml', 'staging', 'development', 'dev', 'test',
    }


def limpar(apps, schema_editor):
    if not _ambiente_producao():
        return

    Question = apps.get_model('quizzes', 'Question')
    Option = apps.get_model('quizzes', 'Option')
    Quiz = apps.get_model('quizzes', 'Quiz')

    agora = timezone.now()

    # _base_manager: traz também as já excluídas (o manager padrão do app as esconde).
    ids_opcao = (
        Option._base_manager
        .exclude(Q(image='') | Q(image__isnull=True))
        .values_list('question_id', flat=True)
    )
    com_imagem = Question._base_manager.filter(
        ~(Q(image='') | Q(image__isnull=True)) | Q(id__in=list(ids_opcao)),
    )
    ids_questoes = sorted(com_imagem.values_list('id', flat=True))
    ativas = Question._base_manager.filter(deleted_at__isnull=True)

    ids_simulados = []
    if APAGAR_SIMULADOS:
        simulados = Quiz.objects.filter(deleted_at__isnull=True)
        ids_simulados = sorted(simulados.values_list('id', flat=True))

    total_ativas = ativas.count()

    # Recadastra como texto as que já têm enunciado e alternativas escritos
    recadastradas = []
    for q in Question._base_manager.filter(id__in=ids_questoes, deleted_at__isnull=True):
        opcoes = list(
            Option._base_manager.filter(question_id=q.id, deleted_at__isnull=True).order_by('order_index'),
        )
        texto_ok = len((q.text or '').strip()) >= MIN_CHARS_ENUNCIADO
        opcoes_ok = len(opcoes) >= 2 and all((o.text or '').strip() for o in opcoes)
        if not (texto_ok and opcoes_ok):
            continue
        dados = {
            f.attname: getattr(q, f.attname)
            for f in Question._meta.concrete_fields
            if f.name not in _CAMPOS_FORA
        }
        nova = Question._base_manager.create(**dados)
        nova.tags.set(q.tags.all())
        Option._base_manager.bulk_create([
            Option(question_id=nova.id, text=o.text, is_correct=o.is_correct, order_index=o.order_index)
            for o in opcoes
        ])
        recadastradas.append((q.id, nova.id))

    arquivos = [n for n in Question._base_manager.filter(id__in=ids_questoes).values_list('image', flat=True) if n]
    arquivos += [n for n in Option._base_manager.filter(question_id__in=ids_questoes).values_list('image', flat=True) if n]

    Question._base_manager.filter(id__in=ids_questoes).delete()
    Quiz.objects.filter(id__in=ids_simulados).update(deleted_at=agora)

    apagados = 0
    for nome in set(arquivos):
        try:
            default_storage.delete(nome)
            apagados += 1
        except Exception:  # noqa: BLE001 - arquivo já sumido não impede a limpeza
            pass

    print(
        f'\n[limpeza-imagens] deleted_at={agora.isoformat()} '
        f'questoes_ativas_antes={total_ativas} '
        f'questoes_com_imagem_apagadas_fisicamente={len(ids_questoes)} '
        f'arquivos_de_imagem_apagados={apagados} '
        f'recadastradas_em_texto={len(recadastradas)} '
        f'simulados_apagados={len(ids_simulados)}\n'
        f'[limpeza-imagens] antiga->nova={[(str(a), str(b)) for a, b in recadastradas]}\n'
        f'[limpeza-imagens] ids_questoes={ids_questoes}\n'
        f'[limpeza-imagens] ids_simulados={ids_simulados}',
    )


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0046_textos_caixa_alta'),
        # Tabelas que apontam para Question (CASCADE feito pelo Django)
        ('agents', '0004_alter_agentfeedback_options_alter_agentjob_options_and_more'),
        ('live_quiz', '0010_late_join_e_nome_maiusculo'),
    ]

    operations = [
        migrations.RunPython(limpar, migrations.RunPython.noop),
    ]
