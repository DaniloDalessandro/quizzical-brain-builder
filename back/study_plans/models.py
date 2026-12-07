import uuid
from django.db import models
from django.contrib.auth import get_user_model

User = get_user_model()


class StudyPlan(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='study_plans')

    title = models.CharField(max_length=512)
    concurso = models.CharField(max_length=512, blank=True)
    orgao = models.CharField(max_length=256, blank=True)
    cargo = models.CharField(max_length=512)
    edital_name = models.CharField(max_length=256, blank=True)

    strategy = models.TextField(blank=True)
    total_hours = models.DecimalField(max_digits=8, decimal_places=1, default=0)
    daily_hours = models.DecimalField(max_digits=5, decimal_places=1, default=2)
    weekly_hours = models.DecimalField(max_digits=6, decimal_places=1, default=10)

    # UUID do simulado de origem (quando gerado via card, sem PDF)
    source_quiz_id = models.UUIDField(null=True, blank=True, db_index=True)

    generated_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['-generated_at']

    def __str__(self):
        return f'{self.title} - {self.user}'

    @property
    def progress_pct(self):
        topics = StudyPlanTopic.objects.filter(discipline__plan=self)
        total = topics.count()
        if not total:
            return 0
        done = topics.filter(is_done=True).count()
        return round(done * 100 / total)


class StudyPlanDiscipline(models.Model):
    PRIORITY_CHOICES = [(1, 'Alta'), (2, 'Media'), (3, 'Baixa')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    plan = models.ForeignKey(StudyPlan, on_delete=models.CASCADE, related_name='disciplines')

    name = models.CharField(max_length=256)
    priority = models.IntegerField(choices=PRIORITY_CHOICES, default=2)
    order = models.IntegerField(default=0)

    total_hours = models.DecimalField(max_digits=6, decimal_places=1, default=0)
    weekly_hours = models.DecimalField(max_digits=5, decimal_places=1, default=0)

    from_edital = models.BooleanField(default=True)
    recommendation = models.TextField(blank=True)

    class Meta:
        ordering = ['order', 'priority']

    def __str__(self):
        return f'{self.plan.title} - {self.name}'

    @property
    def progress_pct(self):
        total = self.topics.count()
        if not total:
            return 0
        done = self.topics.filter(is_done=True).count()
        return round(done * 100 / total)


class StudyPlanTopic(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    discipline = models.ForeignKey(StudyPlanDiscipline, on_delete=models.CASCADE, related_name='topics')

    name = models.CharField(max_length=512)
    order = models.IntegerField(default=0)
    from_edital = models.BooleanField(default=True)
    is_done = models.BooleanField(default=False)
    toggled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['order']

    def __str__(self):
        return f'{self.discipline.name} - {self.name}'
