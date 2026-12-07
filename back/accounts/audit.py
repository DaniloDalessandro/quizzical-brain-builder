"""Utilitário de auditoria - use `log_action` em qualquer view ou signal."""

from __future__ import annotations

from contextvars import ContextVar

# Requisição HTTP em andamento, para que signals (sem acesso ao request) saibam
# quem fez a ação. O DRF propaga o usuário autenticado (JWT) para o HttpRequest.
_current_request: ContextVar = ContextVar('audit_current_request', default=None)


class CurrentRequestMiddleware:
    """Guarda o request atual num ContextVar durante a requisição."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = _current_request.set(request)
        try:
            return self.get_response(request)
        finally:
            _current_request.reset(token)


def get_current_user():
    """Usuário autenticado da requisição em andamento, ou None."""
    request = _current_request.get()
    user = getattr(request, 'user', None) if request is not None else None
    if user is not None and getattr(user, 'is_authenticated', False):
        return user
    return None


def _get_client_ip(request) -> str | None:
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR')


def _resolve_user_name(user) -> str:
    if user is None:
        return 'Sistema'
    try:
        p = user.profile
        return p.full_name or user.email
    except Exception:
        return user.email


def log_action(request, action: str, module: str, details: str = '', status: str = 'success', user=None) -> None:
    """Registra uma ação no log de auditoria a partir de uma requisição HTTP.

    Passe `user` quando a ação autentica alguém (login, cadastro): nesse momento
    `request.user` ainda é anônimo.
    """
    from .models import AuditLog
    try:
        if user is None and request.user.is_authenticated:
            user = request.user
        AuditLog.objects.create(
            user=user,
            user_name=_resolve_user_name(user),
            action=action,
            module=module,
            details=details,
            ip_address=_get_client_ip(request),
            status=status,
        )
    except Exception:
        pass  # log nunca deve quebrar o fluxo principal


def log_action_direct(user, action: str, module: str, details: str = '', status: str = 'success', ip: str | None = None) -> None:
    """Registra uma ação diretamente (sem request) - útil em signals e tasks.

    Sem `user`, usa o usuário da requisição em andamento (se houver).
    """
    from .models import AuditLog
    try:
        if user is None:
            user = get_current_user()
        AuditLog.objects.create(
            user=user,
            user_name=_resolve_user_name(user),
            action=action,
            module=module,
            details=details,
            ip_address=ip,
            status=status,
        )
    except Exception:
        pass
