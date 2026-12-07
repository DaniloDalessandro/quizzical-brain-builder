'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Brain, Shield, Zap, ArrowRight, ChevronRight,
  Sparkles, TrendingUp, Trophy, Users, Clock,
} from 'lucide-react';
import GoogleLoginButton from '@/components/ui/GoogleLoginButton';

function scrollTo(id: string) {
  const el = document.querySelector(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function HeroSection({ onOpenRegister }: { onOpenRegister: () => void }) {
  return (
    <section id="inicio" className="relative overflow-hidden min-h-[85vh] flex items-center">
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-background via-background/95 to-primary/5 pointer-events-none" />
      <div className="absolute -top-32 -left-32 w-[600px] h-[600px] bg-primary/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-[500px] h-[500px] bg-accent/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="container relative z-10 py-12 lg:py-20">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          <div className="space-y-8">
            {/* Brand */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-lg shadow-primary/30 shrink-0">
                <Brain className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-lg font-black tracking-tight bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                NexusIA
              </span>
            </div>

            {/* Trial badge */}
            <div>
              <Badge className="py-1.5 px-4 text-sm font-medium bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20 hover:bg-green-500/15 transition-colors cursor-default">
                <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                Plano gratuito para sempre, sem compromisso
              </Badge>
            </div>

            {/* Headline */}
            <div className="space-y-5">
              <h1 className="text-5xl sm:text-6xl lg:text-7xl font-black leading-[0.92] tracking-tight">
                Aprenda, pratique{' '}
                <span className="bg-gradient-to-r from-primary via-purple-400 to-accent bg-clip-text text-transparent">
                  e desafie
                </span>
                {' '}seus conhecimentos
              </h1>
              <p className="text-xl text-muted-foreground leading-relaxed max-w-lg">
                Crie simulados personalizados, participe de quizzes interativos e acompanhe sua evolução em uma plataforma de estudos potencializada por inteligência artificial.
              </p>
            </div>

            {/* CTAs */}
            <div className="space-y-4 w-fit">
              <div className="flex flex-wrap gap-4">
                <Button
                  onClick={onOpenRegister}
                  size="lg"
                  className="gap-2.5 h-12 px-8 text-base font-semibold shadow-xl bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity border-0 text-primary-foreground"
                >
                  Começar grátis agora
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => scrollTo('#funcionalidades')}
                  className="gap-2 h-12 px-8 text-base border-border/60 hover:border-primary/40 hover:bg-primary/5 transition-all"
                >
                  Conhecer os recursos
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-border/50" />
                <span className="text-xs text-muted-foreground whitespace-nowrap">ou entre com</span>
                <div className="flex-1 h-px bg-border/50" />
              </div>
              <GoogleLoginButton label="Continuar com Google" className="w-full" />

              {/* Trial disclaimer */}
              <p className="text-xs text-muted-foreground leading-relaxed">
                Quizzes <strong className="text-foreground">gratuitos para sempre</strong>. Simulados e IA
                disponíveis com assinatura.
              </p>
            </div>

            {/* Trust badges */}
            <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground pt-2">
              {[
                { icon: Sparkles, text: 'IA para simulados e quizzes' },
                { icon: Shield,   text: 'Acompanhe seu desempenho'    },
                { icon: Zap,      text: 'Quiz ao vivo em segundos'    },
              ].map(({ icon: Icon, text }) => (
                <div key={text} className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" />{text}
                </div>
              ))}
            </div>
          </div>

          {/* Floating preview cards */}
          <div className="hidden lg:block relative h-[560px]" aria-hidden="true">
            {/* Live indicator */}
            <div className="absolute top-4 left-8 rounded-2xl border bg-card/90 backdrop-blur-md shadow-lg px-4 py-2.5 flex items-center gap-2.5 animate-float-gentle animation-delay-200 z-20">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
              </span>
              <p className="text-xs font-medium">312 estudantes praticando agora</p>
            </div>

            {/* Simulado card */}
            <div className="absolute top-16 right-0 w-[300px] rounded-2xl border bg-card/90 backdrop-blur-md shadow-2xl p-5 animate-float-gentle z-10">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <Brain className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">Simulado: Direito Constitucional</p>
                  <p className="text-xs text-muted-foreground">Gerado por IA · 40 questões</p>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">Sua colocação no ranking</span>
                  <span className="font-semibold text-primary">12° / 89</span>
                </div>
                <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                  <div className="bg-gradient-to-r from-primary to-accent h-2 rounded-full" style={{ width: '78%' }} />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {[
                    { label: 'Acertos', val: '78%', color: 'text-green-600'  },
                    { label: 'Top',     val: '14%', color: 'text-primary'    },
                    { label: 'Pontos',  val: '31',  color: 'text-yellow-600' },
                  ].map(item => (
                    <div key={item.label} className="text-center">
                      <p className={`text-sm font-bold ${item.color}`}>{item.val}</p>
                      <p className="text-xs text-muted-foreground">{item.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Quiz card */}
            <div className="absolute top-64 left-0 w-64 rounded-2xl border bg-card/90 backdrop-blur-md shadow-xl p-4 animate-float-gentle animation-delay-1000 z-10">
              <div className="flex items-center gap-2 mb-3">
                <Zap className="h-4 w-4 text-accent shrink-0" />
                <p className="text-xs font-semibold">Quiz ao Vivo</p>
                <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-green-500/15 text-green-600">
                  Em andamento
                </span>
              </div>
              <p className="text-xs font-bold mb-2 truncate">História do Brasil, Séc. XX</p>
              <div className="space-y-1.5">
                {[
                  { name: 'Ana Lima',    pts: 950 },
                  { name: 'Carlos M.',   pts: 820 },
                  { name: 'Você',        pts: 780 },
                  { name: 'Rafael S.',   pts: 640 },
                ].map((p, i) => (
                  <div key={p.name} className={`flex items-center justify-between text-xs ${p.name === 'Você' ? 'text-primary font-bold' : 'text-muted-foreground'}`}>
                    <span className="flex items-center gap-1.5">
                      {i === 0 && <Trophy className="h-3 w-3 text-yellow-500" />}
                      {i !== 0 && <Users className="h-3 w-3 opacity-40" />}
                      {p.name}
                    </span>
                    <span className="font-bold tabular-nums">{p.pts}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-border/50 text-xs text-muted-foreground">
                <Clock className="h-3 w-3 shrink-0" />
                <span>23 participantes · 4 questões restantes</span>
              </div>
            </div>

            {/* AI feedback card */}
            <div className="absolute bottom-4 right-4 w-72 rounded-2xl border bg-card/90 backdrop-blur-md shadow-xl p-4 animate-float-gentle animation-delay-700 z-10">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="h-4 w-4 text-accent shrink-0" />
                <p className="text-xs font-semibold">Análise de Desempenho com IA</p>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                "Seu ponto crítico é{' '}
                <span className="font-semibold text-foreground">Direito Constitucional</span>
                {' '}com apenas 34% de acertos. Priorize esta disciplina para subir no ranking."
              </p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <TrendingUp className="h-3.5 w-3.5 text-green-500" />
                <span>+8 posições na última semana</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
