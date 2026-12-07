from django.contrib import admin
from django.urls import include, path
from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView, SpectacularRedocView
from .health_views import liveness, readiness

urlpatterns = [
    # Healthchecks - sem autenticacao
    path('api/health/',        lambda r: JsonResponse({'ok': True})),
    path('api/health/live/',   liveness),
    path('api/health/ready/',  readiness),
    path('admin/',           admin.site.urls),
    path('api/accounts/',    include('accounts.urls')),
    path('api/simulados/',   include('quizzes.urls')),
    path('api/whatsapp/',    include('whatsapp.urls')),
    path('api/study-plans/', include('study_plans.urls')),
    path('api/emails/',      include('emails.urls')),
    path('api/live-quiz/',   include('live_quiz.urls')),
    # OpenAPI schema + UI
    path('api/schema/',      SpectacularAPIView.as_view(),        name='schema'),
    path('api/docs/',        SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/',       SpectacularRedocView.as_view(url_name='schema'),   name='redoc'),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
