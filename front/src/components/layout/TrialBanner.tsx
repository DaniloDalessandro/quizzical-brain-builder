'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { X, Sparkles } from 'lucide-react';
import { dismissTrialBanner, isTrialBannerDismissed } from '@/lib/trialBanner';

/**
 * TrialBanner — exibido para usuários no plano gratuito (sem assinatura ativa).
 * Incentiva o upgrade sem criar urgência artificial.
 * Aparece uma vez por login: depois de fechado, só volta no próximo login
 * (ver lib/trialBanner.ts).
 */
export function TrialBanner() {
  const { user, trial, isAdmin } = useAuth();
  // null = ainda não verificado (evita o aviso "piscar" ao trocar de página)
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    if (user) setDismissed(isTrialBannerDismissed(user.id));
  }, [user]);

  // Administrador não é cliente: o aviso de plano gratuito não se aplica.
  if (!user || isAdmin || trial.has_active_subscription || dismissed !== false) return null;

  const handleClose = () => {
    dismissTrialBanner(user.id);
    setDismissed(true);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full px-4 py-2 flex items-center justify-between gap-4 text-sm bg-primary/8 border-b border-primary/15 text-primary"
    >
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          Você está no <strong>plano gratuito</strong>.{' '}
          <Link href="/assinar" className="underline underline-offset-2 hover:opacity-80 transition-opacity">
            Assine para desbloquear simulados, IA e muito mais.
          </Link>
        </span>
      </div>
      <button
        onClick={handleClose}
        aria-label="Fechar aviso"
        className="shrink-0 p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
