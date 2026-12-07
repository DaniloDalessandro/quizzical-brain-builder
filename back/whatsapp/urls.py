from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    EvolutionConfigViewSet,
    WhatsAppTemplateViewSet,
    WhatsAppMessageViewSet,
    SendManualMessageView,
    UsersWithWhatsAppView,
    WhatsAppMediaUploadView,
)

router = DefaultRouter()
router.register(r"config", EvolutionConfigViewSet, basename="whatsapp-config")
router.register(r"templates", WhatsAppTemplateViewSet, basename="whatsapp-template")
router.register(r"messages", WhatsAppMessageViewSet, basename="whatsapp-message")

urlpatterns = [
    path("", include(router.urls)),
    path("send/", SendManualMessageView.as_view(), name="whatsapp-send"),
    path("users/", UsersWithWhatsAppView.as_view(), name="whatsapp-users"),
    path("media/", WhatsAppMediaUploadView.as_view(), name="whatsapp-media-upload"),
]
