from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class LoginThrottle(AnonRateThrottle):
    """10 tentativas de login por minuto por IP."""
    scope = 'login'


class RegisterThrottle(AnonRateThrottle):
    """5 registros por minuto por IP."""
    scope = 'register'


class PasswordResetThrottle(AnonRateThrottle):
    """5 pedidos de reset por minuto por IP."""
    scope = 'password_reset'


class PasswordChangeThrottle(UserRateThrottle):
    """5 trocas de senha por minuto por usuário autenticado (dificulta adivinhar a senha atual)."""
    scope = 'password_change'


class UserSearchThrottle(UserRateThrottle):
    """30 buscas de usuário por minuto por usuário autenticado."""
    scope = 'user_search'


class VoucherRedeemThrottle(UserRateThrottle):
    """10 tentativas de resgate de voucher por minuto (dificulta chutar códigos)."""
    scope = 'voucher_redeem'
