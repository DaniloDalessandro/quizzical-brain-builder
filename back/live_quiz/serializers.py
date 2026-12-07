import random
from django.db.models import Count
from django.utils import timezone
from rest_framework import serializers

from quizzes.models import Discipline, Question, Option
from .models import LiveQuiz, LiveQuizInvite, LiveQuizQuestion, LiveQuizParticipant, LiveQuizAnswer


class DisciplineMinSerializer(serializers.ModelSerializer):
    class Meta:
        model = Discipline
        fields = ["id", "name"]


class OptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Option
        fields = ["id", "text", "order_index"]


class OptionWithAnswerSerializer(serializers.ModelSerializer):
    """Incluído após a rodada — mostra qual é a correta."""
    class Meta:
        model = Option
        fields = ["id", "text", "order_index", "is_correct"]


class LiveQuizQuestionSerializer(serializers.ModelSerializer):
    """Questão durante a rodada — sem revelar qual é a correta."""
    id = serializers.UUIDField(source="question.id")
    text = serializers.CharField(source="question.text")
    image = serializers.ImageField(source="question.image", use_url=True, default=None)
    options = serializers.SerializerMethodField()
    explanation = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuizQuestion
        fields = ["order", "id", "text", "image", "options", "explanation"]

    def get_options(self, obj):
        """Retorna alternativas na ordem embaralhada, se configurado."""
        options_qs = obj.question.options.all()
        if obj.shuffled_option_ids:
            # Usa a ordem embaralhada salva
            id_map = {str(o.id): o for o in options_qs}
            ordered = [id_map[sid] for sid in obj.shuffled_option_ids if sid in id_map]
            # Adiciona opções que não estavam no shuffled_option_ids
            ordered += [o for o in options_qs if str(o.id) not in obj.shuffled_option_ids]
            return OptionSerializer(ordered, many=True).data
        return OptionSerializer(options_qs, many=True).data

    def get_explanation(self, obj):
        if self.context.get("reveal"):
            return getattr(obj.question, "explanation", None)
        return None


class LiveQuizQuestionRevealSerializer(serializers.ModelSerializer):
    """Questão após o encerramento da rodada — revela resposta correta."""
    id = serializers.UUIDField(source="question.id")
    text = serializers.CharField(source="question.text")
    image = serializers.ImageField(source="question.image", use_url=True, default=None)
    options = serializers.SerializerMethodField()
    explanation = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuizQuestion
        fields = ["order", "id", "text", "image", "options", "explanation"]

    def get_options(self, obj):
        options_qs = obj.question.options.all()
        if obj.shuffled_option_ids:
            id_map = {str(o.id): o for o in options_qs}
            ordered = [id_map[sid] for sid in obj.shuffled_option_ids if sid in id_map]
            ordered += [o for o in options_qs if str(o.id) not in obj.shuffled_option_ids]
            return OptionWithAnswerSerializer(ordered, many=True).data
        return OptionWithAnswerSerializer(options_qs, many=True).data

    def get_explanation(self, obj):
        return getattr(obj.question, "explanation", None)


class ParticipantSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id")
    name = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    position = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuizParticipant
        fields = [
            "id", "user_id", "name", "avatar_url",
            "score", "correct_count", "speed_bonus_count", "correct_time_sum",
            "is_connected", "is_removed", "position",
        ]

    def get_name(self, obj):
        return obj.get_display_name()

    def get_avatar_url(self, obj):
        profile = getattr(obj.user, "profile", None)
        if profile and getattr(profile, "avatar_url", None):
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(profile.avatar_url.url) if hasattr(profile.avatar_url, 'url') else profile.avatar_url
        return None

    def get_position(self, obj):
        return obj.rank_position


class LiveQuizListSerializer(serializers.ModelSerializer):
    creator_name = serializers.SerializerMethodField()
    disciplines = DisciplineMinSerializer(many=True, read_only=True)
    participant_count = serializers.SerializerMethodField()
    advance_mode_display = serializers.CharField(source="get_advance_mode_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    can_join = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    join_code = serializers.SerializerMethodField()
    is_creator = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuiz
        fields = [
            "id", "name", "description", "creator_name", "question_count",
            "participant_count", "max_participants", "disciplines", "time_per_question",
            "advance_mode", "advance_mode_display", "status", "status_display",
            "created_at", "can_join", "can_edit", "join_code", "is_creator",
            "winner_count",
        ]

    def get_creator_name(self, obj):
        profile = getattr(obj.creator, "profile", None)
        if profile:
            name = f"{profile.first_name or ''} {profile.last_name or ''}".strip()
            return name or obj.creator.email
        return obj.creator.email

    def get_participant_count(self, obj):
        return obj.participants.filter(is_removed=False).count()

    def get_can_join(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.invites.filter(user=request.user).exists() or obj.creator == request.user

    def get_can_edit(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.creator == request.user and obj.status == LiveQuiz.STATUS_DRAFT

    def get_join_code(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        if obj.creator == request.user:
            return obj.join_code
        return None

    def get_is_creator(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.creator == request.user


class LiveQuizDetailSerializer(serializers.ModelSerializer):
    creator_name = serializers.SerializerMethodField()
    disciplines = DisciplineMinSerializer(many=True, read_only=True)
    participants = serializers.SerializerMethodField()
    advance_mode_display = serializers.CharField(source="get_advance_mode_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    current_question_data = serializers.SerializerMethodField()
    seconds_remaining = serializers.SerializerMethodField()
    question_ends_at = serializers.DateTimeField(read_only=True)
    my_score = serializers.SerializerMethodField()
    my_position = serializers.SerializerMethodField()
    my_correct_count = serializers.SerializerMethodField()
    my_speed_bonus_count = serializers.SerializerMethodField()
    join_code = serializers.CharField(read_only=True)
    discipline_counts = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuiz
        fields = [
            "id", "name", "description", "creator_name", "question_count",
            "max_participants", "disciplines", "time_per_question",
            "advance_mode", "advance_mode_display",
            "shuffle_questions", "shuffle_options", "show_partial_ranking",
            "allow_late_join", "pause_between_questions",
            "creator_participates", "winner_count",
            "status", "status_display", "created_at", "started_at", "ended_at",
            "current_question_index", "current_question_data",
            "seconds_remaining", "question_ends_at",
            "participants",
            "my_score", "my_position", "my_correct_count", "my_speed_bonus_count",
            "join_code", "discipline_counts",
        ]

    def get_discipline_counts(self, obj):
        """Questões sorteadas por disciplina (usado ao editar o quiz)."""
        rows = (
            obj.live_questions.values("question__discipline_id")
            .annotate(total=Count("id"))
        )
        return [
            {"id": str(r["question__discipline_id"]), "question_count": r["total"]}
            for r in rows if r["question__discipline_id"]
        ]

    def get_creator_name(self, obj):
        profile = getattr(obj.creator, "profile", None)
        if profile:
            name = f"{profile.first_name or ''} {profile.last_name or ''}".strip()
            return name or obj.creator.email
        return obj.creator.email

    def get_participants(self, obj):
        qs = obj.participants.select_related("user", "user__profile").order_by("-score", "correct_time_sum", "joined_at")
        return ParticipantSerializer(qs, many=True, context=self.context).data

    def get_current_question_data(self, obj):
        if obj.status != LiveQuiz.STATUS_ACTIVE or obj.current_question_index < 0:
            return None
        lq = obj.live_questions.filter(order=obj.current_question_index).select_related("question").first()
        if not lq:
            return None
        return LiveQuizQuestionSerializer(lq, context=self.context).data

    def get_seconds_remaining(self, obj):
        if obj.status != LiveQuiz.STATUS_ACTIVE:
            return None
        return round(obj.seconds_remaining(), 2)

    def get_my_score(self, obj):
        request = self.context.get("request")
        if not request:
            return None
        p = obj.participants.filter(user=request.user).first()
        return p.score if p else 0.0

    def get_my_position(self, obj):
        request = self.context.get("request")
        if not request:
            return None
        p = obj.participants.filter(user=request.user).first()
        return p.rank_position if p else None

    def get_my_correct_count(self, obj):
        request = self.context.get("request")
        if not request:
            return 0
        p = obj.participants.filter(user=request.user).first()
        return p.correct_count if p else 0

    def get_my_speed_bonus_count(self, obj):
        request = self.context.get("request")
        if not request:
            return 0
        p = obj.participants.filter(user=request.user).first()
        return p.speed_bonus_count if p else 0


class DisciplineCountInputSerializer(serializers.Serializer):
    """Disciplina com quantidade de questões desejada."""
    id = serializers.UUIDField()
    question_count = serializers.IntegerField(min_value=1)


def _select_questions_per_discipline(enriched):
    """
    Seleciona questões aleatórias por disciplina sem repetição.
    enriched: lista de dicts {discipline: Discipline, question_count: int}
    Retorna lista de question IDs (embaralhada dentro de cada disciplina, mas sem shuffle global).
    """
    chosen = []
    for item in enriched:
        disc = item["discipline"]
        count = item["question_count"]
        pool = list(
            Question.objects.filter(discipline=disc, is_active=True)
            .values_list("id", flat=True)
        )
        if len(pool) < count:
            raise serializers.ValidationError(
                f"A disciplina '{disc.name}' não possui questões suficientes. "
                f"Disponíveis: {len(pool)}, solicitadas: {count}."
            )
        chosen.extend(random.sample(pool, count))
    return chosen


class LiveQuizCreateSerializer(serializers.ModelSerializer):
    disciplines = DisciplineCountInputSerializer(many=True, write_only=True, required=True)
    invited_user_ids = serializers.ListField(
        child=serializers.UUIDField(), write_only=True, required=False, default=list
    )

    class Meta:
        model = LiveQuiz
        fields = [
            "name", "description", "disciplines",
            "invited_user_ids", "time_per_question", "advance_mode",
            "max_participants", "shuffle_questions", "shuffle_options",
            "show_partial_ranking", "allow_late_join", "pause_between_questions",
            "creator_participates", "winner_count",
        ]

    def validate_name(self, value):
        name = (value or "").strip().upper()
        if not name:
            raise serializers.ValidationError("Informe o nome do quiz.")
        return name

    def validate_disciplines(self, value):
        if not value:
            raise serializers.ValidationError("Selecione ao menos uma disciplina.")
        return value

    def validate(self, attrs):
        disciplines_input = attrs.get("disciplines", [])

        enriched = []
        seen_ids = set()
        for item in disciplines_input:
            disc_id = item["id"]
            if disc_id in seen_ids:
                raise serializers.ValidationError({"disciplines": "Disciplinas duplicadas."})
            seen_ids.add(disc_id)
            try:
                disc = Discipline.objects.get(id=disc_id, is_active=True)
            except Discipline.DoesNotExist:
                raise serializers.ValidationError({"disciplines": f"Disciplina {disc_id} inválida."})
            enriched.append({"discipline": disc, "question_count": item["question_count"]})

        attrs["_disciplines_enriched"] = enriched
        attrs["_total_question_count"] = sum(i["question_count"] for i in disciplines_input)
        return attrs

    def create(self, validated_data):
        validated_data.pop("disciplines")
        invited_user_ids = validated_data.pop("invited_user_ids", [])
        enriched = validated_data.pop("_disciplines_enriched")
        total_count = validated_data.pop("_total_question_count")
        shuffle_questions = validated_data.get("shuffle_questions", True)
        shuffle_options = validated_data.get("shuffle_options", True)

        quiz = LiveQuiz.objects.create(
            creator=self.context["request"].user,
            question_count=total_count,
            **validated_data,
        )
        quiz.disciplines.set([item["discipline"] for item in enriched])

        chosen_ids = _select_questions_per_discipline(enriched)
        if shuffle_questions:
            random.shuffle(chosen_ids)

        for idx, q_id in enumerate(chosen_ids):
            options = list(Option.objects.filter(question_id=q_id).values_list("id", flat=True))
            if shuffle_options:
                random.shuffle(options)
            LiveQuizQuestion.objects.create(
                quiz=quiz,
                question_id=q_id,
                order=idx,
                shuffled_option_ids=[str(oid) for oid in options],
            )

        from django.contrib.auth import get_user_model
        User = get_user_model()
        for uid in invited_user_ids:
            try:
                user = User.objects.get(pk=uid)
                LiveQuizInvite.objects.get_or_create(quiz=quiz, user=user)
            except User.DoesNotExist:
                pass

        return quiz


class LiveQuizUpdateSerializer(serializers.ModelSerializer):
    disciplines = DisciplineCountInputSerializer(many=True, write_only=True, required=False)
    invited_user_ids = serializers.ListField(
        child=serializers.UUIDField(), write_only=True, required=False
    )

    class Meta:
        model = LiveQuiz
        fields = [
            "name", "description", "disciplines", "invited_user_ids",
            "time_per_question", "advance_mode", "max_participants",
            "shuffle_questions", "shuffle_options", "show_partial_ranking", "allow_late_join",
            "pause_between_questions", "creator_participates", "winner_count",
        ]

    def validate_name(self, value):
        name = (value or "").strip().upper()
        if not name:
            raise serializers.ValidationError("Informe o nome do quiz.")
        return name

    def validate(self, attrs):
        instance = self.instance
        if instance and instance.status != LiveQuiz.STATUS_DRAFT:
            raise serializers.ValidationError("Só é possível editar quizzes em Rascunho.")

        disciplines_input = attrs.get("disciplines")
        if disciplines_input is not None:
            enriched = []
            seen_ids = set()
            for item in disciplines_input:
                disc_id = item["id"]
                if disc_id in seen_ids:
                    raise serializers.ValidationError({"disciplines": "Disciplinas duplicadas."})
                seen_ids.add(disc_id)
                try:
                    disc = Discipline.objects.get(id=disc_id, is_active=True)
                except Discipline.DoesNotExist:
                    raise serializers.ValidationError({"disciplines": f"Disciplina {disc_id} inválida."})
                enriched.append({"discipline": disc, "question_count": item["question_count"]})
            attrs["_disciplines_enriched"] = enriched
            attrs["_total_question_count"] = sum(i["question_count"] for i in disciplines_input)

        return attrs

    def update(self, instance, validated_data):
        validated_data.pop("disciplines", None)
        invited_user_ids = validated_data.pop("invited_user_ids", None)
        enriched = validated_data.pop("_disciplines_enriched", None)
        total_count = validated_data.pop("_total_question_count", None)

        for attr, val in validated_data.items():
            setattr(instance, attr, val)

        if enriched is not None:
            instance.question_count = total_count
            instance.disciplines.set([item["discipline"] for item in enriched])
            instance.live_questions.all().delete()
            chosen_ids = _select_questions_per_discipline(enriched)
            shuffle_questions = instance.shuffle_questions
            shuffle_options = instance.shuffle_options
            if shuffle_questions:
                random.shuffle(chosen_ids)
            for idx, q_id in enumerate(chosen_ids):
                options = list(Option.objects.filter(question_id=q_id).values_list("id", flat=True))
                if shuffle_options:
                    random.shuffle(options)
                LiveQuizQuestion.objects.create(
                    quiz=instance,
                    question_id=q_id,
                    order=idx,
                    shuffled_option_ids=[str(oid) for oid in options],
                )

        instance.save()

        if invited_user_ids is not None:
            from django.contrib.auth import get_user_model
            User = get_user_model()
            instance.invites.all().delete()
            for uid in invited_user_ids:
                try:
                    user = User.objects.get(pk=uid)
                    LiveQuizInvite.objects.get_or_create(quiz=instance, user=user)
                except User.DoesNotExist:
                    pass

        return instance


class AnswerSubmitSerializer(serializers.Serializer):
    option_id = serializers.UUIDField()


class LiveQuizRankingSerializer(serializers.ModelSerializer):
    """Serializer detalhado para ranking final."""
    name = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    wrong_count_calc = serializers.SerializerMethodField()
    unanswered_count = serializers.SerializerMethodField()
    position = serializers.SerializerMethodField()
    avg_response_time = serializers.SerializerMethodField()

    class Meta:
        model = LiveQuizParticipant
        fields = [
            "id", "name", "avatar_url", "position",
            "score", "correct_count", "wrong_count_calc", "unanswered_count",
            "speed_bonus_count", "correct_time_sum", "avg_response_time",
        ]

    def get_name(self, obj):
        return obj.get_display_name()

    def get_avatar_url(self, obj):
        profile = getattr(obj.user, "profile", None)
        if profile and getattr(profile, "avatar_url", None):
            request = self.context.get("request")
            if request:
                val = profile.avatar_url
                return request.build_absolute_uri(val.url) if hasattr(val, 'url') else val
        return None

    def get_wrong_count_calc(self, obj):
        return obj.wrong_count

    def get_unanswered_count(self, obj):
        total = obj.quiz.live_questions.count()
        answered = obj.answers.count()
        return max(0, total - answered)

    def get_position(self, obj):
        return obj.rank_position

    def get_avg_response_time(self, obj):
        correct_answers = obj.answers.filter(is_correct=True)
        if not correct_answers.exists():
            return 0.0
        total = sum(a.time_taken for a in correct_answers)
        return round(total / correct_answers.count(), 2)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Renomear wrong_count_calc para wrong_count no output
        data["wrong_count"] = data.pop("wrong_count_calc")
        return data
