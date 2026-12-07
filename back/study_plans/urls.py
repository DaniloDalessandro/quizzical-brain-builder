from django.urls import path
from . import views

urlpatterns = [
    # Análise de edital com IA
    path('analyze/',                       views.AnalyzeEditalView.as_view()),
    path('analyze/<str:job_id>/status/',   views.AnalyzeStatusView.as_view()),
    # Geração de plano com IA
    path('generate/',                      views.GeneratePlanView.as_view()),
    path('generate/<str:job_id>/status/',  views.GenerateStatusView.as_view()),
    # Geração a partir de dados do simulado (sem PDF)
    path('generate-from-quiz/',                       views.GenerateFromQuizView.as_view()),
    path('generate-from-quiz/<str:job_id>/status/',   views.GenerateFromQuizStatusView.as_view()),
    # CRUD
    path('',                               views.StudyPlanListView.as_view()),
    path('<uuid:pk>/',                     views.StudyPlanDetailView.as_view()),
    path('<uuid:pk>/topics/<uuid:tid>/toggle/', views.ToggleTopicView.as_view()),
]
