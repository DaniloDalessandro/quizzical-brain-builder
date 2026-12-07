'use client';

import { Badge } from '@/components/ui/badge';
import {
  UserPlus, Gift, BookOpen, BarChart2, CreditCard, Target,
} from 'lucide-react';
import { useInView } from '@/hooks/useInView';

const steps = [
  {
    step: '01',
    icon: UserPlus,
    title: 'Crie sua conta',
    description: 'Cadastre-se gratuitamente em poucos minutos. Nenhuma forma de pagamento é exigida para começar.',
    color: 'border-primary/30 bg-primary/5 text-primary',
  },
  {
    step: '02',
    icon: Gift,
    title: 'Plano gratuito para sempre',
    description: 'Crie e participe de quizzes sem limite de tempo e sem pagar nada. Sem prazo de expiração.',
    color: 'border-green-500/30 bg-green-500/5 text-green-600',
  },
  {
    step: '03',
    icon: BookOpen,
    title: 'Crie simulados ou quizzes',
    description: 'Monte simulados com IA ou crie quizzes ao vivo. Convide colegas, defina regras e comece a praticar.',
    color: 'border-accent/30 bg-accent/5 text-accent',
  },
  {
    step: '04',
    icon: BarChart2,
    title: 'Acompanhe seus resultados',
    description: 'Veja seu ranking, acesse o gabarito comentado e receba análises de desempenho geradas por IA.',
    color: 'border-blue-500/30 bg-blue-500/5 text-blue-500',
  },
  {
    step: '05',
    icon: CreditCard,
    title: 'Desbloqueie recursos premium',
    description: 'Assine para acessar simulados personalizados, geração de questões por IA e análises avançadas de desempenho.',
    color: 'border-orange-500/30 bg-orange-500/5 text-orange-500',
  },
];

export function HowItWorksSection() {
  const { ref, inView } = useInView();

  return (
    <section id="como-funciona" className="py-14 bg-muted/20 border-y border-border/50">
      <div className="container">
        <div
          ref={ref}
          className="text-center mb-10 transition-all duration-700"
          style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateY(0)' : 'translateY(24px)' }}
        >
          <Badge className="mb-4 gap-1.5 bg-primary/10 text-primary border-primary/20">
            <Target className="h-3.5 w-3.5" />Como funciona
          </Badge>
          <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-4">
            Do cadastro ao aprendizado{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              em 5 passos
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Comece gratuitamente, crie quizzes e evolua. Assine quando quiser desbloquear simulados e IA.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-5">
          {steps.map((step, i) => (
            <div
              key={step.step}
              className="relative"
              style={{
                opacity: inView ? 1 : 0,
                transform: inView ? 'translateY(0)' : 'translateY(24px)',
                transition: `opacity 0.6s ease ${i * 120}ms, transform 0.6s ease ${i * 120}ms`,
              }}
            >
              {i < steps.length - 1 && (
                <div className="hidden lg:block absolute top-8 left-full w-full h-px bg-gradient-to-r from-border to-transparent z-0 -translate-x-6" />
              )}
              <div className={`relative z-10 rounded-2xl border p-5 h-full ${step.color} hover:shadow-md transition-shadow`}>
                <div className="flex items-start justify-between mb-4">
                  <div className="w-11 h-11 rounded-xl border bg-background shadow-sm flex items-center justify-center">
                    <step.icon className="h-5 w-5" />
                  </div>
                  <span className="text-4xl font-black opacity-10 leading-none">{step.step}</span>
                </div>
                <h3 className="font-bold text-base mb-2 leading-snug">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.description}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Free plan note */}
        <p className="text-center text-sm text-muted-foreground mt-8 max-w-xl mx-auto">
          O plano gratuito é <strong className="text-foreground">permanente</strong>: quizzes sempre disponíveis.
          Simulados e IA exigem assinatura ativa.
        </p>
      </div>
    </section>
  );
}
