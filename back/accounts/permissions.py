from rest_framework.permissions import BasePermission
from .models import RolePermission, UserRole


def perm_required(codename: str):
    """
    Factory que retorna uma classe DRF BasePermission que verifica o codename RBAC.
    Uso: permission_classes = [perm_required('add_simulado')]
    """
    class _Perm(BasePermission):
        def has_permission(self, request, view):
            return user_has_perm(request.user, codename)
    _Perm.__name__ = f'HasPerm_{codename}'
    return _Perm


def user_has_perm(user, codename: str) -> bool:
    """Verifica se o usuário tem uma permissão via RBAC."""
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    roles = list(user.roles.values_list("role", flat=True))
    if not roles:
        # Sem papel cadastrado = participante (mesma regra do /api/accounts/me/).
        # Contas criadas pelo login com Google ficavam sem papel e eram barradas.
        roles = [UserRole.ROLE_PARTICIPANT]
    return RolePermission.objects.filter(
        role__in=roles,
        permission__codename=codename,
    ).exists()


class IsAdmin(BasePermission):
    """Usuário tem o papel admin."""
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return (
            request.user.is_superuser
            or request.user.roles.filter(role="admin").exists()
        )


class IsCreator(BasePermission):
    """Usuário com papel creator ou admin."""
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return (
            request.user.is_superuser
            or request.user.roles.filter(role__in=["admin", "creator"]).exists()
        )


class HasPermission(BasePermission):
    """
    Verifica a permissão RBAC definida em `required_permission` na view.
    Exemplo de uso na view:
        required_permission = 'quiz.create'
    """
    def has_permission(self, request, view):
        codename = getattr(view, "required_permission", None)
        if not codename:
            return request.user and request.user.is_authenticated
        return user_has_perm(request.user, codename)
