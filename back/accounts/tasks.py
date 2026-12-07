from celery import shared_task


@shared_task(name='accounts.tasks.send_premium_welcome', ignore_result=True)
def send_premium_welcome(subscription_id: str) -> bool:
    from .premium_notices import send_welcome
    return send_welcome(subscription_id)


@shared_task(name='accounts.tasks.send_subscription_expiry_notices', ignore_result=True)
def send_subscription_expiry_notices() -> int:
    """Avisos de vencimento (antes) e de encerramento (depois), na mesma passada."""
    from .premium_notices import send_expiry_notices, send_expired_notices
    return send_expiry_notices() + send_expired_notices()
