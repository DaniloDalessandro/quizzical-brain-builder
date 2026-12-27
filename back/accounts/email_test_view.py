from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from .permissions import IsAdmin
from . import premium_notices
from .email_utils import (
    send_html_email,
    email_boas_vindas,
    email_recuperacao_senha,
    email_convite_simulado,
    email_novo_admin,
)

TEMPLATES = {
    "boas_vindas": lambda to: email_boas_vindas("Danilo", to),
    "recuperacao_senha": lambda to: email_recuperacao_senha("Danilo", "https://nexusimulator.com/reset-password?token=exemplo123"),
    "convite_simulado": lambda to: email_convite_simulado("Danilo", "Carlos Admin", "Simulado ENEM 2025", "https://nexusimulator.com/simulados/1"),
    "novo_admin": lambda to: email_novo_admin("Danilo", to, "Senha@2025"),
}


def _exemplo_sub(user, gateway: str, will_renew: bool, days: int):
    """Assinatura de exemplo, não salva, só para montar o e-mail de teste."""
    from datetime import timedelta
    from django.utils import timezone
    from .models import Subscription
    now = timezone.now()
    return Subscription(
        user=user, status=Subscription.STATUS_ACTIVE, plan="quarterly", gateway=gateway,
        will_renew=will_renew, starts_at=now, ends_at=now + timedelta(days=days),
    )


# Templates que dependem do usuário logado (nome) e de uma assinatura.
USER_TEMPLATES = {
    "premium_boas_vindas": lambda u: premium_notices.email_premium_boas_vindas(_exemplo_sub(u, "stripe", True, 92)),
    "premium_boas_vindas_pix": lambda u: premium_notices.email_premium_boas_vindas(_exemplo_sub(u, "stripe_pix", False, 92)),
    "premium_vencendo_15": lambda u: premium_notices.email_premium_vencendo(_exemplo_sub(u, "stripe_pix", False, 15), 15),
    "premium_vencendo_1": lambda u: premium_notices.email_premium_vencendo(_exemplo_sub(u, "stripe_pix", False, 1), 1),
}


class EmailTestView(APIView):
    """POST /api/accounts/email/test/ — envia email de teste (somente admin)."""
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        template = request.data.get("template", "boas_vindas")
        to = request.data.get("to", request.user.email)

        if template in USER_TEMPLATES:
            subject, text, html = USER_TEMPLATES[template](request.user)
        elif template in TEMPLATES:
            subject, text, html = TEMPLATES[template](to)
        else:
            return Response(
                {"detail": f"Template inválido. Opções: {list(TEMPLATES) + list(USER_TEMPLATES)}"},
                status=400,
            )
        ok, err = send_html_email(subject, text, html, [to])

        if ok:
            return Response({"detail": f"E-mail '{template}' enviado para {to}."})
        return Response({"detail": f"Falha SMTP: {err}"}, status=500)
