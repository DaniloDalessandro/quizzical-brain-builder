from django.urls import path
from .email_test_view import EmailTestView
from .revenuecat import RevenueCatWebhookView, VerifyGooglePlaySubscriptionView
from .payment_views import (
    CreateCheckoutSessionView,
    ConfirmCheckoutView,
    StripeWebhookView,
    SubscriptionStatusView,
)
from .views import (
    AcademicFormationDetailView,
    AcademicFormationListCreateView,
    AuditLogListView,
    AvatarsListView,
    CertificationDetailView,
    CertificationListCreateView,
    CourseSearchView,
    CursoAutocompleteView,
    CursoAdminListCreateView,
    CursoAdminDetailView,
    DeleteAccountView,
    ForgotPasswordView,
    GoogleAuthCallbackView,
    GoogleAuthRedirectView,
    GoogleCredentialLoginView,
    LanguageDetailView,
    LanguageListCreateView,
    LoginView,
    LogoutView,
    LogoutAllView,
    ChangePasswordView,
    MeView,
    PermissionsView,
    PermissionToggleView,
    ProfileUpdateView,
    RegisterView,
    ResetPasswordView,
    TokenRefreshView,
    TrialStatusView,
    UserDetailView,
    UserListView,
    UserPasswordResetByAdminView,
    UserRoleManageView,
    UserToggleActiveView,
)

from .voucher_views import (
    VoucherAdminDetailView, VoucherAdminListCreateView, VoucherRedeemView, VoucherRevokeView,
)

urlpatterns = [
    # Avatars (público)
    path("avatars/", AvatarsListView.as_view(), name="accounts-avatars"),

    # Cursos — base nacional/legado (público)
    path("courses/", CourseSearchView.as_view(), name="accounts-courses"),

    # Cursos — catálogo novo
    path("cursos/",                       CursoAutocompleteView.as_view(),    name="accounts-cursos-autocomplete"),
    path("cursos/admin/",                 CursoAdminListCreateView.as_view(), name="accounts-cursos-admin-list"),
    path("cursos/admin/<uuid:pk>/",       CursoAdminDetailView.as_view(),     name="accounts-cursos-admin-detail"),

    # Auth
    path("register/", RegisterView.as_view(), name="accounts-register"),
    path("login/", LoginView.as_view(), name="accounts-login"),
    path("logout/", LogoutView.as_view(), name="accounts-logout"),
    path("logout-all/", LogoutAllView.as_view(), name="accounts-logout-all"),
    path("change-password/", ChangePasswordView.as_view(), name="accounts-change-password"),
    path("token/refresh/", TokenRefreshView.as_view(), name="accounts-token-refresh"),
    path("me/", MeView.as_view(), name="accounts-me"),
    path("me/delete/", DeleteAccountView.as_view(), name="accounts-me-delete"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="accounts-forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="accounts-reset-password"),
    path("profile/", ProfileUpdateView.as_view(), name="accounts-profile-update"),

    # Perfil acadêmico
    path("me/academic/",           AcademicFormationListCreateView.as_view(), name="accounts-academic-list"),
    path("me/academic/<uuid:pk>/", AcademicFormationDetailView.as_view(),     name="accounts-academic-detail"),
    path("me/certifications/",           CertificationListCreateView.as_view(), name="accounts-cert-list"),
    path("me/certifications/<uuid:pk>/", CertificationDetailView.as_view(),     name="accounts-cert-detail"),
    path("me/languages/",           LanguageListCreateView.as_view(), name="accounts-lang-list"),
    path("me/languages/<uuid:pk>/", LanguageDetailView.as_view(),     name="accounts-lang-detail"),

    # RBAC - Usuários (admin)
    path("users/", UserListView.as_view(), name="accounts-users"),
    path("users/<uuid:user_id>/", UserDetailView.as_view(), name="accounts-user-detail"),
    path("users/<uuid:user_id>/roles/", UserRoleManageView.as_view(), name="accounts-user-roles"),
    path("users/<uuid:user_id>/active/", UserToggleActiveView.as_view(), name="accounts-user-active"),
    path("users/<uuid:user_id>/reset-password/", UserPasswordResetByAdminView.as_view(), name="accounts-user-reset-password"),

    # Google OAuth
    path("auth/google/", GoogleAuthRedirectView.as_view(), name="accounts-google-redirect"),
    path("auth/google/callback/", GoogleAuthCallbackView.as_view(), name="accounts-google-callback"),
    path("auth/google/credential/", GoogleCredentialLoginView.as_view(), name="accounts-google-credential"),

    # Permissões RBAC
    path("permissions/", PermissionsView.as_view(), name="accounts-permissions"),
    path("permissions/<str:codename>/toggle/", PermissionToggleView.as_view(), name="accounts-permission-toggle"),

    # Período de teste
    path("trial/", TrialStatusView.as_view(), name="accounts-trial-status"),

    # Auditoria
    path("audit/logs/", AuditLogListView.as_view(), name="accounts-audit-logs"),

    # Email teste (somente admin)
    path("email/test/", EmailTestView.as_view(), name="accounts-email-test"),

    # Stripe payments
    path("vouchers/",                  VoucherAdminListCreateView.as_view(), name="vouchers-admin-list"),
    path("vouchers/redeem/",           VoucherRedeemView.as_view(),          name="vouchers-redeem"),
    path("vouchers/<uuid:pk>/",        VoucherAdminDetailView.as_view(),     name="vouchers-admin-detail"),
    path("vouchers/<uuid:pk>/revoke/", VoucherRevokeView.as_view(),          name="vouchers-admin-revoke"),
    path("payments/checkout/", CreateCheckoutSessionView.as_view(), name="payments-checkout"),
    path("payments/confirm/",  ConfirmCheckoutView.as_view(),        name="payments-confirm"),
    path("payments/webhook/",  StripeWebhookView.as_view(),          name="payments-webhook"),
    path("payments/status/",   SubscriptionStatusView.as_view(),     name="payments-status"),

    # Assinaturas do app (Google Play via RevenueCat)
    path("subscription/verify/",             VerifyGooglePlaySubscriptionView.as_view(), name="subscription-verify"),
    path("subscription/revenuecat-webhook/", RevenueCatWebhookView.as_view(),            name="subscription-revenuecat-webhook"),
]
