'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check, Zap, Star, Crown, Loader2, ArrowLeft, CreditCard, QrCode,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';

/* ── Plans ───────────────────────────────────────────────────────────────── */

type PlanId = 'monthly' | 'quarterly' | 'yearly';
type PaymentMethod = 'card' | 'pix';

const METHODS: { id: PaymentMethod; label: string; hint: string; icon: React.ReactNode }[] = [
  {
    id: 'card',
    label: 'Cartão de crédito',
    hint: 'Renova automaticamente. Cancele quando quiser.',
    icon: <CreditCard className="h-4 w-4" />,
  },
  {
    id: 'pix',
    label: 'Pix',
    hint: 'Pagamento único do período, sem renovação automática.',
    icon: <QrCode className="h-4 w-4" />,
  },
];

const PIX_PERIOD: Record<PlanId, string> = {
  monthly: '1 mês',
  quarterly: '3 meses',
  yearly: '12 meses',
};

const FEATURES = [
  'Simulados personalizados ilimitados',
  'Quizzes ao vivo com ranking em tempo real',
  'Geração de questões com IA',
  'Gabarito comentado e análise de desempenho',
  'Plano de estudos inteligente',
  'Convide colegas e simule em grupo',
  'Histórico completo de resultados',
  'Acesso em qualquer dispositivo',
];

const PLANS = [
  {
    id: 'monthly' as PlanId,
    label: 'Mensal',
    price: 'R$ 29,90',
    period: '/mês',
    savings: null,
    badge: null,
    icon: <Zap className="h-5 w-5 text-violet-600" />,
    iconBg: 'bg-violet-100',
    border: 'border-violet-200',
    highlight: false,
    cta: 'Assinar Mensal',
    ctaCls: 'from-violet-600 to-violet-500',
  },
  {
    id: 'quarterly' as PlanId,
    label: 'Trimestral',
    price: 'R$ 79,90',
    period: '/trimestre',
    savings: '≈ R$ 26,63/mês',
    badge: 'Mais popular',
    icon: <Star className="h-5 w-5 text-amber-500" />,
    iconBg: 'bg-amber-50',
    border: 'border-violet-500',
    highlight: true,
    cta: 'Assinar Trimestral',
    ctaCls: 'from-violet-600 to-purple-500',
  },
  {
    id: 'yearly' as PlanId,
    label: 'Anual',
    price: 'R$ 299,90',
    period: '/ano',
    savings: '≈ R$ 24,99/mês',
    badge: 'Melhor valor',
    icon: <Crown className="h-5 w-5 text-amber-500" />,
    iconBg: 'bg-amber-50',
    border: 'border-amber-300',
    highlight: false,
    cta: 'Assinar Anual',
    ctaCls: 'from-amber-600 to-amber-400',
  },
];

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function AssinarPage() {
  const router             = useRouter();
  const { user, loading }  = useAuth();
  const [pending, setPending] = useState<PlanId | null>(null);
  const [method, setMethod]   = useState<PaymentMethod>('card');

  const handleSelect = async (planId: PlanId) => {
    if (!user) {
      router.push('/login');
      return;
    }
    setPending(planId);
    try {
      const res = await fetch(`${API}/accounts/payments/checkout/`, {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({ plan: planId, method }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error('Erro ao iniciar pagamento', { description: err.error || 'Tente novamente.' });
        return;
      }
      const { checkout_url } = await res.json();
      window.location.href = checkout_url;
    } catch {
      toast.error('Erro de conexão', { description: 'Verifique sua internet e tente novamente.' });
    } finally {
      setPending(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-gradient-to-r from-[hsl(258,90%,38%)] via-[hsl(280,85%,48%)] to-[hsl(300,80%,52%)] text-white px-6 py-10">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-2 text-white/70 hover:text-white text-sm mb-6 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
          <h1 className="text-3xl font-black tracking-tight mb-2">Escolha seu plano</h1>
          <p className="text-white/75">
            Todos os planos incluem acesso completo à plataforma. Cancele a qualquer momento.
          </p>
        </div>
      </div>

      {/* Cards */}
      <div className="max-w-4xl mx-auto px-6 py-10">
        {/* Forma de pagamento */}
        <div
          role="radiogroup"
          aria-label="Forma de pagamento"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8"
        >
          {METHODS.map(m => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={method === m.id}
              onClick={() => setMethod(m.id)}
              disabled={pending !== null}
              className={cn(
                'flex items-start gap-3 rounded-xl border p-4 text-left transition-colors disabled:opacity-60',
                method === m.id
                  ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/30 ring-1 ring-violet-500'
                  : 'border-border bg-card hover:bg-muted/50',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  method === m.id ? 'bg-violet-600 text-white' : 'bg-muted text-muted-foreground',
                )}
              >
                {m.icon}
              </span>
              <span>
                <span className="block text-sm font-bold">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.hint}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PLANS.map(plan => (
            <div
              key={plan.id}
              className={cn(
                'flex flex-col rounded-2xl border bg-card overflow-hidden transition-transform duration-200 hover:scale-[1.01]',
                plan.highlight ? 'border-2 shadow-xl shadow-violet-100' : 'border',
                plan.border,
              )}
            >
              {plan.badge && (
                <div className="bg-violet-600 text-white text-center text-[11px] font-black tracking-wider py-1.5">
                  {plan.badge.toUpperCase()}
                </div>
              )}

              <div className="flex flex-col flex-1 p-5 gap-4">
                {/* Header */}
                <div className="flex items-center gap-3">
                  <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', plan.iconBg)}>
                    {plan.icon}
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-base">{plan.label}</p>
                    {plan.savings && (
                      <p className="text-[11px] text-muted-foreground">{plan.savings}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-xl font-black leading-tight">{plan.price}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {method === 'pix' ? `à vista · ${PIX_PERIOD[plan.id]}` : plan.period}
                    </p>
                  </div>
                </div>

                <div className="h-px bg-border" />

                {/* Features */}
                <ul className="flex flex-col gap-2 flex-1">
                  {FEATURES.map(f => (
                    <li key={f} className="flex items-center gap-2 text-sm">
                      <span className="w-4 h-4 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 text-green-700" strokeWidth={3} />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <button
                  onClick={() => handleSelect(plan.id)}
                  disabled={pending !== null}
                  className={cn(
                    'w-full py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2',
                    plan.ctaCls,
                  )}
                >
                  {pending === plan.id
                    ? <><Loader2 className="h-4 w-4 animate-spin" /> Aguarde...</>
                    : method === 'pix'
                      ? `Pagar ${PIX_PERIOD[plan.id]} com Pix`
                      : plan.cta}
                </button>
              </div>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-8 max-w-lg mx-auto">
          {method === 'pix'
            ? 'Pagamento processado com segurança via Stripe. O acesso é liberado assim que o Pix for confirmado e vale pelo período pago; para continuar depois, é só pagar de novo.'
            : 'Pagamento processado com segurança via Stripe. Cancele a qualquer momento sem multa.'}{' '}
          Ao assinar, você concorda com nossos Termos de Uso.
        </p>
      </div>
    </div>
  );
}
