"""API de vouchers Premium.

Admin:
    GET    /api/accounts/vouchers/               lista (todos os status)
    POST   /api/accounts/vouchers/               gera 1..50 vouchers
    PATCH  /api/accounts/vouchers/{id}/          edita observação/duração (só ativo)
    POST   /api/accounts/vouchers/{id}/revoke/   revoga (encerra o Premium se já usado)

Usuário:
    POST   /api/accounts/vouchers/redeem/        resgata (só plano gratuito)
"""
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import log_action
from .models import Voucher
from .permissions import IsAdmin
from .throttles import VoucherRedeemThrottle
from .vouchers import (
    MAX_BATCH, VoucherError, generate_vouchers, redeem_voucher, revoke_voucher,
)


def _user_label(user):
    if not user:
        return None
    profile = getattr(user, 'profile', None)
    if profile:
        name = f'{profile.first_name or ""} {profile.last_name or ""}'.strip()
        if name:
            return name
    return user.email


class VoucherSerializer(serializers.ModelSerializer):
    status          = serializers.CharField(read_only=True)
    status_display  = serializers.SerializerMethodField()
    duration_display = serializers.CharField(source='get_duration_months_display', read_only=True)
    used_by_name    = serializers.SerializerMethodField()
    used_by_email   = serializers.SerializerMethodField()
    revoked_by_name = serializers.SerializerMethodField()
    premium_ends_at = serializers.SerializerMethodField()
    premium_active  = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model  = Voucher
        fields = [
            'id', 'code', 'duration_months', 'duration_display', 'note',
            'status', 'status_display',
            'used_by_name', 'used_by_email', 'used_at', 'premium_ends_at', 'premium_active',
            'revoked_at', 'revoked_by_name',
            'created_at', 'updated_at', 'created_by_name', 'updated_by_name',
        ]

    def get_status_display(self, obj):
        return dict(Voucher.STATUS_CHOICES)[obj.status]

    def get_used_by_name(self, obj):
        return _user_label(obj.used_by)

    def get_used_by_email(self, obj):
        return obj.used_by.email if obj.used_by else None

    def get_revoked_by_name(self, obj):
        return _user_label(obj.revoked_by)

    def get_premium_ends_at(self, obj):
        return obj.subscription.ends_at if obj.subscription else None

    def get_premium_active(self, obj):
        return bool(obj.subscription and obj.subscription.is_active)

    def get_created_by_name(self, obj):
        return _user_label(obj.created_by)

    def get_updated_by_name(self, obj):
        return _user_label(obj.updated_by)


class VoucherCreateSerializer(serializers.Serializer):
    duration_months = serializers.ChoiceField(choices=[d for d, _ in Voucher.DURATION_CHOICES])
    quantity        = serializers.IntegerField(min_value=1, max_value=MAX_BATCH, default=1)
    note            = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')


class VoucherUpdateSerializer(serializers.Serializer):
    duration_months = serializers.ChoiceField(choices=[d for d, _ in Voucher.DURATION_CHOICES], required=False)
    note            = serializers.CharField(max_length=200, required=False, allow_blank=True)


def _queryset():
    return Voucher.objects.select_related(
        'used_by__profile', 'subscription', 'revoked_by__profile',
        'created_by__profile', 'updated_by__profile',
    )


def _error(exc: VoucherError):
    return Response({'detail': exc.message}, status=exc.status_code)


class VoucherAdminListCreateView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(VoucherSerializer(_queryset(), many=True).data)

    def post(self, request):
        ser = VoucherCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            created = generate_vouchers(created_by=request.user, **ser.validated_data)
        except VoucherError as exc:
            return _error(exc)
        ids = [v.pk for v in created]
        return Response(
            VoucherSerializer(_queryset().filter(pk__in=ids), many=True).data,
            status=status.HTTP_201_CREATED,
        )


class VoucherAdminDetailView(APIView):
    permission_classes = [IsAdmin]

    def patch(self, request, pk):
        voucher = get_object_or_404(_queryset(), pk=pk)
        if voucher.status != Voucher.STATUS_ACTIVE:
            return Response(
                {'detail': 'Só é possível editar vouchers ativos (não usados nem revogados).'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        ser = VoucherUpdateSerializer(data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        for field, value in ser.validated_data.items():
            setattr(voucher, field, value.strip() if isinstance(value, str) else value)
        voucher.updated_by = request.user
        voucher.save()
        return Response(VoucherSerializer(voucher).data)


class VoucherRevokeView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        voucher = get_object_or_404(Voucher, pk=pk)
        try:
            voucher = revoke_voucher(voucher=voucher, revoked_by=request.user)
        except VoucherError as exc:
            return _error(exc)
        return Response(VoucherSerializer(_queryset().get(pk=voucher.pk)).data)


class VoucherRedeemView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [VoucherRedeemThrottle]

    def post(self, request):
        try:
            sub = redeem_voucher(user=request.user, raw_code=str(request.data.get('code', '')))
        except VoucherError as exc:
            log_action(request, 'voucher_redeemed', 'usuarios',
                       f'Resgate recusado: {exc}', status='warning')
            return _error(exc)
        log_action(request, 'voucher_redeemed', 'usuarios',
                   f'Voucher resgatado: {sub.plan} até {sub.ends_at:%d/%m/%Y}')
        return Response({
            'detail': 'Voucher aplicado! Seu Premium está ativo.',
            'plan': sub.plan,
            'ends_at': sub.ends_at,
        })
