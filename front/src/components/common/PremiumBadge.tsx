import { Gem } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PremiumInfo {
  plan: string;
  ends_at: string | null;
  gateway: string;
}

const PLAN_LABELS: Record<string, string> = {
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  yearly: 'Anual',
  lifetime: 'Vitalício',
};

const GATEWAY_LABELS: Record<string, string> = {
  stripe: 'cartão',
  stripe_pix: 'Pix',
  google_play: 'app (Google Play)',
  manual: 'manual',
};

/** Texto do tooltip: "Plano Mensal · cartão · até 06/12/2026". */
export function premiumTooltip(info?: PremiumInfo | null): string {
  if (!info) return 'Assinante premium';
  const parts = [`Plano ${PLAN_LABELS[info.plan] ?? info.plan}`];
  const via = GATEWAY_LABELS[info.gateway] ?? info.gateway;
  if (via) parts.push(via);
  if (info.ends_at) {
    const end = new Date(info.ends_at);
    // Vitalício é gravado com fim em 2099: não faz sentido mostrar a data.
    if (end.getFullYear() < 2090) parts.push(`até ${end.toLocaleDateString('pt-BR')}`);
  }
  return parts.join(' · ');
}

/**
 * PremiumBadge — marca quem tem assinatura ativa (comprou pelo site ou pelo app).
 * Fica ao lado do badge de papel ("Usuário comum", "Administrador").
 */
export function PremiumBadge({
  info,
  size = 'sm',
  className,
}: {
  info?: PremiumInfo | null;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  const title = premiumTooltip(info);
  return (
    <span
      title={title}
      aria-label={`Premium — ${title}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-semibold',
        'border-amber-500/30 bg-gradient-to-r from-amber-400/15 to-yellow-300/15 text-amber-700 dark:text-amber-300',
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs',
        className,
      )}
    >
      <Gem className={size === 'xs' ? 'h-2.5 w-2.5' : 'h-3 w-3'} aria-hidden="true" />
      Premium
    </span>
  );
}
