from contextlib import contextmanager

from rest_framework import serializers
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from .models import Quiz, Question, Option, Discipline, QuizNature, QuizQuestion, QuizDiscipline, QuizLocality, Tag, Banca, QuizInvite, Notification, UserQuizShortcut, GlobalNotice, ScoringRule
from .disciplina_generica import MENSAGEM_DISCIPLINA_GENERICA, nome_generico
from .enunciado import remover_alternativas_do_enunciado
from .unicidade import (
    BANCA_REPETIDA, CONSTRAINT_BANCA, CONSTRAINT_ENUNCIADO, ENUNCIADO_REPETIDO,
    bancas_com_nome, bancas_com_sigla, questoes_com_enunciado,
)


@contextmanager
def _repetido_vira_erro(constraint, campo, mensagem):
    """Dois cadastros iguais ao mesmo tempo: o banco barra o segundo com HTTP 400, não 500."""
    try:
        with transaction.atomic():
            yield
    except IntegrityError as exc:
        if constraint not in str(exc):
            raise
        raise serializers.ValidationError({campo: [mensagem]}) from exc


# ─── Option ───────────────────────────────────────────────────────────────────

class OptionSerializer(serializers.ModelSerializer):
    class Meta:
        model  = Option
        fields = ['id', 'text', 'image', 'is_correct', 'order_index']


class OptionCreateSerializer(serializers.ModelSerializer):
    # id: alternativa existente (edição); sem id cria uma nova.
    id             = serializers.UUIDField(required=False)
    text           = serializers.CharField(max_length=500, allow_blank=True, required=False, default='')
    # A figura vai num PATCH multipart logo depois (option_image_<id>).
    tem_imagem     = serializers.BooleanField(required=False, default=False, write_only=True)
    remover_imagem = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model  = Option
        fields = ['id', 'text', 'is_correct', 'order_index', 'tem_imagem', 'remover_imagem']


# ─── Question ─────────────────────────────────────────────────────────────────

class TagInlineSerializer(serializers.ModelSerializer):
    class Meta:
        model  = Tag
        fields = ['id', 'name', 'color']


class QuestionSerializer(serializers.ModelSerializer):
    options         = OptionSerializer(many=True, read_only=True)
    nature_name     = serializers.CharField(source='nature.name',     read_only=True, allow_null=True)
    nature_id       = serializers.UUIDField(source='nature.id',       read_only=True, allow_null=True)
    discipline_id   = serializers.UUIDField(source='discipline.id',   read_only=True, allow_null=True)
    discipline_name = serializers.CharField(source='discipline.name', read_only=True, allow_null=True)
    discipline_slug = serializers.CharField(source='discipline.slug', read_only=True, allow_null=True)
    banca_id        = serializers.UUIDField(source='banca.id',        read_only=True, allow_null=True)
    banca_name      = serializers.CharField(source='banca.name',      read_only=True, allow_null=True)
    banca_sigla     = serializers.CharField(source='banca.sigla',     read_only=True, allow_null=True)
    tags            = TagInlineSerializer(many=True, read_only=True)
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = Question
        fields = [
            'id', 'text', 'image', 'type', 'is_active', 'points', 'order_index', 'options',
            'nature_id', 'nature_name',
            'discipline_id', 'discipline_name', 'discipline_slug',
            'banca_id', 'banca_name', 'banca_sigla',
            'concurso', 'ano',
            'tags',
            'created_at', 'updated_at', 'created_by_name', 'updated_by_name',
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None


class QuestionCreateSerializer(serializers.ModelSerializer):
    options    = OptionCreateSerializer(many=True)
    nature     = serializers.PrimaryKeyRelatedField(queryset=QuizNature.objects.filter(is_active=True))
    discipline = serializers.PrimaryKeyRelatedField(
        queryset=Discipline.objects.filter(is_active=True),
    )
    banca = serializers.PrimaryKeyRelatedField(
        queryset=Banca.objects.filter(is_active=True),
    )
    tags = serializers.PrimaryKeyRelatedField(
        queryset=Tag.objects.filter(is_active=True),
        many=True, required=False,
    )
    remover_imagem = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model  = Question
        fields = [
            'nature', 'discipline', 'banca', 'tags', 'concurso', 'ano',
            'text', 'type', 'is_active', 'order_index', 'options', 'remover_imagem',
        ]

    def validate_discipline(self, value):
        nome  = getattr(value, 'name', None) or getattr(value, 'nome', '')
        atual = getattr(getattr(self, 'instance', None), 'discipline_id', None)
        # A questão antiga que já está no bloco pode ser editada sem trocar a disciplina
        if nome_generico(nome) and (atual is None or getattr(value, 'pk', None) != atual):
            raise serializers.ValidationError(MENSAGEM_DISCIPLINA_GENERICA.format(nome=nome))
        return value

    def validate_options(self, value):
        existentes = set()
        if getattr(self, 'instance', None) is not None:
            existentes = {
                str(pk) for pk in self.instance.options.exclude(image='').exclude(image__isnull=True).values_list('pk', flat=True)
            }
        for o in value:
            o['text'] = (o.get('text') or '').strip()
            tem_figura = o.get('tem_imagem') or (
                o.get('id') and str(o['id']) in existentes and not o.get('remover_imagem')
            )
            if not o['text'] and not tem_figura:
                raise serializers.ValidationError('Cada alternativa precisa de texto ou de uma imagem.')
        if len(value) < 2:
            raise serializers.ValidationError('Adicione pelo menos 2 opções.')
        if not any(o.get('is_correct') for o in value):
            raise serializers.ValidationError('Marque ao menos uma opção como correta.')
        return value

    def validate_concurso(self, value):
        return (value or '').strip()

    def validate_ano(self, value):
        if value is None:
            return value
        limite = timezone.now().year + 1
        if value < 1950 or value > limite:
            raise serializers.ValidationError(f'Informe um ano entre 1950 e {limite}.')
        return value

    def validate(self, attrs):
        # O enunciado é comparado já sem as alternativas, como será salvo.
        if 'text' in attrs or 'options' in attrs:
            instance = getattr(self, 'instance', None)
            opcoes = attrs.get('options')
            if opcoes is None:
                opcoes = list(instance.options.all()) if instance else []
            texto = attrs['text'] if 'text' in attrs else getattr(instance, 'text', '')
            texto = remover_alternativas_do_enunciado(texto.strip(), opcoes)
            qs = questoes_com_enunciado(texto)
            if instance:
                qs = qs.exclude(pk=instance.pk)
            if qs.exists():
                raise serializers.ValidationError({'text': [ENUNCIADO_REPETIDO]})
            attrs['text'] = texto
        return attrs

    @staticmethod
    def _campos_opcao(opt, i):
        return {
            'text':        opt.get('text', ''),
            'is_correct':  opt.get('is_correct', False),
            'order_index': opt.get('order_index', i),
        }

    def create(self, validated_data):
        options_data = validated_data.pop('options')
        tags_data    = validated_data.pop('tags', [])
        validated_data.pop('remover_imagem', None)
        validated_data['points'] = 1
        with _repetido_vira_erro(CONSTRAINT_ENUNCIADO, 'text', ENUNCIADO_REPETIDO):
            question = Question.objects.create(**validated_data)
        question.tags.set(tags_data)
        for i, opt in enumerate(options_data):
            Option.objects.create(question=question, **self._campos_opcao(opt, i))
        return question

    def update(self, instance, validated_data):
        options_data = validated_data.pop('options', None)
        tags_data    = validated_data.pop('tags', None)
        if validated_data.pop('remover_imagem', False) and instance.image:
            instance.image = None
        validated_data['points'] = 1
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        with _repetido_vira_erro(CONSTRAINT_ENUNCIADO, 'text', ENUNCIADO_REPETIDO):
            instance.save()
        if tags_data is not None:
            instance.tags.set(tags_data)
        if options_data is not None:
            # Atualiza no lugar: apagar e recriar perdia as figuras e, pelo
            # CASCADE de UserAnswer.selected_option, as respostas já dadas.
            atuais = {str(o.pk): o for o in instance.options.all()}
            mantidas = set()
            for i, opt in enumerate(options_data):
                campos = self._campos_opcao(opt, i)
                existente = atuais.get(str(opt.get('id'))) if opt.get('id') else None
                if existente is None:
                    Option.objects.create(question=instance, **campos)
                    continue
                for attr, value in campos.items():
                    setattr(existente, attr, value)
                if opt.get('remover_imagem'):
                    existente.image = None
                existente.save()
                mantidas.add(str(existente.pk))
            for pk, opcao in atuais.items():
                if pk not in mantidas:
                    opcao.soft_delete()
            # A view faz prefetch das alternativas: sem limpar, a resposta
            # mostraria a lista antiga.
            getattr(instance, '_prefetched_objects_cache', {}).pop('options', None)
        return instance


class CatalogoCarregadoField(serializers.Field):
    """Disciplina, banca, tipo ou tag já buscada no banco: o valor é o próprio objeto."""
    def to_internal_value(self, data):
        return data

    def to_representation(self, value):
        return str(value)


class QuestionImportSerializer(QuestionCreateSerializer):
    """
    Importação em lote: mesmas regras do cadastro manual mais as do arquivo.
    A tag é obrigatória e a múltipla escolha tem 4 ou 5 alternativas.

    O catálogo e o enunciado repetido são conferidos em lote por quem chama
    (importacao_questoes.py), para não fazer uma consulta por linha.
    """
    nature     = CatalogoCarregadoField()
    discipline = CatalogoCarregadoField()
    banca      = CatalogoCarregadoField()
    tags       = serializers.ListField(child=CatalogoCarregadoField(), allow_empty=False)

    TOTAIS_ALTERNATIVAS = (4, 5)

    class Meta(QuestionCreateSerializer.Meta):
        extra_kwargs = {
            'type':     {'required': True},
            'concurso': {'required': True, 'allow_blank': False},
            'ano':      {'required': True, 'allow_null': False},
        }

    def validate(self, attrs):
        opcoes = attrs['options']
        if attrs['type'] == 'multiple_choice' and len(opcoes) not in self.TOTAIS_ALTERNATIVAS:
            raise serializers.ValidationError({'options': 'A múltipla escolha precisa de 4 ou 5 alternativas.'})
        textos = [o['text'] for o in opcoes]
        if len(set(textos)) != len(textos):
            raise serializers.ValidationError({'options': 'As alternativas precisam ser diferentes entre si.'})
        if sum(1 for o in opcoes if o.get('is_correct')) != 1:
            raise serializers.ValidationError({'options': 'Marque exatamente uma alternativa como correta.'})
        attrs['text'] = remover_alternativas_do_enunciado(attrs['text'].strip(), opcoes)
        return attrs


# ─── QuizInvite ───────────────────────────────────────────────────────────────

class QuizInviteSerializer(serializers.ModelSerializer):
    quiz_id              = serializers.UUIDField(source='quiz.id',    read_only=True)
    quiz_title           = serializers.CharField(source='quiz.title', read_only=True)
    quiz_description     = serializers.CharField(source='quiz.description', read_only=True, allow_null=True)
    quiz_cargo           = serializers.CharField(source='quiz.cargo', read_only=True)
    quiz_visibility      = serializers.CharField(source='quiz.visibility', read_only=True)
    quiz_time_limit      = serializers.IntegerField(source='quiz.time_limit_minutes', read_only=True, allow_null=True)
    quiz_allowed_attempts = serializers.IntegerField(source='quiz.allowed_attempts', read_only=True, allow_null=True)
    quiz_start_date      = serializers.DateTimeField(source='quiz.start_date', read_only=True, allow_null=True)
    quiz_end_date        = serializers.DateTimeField(source='quiz.end_date',   read_only=True, allow_null=True)
    quiz_tiebreak_criteria = serializers.ListField(source='quiz.tiebreak_criteria', read_only=True)
    quiz_nature_name     = serializers.SerializerMethodField()
    quiz_banca_name      = serializers.SerializerMethodField()
    quiz_banca_sigla     = serializers.SerializerMethodField()
    quiz_question_count  = serializers.SerializerMethodField()
    creator_name         = serializers.SerializerMethodField()
    creator_email        = serializers.SerializerMethodField()

    class Meta:
        model  = QuizInvite
        fields = [
            'id', 'email', 'token', 'status', 'created_at', 'accepted_at', 'expires_at',
            'quiz_id', 'quiz_title', 'quiz_description', 'quiz_cargo',
            'quiz_visibility', 'quiz_time_limit', 'quiz_allowed_attempts',
            'quiz_start_date', 'quiz_end_date', 'quiz_tiebreak_criteria',
            'quiz_nature_name', 'quiz_banca_name', 'quiz_banca_sigla',
            'quiz_question_count',
            'creator_name', 'creator_email',
        ]
        read_only_fields = fields

    def get_quiz_nature_name(self, obj):
        return obj.quiz.nature.name if obj.quiz.nature_id else None

    def get_quiz_banca_name(self, obj):
        return obj.quiz.banca.name if obj.quiz.banca_id else None

    def get_quiz_banca_sigla(self, obj):
        return obj.quiz.banca.sigla if obj.quiz.banca_id else None

    def get_quiz_question_count(self, obj):
        return obj.quiz.quiz_disciplines.aggregate(
            total=Sum('question_count')
        )['total'] or 0

    def get_creator_name(self, obj):
        creator = obj.quiz.creator
        return creator.get_full_name() or creator.email

    def get_creator_email(self, obj):
        return obj.quiz.creator.email


# ─── Notification ──────────────────────────────────────────────────────────────

class NotificationSerializer(serializers.ModelSerializer):
    invite_quiz_id = serializers.SerializerMethodField()

    class Meta:
        model  = Notification
        fields = ['id', 'type', 'title', 'body', 'is_read', 'link',
                  'invite_id', 'invite_quiz_id', 'created_at']

    def get_invite_quiz_id(self, obj):
        if obj.invite:
            return str(obj.invite.quiz_id)
        return None


# ─── Quiz ─────────────────────────────────────────────────────────────────────

class QuizLocalitySerializer(serializers.ModelSerializer):
    scope_type_display = serializers.CharField(source='get_scope_type_display', read_only=True)
    label              = serializers.SerializerMethodField()

    class Meta:
        model  = QuizLocality
        fields = [
            'id', 'state_code', 'state_name', 'city_name',
            'immediate_vacancies', 'reserve_vacancies',
            'scope_type', 'scope_type_display', 'label',
            'created_at',
        ]
        read_only_fields = ['id', 'scope_type', 'scope_type_display', 'label', 'created_at']

    def get_label(self, obj):
        return str(obj)


class QuizDisciplineSerializer(serializers.ModelSerializer):
    discipline_id   = serializers.UUIDField(source='discipline.id',   read_only=True)
    discipline_name = serializers.CharField(source='discipline.name', read_only=True)

    class Meta:
        model  = QuizDiscipline
        fields = ['discipline_id', 'discipline_name', 'question_count', 'peso']


class QuizSerializer(serializers.ModelSerializer):
    creator_name   = serializers.SerializerMethodField()
    nature_id      = serializers.UUIDField(source='nature.id',    read_only=True, allow_null=True)
    nature_name    = serializers.CharField(source='nature.name',  read_only=True, allow_null=True)
    banca_id       = serializers.UUIDField(source='banca.id',     read_only=True, allow_null=True)
    banca_name     = serializers.CharField(source='banca.name',   read_only=True, allow_null=True)
    banca_sigla    = serializers.CharField(source='banca.sigla',  read_only=True, allow_null=True)
    disciplines    = QuizDisciplineSerializer(source='quiz_disciplines', many=True, read_only=True)
    localities     = QuizLocalitySerializer(many=True, read_only=True)
    question_count = serializers.SerializerMethodField()
    tag_names      = serializers.SerializerMethodField()
    total_points   = serializers.SerializerMethodField()
    share_url      = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = Quiz
        fields = [
            'id', 'quiz_number', 'title', 'description',
            'nature_id', 'nature_name',
            'banca_id', 'banca_name', 'banca_sigla',
            'disciplines',
            'localities',
            'status', 'visibility', 'is_active', 'invite_code',
            'time_limit_minutes', 'allowed_attempts', 'max_participants', 'cargo', 'orgao', 'edital',
            'scoring_mode', 'nota_minima', 'regras_edital',
            'question_count', 'tag_names', 'total_points',
            'tiebreak_criteria',
            'start_date', 'end_date', 'is_indeterminate',
            'created_at', 'updated_at',
            'creator_name', 'created_by_name', 'updated_by_name',
            'share_url',
        ]
        read_only_fields = ['id', 'quiz_number', 'created_at', 'updated_at', 'invite_code']

    def get_creator_name(self, obj):
        return obj.creator.get_full_name() or obj.creator.email

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None

    # NOTE: Usar prefetch_related('questions__tags') na view para evitar N+1
    def get_tag_names(self, obj):
        tags = Tag.objects.filter(
            questions__quiz_questions__quiz=obj, is_active=True
        ).values_list('name', flat=True).distinct()
        return sorted(tags)

    def get_question_count(self, obj):
        return obj.quiz_disciplines.aggregate(total=Sum('question_count'))['total'] or 0

    def get_total_points(self, obj):
        return obj.total_points

    def get_share_url(self, obj):
        if not obj.invite_code:
            return None
        request = self.context.get('request')
        if request:
            base = f"{request.scheme}://{request.get_host()}"
        else:
            base = ''
        return f"{base}/simulados/{obj.id}?code={obj.invite_code}"


# ─── Quiz criação/atualização ─────────────────────────────────────────────────

class QuizDisciplineInputSerializer(serializers.Serializer):
    discipline_id  = serializers.UUIDField()
    question_count = serializers.IntegerField(min_value=1)


class QuizLocalityInputSerializer(serializers.Serializer):
    state_code          = serializers.CharField(max_length=2,   required=False, allow_blank=True, default='')
    state_name          = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    city_name           = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    immediate_vacancies = serializers.IntegerField(min_value=0)
    reserve_vacancies   = serializers.IntegerField(min_value=0, required=False, default=0)


VALID_TIEBREAK_KEYS = {'maior_idade', 'mesario', 'jurado', 'servico_militar', 'maior_titulacao'}


class QuizCreateSerializer(serializers.Serializer):
    """POST /api/simulados/ – cria simulado com seleção automática de questões."""
    title              = serializers.CharField(max_length=200)
    description        = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    nature             = serializers.UUIDField()
    banca              = serializers.UUIDField(required=False, allow_null=True, default=None)
    disciplines        = QuizDisciplineInputSerializer(many=True)
    tiebreak_criteria  = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    localities         = QuizLocalityInputSerializer(many=True, required=False, default=list)
    start_date         = serializers.DateTimeField(required=False, allow_null=True, default=None)
    end_date           = serializers.DateTimeField(required=False, allow_null=True, default=None)
    is_indeterminate   = serializers.BooleanField(required=False, default=False)
    time_limit_minutes = serializers.IntegerField(required=False, allow_null=True, default=None)
    allowed_attempts   = serializers.IntegerField(min_value=1, required=False, allow_null=True, default=1)
    scoring_mode       = serializers.ChoiceField(choices=['standard', 'negative'], default='standard')
    max_participants   = serializers.IntegerField(required=False, allow_null=True, default=None)
    # Todo simulado tem cargo e órgão (regra do Danilo, 07/12/2026).
    cargo              = serializers.CharField(max_length=255, error_messages={
        'required': 'Informe o cargo.', 'blank': 'Informe o cargo.', 'null': 'Informe o cargo.'})
    orgao              = serializers.CharField(max_length=255, error_messages={
        'required': 'Informe o órgão.', 'blank': 'Informe o órgão.', 'null': 'Informe o órgão.'})
    edital             = serializers.CharField(max_length=50, required=False, allow_blank=True, allow_null=True, default=None)
    visibility         = serializers.ChoiceField(choices=['public', 'private'], default='public')

    def validate_localities(self, value):
        seen = set()
        for item in value:
            key = (item.get('state_code', '').upper(), item.get('city_name', '').strip())
            if key in seen:
                raise serializers.ValidationError('Localidade duplicada na lista.')
            seen.add(key)
        return value

    def validate_tiebreak_criteria(self, value):
        seen = set()
        for key in value:
            if key not in VALID_TIEBREAK_KEYS:
                raise serializers.ValidationError(f"Critério inválido: {key}")
            if key in seen:
                raise serializers.ValidationError("Critérios duplicados.")
            seen.add(key)
        return value

    def validate_nature(self, value):
        try:
            return QuizNature.objects.get(pk=value, is_active=True)
        except QuizNature.DoesNotExist:
            raise serializers.ValidationError('Tipo de quiz inválido ou inativo.')

    def validate_banca(self, value):
        if value is None:
            return None
        try:
            return Banca.objects.get(pk=value, is_active=True)
        except Banca.DoesNotExist:
            raise serializers.ValidationError('Banca inválida ou inativa.')

    def validate_disciplines(self, value):
        if not value:
            raise serializers.ValidationError('Selecione ao menos uma disciplina.')
        ids = [str(item['discipline_id']) for item in value]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError('Disciplinas duplicadas.')
        return value

    def validate(self, data):
        if not data.get('is_indeterminate') and not data.get('end_date'):
            raise serializers.ValidationError({'end_date': 'Data de término é obrigatória quando o quiz não é indeterminado.'})
        if data.get('end_date') and data.get('start_date'):
            if data['end_date'] <= data['start_date']:
                raise serializers.ValidationError({'end_date': 'Hora de término deve ser maior que a hora de início.'})
        return data


class QuizPatchSerializer(serializers.ModelSerializer):
    """PATCH /api/simulados/{id}/ – atualização parcial (status, is_active, etc.)."""
    # Todo simulado tem cargo e órgão: no PATCH são opcionais (edição parcial),
    # mas se vierem não podem ser vazios.
    cargo = serializers.CharField(max_length=255, required=False, error_messages={
        'blank': 'Informe o cargo.', 'null': 'Informe o cargo.'})
    orgao = serializers.CharField(max_length=255, required=False, error_messages={
        'blank': 'Informe o órgão.', 'null': 'Informe o órgão.'})

    class Meta:
        model  = Quiz
        fields = ['title', 'description', 'status', 'visibility', 'is_active',
                  'time_limit_minutes', 'allowed_attempts', 'scoring_mode', 'max_participants', 'cargo', 'orgao', 'edital',
                  'tiebreak_criteria', 'start_date', 'end_date', 'is_indeterminate']


# ─── Play (sem exposição da resposta correta) ──────────────────────────────────

class OptionPlaySerializer(serializers.ModelSerializer):
    """Opção sem is_correct — seguro para enviar ao participante."""
    class Meta:
        model  = Option
        fields = ['id', 'text', 'image', 'order_index']


class QuestionPlaySerializer(serializers.ModelSerializer):
    """Questão para a tela de prova — gabarito NÃO é exposto."""
    options     = OptionPlaySerializer(many=True, read_only=True)
    banca_name  = serializers.SerializerMethodField()
    banca_sigla = serializers.SerializerMethodField()

    def get_banca_name(self, obj):
        return obj.banca.name if obj.banca else None

    def get_banca_sigla(self, obj):
        return obj.banca.sigla if obj.banca else None

    class Meta:
        model  = Question
        fields = ['id', 'text', 'image', 'type', 'points', 'order_index', 'options', 'banca_name', 'banca_sigla']


# ─── Catalog ──────────────────────────────────────────────────────────────────

class DisciplineSerializer(serializers.ModelSerializer):
    is_deleted       = serializers.BooleanField(read_only=True)
    question_count   = serializers.IntegerField(source='questions.count', read_only=True)
    created_by_name  = serializers.SerializerMethodField()
    updated_by_name  = serializers.SerializerMethodField()

    class Meta:
        model  = Discipline
        fields = [
            'id', 'name', 'slug', 'is_active',
            'question_count',
            'created_at', 'updated_at', 'deleted_at', 'is_deleted',
            'created_by_name', 'updated_by_name',
        ]
        read_only_fields = [
            'id', 'slug', 'created_at', 'updated_at', 'deleted_at',
            'is_deleted', 'question_count', 'created_by_name', 'updated_by_name',
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None


class ScoringRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model  = ScoringRule
        fields = [
            'id', 'name', 'correct_points', 'wrong_points', 'blank_points',
            'is_system', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'is_system', 'created_at', 'updated_at']

    def validate(self, attrs):
        # Impede edição de campos de regra do sistema
        if self.instance and self.instance.is_system:
            raise serializers.ValidationError('Regras de sistema não podem ser editadas.')
        return attrs


class BancaSerializer(serializers.ModelSerializer):
    is_deleted       = serializers.BooleanField(read_only=True)
    created_by_name  = serializers.SerializerMethodField()
    updated_by_name  = serializers.SerializerMethodField()
    scoring_rule_id   = serializers.PrimaryKeyRelatedField(
        queryset=ScoringRule.objects.all(),
        source='scoring_rule',
        required=False,
    )
    scoring_rule_name    = serializers.CharField(source='scoring_rule.name',           read_only=True, allow_null=True)
    correct_points       = serializers.FloatField(source='scoring_rule.correct_points', read_only=True, allow_null=True)
    wrong_points         = serializers.FloatField(source='scoring_rule.wrong_points',   read_only=True, allow_null=True)
    blank_points         = serializers.FloatField(source='scoring_rule.blank_points',   read_only=True, allow_null=True)

    class Meta:
        model  = Banca
        fields = [
            'id', 'name', 'slug', 'sigla', 'is_active',
            'scoring_rule_id', 'scoring_rule_name',
            'correct_points', 'wrong_points', 'blank_points',
            'created_at', 'updated_at', 'deleted_at', 'is_deleted',
            'created_by_name', 'updated_by_name',
        ]
        read_only_fields = [
            'id', 'slug', 'created_at', 'updated_at', 'deleted_at',
            'is_deleted', 'created_by_name', 'updated_by_name',
            'scoring_rule_name', 'correct_points', 'wrong_points', 'blank_points',
        ]
        extra_kwargs = {
            'sigla': {'required': True, 'allow_blank': False},
            'name':  {'validators': []},   # validate_name cobre, com mensagem em português
        }

    def validate_name(self, value):
        value = ' '.join(value.split())
        qs = bancas_com_nome(value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(BANCA_REPETIDA)
        if self.instance and Banca.all_objects.filter(
            name=value.upper(), deleted_at__isnull=False,
        ).exclude(pk=self.instance.pk).exists():
            # No cadastro novo a excluída é recuperada (create); aqui não dá para ter as duas.
            raise serializers.ValidationError('Este nome é de uma banca excluída. Use outro nome.')
        return value

    def validate_sigla(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError('A sigla é obrigatória.')
        value = ' '.join(value.split()).upper()
        if self.instance and self.instance.sigla == value:
            return value
        qs = bancas_com_sigla(value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        outra = qs.first()
        if outra:
            raise serializers.ValidationError(f'A sigla {value} já é usada pela banca "{outra.name}".')
        return value

    def create(self, validated_data):
        with _repetido_vira_erro(CONSTRAINT_BANCA, 'name', BANCA_REPETIDA):
            # O nome é único até entre as excluídas: recadastrar recupera a antiga.
            excluida = bancas_com_nome(
                validated_data['name'], Banca.all_objects.filter(deleted_at__isnull=False),
            ).order_by('-deleted_at').first()
            if excluida is None:
                return super().create(validated_data)
            excluida.deleted_at = None
            excluida.is_active = True
            autor = validated_data.pop('created_by', None)
            return super().update(excluida, {**validated_data, 'updated_by': autor})

    def update(self, instance, validated_data):
        with _repetido_vira_erro(CONSTRAINT_BANCA, 'name', BANCA_REPETIDA):
            return super().update(instance, validated_data)

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None


class TagSerializer(serializers.ModelSerializer):
    is_deleted      = serializers.BooleanField(read_only=True)
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = Tag
        fields = [
            'id', 'name', 'slug', 'color', 'is_active',
            'created_at', 'updated_at', 'deleted_at', 'is_deleted',
            'created_by_name', 'updated_by_name',
        ]
        read_only_fields = [
            'id', 'slug', 'created_at', 'updated_at', 'deleted_at',
            'is_deleted', 'created_by_name', 'updated_by_name',
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None


class MyQuizSerializer(serializers.ModelSerializer):
    """Entrada do quiz em /api/simulados/meus/ — inclui origin e shortcut_id."""
    creator_name      = serializers.SerializerMethodField()
    nature_name       = serializers.CharField(source='nature.name',  read_only=True, allow_null=True)
    banca_name        = serializers.CharField(source='banca.name',   read_only=True, allow_null=True)
    banca_sigla       = serializers.CharField(source='banca.sigla',  read_only=True, allow_null=True)
    question_count    = serializers.SerializerMethodField()
    discipline_names  = serializers.SerializerMethodField()
    tag_names         = serializers.SerializerMethodField()
    participant_count = serializers.SerializerMethodField()
    locality_summary  = serializers.SerializerMethodField()
    origin               = serializers.SerializerMethodField()
    shortcut_id           = serializers.SerializerMethodField()
    my_last_participation = serializers.SerializerMethodField()
    my_attempts_used      = serializers.SerializerMethodField()

    class Meta:
        model  = Quiz
        fields = [
            'id', 'quiz_number', 'title', 'description',
            'nature_name', 'banca_name', 'banca_sigla',
            'status', 'visibility',
            'time_limit_minutes', 'allowed_attempts', 'scoring_mode', 'cargo', 'orgao',
            'question_count', 'discipline_names', 'tag_names',
            'participant_count', 'locality_summary',
            'start_date', 'end_date', 'is_indeterminate',
            'is_active',
            'created_at', 'updated_at',
            'creator_name',
            'origin', 'shortcut_id',
            'my_last_participation',
            'my_attempts_used',
        ]

    def get_creator_name(self, obj):
        return obj.creator.get_full_name() or obj.creator.email

    def get_discipline_names(self, obj):
        return [qd.discipline.name for qd in obj.quiz_disciplines.all() if qd.discipline_id]

    # NOTE: Usar prefetch_related('questions__tags') na view para evitar N+1
    def get_tag_names(self, obj):
        tags = Tag.objects.filter(
            questions__quiz_questions__quiz=obj, is_active=True
        ).values_list('name', flat=True).distinct()
        return sorted(tags)

    def get_question_count(self, obj):
        return obj.quiz_disciplines.aggregate(total=Sum('question_count'))['total'] or 0

    def get_participant_count(self, obj):
        return obj.participations.values('user').distinct().count()

    def get_locality_summary(self, obj):
        locs = list(obj.localities.all())
        if not locs:
            return []
        result = []
        for loc in locs:
            if loc.scope_type == 'nacional':
                result.append('Brasil')
            elif loc.scope_type == 'estadual':
                result.append(loc.state_code or loc.state_name)
            else:
                result.append(f"{loc.state_code} / {loc.city_name}" if loc.state_code else loc.city_name)
        return result

    def get_origin(self, obj):
        request = self.context.get('request')
        if request and obj.creator_id == request.user.pk:
            return 'mine'
        return 'incorporated'

    def get_shortcut_id(self, obj):
        request = self.context.get('request')
        if not request:
            return None
        sc = obj.shortcuts.filter(user=request.user).first()
        return str(sc.id) if sc else None

    def get_my_last_participation(self, obj):
        # Usa a lista pré-carregada (to_attr='my_participations_list') definida por MyQuizzesView.
        # Faz query no banco se acessado fora dessa view.
        cached = getattr(obj, 'my_participations_list', None)
        if cached is not None:
            p = cached[0] if cached else None
        else:
            request = self.context.get('request')
            if not request:
                return None
            p = obj.participations.filter(user=request.user, completed=True).order_by('-start_time').first()
        if not p:
            return None
        return {
            'id':           str(p.id),
            'score':        p.score,
            'total_points': p.total_points,
            'percentage':   round((p.score / p.total_points * 100) if p.total_points > 0 else 0, 1),
            'finished_at':  p.end_time.isoformat() if p.end_time else None,
        }

    def get_my_attempts_used(self, obj):
        cached = getattr(obj, 'my_participations_list', None)
        if cached is not None:
            return len(cached)
        request = self.context.get('request')
        if not request:
            return 0
        return obj.participations.filter(user=request.user, completed=True).count()


class QuizNatureSerializer(serializers.ModelSerializer):
    is_deleted      = serializers.BooleanField(read_only=True)
    question_count  = serializers.IntegerField(source='questions.count', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = QuizNature
        fields = [
            'id', 'name', 'color', 'is_active',
            'question_count',
            'created_at', 'updated_at', 'deleted_at', 'is_deleted',
            'created_by_name', 'updated_by_name',
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at',
            'deleted_at', 'is_deleted', 'question_count',
            'created_by_name', 'updated_by_name',
        ]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None


# ─── GlobalNotice ─────────────────────────────────────────────────────────────

class GlobalNoticeSerializer(serializers.ModelSerializer):
    """Serializer público — para usuários visualizando avisos ativos."""
    class Meta:
        model  = GlobalNotice
        fields = ['id', 'title', 'message', 'notice_type', 'priority', 'starts_at', 'ends_at', 'created_at']


class GlobalNoticeAdminSerializer(serializers.ModelSerializer):
    """Serializer completo — para CRUD do admin."""
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = GlobalNotice
        fields = [
            'id', 'title', 'message', 'notice_type', 'is_active', 'priority',
            'starts_at', 'ends_at',
            'created_by', 'created_by_name', 'updated_by', 'updated_by_name',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'created_by_name', 'updated_by_name']

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.email
        return None

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.email
        return None
