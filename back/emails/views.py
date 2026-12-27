"""
API views do módulo de Email.
Todos os endpoints requerem IsAdmin (via IsAuthenticated + role check).
"""
from django.db.models import Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.pagination import PageNumberPagination

from accounts.permissions import IsAdmin
from accounts.audit import log_action
from rest_framework.permissions import IsAuthenticated

from .models import EmailProvider, EmailTemplate, EmailHistory
from .serializers import (
    EmailProviderSerializer, EmailTemplateSerializer, EmailTemplateListSerializer,
    EmailHistorySerializer, SendEmailSerializer, TestEmailSerializer,
)
from .services.email_service import EmailService
from . import signature


ADMIN_PERMS = [IsAuthenticated, IsAdmin]


class StandardPagination(PageNumberPagination):
    page_size            = 20
    page_size_query_param = "page_size"
    max_page_size        = 100


# ── Provider ──────────────────────────────────────────────────────────────────

class EmailProviderListView(APIView):
    permission_classes = ADMIN_PERMS

    def get(self, request):
        providers = EmailProvider.objects.all()
        return Response(EmailProviderSerializer(providers, many=True).data)

    def post(self, request):
        ser = EmailProviderSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        if request.data.get("is_active"):
            EmailProvider.objects.filter(is_active=True).update(is_active=False)
        provider = ser.save(created_by=request.user)
        log_action(request, "create", "email_provider", f"Provider criado: {provider.name}")
        return Response(EmailProviderSerializer(provider).data, status=201)


class EmailProviderDetailView(APIView):
    permission_classes = ADMIN_PERMS

    def _get(self, pk):
        try:
            return EmailProvider.objects.get(pk=pk)
        except EmailProvider.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        return Response(EmailProviderSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        if request.data.get("is_active"):
            EmailProvider.objects.filter(is_active=True).exclude(pk=pk).update(is_active=False)
        ser = EmailProviderSerializer(obj, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        provider = ser.save()
        log_action(request, "update", "email_provider", f"Provider atualizado: {provider.name}")
        return Response(EmailProviderSerializer(provider).data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        name = obj.name
        obj.delete()
        log_action(request, "delete", "email_provider", f"Provider removido: {name}")
        return Response(status=204)


class EmailProviderTestView(APIView):
    permission_classes = ADMIN_PERMS

    def post(self, request, pk):
        try:
            cfg = EmailProvider.objects.get(pk=pk)
        except EmailProvider.DoesNotExist:
            return Response({"detail": "Não encontrado."}, status=404)

        result = EmailService.test_provider(cfg)
        cfg.last_tested_at  = timezone.now()
        cfg.last_test_ok    = result.success
        cfg.last_test_error = result.error or ""
        cfg.save(update_fields=["last_tested_at", "last_test_ok", "last_test_error"])

        if result.success:
            return Response({"detail": "Conexão OK", "duration_ms": result.duration_ms})
        return Response({"detail": f"Falha: {result.error}", "duration_ms": result.duration_ms}, status=400)


# ── Templates ─────────────────────────────────────────────────────────────────

class EmailTemplateListView(APIView):
    permission_classes = ADMIN_PERMS

    def get(self, request):
        qs = EmailTemplate.objects.all()
        q  = request.query_params.get("q", "")
        cat = request.query_params.get("category", "")
        st  = request.query_params.get("status", "")
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(subject__icontains=q))
        if cat:
            qs = qs.filter(category=cat)
        if st:
            qs = qs.filter(status=st)
        return Response(EmailTemplateListSerializer(qs, many=True).data)

    def post(self, request):
        ser = EmailTemplateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        tpl = ser.save(created_by=request.user)
        log_action(request, "create", "email_template", f"Template criado: {tpl.name}")
        return Response(EmailTemplateSerializer(tpl).data, status=201)


class EmailTemplateDetailView(APIView):
    permission_classes = ADMIN_PERMS

    def _get(self, pk):
        try:
            return EmailTemplate.objects.get(pk=pk)
        except EmailTemplate.DoesNotExist:
            return None

    def get(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        return Response(EmailTemplateSerializer(obj).data)

    def patch(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        ser = EmailTemplateSerializer(obj, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        tpl = ser.save()
        log_action(request, "update", "email_template", f"Template atualizado: {tpl.name}")
        return Response(EmailTemplateSerializer(tpl).data)

    def delete(self, request, pk):
        obj = self._get(pk)
        if not obj:
            return Response({"detail": "Não encontrado."}, status=404)
        if obj.is_system:
            return Response({"detail": "Templates de sistema não podem ser excluídos."}, status=400)
        name = obj.name
        obj.delete()
        log_action(request, "delete", "email_template", f"Template removido: {name}")
        return Response(status=204)


# ── Assinatura ────────────────────────────────────────────────────────────────

class EmailSignatureView(APIView):
    """GET — assinatura padrao aplicada em todo e-mail (usada na pre-visualizacao)."""

    permission_classes = ADMIN_PERMS

    def get(self, request):
        return Response({"html": signature.signature_html(), "text": signature.signature_text()})


# ── Send ──────────────────────────────────────────────────────────────────────

class EmailSendView(APIView):
    permission_classes = ADMIN_PERMS

    def post(self, request):
        ser = SendEmailSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data

        if d.get("template_slug"):
            result = EmailService.send_template(
                template_slug=d["template_slug"],
                to=d["to"],
                context=d.get("context", {}),
            )
        else:
            result = EmailService.send_raw(
                to         = d["to"],
                subject    = d["subject"],
                html       = d.get("html", ""),
                text       = d.get("text", ""),
                from_email = d.get("from_email") or None,
                from_name  = d.get("from_name")  or None,
            )

        log_action(request, "send", "email", f"E-mail enviado para {d['to']}")
        if result.success:
            return Response({"detail": "E-mail enviado com sucesso.", "message_id": result.message_id})
        return Response({"detail": f"Falha no envio: {result.error}"}, status=500)


class EmailTestView(APIView):
    permission_classes = ADMIN_PERMS

    def post(self, request):
        ser = TestEmailSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data

        ctx = d.get("context", {})
        ctx.setdefault("nome",           request.user.first_name or "Admin")
        ctx.setdefault("email",          d["to"])
        ctx.setdefault("reset_link",     "https://nexusimulator.com/reset-password?token=teste123")
        ctx.setdefault("nome_criador",   "Carlos Admin")
        ctx.setdefault("nome_convidado", ctx.get("nome", "Danilo"))
        ctx.setdefault("titulo_simulado","Simulado ENEM 2025")
        ctx.setdefault("link",           "https://nexusimulator.com/simulados/1")

        result = EmailService.send_template(d["template_slug"], to=d["to"], context=ctx)
        if result.success:
            return Response({"detail": f"E-mail de teste enviado para {d['to']}."})
        return Response({"detail": f"Falha: {result.error}"}, status=500)


# ── History ───────────────────────────────────────────────────────────────────

class EmailHistoryListView(APIView):
    permission_classes = ADMIN_PERMS

    def get(self, request):
        qs = EmailHistory.objects.select_related("template").all()
        q      = request.query_params.get("q", "")
        st     = request.query_params.get("status", "")
        tpl    = request.query_params.get("template", "")
        prov   = request.query_params.get("provider", "")
        date_f = request.query_params.get("date_from", "")
        date_t = request.query_params.get("date_to", "")

        if q:      qs = qs.filter(Q(to_email__icontains=q) | Q(subject__icontains=q))
        if st:     qs = qs.filter(status=st)
        if tpl:    qs = qs.filter(template_id=tpl)
        if prov:   qs = qs.filter(provider=prov)
        if date_f: qs = qs.filter(sent_at__date__gte=date_f)
        if date_t: qs = qs.filter(sent_at__date__lte=date_t)

        pag  = StandardPagination()
        page = pag.paginate_queryset(qs, request)
        return pag.get_paginated_response(EmailHistorySerializer(page, many=True).data)

