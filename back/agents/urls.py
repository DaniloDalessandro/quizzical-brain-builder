from django.urls import path

from .views import (
    AiSimuladoCargosView,
    AiSimuladoCotasView,
    AiSimuladoFeedbackView,
    AiSimuladoGerarView,
    AiSimuladoLocalidadesView,
    AiSimuladoStatusView,
    AiSimuladoStreamView,
)
from .editais_views import EditalAnalisarView, EditalChatView

urlpatterns = [
    path('cargos/',                 AiSimuladoCargosView.as_view(),      name='ai-simulado-cargos'),
    path('cotas/',                  AiSimuladoCotasView.as_view(),        name='ai-simulado-cotas'),
    path('localidades/',            AiSimuladoLocalidadesView.as_view(),  name='ai-simulado-localidades'),
    path('gerar/',                  AiSimuladoGerarView.as_view(),   name='ai-simulado-gerar'),
    path('<str:job_id>/stream/',    AiSimuladoStreamView.as_view(),  name='ai-simulado-stream'),
    path('<str:job_id>/status/',    AiSimuladoStatusView.as_view(),  name='ai-simulado-status'),
    path('feedback/',               AiSimuladoFeedbackView.as_view(),name='ai-simulado-feedback'),

    # Editais
    path('editais/analisar/',                       EditalAnalisarView.as_view(), name='ai-editais-analisar'),
    path('editais/<str:session_id>/chat/',          EditalChatView.as_view(),     name='ai-editais-chat'),
]
