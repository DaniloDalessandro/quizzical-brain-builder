from rest_framework import serializers
from .estrategia import limpar_estrategia
from .models import StudyPlan, StudyPlanDiscipline, StudyPlanTopic


class StudyPlanTopicSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudyPlanTopic
        fields = ['id', 'name', 'order', 'from_edital', 'is_done', 'toggled_at']


class StudyPlanDisciplineSerializer(serializers.ModelSerializer):
    topics = StudyPlanTopicSerializer(many=True, read_only=True)
    progress_pct = serializers.IntegerField(read_only=True)

    class Meta:
        model = StudyPlanDiscipline
        fields = [
            'id', 'name', 'priority', 'order', 'from_edital',
            'total_hours', 'weekly_hours', 'recommendation',
            'topics', 'progress_pct',
        ]


class StudyPlanListSerializer(serializers.ModelSerializer):
    progress_pct = serializers.IntegerField(read_only=True)
    discipline_count = serializers.SerializerMethodField()
    topic_count = serializers.SerializerMethodField()
    done_count = serializers.SerializerMethodField()

    class Meta:
        model = StudyPlan
        fields = [
            'id', 'title', 'concurso', 'orgao', 'cargo',
            'total_hours', 'daily_hours', 'weekly_hours',
            'generated_at', 'progress_pct', 'source_quiz_id',
            'discipline_count', 'topic_count', 'done_count',
        ]

    def get_discipline_count(self, obj):
        return obj.disciplines.count()

    def get_topic_count(self, obj):
        from .models import StudyPlanTopic
        return StudyPlanTopic.objects.filter(discipline__plan=obj).count()

    def get_done_count(self, obj):
        from .models import StudyPlanTopic
        return StudyPlanTopic.objects.filter(discipline__plan=obj, is_done=True).count()


class StudyPlanDetailSerializer(serializers.ModelSerializer):
    disciplines = StudyPlanDisciplineSerializer(many=True, read_only=True)
    progress_pct = serializers.IntegerField(read_only=True)
    discipline_count = serializers.SerializerMethodField()
    topic_count = serializers.SerializerMethodField()
    done_count = serializers.SerializerMethodField()

    class Meta:
        model = StudyPlan
        fields = [
            'id', 'title', 'concurso', 'orgao', 'cargo', 'edital_name',
            'strategy', 'total_hours', 'daily_hours', 'weekly_hours',
            'generated_at', 'updated_at', 'progress_pct',
            'disciplines', 'discipline_count', 'topic_count', 'done_count',
        ]

    def get_discipline_count(self, obj):
        return obj.disciplines.count()

    def get_topic_count(self, obj):
        from .models import StudyPlanTopic
        return StudyPlanTopic.objects.filter(discipline__plan=obj).count()

    def get_done_count(self, obj):
        from .models import StudyPlanTopic
        return StudyPlanTopic.objects.filter(discipline__plan=obj, is_done=True).count()

    def to_representation(self, obj):
        # Planos gerados antes da limpeza ainda guardam horas na estratégia.
        data = super().to_representation(obj)
        data['strategy'] = limpar_estrategia(data.get('strategy'))
        return data
