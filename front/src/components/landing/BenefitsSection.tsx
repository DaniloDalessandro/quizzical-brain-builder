'use client';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Star, ArrowRight, CheckCircle } from 'lucide-react';
import { useInView } from '@/hooks/useInView';

const benefits = [
  'Simulados personalizados por disciplina e conteúdo',
  'Quizzes ao vivo com ranking em tempo real',
  'IA que analisa desempenho e sugere o que estudar',
  'Gabarito comentado após cada simulado',
  'Participação em grupo: convide colegas',
  'Questões geradas por IA com base no seu conteúdo',
  'Organização por temas, bancas e dificuldade',
  'Modo de avanço configurável nos quizzes',
  'Feedback imediato após cada resposta no quiz',
  'Histórico completo de simulados e resultados',
  'Acesso de qualquer dispositivo, a qualquer hora',
];

export function BenefitsSection({ onOpenRegister }: { onOpenRegister: () => void }) {
  const { ref, inView } = useInView();

  return (
    <section id="beneficios" className="py-14">
      <div className="container">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          <div
            ref={ref}
            className="transition-all duration-700"
            style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateX(0)' : 'translateX(-24px)' }}
          >
            <Badge className="mb-4 gap-1.5 bg-primary/10 text-primary border-primary/20">
              <Star className="h-3.5 w-3.5" />Por que escolher o NexusIA
            </Badge>
            <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-6">
              Estudo personalizado{' '}
              <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                e interativo
              </span>
            </h2>
            <p className="text-lg text-muted-foreground mb-8 leading-relaxed">
              Combine a profundidade dos simulados com a dinâmica dos quizzes ao vivo. A IA orienta seu aprendizado e você acompanha a evolução a cada sessão.
            </p>
            <Button
              onClick={onOpenRegister}
              size="lg"
              className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity border-0 text-primary-foreground"
            >
              Começar grátis agora
              <ArrowRight className="h-5 w-5" />
            </Button>
          </div>
          <div
            className="grid sm:grid-cols-2 gap-2 transition-all duration-700"
            style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateX(0)' : 'translateX(24px)', transitionDelay: '200ms' }}
          >
            {benefits.map((benefit, i) => (
              <div
                key={benefit}
                className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted/50 transition-colors"
                style={{ opacity: inView ? 1 : 0, transition: `opacity 0.4s ease ${200 + i * 40}ms` }}
              >
                <CheckCircle className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                <span className="text-sm font-medium leading-snug">{benefit}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
