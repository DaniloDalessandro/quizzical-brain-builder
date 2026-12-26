"""
API da importação de questões em lote.

Todas as rotas exigem a permissão add_question, a mesma do cadastro manual.
Criar disciplina, banca ou tag pela importação exige também manage_catalog,
como nas telas desses cadastros.
"""
import uuid

from django.db.models import Exists, OuterRef
from django.http import HttpResponse
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import perm_required, user_has_perm

from .importacao_arquivos import ArquivoInvalido, ler_arquivo, modelo_json, modelo_xlsx, relatorio_csv
from .importacao_questoes import (
    FalhaAoGravar, ImportacaoRecusada, analisar, desfazer, importar, questoes_em_uso,
)
from .models import ImportacaoQuestoes
from .views import _is_admin

_TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
_ITENS_POR_PAGINA = 10


class ImportacaoSerializer(serializers.ModelSerializer):
    status_nome     = serializers.CharField(source='get_status_display', read_only=True)
    criado_por_nome = serializers.SerializerMethodField()
    pode_desfazer   = serializers.SerializerMethodField()

    class Meta:
        model  = ImportacaoQuestoes
        fields = [
            'id', 'arquivo_nome', 'status', 'status_nome', 'total', 'total_inseridas',
            'total_ignoradas', 'total_erros', 'criados', 'criado_em', 'criado_por_nome', 'pode_desfazer',
        ]

    def get_criado_por_nome(self, obj):
        if obj.criado_por:
            return obj.criado_por.get_full_name() or obj.criado_por.email
        return None

    def get_pode_desfazer(self, obj):
        return obj.status == ImportacaoQuestoes.STATUS_CONCLUIDA and not getattr(obj, 'em_uso', False)


def _dados_da_analise(analise, user) -> dict:
    return {
        'totais': analise.totais,
        'faltantes': analise.nomes_faltantes,
        'pode_criar_faltantes': user_has_perm(user, 'manage_catalog'),
        'itens': [i.resumo() for i in analise.itens],
    }


def _verdadeiro(request, campo) -> bool:
    return str(request.data.get(campo, '')).strip().lower() in ('true', '1')


def _erro(mensagem, codigo=status.HTTP_400_BAD_REQUEST, **extra):
    return Response({'detail': str(mensagem), **extra}, status=codigo)


class _ImportacaoView(APIView):
    permission_classes = [perm_required('add_question')]
    parser_classes = [MultiPartParser, FormParser]

    def _arquivo_e_opcoes(self, request):
        """(arquivo, criar_faltantes, resposta de erro)."""
        arquivo = request.FILES.get('arquivo')
        if arquivo is None:
            return None, False, _erro('Envie o arquivo das questões.')
        criar = _verdadeiro(request, 'criar_faltantes')
        if criar and not user_has_perm(request.user, 'manage_catalog'):
            return None, False, _erro(
                'Você não tem permissão para criar disciplinas, bancas ou tags.', status.HTTP_403_FORBIDDEN,
            )
        return arquivo, criar, None

    def _da_pessoa(self, request):
        """Admin vê todas as importações; os demais, só as próprias."""
        qs = ImportacaoQuestoes.objects.select_related('criado_por__profile')
        return qs if _is_admin(request.user) else qs.filter(criado_por=request.user)


class ImportacaoPreviaView(_ImportacaoView):
    """POST /api/simulados/questions/importacoes/previa/ - não grava nada."""

    def post(self, request):
        arquivo, criar, erro = self._arquivo_e_opcoes(request)
        if erro:
            return erro
        try:
            analise = analisar(ler_arquivo(arquivo), criar)
        except ArquivoInvalido as exc:
            return _erro(exc)
        return Response(_dados_da_analise(analise, request.user))


class ImportacaoListCreateView(_ImportacaoView):
    """
    GET  /api/simulados/questions/importacoes/ - histórico
    POST /api/simulados/questions/importacoes/ - confirma (arquivo, chave, criar_faltantes, somente_validas)
    """

    def get(self, request):
        try:
            pagina = max(1, int(request.query_params.get('page') or 1))
        except ValueError:
            return _erro('Página inválida.')
        qs = self._da_pessoa(request)
        inicio = (pagina - 1) * _ITENS_POR_PAGINA
        itens = (
            qs.defer('relatorio')
            .annotate(em_uso=Exists(questoes_em_uso().filter(importacao=OuterRef('pk'))))
            .order_by('-criado_em', 'id')[inicio:inicio + _ITENS_POR_PAGINA]
        )
        return Response({
            'count': qs.count(),
            'page_size': _ITENS_POR_PAGINA,
            'results': ImportacaoSerializer(itens, many=True).data,
        })

    def post(self, request):
        arquivo, criar, erro = self._arquivo_e_opcoes(request)
        if erro:
            return erro
        try:
            chave = uuid.UUID(str(request.data.get('chave', '')))
        except ValueError:
            return _erro('Envie a chave da importação.')
        try:
            importacao, nova = importar(
                arquivo, request.user, chave,
                criar_faltantes=criar, somente_validas=_verdadeiro(request, 'somente_validas'),
            )
        except ArquivoInvalido as exc:
            return _erro(exc)
        except ImportacaoRecusada as exc:
            previa = _dados_da_analise(exc.analise, request.user) if exc.analise else None
            return _erro(exc, status.HTTP_409_CONFLICT, previa=previa)
        except FalhaAoGravar as exc:
            return _erro(exc, status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(
            ImportacaoSerializer(importacao).data,
            status=status.HTTP_201_CREATED if nova else status.HTTP_200_OK,
        )


class ImportacaoModeloView(_ImportacaoView):
    """GET /api/simulados/questions/importacoes/modelo/?tipo=xlsx|json"""

    def get(self, request):
        if request.query_params.get('tipo') == 'json':
            conteudo, tipo, nome = modelo_json(), 'application/json', 'modelo-questoes.json'
        else:
            conteudo, tipo, nome = modelo_xlsx(), _TIPO_XLSX, 'modelo-questoes.xlsx'
        return _download(conteudo, tipo, nome)


class ImportacaoRelatorioView(_ImportacaoView):
    """GET /api/simulados/questions/importacoes/{id}/relatorio/ - .csv com o resultado de cada linha"""

    def get(self, request, pk):
        importacao = self._da_pessoa(request).filter(pk=pk).first()
        if importacao is None:
            return _erro('Importação não encontrada.', status.HTTP_404_NOT_FOUND)
        return _download(relatorio_csv(importacao.relatorio), 'text/csv; charset=utf-8', 'relatorio-importacao.csv')


class ImportacaoDesfazerView(_ImportacaoView):
    """POST /api/simulados/questions/importacoes/{id}/desfazer/"""

    def post(self, request, pk):
        if not self._da_pessoa(request).filter(pk=pk).exists():
            return _erro('Importação não encontrada.', status.HTTP_404_NOT_FOUND)
        try:
            importacao = desfazer(pk, request.user)
        except ImportacaoRecusada as exc:
            return _erro(exc, status.HTTP_409_CONFLICT)
        return Response(ImportacaoSerializer(importacao).data)


def _download(conteudo: bytes, tipo: str, nome: str) -> HttpResponse:
    resposta = HttpResponse(conteudo, content_type=tipo)
    resposta['Content-Disposition'] = f'attachment; filename="{nome}"'
    resposta['X-Content-Type-Options'] = 'nosniff'
    return resposta
