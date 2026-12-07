'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { API } from '@/lib/api';

/** Mostra o aviso quando faltam até tantos dias para o acesso pago via Pix acabar. */
export const PIX_WARNING_DAYS = 7;

interface SubscriptionStatus {
  subscription: {
    ends_at: string | null;
    auto_renew?: boolean;
    gateway?: string;
  } | null;
}

/** Dias inteiros que faltam até `endsAt` (0 = acaba hoje). */
export function daysUntil(endsAt: string, now: Date = new Date()): number {
  const ms = new Date(endsAt).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

/**
 * PixExpiryBanner — o Pix é pagamento único, sem renovação automática.
 * Avisa quem pagou via Pix que o acesso está perto de acabar e leva para
 * /assinar para pagar o próximo período (os dias são somados ao fim atual).
 */
export function PixExpiryBanner() {
  const { user, trial } = useAuth();
  const [endsAt, setEndsAt] = useState<string | null>(null);
  const [gateway, setGateway] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !trial.has_active_subscription) {
      setEndsAt(null);
      return;
    }
    let cancelled = false;
    fetch(`${API}/accounts/payments/status/`, { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then((data: SubscriptionStatus | null) => {
        if (cancelled) return;
        const sub = data?.subscription;
        setEndsAt(sub && sub.auto_renew === false && sub.ends_at ? sub.ends_at : null);
        setGateway(sub?.gateway ?? null);
      })
      .catch(() => {
        if (!cancelled) setEndsAt(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, trial.has_active_subscription]);

  if (!endsAt) return null;
  const days = daysUntil(endsAt);
  if (days > PIX_WARNING_DAYS) return null;

  const when =
    days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`;
  // Sem gateway informado, trata como Pix (o único que nunca renova sozinho).
  const isPix = !gateway || gateway === 'stripe_pix';

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full px-4 py-2 flex items-center gap-2 text-sm bg-amber-50 border-b border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200"
    >
      <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {isPix ? (
        <span className="truncate">
          Seu acesso pago com Pix acaba <strong>{when}</strong>.{' '}
          <Link href="/assinar" className="underline underline-offset-2 hover:opacity-80 transition-opacity">
            Renovar agora
          </Link>{' '}
          — os dias novos são somados aos que faltam.
        </span>
      ) : (
        <span className="truncate">
          Seu Premium acaba <strong>{when}</strong>: a renovação automática está desligada.{' '}
          <Link href="/assinar" className="underline underline-offset-2 hover:opacity-80 transition-opacity">
            Renovar agora
          </Link>
        </span>
      )}
    </div>
  );
}
