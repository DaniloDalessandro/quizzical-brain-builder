"""Regras dos vouchers Premium: gerar, resgatar e revogar."""
import logging
import re
import secrets

from dateutil.relativedelta import relativedelta
from django.db import transaction
from django.utils import timezone

from .models import Subscription, Voucher
from .premium_notices import schedule_welcome

logger = logging.getLogger(__name__)

VOUCHER_GATEWAY = 'voucher'
MAX_BATCH = 50

# Sem caracteres que se confundem ao digitar (0/O, 1/I/L).
_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
_GROUPS, _GROUP_LEN = 3, 4  # ABCD-EFGH-JKMN


class VoucherError(Exception):
    """Erro de regra de negócio, com mensagem pronta para o usuário."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def normalize_code(raw: str) -> str:
    """Aceita o código com ou sem traços/espaços e em minúsculas."""
    chars = re.sub(r'[^A-Za-z0-9]', '', raw or '').upper()
    if len(chars) != _GROUPS * _GROUP_LEN:
        return chars
    return '-'.join(chars[i:i + _GROUP_LEN] for i in range(0, len(chars), _GROUP_LEN))


def _new_code() -> str:
    while True:
        chars = ''.join(secrets.choice(_ALPHABET) for _ in range(_GROUPS * _GROUP_LEN))
        code = normalize_code(chars)
        if not Voucher.objects.filter(code=code).exists():
            return code


def generate_vouchers(*, duration_months: int, quantity: int, note: str, created_by) -> list[Voucher]:
    valid = {d for d, _ in Voucher.DURATION_CHOICES}
    if duration_months not in valid:
        raise VoucherError('Duração inválida. Use 1, 3 ou 6 meses.')
    if not 1 <= quantity <= MAX_BATCH:
        raise VoucherError(f'Quantidade deve ser entre 1 e {MAX_BATCH}.')
    with transaction.atomic():
        return [
            Voucher.objects.create(
                code=_new_code(),
                duration_months=duration_months,
                note=(note or '').strip()[:200],
                created_by=created_by,
                updated_by=created_by,
            )
            for _ in range(quantity)
        ]


def redeem_voucher(*, user, raw_code: str) -> Subscription:
    """Resgata o voucher para ``user`` e devolve a assinatura Premium criada."""
    code = normalize_code(raw_code)
    if not code:
        raise VoucherError('Informe o código do voucher.')

    with transaction.atomic():
        # Trava o usuário: dois resgates ao mesmo tempo não liberam Premium em dobro.
        type(user).objects.select_for_update().get(pk=user.pk)
        if user.has_active_subscription:
            raise VoucherError('O voucher é só para quem está no plano gratuito. Você já é Premium.')

        voucher = Voucher.objects.select_for_update().filter(code=code).first()
        if not voucher:
            raise VoucherError('Voucher não encontrado. Confira o código.', status_code=404)
        if voucher.status == Voucher.STATUS_USED:
            raise VoucherError('Este voucher já foi usado.')
        if voucher.status == Voucher.STATUS_REVOKED:
            raise VoucherError('Este voucher foi revogado e não vale mais.')

        now = timezone.now()
        sub = Subscription.objects.create(
            user=user,
            status=Subscription.STATUS_ACTIVE,
            plan=f'voucher_{voucher.duration_months}m',
            starts_at=now,
            ends_at=now + relativedelta(months=voucher.duration_months),
            gateway=VOUCHER_GATEWAY,
            gateway_subscription_id=voucher.code,
            will_renew=False,
            notes=f'Liberado pelo voucher {voucher.code} ({voucher.get_duration_months_display()}).',
        )
        voucher.used_by = user
        voucher.used_at = now
        voucher.subscription = sub
        voucher.updated_by = user
        voucher.save(update_fields=['used_by', 'used_at', 'subscription', 'updated_by', 'updated_at'])
        schedule_welcome(sub)

    logger.info('Voucher %s resgatado por %s', voucher.code, user)
    return sub


def revoke_voucher(*, voucher: Voucher, revoked_by) -> Voucher:
    """Revoga o voucher. Se já foi usado, encerra o Premium que ele liberou."""
    with transaction.atomic():
        voucher = Voucher.objects.select_for_update().get(pk=voucher.pk)
        if voucher.status == Voucher.STATUS_REVOKED:
            raise VoucherError('Este voucher já está revogado.')
        now = timezone.now()
        sub = voucher.subscription
        if sub and sub.status == Subscription.STATUS_ACTIVE:
            sub.status = Subscription.STATUS_CANCELLED
            sub.ends_at = min(sub.ends_at, now) if sub.ends_at else now
            sub.notes = (sub.notes + f'\nEncerrada: voucher revogado em {now:%d/%m/%Y %H:%M}.').strip()
            sub.save(update_fields=['status', 'ends_at', 'notes', 'updated_at'])
        voucher.revoked_at = now
        voucher.revoked_by = revoked_by
        voucher.updated_by = revoked_by
        voucher.save(update_fields=['revoked_at', 'revoked_by', 'updated_by', 'updated_at'])

    logger.info('Voucher %s revogado por %s', voucher.code, revoked_by)
    return voucher
