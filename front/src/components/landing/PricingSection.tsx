'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  CheckCircle2, Sparkles, ArrowRight, Gift,
} from 'lucide-react';
import { useInView } from '@/hooks/useInView';
import { cn } from '@/lib/utils';

const FREE_FEATURES = [
  'Quizzes ao vivo com ranking em tempo real',
  'Gabarito comentado e análise de desempenho',
  'Convide colegas e dispute ao vivo',
  'Histórico completo de resultados',
  'Acesso de qualquer dispositivo',
];

const PAID_FEATURES = [
  'Tudo do plano gratuito',
  'Simulados personalizados ilimitados',
  'Geração de questões com inteligência artificial',
  'Plano de estudos gerado por IA',
  'Organização por disciplinas e conteúdos',
  'Análise de desempenho avançada',
];

const PLANS = [
  {
    id: 'mensal',
    label: 'Mensal',
    price: 'R$ 29,90',
    period: '/mês',
    highlight: null,
    savings: null,
  },
  {
    id: 'trimestral',
    label: 'Trimestral',
    price: 'R$ 79,90',
    period: '/trimestre',
    highlight: 'Mais popular',
    savings: 'Equivale a R$ 26,63/mês',
  },
  {
    id: 'anual',
    label: 'Anual',
    price: 'R$ 299,90',
    period: '/ano',
    highlight: 'Melhor valor',
    savings: 'Equivale a R$ 24,99/mês',
  },
];

export function PricingSection({ onOpenRegister }: { onOpenRegister: () => void }) {
  const { ref, inView } = useInView();
  const [selected, setSelected] = useState<string>('trimestral');

  const activePlan = PLANS.find(p => p.id === selected)!;

  return (
    <section id="planos" className="py-14 bg-muted/20 border-y border-border/50">
      <div className="container">
        {/* Heading */}
        <div
          ref={ref}
          className="text-center mb-10 transition-all duration-700"
          style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateY(0)' : 'translateY(24px)' }}
        >
          <Badge className="mb-4 gap-1.5 bg-primary/10 text-primary border-primary/20">
            <Sparkles className="h-3.5 w-3.5" />Planos e preços
          </Badge>
          <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-4">
            Comece gratis,{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              assine quando quiser
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-xl mx-auto">
            Plano gratuito para sempre. Assine para desbloquear simulados, IA e recursos avançados.
          </p>
        </div>

        <div
          className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-4xl mx-auto"
          style={{
            opacity: inView ? 1 : 0,
            transform: inView ? 'translateY(0)' : 'translateY(24px)',
            transition: 'opacity 0.6s ease 150ms, transform 0.6s ease 150ms',
          }}
        >
          {/* Free plan card */}
          <div className="rounded-2xl border bg-card p-7 flex flex-col relative">
            <div className="w-10 h-10 rounded-xl bg-green-500/10 flex items-center justify-center mb-5">
              <Gift className="h-5 w-5 text-green-600" />
            </div>

            <p className="font-bold text-xl mb-1">Plano gratuito</p>
            <p className="text-muted-foreground text-sm mb-5">Quizzes sem limite de tempo, sem custo</p>

            <div className="flex items-end gap-1 mb-1">
              <span className="text-5xl font-black text-green-600">R$&nbsp;0</span>
              <span className="text-muted-foreground text-sm mb-1">/sempre</span>
            </div>
            <p className="text-xs text-green-600 font-medium mb-6">
              Sem cartao de credito. Gratuito para sempre.
            </p>

            <ul className="space-y-2.5 flex-1 mb-7">
              {FREE_FEATURES.map(f => (
                <li key={f} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-green-500" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <Button
              onClick={onOpenRegister}
              variant="outline"
              className="w-full gap-2"
            >
              Comecar gratis agora
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          {/* Subscription plans */}
          <div className="rounded-2xl border-2 border-primary bg-card shadow-xl shadow-primary/10 p-7 flex flex-col relative">
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
              <Badge className="bg-gradient-to-r from-primary to-accent text-primary-foreground border-0 shadow-md px-4 py-1 text-xs font-bold">
                Recursos premium
              </Badge>
            </div>

            <p className="font-bold text-xl mb-1 mt-2">Assinatura</p>
            <p className="text-muted-foreground text-sm mb-5">Escolha a periodicidade que preferir</p>

            {/* Plan selector */}
            <div className="flex rounded-xl border bg-muted/40 p-1 gap-1 mb-6">
              {PLANS.map(plan => (
                <button
                  key={plan.id}
                  onClick={() => setSelected(plan.id)}
                  className={cn(
                    'flex-1 py-2 px-2 rounded-lg text-xs font-semibold transition-all duration-200 relative',
                    selected === plan.id
                      ? 'bg-card shadow-sm text-foreground border border-border/60'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {plan.label}
                  {plan.highlight && selected === plan.id && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground whitespace-nowrap">
                      {plan.highlight}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Price display */}
            <div className="mb-1">
              <div className="flex items-end gap-1">
                <span className="text-5xl font-black">{activePlan.price}</span>
                <span className="text-muted-foreground text-sm mb-1">{activePlan.period}</span>
              </div>
              {activePlan.savings && (
                <p className="text-xs text-primary font-medium mt-1">{activePlan.savings}</p>
              )}
            </div>

            <ul className="space-y-2.5 flex-1 mt-6 mb-7">
              {PAID_FEATURES.map(f => (
                <li key={f} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <Button
              onClick={onOpenRegister}
              className="w-full gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-primary-foreground shadow-md"
            >
              Assinar agora
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Footer note */}
        <p
          className="text-center text-xs text-muted-foreground mt-8 max-w-lg mx-auto"
          style={{ opacity: inView ? 1 : 0, transition: 'opacity 0.6s ease 400ms' }}
        >
          O plano gratuito e permanente. Simulados e IA exigem assinatura ativa. Cancele quando quiser.
        </p>
      </div>
    </section>
  );
}
