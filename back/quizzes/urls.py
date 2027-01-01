from django.urls import include, path
from . import views
from . import ai_views
from . import importacao_views
from . import feedback_views
from . import relatorio_desempenho

urlpatterns = [
    # ── Quiz CRUD ─────────────────────────────────────────────────────────────
    path('stats/',    views.QuizStatsView.as_view(),    name='quiz-stats'),
    path('stats/painel/', views.PainelStatsView.as_view(), name='painel-stats'),
    path('',          views.QuizListCreateView.as_view(), name='quiz-list-create'),

    path('validate/', views.QuizValidateView.as_view(), name='quiz-validate'),
    path('<uuid:quiz_id>/export/', views.QuizExportView.as_view(), name='quiz-export'),
    path('<uuid:quiz_id>/', views.QuizDetailView.as_view(), name='quiz-detail'),

    # ── Invites ───────────────────────────────────────────────────────────────
    path('my-invites/',      views.MyInvitesView.as_view(),     name='quiz-my-invites'),
    path('my-sent-invites/', views.MySentInvitesView.as_view(), name='quiz-my-sent-invites'),
    path('<uuid:quiz_id>/invites/',                             views.QuizInviteListCreateView.as_view(), name='quiz-invites'),
    path('<uuid:quiz_id>/invites/<uuid:invite_id>/',            views.QuizInviteDeleteView.as_view(),     name='quiz-invite-detail'),
    path('<uuid:quiz_id>/invites/<uuid:invite_id>/respond/',    views.InviteRespondView.as_view(),        name='quiz-invite-respond'),

    # ── Notifications ─────────────────────────────────────────────────────────
    path('notifications/',                                views.NotificationListView.as_view(),    name='quiz-notifications'),
    path('notifications/read-all/',                       views.NotificationReadView.as_view(),    name='quiz-notifications-read-all'),

    path('notifications/<uuid:notification_id>/read/',    views.NotificationReadView.as_view(),    name='quiz-notification-read'),
    path('notifications/<uuid:notification_id>/',         views.NotificationDeleteView.as_view(),  name='quiz-notification-delete'),

    # ── Question Bank ─────────────────────────────────────────────────────────
    path('questions/',                    views.QuestionBankView.as_view(),   name='question-bank'),
    path('questions/<uuid:question_id>/', views.QuestionDetailView.as_view(), name='question-detail'),

    # ── Importação em lote (planilha ou JSON) ─────────────────────────────────
    path('questions/importacoes/',        importacao_views.ImportacaoListCreateView.as_view(), name='importacao-questoes'),
    path('questions/importacoes/previa/', importacao_views.ImportacaoPreviaView.as_view(),     name='importacao-questoes-previa'),
    path('questions/importacoes/modelo/', importacao_views.ImportacaoModeloView.as_view(),     name='importacao-questoes-modelo'),
    path('questions/importacoes/<uuid:pk>/relatorio/', importacao_views.ImportacaoRelatorioView.as_view(), name='importacao-questoes-relatorio'),
    path('questions/importacoes/<uuid:pk>/desfazer/',  importacao_views.ImportacaoDesfazerView.as_view(),  name='importacao-questoes-desfazer'),

    # ── AI Question Import ────────────────────────────────────────────────────
    path('questions/ai/import/',                     ai_views.AiQuestionImportView.as_view(),       name='ai-question-import'),
    path('questions/ai/import/<str:job_id>/status/', ai_views.AiQuestionImportStatusView.as_view(), name='ai-question-import-status'),
    path('questions/ai/confirm/',                    ai_views.AiQuestionConfirmView.as_view(),      name='ai-question-confirm'),
    path('questions/ai/explain/',                    ai_views.ExplainAnswerView.as_view(),          name='ai-explain-answer'),

    # ── AI Simulado Generator (novo app agents) ───────────────────────────────
    path('ai/simulado/', include('agents.urls')),

    # ── Participation ─────────────────────────────────────────────────────────
    path('<uuid:quiz_id>/participate/',                                              views.QuizParticipateView.as_view(),    name='quiz-participate'),
    path('<uuid:quiz_id>/participate/<uuid:participation_id>/answer/',              views.ParticipationAnswerView.as_view(), name='participation-answer'),
    path('<uuid:quiz_id>/participate/<uuid:participation_id>/finish/',              views.ParticipationFinishView.as_view(), name='participation-finish'),
    path('<uuid:quiz_id>/participate/<uuid:participation_id>/gabarito/',           views.ParticipationGabaritoView.as_view(), name='participation-gabarito'),
    path('<uuid:quiz_id>/ranking/',                                                 views.QuizRankingView.as_view(),         name='quiz-ranking'),

    # ── Open Graph (public, no auth) ──────────────────────────────────────────
    path('<uuid:quiz_id>/og/', views.QuizOGView.as_view(), name='quiz-og'),

    # ── Meus Quizzes / Shortcuts ──────────────────────────────────────────────
    path('meus/',                                  views.MyQuizzesView.as_view(),        name='my-quizzes'),
    path('<uuid:quiz_id>/incorporar/',             views.QuizIncorporateView.as_view(),  name='quiz-incorporate'),
    path('<uuid:quiz_id>/remover-incorporado/',    views.QuizRemoveShortcutView.as_view(), name='quiz-remove-shortcut'),

    # ── Feedback Inteligente ──────────────────────────────────────────────────
    path('<uuid:quiz_id>/meu-desempenho/', feedback_views.UserPerformanceView.as_view(), name='user-performance'),
    path('<uuid:quiz_id>/feedback/',       feedback_views.FeedbackChatView.as_view(),    name='feedback-chat'),
    path('<uuid:quiz_id>/relatorio-desempenho/', relatorio_desempenho.RelatorioDesempenhoView.as_view(), name='relatorio-desempenho'),

    # ── User Search (autocomplete convites)
    path('users/search/', views.UserSearchView.as_view(), name='users-search'),

    # ── Global Notices ────────────────────────────────────────────────────────
    path('notices/',                             views.GlobalNoticeListCreateView.as_view(), name='notice-list-create'),
    path('notices/admin/',                       views.GlobalNoticeAdminListView.as_view(),  name='notice-admin-list'),
    path('notices/<uuid:notice_id>/',            views.GlobalNoticeDetailView.as_view(),     name='notice-detail'),
    path('notices/<uuid:notice_id>/dismiss/',                              views.GlobalNoticeDismissView.as_view(),         name='notice-dismiss'),
    path('notices/<uuid:notice_id>/users/',                                views.GlobalNoticeUsersView.as_view(),           name='notice-users'),
    path('notices/<uuid:notice_id>/dismissals/',                           views.GlobalNoticeDismissalsView.as_view(),      name='notice-dismissals'),
    path('notices/<uuid:notice_id>/dismissals/<uuid:dismissal_id>/',       views.GlobalNoticeDismissalDetailView.as_view(), name='notice-dismissal-detail'),

    # ── Catalog ───────────────────────────────────────────────────────────────
    path('catalog/disciplines/',           views.DisciplineListCreateView.as_view(), name='discipline-list-create'),
    path('catalog/disciplines/<uuid:pk>/', views.DisciplineDetailView.as_view(),     name='discipline-detail'),
    path('catalog/natures/',               views.QuizNatureListCreateView.as_view(), name='nature-list-create'),
    path('catalog/natures/<uuid:pk>/',     views.QuizNatureDetailView.as_view(),     name='nature-detail'),
    path('catalog/tags/',                  views.TagListCreateView.as_view(),        name='tag-list-create'),
    path('catalog/tags/<uuid:pk>/',        views.TagDetailView.as_view(),            name='tag-detail'),
    path('catalog/bancas/',                views.BancaListCreateView.as_view(),      name='banca-list-create'),
    path('catalog/bancas/<uuid:pk>/',      views.BancaDetailView.as_view(),          name='banca-detail'),
    path('catalog/scoring-rules/',         views.ScoringRuleListView.as_view(),      name='scoring-rule-list'),
    path('catalog/scoring-rules/<uuid:pk>/', views.ScoringRuleDetailView.as_view(), name='scoring-rule-detail'),
]
