from django.urls import path
from .views import (
    EmailProviderListView, EmailProviderDetailView, EmailProviderTestView,
    EmailTemplateListView, EmailTemplateDetailView,
    EmailSendView, EmailTestView, EmailSignatureView,
    EmailHistoryListView,
)

urlpatterns = [
    # Provider
    path("providers/",                EmailProviderListView.as_view(),   name="email-providers"),
    path("providers/<uuid:pk>/",      EmailProviderDetailView.as_view(), name="email-provider-detail"),
    path("providers/<uuid:pk>/test/", EmailProviderTestView.as_view(),   name="email-provider-test"),

    # Templates
    path("templates/",                EmailTemplateListView.as_view(),   name="email-templates"),
    path("templates/<uuid:pk>/",      EmailTemplateDetailView.as_view(), name="email-template-detail"),

    # Send / Test
    path("send/",                     EmailSendView.as_view(),           name="email-send"),
    path("test/",                     EmailTestView.as_view(),           name="email-test"),

    # Assinatura padrao (pre-visualizacao)
    path("signature/",                EmailSignatureView.as_view(),      name="email-signature"),

    # History
    path("history/",                  EmailHistoryListView.as_view(),    name="email-history"),
]
