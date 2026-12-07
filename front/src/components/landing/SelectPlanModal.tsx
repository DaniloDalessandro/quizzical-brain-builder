'use client';

import { useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Check, X, Sparkles, Zap, Star, Crown } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ── Types ────────────────────────────────────────────────────────────────── */

type PlanId = 'free' | 'monthly' | 'quarterly' | 'yearly';

interface Plan {
  id: PlanId;
  label: string;
  price: string;
  period: string;
  savings: string | null;
  badge: string | null;
  badgeBg: string;
  badgeText: string;
  iconBg: string;
  icon: React.ReactNode;
  borderClass: string;
  highlightBorder: boolean;
  features: { text: string; included: boolean }[];
  ctaLabel: string;
  ctaBg: string;
}

const FREE_FEATURES = [
  { text: 'Quizzes ao vivo', included: true },
  { text: 'Participar em quizzes', included: true },
  { text: 'Criar quizzes básicos', included: true },
  { text: 'Ranking em tempo real', included: true },
  { text: 'Simulados completos', included: false },
  { text: 'Recursos de IA', included: false },
  { text: 'Geração de questões', included: false },
  { text: 'Análise de desempenho', included: false },
  { text: 'Plano de estudos', included: false },
];

const PAID_FEATURES = [
  { text: 'Quizzes ao vivo', included: true },
  { text: 'Participar em quizzes', included: true },
  { text: 'Criar quizzes básicos', included: true },
  { text: 'Ranking em tempo real', included: true },
  { text: 'Simulados completos', included: true },
  { text: 'Recursos de IA', included: true },
  { text: 'Geração de questões', included: true },
  { text: 'Análise de desempenho', included: true },
  { text: 'Plano de estudos', included: true },
];

const PLANS: Plan[] = [
  {
    id: 'free',
    label: 'Grátis',
    price: 'R$ 0',
    period: 'para sempre',
    savings: null,
    badge: null,
    badgeBg: '#16a34a',
    badgeText: 'white',
    iconBg: '#dcfce7',
    icon: <Sparkles className="h-4 w-4 text-green-600" />,
    borderClass: 'border-green-200',
    highlightBorder: false,
    features: FREE_FEATURES,
    ctaLabel: 'Começar grátis',
    ctaBg: 'from-green-600 to-green-500',
  },
  {
    id: 'monthly',
    label: 'Mensal',
    price: 'R$ 29,90',
    period: '/mês',
    savings: null,
    badge: null,
    badgeBg: '#6b38f2',
    badgeText: 'white',
    iconBg: '#ede9fe',
    icon: <Zap className="h-4 w-4 text-violet-600" />,
    borderClass: 'border-violet-200',
    highlightBorder: false,
    features: PAID_FEATURES,
    ctaLabel: 'Escolher Mensal',
    ctaBg: 'from-violet-600 to-violet-500',
  },
  {
    id: 'quarterly',
    label: 'Trimestral',
    price: 'R$ 79,90',
    period: '/trimestre',
    savings: '≈ R$ 26,63/mês',
    badge: 'Mais popular',
    badgeBg: '#6b38f2',
    badgeText: 'white',
    iconBg: '#fef3c7',
    icon: <Star className="h-4 w-4 text-amber-500" />,
    borderClass: 'border-violet-500',
    highlightBorder: true,
    features: PAID_FEATURES,
    ctaLabel: 'Escolher Trimestral',
    ctaBg: 'from-violet-600 to-purple-500',
  },
  {
    id: 'yearly',
    label: 'Anual',
    price: 'R$ 299,90',
    period: '/ano',
    savings: '≈ R$ 24,99/mês',
    badge: 'Melhor valor',
    badgeBg: '#f59e0b',
    badgeText: 'white',
    iconBg: '#fef3c7',
    icon: <Crown className="h-4 w-4 text-amber-500" />,
    borderClass: 'border-amber-300',
    highlightBorder: false,
    features: PAID_FEATURES,
    ctaLabel: 'Escolher Anual',
    ctaBg: 'from-amber-600 to-amber-400',
  },
];

/* ── Component ────────────────────────────────────────────────────────────── */

export function SelectPlanModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (planId: PlanId) => void;
}) {
  const [hovered, setHovered] = useState<PlanId | null>(null);

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-w-5xl flex flex-col p-0 gap-0 overflow-hidden max-h-[92dvh]">
        {/* Header */}
        <DialogHeader className="shrink-0 px-6 py-5 bg-gradient-to-r from-[hsl(258,90%,38%)] via-[hsl(280,85%,48%)] to-[hsl(300,80%,52%)]">
          <div className="flex flex-col gap-1 pr-8">
            <DialogTitle className="text-xl font-black text-white tracking-tight">
              Escolha seu plano
            </DialogTitle>
            <p className="text-sm text-white/75">
              Selecione o plano que melhor se encaixa na sua rotina de estudos.
            </p>
          </div>
        </DialogHeader>

        {/* Cards grid */}
        <div className="overflow-y-auto overscroll-contain flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 p-5">
            {PLANS.map(plan => (
              <div
                key={plan.id}
                className={cn(
                  'flex flex-col rounded-2xl border bg-card overflow-hidden transition-all duration-200',
                  plan.highlightBorder ? 'border-2 border-violet-500 shadow-lg shadow-violet-100' : 'border',
                  plan.borderClass,
                  hovered === plan.id && 'scale-[1.01]',
                )}
                onMouseEnter={() => setHovered(plan.id)}
                onMouseLeave={() => setHovered(null)}
              >
                {/* Badge */}
                {plan.badge && (
                  <div
                    className="py-1.5 px-3 text-center text-[11px] font-black tracking-wider"
                    style={{ backgroundColor: plan.badgeBg, color: plan.badgeText }}
                  >
                    {plan.badge.toUpperCase()}
                  </div>
                )}

                <div className="flex flex-col flex-1 p-4 gap-3">
                  {/* Header */}
                  <div className="flex items-start gap-3">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: plan.iconBg }}
                    >
                      {plan.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-foreground">{plan.label}</p>
                      {plan.savings && (
                        <p className="text-[11px] text-muted-foreground leading-tight">{plan.savings}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-black text-foreground leading-tight">{plan.price}</p>
                      <p className="text-[11px] text-muted-foreground">{plan.period}</p>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="h-px bg-border" />

                  {/* Features */}
                  <ul className="flex flex-col gap-1.5 flex-1">
                    {plan.features.map(feat => (
                      <li key={feat.text} className="flex items-center gap-2">
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                          style={{ backgroundColor: feat.included ? '#dcfce7' : '#fee2e2' }}
                        >
                          {feat.included
                            ? <Check className="w-2.5 h-2.5 text-green-700" strokeWidth={3} />
                            : <X className="w-2.5 h-2.5 text-red-600" strokeWidth={3} />}
                        </span>
                        <span
                          className={cn(
                            'text-xs',
                            feat.included
                              ? 'text-foreground font-medium'
                              : 'text-muted-foreground line-through',
                          )}
                        >
                          {feat.text}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {/* CTA */}
                  <button
                    type="button"
                    onClick={() => onSelect(plan.id)}
                    className={cn(
                      'w-full py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r transition-opacity duration-150 hover:opacity-90 active:scale-[0.98]',
                      plan.ctaBg,
                    )}
                  >
                    {plan.ctaLabel}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="text-center text-xs text-muted-foreground px-6 pb-5 leading-relaxed">
            O plano gratuito é permanente. A assinatura desbloqueia simulados, IA e recursos avançados.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
