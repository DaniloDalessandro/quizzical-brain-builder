"""
Middleware ASGI que autentica o usuário via cookie JWT antes de upgradar para WebSocket.
Reutiliza a lógica da autenticação REST (CookieJWTAuthentication).
"""
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser
from django.contrib.auth import get_user_model

User = get_user_model()


class JWTCookieAuthMiddleware(BaseMiddleware):
    async def __call__(self, scope, receive, send):
        scope["user"] = await self._authenticate(scope)
        return await super().__call__(scope, receive, send)

    async def _authenticate(self, scope):
        from channels.db import database_sync_to_async
        return await database_sync_to_async(self._sync_authenticate)(scope)

    def _sync_authenticate(self, scope):
        from accounts.authentication import CookieJWTAuthentication
        from rest_framework.request import Request
        from rest_framework.test import APIRequestFactory
        from urllib.parse import parse_qs

        headers = dict(scope.get("headers", []))

        # 1. Try cookie header (browser / standard auth)
        cookie_header = headers.get(b"cookie", b"").decode("latin1")

        # 2. Fall back to ?access_token= query param (React Native / OkHttp)
        if not cookie_header:
            qs = parse_qs(scope.get("query_string", b"").decode())
            token_param = qs.get("access_token", [None])[0]
            if token_param:
                cookie_header = f"access_token={token_param}"

        factory = APIRequestFactory()
        fake_request = factory.get("/", HTTP_COOKIE=cookie_header)
        drf_request = Request(fake_request)

        try:
            result = CookieJWTAuthentication().authenticate(drf_request)
            if result:
                return result[0]
        except Exception:
            pass
        return AnonymousUser()
