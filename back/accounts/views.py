import re
import logging
import secrets
import urllib.parse
import requests as http_requests
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_auth_requests

from django.conf import settings
from django.db import transaction
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError

from django.utils import timezone
from datetime import timedelta
from django.db.models import Q
from .avatars import AVATAR_CATALOG, CATEGORY_LABELS, CATEGORY_ORDER, DEFAULT_AVATAR
from .models import (
    User, Profile, UserRole, PasswordResetToken, UserEducation, AuditLog,
    AcademicFormation, Certification, Language, Course, Curso, AccountDeletion,
)
from .permissions import IsAdmin
from .permissions_catalog import (
    SYSTEM_PERMISSIONS_CATALOG,
    DEFAULT_ROLE_PERMISSIONS,
    ROLES,
)
from .audit import log_action
from .throttles import LoginThrottle, RegisterThrottle, PasswordResetThrottle, PasswordChangeThrottle
from .serializers import (
    CourseSerializer,
    CursoAutocompleteSerializer,
    CursoAdminSerializer,
    MeSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    UserAdminCreateSerializer,
    UserAdminSerializer,
    active_subscriptions_prefetch,
    UserEducationSerializer,
    AcademicFormationSerializer,
    CertificationSerializer,
    LanguageSerializer,
)

logger = logging.getLogger(__name__)


def _garante_papel_participante(user):
    """
    Dá o papel `participant` a quem entrou sem nenhum.

    O cadastro por formulario faz isso no RegisterSerializer; o login com
    Google criava o usuario e o perfil e esquecia o papel. Como toda permissao
    vem do papel, quem nascia pelo Google ficava sem acesso ao banco de
    questoes e aos recursos de IA.
    """
    if user.roles.exists():
        return
    UserRole.objects.get_or_create(
        user=user,
        role=UserRole.ROLE_PARTICIPANT,
        defaults={"created_by": user, "updated_by": user},
    )


def _set_auth_cookies(response, refresh):
    cookie_kwargs = {
        "httponly": True,
        "samesite": "Lax",
        "secure": getattr(settings, "COOKIE_SECURE", False),
    }
    response.set_cookie(
        "access_token",
        str(refresh.access_token),
        max_age=int(settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"].total_seconds()),
        **cookie_kwargs,
    )
    response.set_cookie(
        "refresh_token",
        str(refresh),
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        **cookie_kwargs,
    )


def _clear_auth_cookies(response):
    response.delete_cookie("access_token")
    response.delete_cookie("refresh_token")


# ── Avatars ───────────────────────────────────────────────────────────────────

class AvatarsListView(APIView):
    """
    GET /api/accounts/avatars/
    Retorna o catálogo de avatares agrupado por categoria.
    Público - qualquer pessoa pode listar (inclusive antes de fazer login).
    """
    permission_classes     = [AllowAny]
    authentication_classes = []

    def get(self, request):
        grouped = {}
        for cat in CATEGORY_ORDER:
            grouped[cat] = {
                "label":   CATEGORY_LABELS[cat],
                "avatars": [a for a in AVATAR_CATALOG if a["category"] == cat],
            }
        return Response({"categories": grouped})


# ── Autenticação ──────────────────────────────────────────────────────────────

class RegisterView(APIView):
    permission_classes    = [AllowAny]
    authentication_classes = []
    throttle_classes       = [RegisterThrottle]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Remove registro de exclusão anterior associado ao mesmo e-mail (re-cadastro)
        AccountDeletion.objects.filter(original_email__iexact=user.email).delete()

        try:
            from emails.services.email_service import EmailService
            nome = user.first_name or user.email
            EmailService.trigger_automation(
                "user_registered",
                to_email=user.email,
                to_name=nome,
                context={"nome": nome, "email": user.email},
            )
        except Exception:
            pass

        # ── Vincula convites pendentes de quiz ───────────────────────────────────────
        try:
            from quizzes.models import QuizInvite, Notification
            from quizzes.views import _create_notification
            pending_invites = (
                QuizInvite.objects
                .filter(email__iexact=user.email, status=QuizInvite.STATUS_PENDING)
                .select_related('quiz', 'quiz__creator')
            )
            for invite in pending_invites:
                creator_name = invite.quiz.creator.get_full_name() or invite.quiz.creator.email
                _create_notification(
                    user=user,
                    ntype=Notification.TYPE_QUIZ_INVITE,
                    title=f'Convite para: {invite.quiz.title}',
                    body=f'Você foi convidado por {creator_name} para participar do simulado "{invite.quiz.title}".',
                    link='/convites',
                    invite=invite,
                )
        except Exception:
            pass

        refresh = RefreshToken.for_user(user)
        data = MeSerializer(user).data
        response = Response(data, status=status.HTTP_201_CREATED)
        _set_auth_cookies(response, refresh)
        log_action(request, 'register', 'auth', f'Novo usuário: {user.email}', user=user)
        return response


class LoginView(APIView):
    permission_classes     = [AllowAny]
    authentication_classes = []
    throttle_classes       = [LoginThrottle]

    def post(self, request):
        email    = request.data.get("email", "").strip().lower()
        password = request.data.get("password", "")

        if not email or not password:
            return Response(
                {"detail": "E-mail e senha são obrigatórios."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            # Verifica se o e-mail pertence a uma conta excluída
            if AccountDeletion.objects.filter(original_email__iexact=email).exists():
                return Response(
                    {
                        "detail": (
                            "Esta conta foi excluída. "
                            "Para utilizar o NexusAI novamente, crie uma nova conta."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {"detail": "E-mail ou senha inválidos."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not user.check_password(password):
            return Response(
                {"detail": "E-mail ou senha inválidos."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Contas fixas de teste da HML nunca entram fora da HML (ex.: produção).
        from .contas_teste_hml import eh_conta_teste_hml, eh_hml
        if eh_conta_teste_hml(user.email) and not eh_hml():
            return Response(
                {"detail": "E-mail ou senha inválidos."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not user.is_active:
            # Distingue conta excluída pelo próprio usuário de conta desativada por admin
            if user.deleted_at is not None:
                return Response(
                    {
                        "detail": (
                            "Esta conta foi excluída. "
                            "Para utilizar o NexusAI novamente, crie uma nova conta."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {"detail": "Seu usuário está desativado. Entre em contato com o administrador."},
                status=status.HTTP_403_FORBIDDEN,
            )

        refresh = RefreshToken.for_user(user)
        data = MeSerializer(user).data
        response = Response(data)
        _set_auth_cookies(response, refresh)
        log_action(request, 'login', 'auth', f'Login: {user.email}', user=user)
        return response


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            token = request.COOKIES.get("refresh_token") or request.data.get("refresh")
            if token:
                RefreshToken(token).blacklist()
        except TokenError:
            pass
        response = Response({"detail": "Logout realizado."})
        _clear_auth_cookies(response)
        return response


def _current_refresh_jti(request):
    """jti do refresh token desta sessão (cookie ou corpo), ou None."""
    raw = request.COOKIES.get("refresh_token") or request.data.get("refresh")
    if not raw:
        return None
    try:
        return RefreshToken(raw)["jti"]
    except TokenError:
        return None


def _blacklist_user_refresh_tokens(user, keep_jti=None) -> int:
    """
    Invalida os refresh tokens ainda válidos do usuário (todas as sessões),
    exceto o de jti `keep_jti`. Os access tokens já emitidos continuam válidos
    até expirar (JWT_ACCESS_MINUTES, padrão 60 min).
    """
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

    tokens = OutstandingToken.objects.filter(
        user=user,
        expires_at__gt=timezone.now(),
        blacklistedtoken__isnull=True,
    )
    if keep_jti:
        tokens = tokens.exclude(jti=keep_jti)
    count = 0
    for token in tokens:
        BlacklistedToken.objects.get_or_create(token=token)
        count += 1
    return count


class LogoutAllView(APIView):
    """
    POST /api/accounts/logout-all/

    Encerra a sessão em todos os dispositivos: invalida todos os refresh tokens
    do usuário e limpa os cookies desta sessão.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        count = _blacklist_user_refresh_tokens(request.user)
        log_action(request, 'logout_all', 'auth', f'Sessões encerradas em todos os dispositivos: {count}')
        response = Response({"detail": "Sessões encerradas em todos os dispositivos.", "sessions": count})
        _clear_auth_cookies(response)
        return response


class ChangePasswordView(APIView):
    """
    POST /api/accounts/change-password/
    Body: { old_password, new_password, confirm_password }

    Troca a senha do usuário autenticado e encerra as outras sessões
    (mantém a sessão atual).
    """
    permission_classes = [IsAuthenticated]
    throttle_classes = [PasswordChangeThrottle]

    def post(self, request):
        user = request.user
        old_password = request.data.get("old_password", "")
        new_password = request.data.get("new_password", "")
        confirm_password = request.data.get("confirm_password", new_password)

        if not old_password or not new_password:
            return Response(
                {"detail": "Informe a senha atual e a nova senha."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.has_usable_password():
            return Response(
                {
                    "detail": (
                        "Sua conta usa login com Google e não tem senha. "
                        "Para criar uma, use 'Esqueci minha senha' na tela de login."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.check_password(old_password):
            return Response(
                {"detail": "Senha atual incorreta.", "old_password": ["Senha atual incorreta."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(new_password) < 6:
            return Response(
                {"detail": "A nova senha deve ter no mínimo 6 caracteres.",
                 "new_password": ["Mínimo 6 caracteres."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_password != confirm_password:
            return Response(
                {"detail": "As senhas não coincidem.", "confirm_password": ["As senhas não coincidem."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_password == old_password:
            return Response(
                {"detail": "A nova senha deve ser diferente da atual."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=["password"])
        others = _blacklist_user_refresh_tokens(user, keep_jti=_current_refresh_jti(request))
        log_action(request, 'password_change', 'auth', f'Troca de senha; outras sessões encerradas: {others}')
        return Response({"detail": "Senha alterada com sucesso.", "other_sessions_closed": others})


class DeleteAccountView(APIView):
    """
    DELETE /api/accounts/me/delete/

    Exclui (soft-delete + anonimização) a conta do usuário autenticado.
    - Requer motivo obrigatório (um dos 5 códigos definidos).
    - Se motivo = 'OTHER', reason_detail é obrigatório (máx. 500 chars).
    - Executa em transaction: anonimiza dados, cancela assinaturas, blacklista tokens.
    - Libera o e-mail para novo cadastro futuro.
    """
    permission_classes = [IsAuthenticated]

    VALID_REASONS = {'NOT_USING', 'NOT_SATISFIED', 'PROBLEMS', 'DOES_NOT_MEET_NEEDS', 'OTHER'}

    def delete(self, request):
        reason = (request.data.get('reason') or '').strip()
        reason_detail = (request.data.get('reason_detail') or '').strip()

        # Validações
        if not reason:
            return Response(
                {'detail': 'O motivo da exclusão é obrigatório.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if reason not in self.VALID_REASONS:
            return Response(
                {'detail': 'Motivo inválido.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if reason == 'OTHER' and not reason_detail:
            return Response(
                {'detail': 'Por favor, descreva o motivo da exclusão.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Strip HTML/tags e limitar tamanho
        reason_detail_clean = re.sub(r'<[^>]+>', '', reason_detail).strip()
        if len(reason_detail_clean) > 500:
            return Response(
                {'detail': 'O motivo não pode ter mais de 500 caracteres.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        original_email = user.email

        try:
            with transaction.atomic():
                # 1. Registra a exclusão antes de anonimizar
                AccountDeletion.objects.create(
                    user=user,
                    original_email=original_email,
                    reason=reason,
                    reason_detail=reason_detail_clean,
                    deleted_at=timezone.now(),
                )

                # 2. Cancela assinaturas ativas
                user.subscriptions.filter(status='active').update(
                    status='cancelled',
                    notes='Cancelada automaticamente pela exclusão da conta.',
                )

                # 3. Anonimiza o perfil
                try:
                    profile = user.profile
                    profile.first_name = 'Usuário'
                    profile.last_name = 'excluído'
                    profile.cpf = None
                    profile.phone = ''
                    profile.whatsapp = ''
                    profile.avatar_url = None
                    profile.birth_date = None
                    profile.city = ''
                    profile.state = ''
                    profile.save(update_fields=[
                        'first_name', 'last_name', 'cpf', 'phone', 'whatsapp',
                        'avatar_url', 'birth_date', 'city', 'state',
                    ])
                except Profile.DoesNotExist:
                    pass

                # 4. Anonimiza e desativa o usuário
                anon_email = f"deleted_{str(user.id)[:8]}@deleted.nexusai"
                user.email = anon_email
                user.username = f"deleted_{str(user.id)[:8]}"
                user.first_name = ''
                user.last_name = ''
                user.is_active = False
                user.deleted_at = timezone.now()
                user.deletion_reason = reason
                user.deletion_reason_detail = reason_detail_clean
                user.save(update_fields=[
                    'email', 'username', 'first_name', 'last_name',
                    'is_active', 'deleted_at', 'deletion_reason', 'deletion_reason_detail',
                ])

                # 5. Blacklist do refresh token
                try:
                    token = request.COOKIES.get('refresh_token') or request.data.get('refresh')
                    if token:
                        RefreshToken(token).blacklist()
                except TokenError:
                    pass

                # 6. Auditoria (sem expor dados sensíveis)
                AuditLog.objects.create(
                    user=None,
                    user_name=original_email,
                    action='account_deleted',
                    module='auth',
                    details=f'Conta excluída. Motivo: {reason}',
                    ip_address=_get_client_ip(request),
                    status='success',
                )

        except Exception as exc:
            return Response(
                {'detail': 'Não foi possível excluir a conta. Tente novamente.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        response = Response({'detail': 'Conta excluída com sucesso.'}, status=status.HTTP_200_OK)
        _clear_auth_cookies(response)
        return response


def _get_client_ip(request) -> str | None:
    """Extrai IP do cliente a partir do request."""
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR')


class TokenRefreshView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        token = request.COOKIES.get("refresh_token") or request.data.get("refresh")
        if not token:
            return Response(
                {"detail": "Refresh token não encontrado."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        try:
            refresh = RefreshToken(token)
            new_access  = str(refresh.access_token)
            new_refresh = str(refresh)
            response = Response({
                "access":  new_access,
                "refresh": new_refresh,
                "detail":  "Token renovado.",
            })
            _set_auth_cookies(response, refresh)
            return response
        except TokenError:
            return Response(
                {"detail": "Token inválido ou expirado."},
                status=status.HTTP_401_UNAUTHORIZED,
            )


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.contrib.auth import get_user_model
        User = get_user_model()
        user = (
            User.objects
            .select_related('profile')
            .prefetch_related(
                'profile__academic_formations',
                'profile__certifications',
                'profile__languages',
                'roles',
            )
            .get(pk=request.user.pk)
        )
        return Response(MeSerializer(user).data)


class ProfileUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        serializer = ProfileUpdateSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save(updated_by=request.user)
        return Response(ProfileUpdateSerializer(instance).data)


# ── Recuperação de Senha ──────────────────────────────────────────────────────

class ForgotPasswordView(APIView):
    permission_classes     = [AllowAny]
    authentication_classes = []
    throttle_classes       = [PasswordResetThrottle]

    def post(self, request):
        email = request.data.get("email", "").strip()
        # Sempre retorna 200 para não revelar se o e-mail existe
        if not email:
            return Response({"detail": "E-mail é obrigatório."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            user = User.objects.get(email=email, is_active=True)
            # Invalida tokens anteriores não usados
            PasswordResetToken.objects.filter(user=user, used=False).update(used=True)

            reset_token = PasswordResetToken.objects.create(
                user=user,
                expires_at=timezone.now() + timedelta(hours=1),
                created_by=user,
                updated_by=user,
            )
            frontend_url = settings.FRONTEND_URL.rstrip("/")
            reset_link = f"{frontend_url}/reset-password?token={reset_token.token}"

            from emails.services.email_service import EmailService
            nome = user.first_name or user.email
            EmailService.trigger_automation(
                "password_reset",
                to_email=user.email,
                to_name=nome,
                context={"nome": nome, "reset_link": reset_link},
            )
        except User.DoesNotExist:
            pass  # não revela se o e-mail existe

        return Response({"detail": "Se o e-mail existir, você receberá as instruções em breve."})


class ResetPasswordView(APIView):
    permission_classes     = [AllowAny]
    authentication_classes = []
    throttle_classes       = [PasswordResetThrottle]

    def post(self, request):
        token_value = request.data.get("token", "").strip()
        password = request.data.get("password", "")

        if not token_value or not password:
            return Response(
                {"detail": "Token e senha são obrigatórios."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(password) < 6:
            return Response(
                {"detail": "Senha deve ter no mínimo 6 caracteres."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            reset_token = PasswordResetToken.objects.select_related("user").get(token=token_value)
        except PasswordResetToken.DoesNotExist:
            return Response({"detail": "Token inválido."}, status=status.HTTP_400_BAD_REQUEST)

        if not reset_token.is_valid():
            return Response(
                {"detail": "Token expirado ou já utilizado."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = reset_token.user
        user.set_password(password)
        user.save()

        reset_token.used = True
        reset_token.updated_by = user
        reset_token.save()

        return Response({"detail": "Senha redefinida com sucesso."})


# ── RBAC - Gestão de Usuários (admin) ─────────────────────────────────────────

class UserListView(APIView):
    """Lista todos os usuários com seus perfis e papéis. Somente admin."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        users = User.objects.select_related("profile").prefetch_related(
            "roles", "profile__academic_formations", "profile__certifications",
            active_subscriptions_prefetch(),
        ).order_by("email")
        serializer = UserAdminSerializer(users, many=True)
        return Response(serializer.data)

    def post(self, request):
        """
        Cria usuário via wizard completo (RegisterSerializer).
        Não altera os cookies do administrador que faz a requisição.
        """
        data = dict(request.data)
        # Se senha não fornecida, gera automaticamente
        if not data.get('password'):
            alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
            data['password'] = ''.join(secrets.choice(alphabet) for _ in range(12))
            auto_pwd = data['password']
        else:
            auto_pwd = None

        serializer = RegisterSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        profile = getattr(user, 'profile', None)
        name = profile.first_name if profile and profile.first_name else user.email
        login_url = f"{settings.FRONTEND_URL}/login"
        try:
            from emails.services.email_service import EmailService
            # Sem senha digitada, a pessoa precisa receber a que foi gerada:
            # vai o template de senha temporaria. Com senha definida pelo admin,
            # vai o de boas-vindas. O "new_admin" nao entra aqui — ele e so para
            # promocao a administrador, no UserRoleManageView.
            EmailService.trigger_automation(
                "temp_password" if auto_pwd else "user_registered",
                to_email=user.email,
                to_name=name,
                context={
                    "nome": name,
                    "email": user.email,
                    "senha_temp": auto_pwd,
                    "link_login": login_url,
                },
            )
        except Exception:
            logger.exception("Falha ao enviar o e-mail de criacao de %s", user.pk)

        log_action(request, 'user_created', 'usuarios', f'Usuário criado: {user.email}')
        # IMPORTANTE: não define cookies - admin continua autenticado
        return Response(UserAdminSerializer(user).data, status=status.HTTP_201_CREATED)



class UserDetailView(APIView):
    """GET /api/accounts/users/{user_id}/ - retorna perfil completo de um usuário. Somente admin."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request, user_id):
        try:
            user = User.objects.select_related("profile").prefetch_related(
                "roles", "profile__academic_formations", "profile__certifications",
                active_subscriptions_prefetch(),
            ).get(pk=user_id)
        except User.DoesNotExist:
            return Response({'detail': 'Usuário não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(UserAdminSerializer(user).data)


class UserToggleActiveView(APIView):
    """PATCH /api/accounts/users/{user_id}/active/ – ativa ou desativa usuário. Somente admin."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def patch(self, request, user_id):
        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return Response({'detail': 'Usuário não encontrado.'}, status=status.HTTP_404_NOT_FOUND)

        # Impede que admin desative a si mesmo
        if str(user.pk) == str(request.user.pk):
            return Response({'detail': 'Você não pode desativar sua própria conta.'}, status=status.HTTP_400_BAD_REQUEST)

        is_active = request.data.get('is_active')
        if is_active is None:
            return Response({'detail': 'O campo is_active é obrigatório.'}, status=status.HTTP_400_BAD_REQUEST)

        target_is_admin = user.is_superuser or user.roles.filter(role=UserRole.ROLE_ADMIN).exists()
        if target_is_admin and not bool(is_active):
            return Response(
                {'detail': 'Administradores nao podem ser inativados por esta tela.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.is_active = bool(is_active)
        user.save(update_fields=['is_active'])
        action = 'ativado' if user.is_active else 'desativado'
        log_action(request, 'user_status_updated', 'usuarios', f'Usuario {action}: {user.email}')
        return Response(UserAdminSerializer(user).data)


# ── RBAC - Permissões ─────────────────────────────────────────────────────────

class UserRoleManageView(APIView):
    """Atribuir papel admin ou participante. Somente admin."""
    permission_classes = [IsAuthenticated, IsAdmin]
    allowed_roles = {UserRole.ROLE_ADMIN, UserRole.ROLE_PARTICIPANT}

    def post(self, request, user_id):
        role = request.data.get("role")
        if role not in self.allowed_roles:
            return Response({"detail": "Papel invalido."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return Response({"detail": "Usuario nao encontrado."}, status=status.HTTP_404_NOT_FOUND)

        if str(user.pk) == str(request.user.pk) and role != UserRole.ROLE_ADMIN:
            return Response(
                {"detail": "Voce nao pode remover seu proprio acesso de administrador."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        UserRole.objects.filter(user=user).exclude(role=role).delete()
        _, created = UserRole.objects.get_or_create(
            user=user,
            role=role,
            defaults={"created_by": request.user, "updated_by": request.user},
        )
        if not user.is_superuser:
            user.is_staff = role == UserRole.ROLE_ADMIN
            user.save(update_fields=["is_staff"])
        log_action(request, 'user_role_updated', 'usuarios', f'Papel {role} atribuido a {user.email}')

        # Notifica usuário ao ser promovido a admin pela primeira vez
        if role == UserRole.ROLE_ADMIN and created:
            try:
                from emails.services.email_service import EmailService
                profile = getattr(user, 'profile', None)
                name = (profile.first_name if profile and profile.first_name else None) or user.first_name or user.email
                EmailService.trigger_automation(
                    "new_admin",
                    to_email=user.email,
                    to_name=name,
                    context={"nome": name, "email": user.email},
                )
            except Exception:
                pass

        status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(UserAdminSerializer(user).data, status=status_code)

    def delete(self, request, user_id):
        role = request.data.get("role")
        if role not in self.allowed_roles:
            return Response({"detail": "Papel invalido."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return Response({"detail": "Usuario nao encontrado."}, status=status.HTTP_404_NOT_FOUND)
        if str(user.pk) == str(request.user.pk) and role == UserRole.ROLE_ADMIN:
            return Response(
                {"detail": "Voce nao pode remover seu proprio acesso de administrador."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        UserRole.objects.filter(user=user, role=role).delete()
        UserRole.objects.get_or_create(
            user=user,
            role=UserRole.ROLE_PARTICIPANT,
            defaults={"created_by": request.user, "updated_by": request.user},
        )
        if not user.is_superuser:
            user.is_staff = False
            user.save(update_fields=["is_staff"])
        log_action(request, 'user_role_updated', 'usuarios', f'Papel participante atribuido a {user.email}')
        return Response(UserAdminSerializer(user).data)


class UserPasswordResetByAdminView(APIView):
    """POST /api/accounts/users/{user_id}/reset-password/ - gera senha e envia por e-mail."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, user_id):
        try:
            user = User.objects.prefetch_related("roles").get(pk=user_id)
        except User.DoesNotExist:
            return Response({"detail": "Usuario nao encontrado."}, status=status.HTTP_404_NOT_FOUND)

        if user.is_superuser or user.roles.filter(role=UserRole.ROLE_ADMIN).exists():
            return Response(
                {"detail": "A redefinicao por esta tela e permitida apenas para usuarios comuns."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
        new_password = ''.join(secrets.choice(alphabet) for _ in range(12))
        user.set_password(new_password)
        user.save(update_fields=["password"])

        profile = getattr(user, "profile", None)
        name = profile.first_name if profile and profile.first_name else user.email
        # Antes isto disparava "new_admin", cujo template diz "voce agora e
        # administrador" e nao renderiza senha_temp: a pessoa perdia o acesso e
        # recebia um e-mail sem a senha. Agora vai o template de senha temporaria.
        enviado = False
        try:
            from emails.services.email_service import EmailService
            resultado = EmailService.trigger_automation(
                "temp_password",
                to_email=user.email,
                to_name=name,
                context={
                    "nome": name,
                    "email": user.email,
                    "senha_temp": new_password,
                    "link_login": f"{settings.FRONTEND_URL}/login",
                },
            )
            enviado = bool(getattr(resultado, "success", False))
        except Exception:
            logger.exception("Falha ao enviar a senha temporaria para %s", user.pk)

        log_action(request, 'user_password_reset', 'usuarios', f'Senha redefinida para {user.email}')
        if not enviado:
            # A senha ja foi trocada: dizer que deu certo deixaria o admin sem
            # saber que a pessoa ficou sem acesso e sem o e-mail.
            return Response(
                {"detail": "A senha foi redefinida, mas o e-mail nao pode ser enviado. "
                           "Avise o usuario por outro canal."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({"detail": "Nova senha enviada por e-mail."})


# ── Educação do usuário ───────────────────────────────────────────────────────

class UserEducationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        educations = UserEducation.objects.filter(profile=request.user.profile)
        return Response(UserEducationSerializer(educations, many=True).data)

    def post(self, request):
        serializer = UserEducationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(profile=request.user.profile)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class UserEducationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_obj(self, request, pk):
        try:
            return UserEducation.objects.get(pk=pk, profile=request.user.profile)
        except UserEducation.DoesNotExist:
            return None

    def patch(self, request, pk):
        obj = self._get_obj(request, pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=status.HTTP_404_NOT_FOUND)
        serializer = UserEducationSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pk):
        obj = self._get_obj(request, pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=status.HTTP_404_NOT_FOUND)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── Google OAuth ───────────────────────────────────────────────────────────────

class GoogleAuthRedirectView(APIView):
    """Retorna a URL de autorização OAuth do Google para o frontend redirecionar."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        state = secrets.token_urlsafe(32)
        # Armazena o state na sessão para validação no callback (CSRF OAuth)
        request.session['oauth_state'] = state
        request.session.save()
        params = {
            "client_id":     settings.GOOGLE_CLIENT_ID,
            "redirect_uri":  settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope":         "openid email profile",
            "access_type":   "offline",
            "state":         state,
            "prompt":        "select_account",
        }
        url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode(params)
        return Response({"url": url})


class GoogleAuthCallbackView(APIView):
    """Recebe o code OAuth, troca por dados do usuário e emite cookies JWT."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        code  = request.data.get("code", "").strip()
        state = request.data.get("state", "").strip()

        if not code:
            return Response({"detail": "Código não fornecido."}, status=status.HTTP_400_BAD_REQUEST)

        # Valida state para prevenir CSRF no fluxo OAuth
        expected_state = request.session.pop('oauth_state', None)
        if not expected_state or not secrets.compare_digest(expected_state, state):
            return Response({"detail": "State inválido. Tente novamente."}, status=status.HTTP_400_BAD_REQUEST)

        # Troca o code pelo access_token (redirect_uri sempre do settings, nunca do request)
        token_resp = http_requests.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code":          code,
                "client_id":     settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri":  settings.GOOGLE_REDIRECT_URI,
                "grant_type":    "authorization_code",
            },
            timeout=10,
        )
        if not token_resp.ok:
            return Response({"detail": "Falha ao obter token do Google."}, status=status.HTTP_400_BAD_REQUEST)

        access_token = token_resp.json().get("access_token")
        if not access_token:
            return Response({"detail": "Token de acesso inválido."}, status=status.HTTP_400_BAD_REQUEST)

        # Busca dados do usuário no Google
        info_resp = http_requests.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=10,
        )
        if not info_resp.ok:
            return Response({"detail": "Falha ao obter informações do usuário."}, status=status.HTTP_400_BAD_REQUEST)

        info       = info_resp.json()
        google_id  = info.get("id", "")
        email      = info.get("email", "").strip().lower()
        first_name = info.get("given_name", "")
        last_name  = info.get("family_name", "")

        if not email or not google_id:
            return Response({"detail": "Informações do Google incompletas."}, status=status.HTTP_400_BAD_REQUEST)

        # Busca ou cria o usuário local
        created = False
        user = None

        try:
            user = User.objects.get(google_id=google_id)
        except User.DoesNotExist:
            try:
                user = User.objects.get(email__iexact=email)
                if not user.google_id:
                    user.google_id = google_id
                    user.save(update_fields=["google_id"])
            except User.DoesNotExist:
                user = User(email=email, username=email, google_id=google_id, is_active=True)
                user.set_unusable_password()
                user.save()
                Profile.objects.create(
                    user=user,
                    first_name=first_name,
                    last_name=last_name,
                    avatar_url=DEFAULT_AVATAR["url"],
                    created_by=user,
                    updated_by=user,
                )
                UserRole.objects.get_or_create(
                    user=user, role=UserRole.ROLE_PARTICIPANT,
                    defaults={"created_by": user, "updated_by": user},
                )
                created = True

        if not user.is_active:
            return Response({"detail": "Usuário inativo."}, status=status.HTTP_400_BAD_REQUEST)

        # Garante que usuários existentes com foto do Google usem avatar do sistema
        try:
            profile = user.profile
            if not profile.avatar_url or profile.avatar_url.startswith("https://lh3.googleusercontent.com"):
                profile.avatar_url = DEFAULT_AVATAR["url"]
                profile.save(update_fields=["avatar_url"])
        except Profile.DoesNotExist:
            pass

        # Vale para conta nova e tambem conserta quem ja entrou sem papel antes
        # desta correcao: no proximo login o papel aparece.
        _garante_papel_participante(user)

        refresh = RefreshToken.for_user(user)
        response_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        response = Response(MeSerializer(user).data, status=response_status)
        _set_auth_cookies(response, refresh)
        return response


# ── Google Credential Login (id_token ou access_token via @react-oauth/google) ─

class GoogleCredentialLoginView(APIView):
    """
    Aceita dois formatos:
      { "credential": "<google_id_token>" }   - fluxo One Tap / GoogleLogin
      { "access_token": "<oauth2_token>" }    - fluxo useGoogleLogin implicit

    POST /api/accounts/auth/google/credential/
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        credential   = request.data.get('credential', '').strip()
        access_token = request.data.get('access_token', '').strip()

        if not credential and not access_token:
            return Response({'detail': 'Credencial não fornecida.'}, status=status.HTTP_400_BAD_REQUEST)

        if credential:
            # Fluxo ID Token (Google One Tap / componente GoogleLogin)
            try:
                idinfo = google_id_token.verify_oauth2_token(
                    credential,
                    google_auth_requests.Request(),
                    settings.GOOGLE_CLIENT_ID,
                )
            except ValueError:
                return Response({'detail': 'Token do Google inválido ou expirado.'}, status=status.HTTP_400_BAD_REQUEST)

            google_id  = idinfo.get('sub', '')
            email      = idinfo.get('email', '').strip().lower()
            first_name = idinfo.get('given_name', '')
            last_name  = idinfo.get('family_name', '')
        else:
            # Fluxo Access Token (useGoogleLogin implicit flow)
            try:
                resp = http_requests.get(
                    'https://www.googleapis.com/oauth2/v1/userinfo',
                    headers={'Authorization': f'Bearer {access_token}'},
                    timeout=10,
                )
                resp.raise_for_status()
                info = resp.json()
            except Exception:
                return Response({'detail': 'Token do Google inválido ou expirado.'}, status=status.HTTP_400_BAD_REQUEST)

            google_id  = info.get('id', '')
            email      = info.get('email', '').strip().lower()
            first_name = info.get('given_name', '')
            last_name  = info.get('family_name', '')

        if not email or not google_id:
            return Response({'detail': 'Informações do Google incompletas.'}, status=status.HTTP_400_BAD_REQUEST)

        created = False
        user    = None

        try:
            user = User.objects.get(google_id=google_id)
        except User.DoesNotExist:
            try:
                user = User.objects.get(email__iexact=email)
                if not user.google_id:
                    user.google_id = google_id
                    user.save(update_fields=['google_id'])
            except User.DoesNotExist:
                user = User(email=email, username=email, google_id=google_id, is_active=True)
                user.set_unusable_password()
                user.save()
                Profile.objects.create(
                    user=user,
                    first_name=first_name,
                    last_name=last_name,
                    avatar_url=DEFAULT_AVATAR["url"],
                    created_by=user,
                    updated_by=user,
                )
                UserRole.objects.get_or_create(
                    user=user, role=UserRole.ROLE_PARTICIPANT,
                    defaults={"created_by": user, "updated_by": user},
                )
                created = True

        if not user.is_active:
            return Response({'detail': 'Usuário inativo.'}, status=status.HTTP_400_BAD_REQUEST)

        # Garante que usuários existentes com foto do Google usem avatar do sistema
        try:
            profile = user.profile
            if not profile.avatar_url or profile.avatar_url.startswith("https://lh3.googleusercontent.com"):
                profile.avatar_url = DEFAULT_AVATAR["url"]
                profile.save(update_fields=['avatar_url'])
        except Profile.DoesNotExist:
            pass

        # Mesmo motivo do callback: papel para conta nova e conserto de quem
        # ja entrou sem nenhum.
        _garante_papel_participante(user)

        refresh         = RefreshToken.for_user(user)
        response_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        response        = Response(MeSerializer(user).data, status=response_status)
        _set_auth_cookies(response, refresh)
        return response


# ── Gestão de Permissões por Papel (admin) ────────────────────────────────────

def _sync_permissions(actor=None):
    """
    Alinha a tabela Permission ao catalogo e, so para papel que ainda nao tem
    nenhuma permissao, aplica os defaults.

    Antes isto rodava `get_or_create` em cima de DEFAULT_ROLE_PERMISSIONS a cada
    GET da tela. Resultado: o admin revogava uma permissao padrao, recarregava a
    pagina e ela voltava sozinha. Agora os defaults valem so na primeira subida
    de cada papel; depois disso quem manda e a tela.
    """
    from .models import Permission, RolePermission

    for item in SYSTEM_PERMISSIONS_CATALOG:
        Permission.objects.update_or_create(
            codename=item["codename"],
            defaults={
                "name":        item["name"],
                "description": item["description"],
                "updated_by":  actor,
            },
        )

    for role in ROLES:
        if RolePermission.objects.filter(role=role).exists():
            continue
        perms = Permission.objects.filter(codename__in=DEFAULT_ROLE_PERMISSIONS[role])
        RolePermission.objects.bulk_create(
            [
                RolePermission(role=role, permission=p, created_by=actor, updated_by=actor)
                for p in perms
            ],
            ignore_conflicts=True,
        )


class PermissionsView(APIView):
    """GET /api/accounts/permissions/ - lista permissões com atribuições por papel."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        from .models import Permission, RolePermission
        _sync_permissions(actor=request.user)

        assigned = {}
        for rp in RolePermission.objects.select_related("permission").all():
            assigned.setdefault(rp.permission.codename, set()).add(rp.role)

        catalog_meta = {p["codename"]: p for p in SYSTEM_PERMISSIONS_CATALOG}

        results = []
        for perm in Permission.objects.all().order_by("codename"):
            meta = catalog_meta.get(perm.codename, {})
            results.append({
                "codename":    perm.codename,
                "name":        perm.name,
                "description": perm.description,
                "category":    meta.get("category", "Outros"),
                "roles":       sorted(assigned.get(perm.codename, set())),
            })

        return Response(results)


class PermissionToggleView(APIView):
    """POST /api/accounts/permissions/{codename}/toggle/ - concede ou revoga para um papel."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, codename):
        from .models import Permission, RolePermission
        role = request.data.get("role", "").strip()
        if role not in ROLES:
            return Response({"detail": "Papel inválido."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            perm = Permission.objects.get(codename=codename)
        except Permission.DoesNotExist:
            return Response({"detail": "Permissão não encontrada."}, status=status.HTTP_404_NOT_FOUND)

        rp = RolePermission.objects.filter(role=role, permission=perm).first()
        if rp:
            rp.delete()
            granted = False
        else:
            RolePermission.objects.create(
                role=role, permission=perm,
                created_by=request.user, updated_by=request.user,
            )
            granted = True

        log_action(request, 'user_role_updated', 'usuarios',
                   f'Permissão {codename} {"concedida a" if granted else "revogada de"} {role}')
        return Response({"codename": codename, "role": role, "granted": granted})


# ── Formação Acadêmica ────────────────────────────────────────────────────────

class AcademicFormationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = AcademicFormation.objects.filter(profile=request.user.profile)
        return Response(AcademicFormationSerializer(qs, many=True).data)

    def post(self, request):
        s = AcademicFormationSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(profile=request.user.profile)
        return Response(s.data, status=status.HTTP_201_CREATED)


class AcademicFormationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        try:
            return AcademicFormation.objects.get(pk=pk, profile=request.user.profile)
        except AcademicFormation.DoesNotExist:
            return None

    def patch(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        s = AcademicFormationSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── Certificações ─────────────────────────────────────────────────────────────

class CertificationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Certification.objects.filter(profile=request.user.profile)
        return Response(CertificationSerializer(qs, many=True).data)

    def post(self, request):
        s = CertificationSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(profile=request.user.profile)
        return Response(s.data, status=status.HTTP_201_CREATED)


class CertificationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        try:
            return Certification.objects.get(pk=pk, profile=request.user.profile)
        except Certification.DoesNotExist:
            return None

    def patch(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        s = CertificationSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── Idiomas ───────────────────────────────────────────────────────────────────

class LanguageListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Language.objects.filter(profile=request.user.profile)
        return Response(LanguageSerializer(qs, many=True).data)

    def post(self, request):
        s = LanguageSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(profile=request.user.profile)
        return Response(s.data, status=status.HTTP_201_CREATED)


class LanguageDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        try:
            return Language.objects.get(pk=pk, profile=request.user.profile)
        except Language.DoesNotExist:
            return None

    def patch(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        s = LanguageSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        obj = self._get(request, pk)
        if not obj:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)



# ── Audit Log ──────────────────────────────────────────────────────────────────

class AuditLogListView(APIView):
    """GET /api/accounts/audit/logs/ - retorna logs de auditoria (admin only)."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        from django.utils import timezone as tz

        qs = AuditLog.objects.select_related('user').all()

        # ── Filtros ──────────────────────────────────────────────────────
        search     = request.query_params.get('search', '').strip()
        action_f   = request.query_params.get('action', '').strip()
        status_f   = request.query_params.get('status', '').strip()
        module_f   = request.query_params.get('module', '').strip()
        date_f     = request.query_params.get('date', '').strip()
        user_f     = request.query_params.get('user', '').strip()

        if search:
            qs = qs.filter(
                Q(user_name__icontains=search) |
                Q(details__icontains=search) |
                Q(action__icontains=search) |
                Q(ip_address__icontains=search)
            )
        if action_f:
            qs = qs.filter(action=action_f)
        if status_f:
            qs = qs.filter(status=status_f)
        if module_f:
            qs = qs.filter(module=module_f)
        if date_f:
            qs = qs.filter(timestamp__date=date_f)
        if user_f:
            qs = qs.filter(user_name__icontains=user_f)

        # ── Ordenação ─────────────────────────────────────────────────────
        ordering   = request.query_params.get('ordering', '-timestamp').strip()
        valid_fields = {'timestamp', '-timestamp', 'user_name', '-user_name', 'status', '-status', 'module', '-module'}
        if ordering not in valid_fields:
            ordering = '-timestamp'
        qs = qs.order_by(ordering)

        # ── Stats de hoje ─────────────────────────────────────────────────
        today         = tz.now().date()
        total_today   = AuditLog.objects.filter(timestamp__date=today).count()
        active_users  = AuditLog.objects.filter(timestamp__date=today).exclude(user=None).values('user').distinct().count()
        errors_today  = AuditLog.objects.filter(timestamp__date=today, status='error').count()
        quizzes_today = AuditLog.objects.filter(timestamp__date=today, action='quiz_created').count()

        # ── Paginação ─────────────────────────────────────────────────────
        page      = max(1, int(request.query_params.get('page', 1)))
        page_size = min(100, max(1, int(request.query_params.get('page_size', 20))))
        total     = qs.count()
        offset    = (page - 1) * page_size
        logs      = qs[offset: offset + page_size]

        results = [
            {
                'id':           str(log.id),
                'timestamp':    log.timestamp.isoformat(),
                'user_name':    (log.user_name if log.user_name and log.user_name != 'Anônimo' else 'Sistema'),
                'action':       log.action,
                'action_label': log.get_action_display(),
                'module':       log.module,
                'module_label': log.get_module_display(),
                'details':      log.details,
                'ip_address':   log.ip_address or '-',
                'status':       log.status,
            }
            for log in logs
        ]

        return Response({
            'results':    results,
            'total':      total,
            'page':       page,
            'page_size':  page_size,
            'stats': {
                'total_today':   total_today,
                'active_users':  active_users,
                'errors_today':  errors_today,
                'quizzes_today': quizzes_today,
            },
        })


# ── Course search ──────────────────────────────────────────────────────────────

class CourseSearchView(APIView):
    """
    GET /api/accounts/courses/?q=<termo>
    Retorna até 50 cursos que contenham o termo no nome.
    Mínimo de 2 caracteres para buscar.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        q = request.query_params.get('q', '').strip()
        if len(q) < 2:
            return Response([])
        courses = (
            Course.objects
            .filter(name__icontains=q)
            .order_by('name', 'course_type')[:50]
        )
        return Response(CourseSerializer(courses, many=True).data)


# ── Curso (catálogo novo) ──────────────────────────────────────────────────────

class CursoAutocompleteView(APIView):
    """
    GET /api/accounts/cursos/?q=<termo>&nivel=<NivelFormacao>
    Autocomplete: mínimo 2 caracteres, filtra por ativo=True, limite 20.
    AllowAny: necessário para funcionar no fluxo de cadastro (usuário não autenticado).
    """
    permission_classes = [AllowAny]

    def get(self, request):
        import unicodedata

        def _strip(s: str) -> str:
            return ''.join(
                c for c in unicodedata.normalize('NFD', s.lower())
                if unicodedata.category(c) != 'Mn'
            )

        q     = request.query_params.get('q', '').strip()
        nivel = request.query_params.get('nivel', '').strip().upper()
        grau  = request.query_params.get('grau', '').strip().upper()
        if len(q) < 2:
            return Response([])

        qs = Curso.objects.filter(ativo=True).order_by('nome')
        if nivel:
            qs = qs.filter(nivel_formacao=nivel)
        if grau:
            qs = qs.filter(grau_academico=grau)

        q_norm = _strip(q)
        matching = [c for c in qs if q_norm in _strip(c.nome)][:20]
        return Response(CursoAutocompleteSerializer(matching, many=True).data)


class CursoAdminListCreateView(APIView):
    """
    GET  /api/accounts/cursos/admin/        – lista todos (admin)
    POST /api/accounts/cursos/admin/        – cria curso (admin)
    """
    permission_classes = [IsAdmin]

    def get(self, request):
        qs = Curso.objects.select_related('created_by', 'updated_by').all()
        return Response(CursoAdminSerializer(qs, many=True).data)

    def post(self, request):
        serializer = CursoAdminSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(created_by=request.user, updated_by=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class CursoAdminDetailView(APIView):
    """
    GET    /api/accounts/cursos/admin/<uuid:pk>/
    PATCH  /api/accounts/cursos/admin/<uuid:pk>/
    DELETE /api/accounts/cursos/admin/<uuid:pk>/  (soft-delete: ativo=False)
    """
    permission_classes = [IsAdmin]

    def _get_obj(self, pk):
        try:
            return Curso.objects.select_related('created_by', 'updated_by').get(pk=pk)
        except Curso.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get_obj(pk)
        if obj is None:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(CursoAdminSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get_obj(pk)
        if obj is None:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        serializer = CursoAdminSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        return Response(serializer.data)

    def delete(self, request, pk):
        obj = self._get_obj(pk)
        if obj is None:
            return Response({'detail': 'Não encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        obj.ativo = False
        obj.updated_by = request.user
        obj.save(update_fields=['ativo', 'updated_by', 'updated_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── Trial ──────────────────────────────────────────────────────────────────────

class TrialStatusView(APIView):
    """
    GET /api/accounts/trial/
    Retorna o status do período de teste e acesso da conta autenticada.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        return Response({
            "trial_ends_at":         user.trial_ends_at,
            "trial_is_active":       user.trial_is_active,
            "trial_days_remaining":  user.trial_days_remaining,
            "has_active_subscription": user.has_active_subscription,
            "has_platform_access":   user.has_platform_access,
        })
