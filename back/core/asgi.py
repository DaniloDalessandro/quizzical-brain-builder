"""
ASGI config for core project — suporta HTTP (Django) + WebSocket (Channels).
"""
import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
django.setup()

from django.core.asgi import get_asgi_application  # noqa: E402
from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402
from live_quiz.routing import websocket_urlpatterns  # noqa: E402
from .ws_middleware import JWTCookieAuthMiddleware  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": get_asgi_application(),
        "websocket": AllowedHostsOriginValidator(
            JWTCookieAuthMiddleware(URLRouter(websocket_urlpatterns))
        ),
    }
)
