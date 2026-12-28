'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Brain, Clock, Target, CalendarDays, ArrowRight,
  Zap, Users, Trophy, CheckCircle2, Sparkles, BarChart2,
  BookOpen, Play,
} from 'lucide-react';
import { useInView } from '@/hooks/useInView';
import ParticipationConfirmDialog from '@/components/quiz/ParticipationConfirmDialog';
import { API } from '@/lib/api';
import { nomeSimulado } from '@/lib/nomeSimulado';
import { cn } from '@/lib/utils';

interface PublicQuiz {
  id: string;
  title: string;
  description: string | null;
  allowed_attempts: number | null;
  time_limit_minutes: number | null;
  start_date: string | null;
  end_date: string | null;
  nature_name: string | null;
  banca_name?: string | null;
  banca_sigla?: string | null;
  question_count?: number;
  total_points?: number;
  creator_name?: string | null;
  cargo?: string | null;
  orgao?: string | null;
}

const QUIZ_FEATURES = [
  {
    icon: Zap,
    title: 'Criação de quizzes interativos',
    description: 'Monte quizzes ao vivo com questões personalizadas para desafiar colegas e participantes em tempo real.',
    color: 'bg-accent/10 text-accent border-accent/20',
  },
  {
    icon: BookOpen,
    title: 'Participação por código',
    description: 'Compartilhe um código de acesso e permita que qualquer pessoa entre no quiz de forma rápida e simples.',
    color: 'bg-primary/10 text-primary border-primary/20',
  },
  {
    icon: Clock,
    title: 'Tempo por questão',
    description: 'Defina o tempo disponível para cada pergunta e crie uma experiência dinâmica e competitiva.',
    color: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
  },
  {
    icon: Trophy,
    title: 'Ranking em tempo real',
    description: 'Acompanhe a pontuação e a classificação de todos os participantes durante e após o quiz.',
    color: 'bg-yellow-500/10 text-yellow-600 border-yellow-500/20',
  },
  {
    icon: CheckCircle2,
    title: 'Feedback entre questões',
    description: 'Exiba a resposta correta e a explicação após cada questão para reforçar o aprendizado.',
    color: 'bg-green-500/10 text-green-600 border-green-500/20',
  },
  {
    icon: Users,
    title: 'Modos de avanço configuráveis',
    description: 'Escolha entre avanço pelo primeiro a responder ou por tempo, adaptado ao estilo de cada sessão.',
    color: 'bg-purple-500/10 text-purple-600 border-purple-500/20',
  },
];

const SIMULADO_FEATURES = [
  { icon: Brain,     text: 'Criação de simulados personalizados'                         },
  { icon: Sparkles,  text: 'Geração de questões com inteligência artificial'             },
  { icon: BookOpen,  text: 'Organização por disciplinas e conteúdos'                    },
  { icon: BarChart2, text: 'Acompanhamento de resultados e evolução'                    },
  { icon: CheckCircle2, text: 'Gabarito e análise de desempenho após o simulado'        },
  { icon: Users,     text: 'Convide colegas e simule em grupo com ranking compartilhado' },
];

export function FeaturesSection({ onOpenRegister }: { onOpenRegister: () => void }) {
  const { ref, inView } = useInView();
  const [activeTab, setActiveTab] = useState<'simulados' | 'quizzes'>('simulados');
  const [quizzes, setQuizzes] = useState<PublicQuiz[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);

  useEffect(() => {
    fetch(`${API}/simulados/?status=published&disponiveis=1&limit=6`)
      .then(r => r.ok ? r.json() : [])
      .then(data => setQuizzes(Array.isArray(data) ? data.slice(0, 6) : data.results?.slice(0, 6) ?? []))
      .catch(() => setQuizzes([]))
      .finally(() => setLoadingQuizzes(false));
  }, []);

  return (
    <section id="funcionalidades" className="py-14">
      <div className="container">
        {/* Heading */}
        <div
          ref={ref}
          className="text-center mb-10 transition-all duration-700"
          style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateY(0)' : 'translateY(24px)' }}
        >
          <Badge className="mb-4 gap-1.5 bg-primary/10 text-primary border-primary/20">
            <Sparkles className="h-3.5 w-3.5" />Funcionalidades da plataforma
          </Badge>
          <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-4">
            Simulados e quizzes:{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              dois módulos, um objetivo
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Estude com profundidade nos simulados ou desafie colegas em tempo real nos quizzes interativos. Escolha o modo certo para cada momento.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex justify-center mb-8">
          <div className="inline-flex rounded-xl border bg-muted/50 p-1 gap-1">
            <button
              onClick={() => setActiveTab('simulados')}
              className={cn(
                'flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200',
                activeTab === 'simulados'
                  ? 'bg-card shadow-sm text-foreground border border-border/60'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              id="tab-simulados"
              aria-selected={activeTab === 'simulados'}
              role="tab"
            >
              <Brain className="h-4 w-4" />
              Simulados
            </button>
            <button
              onClick={() => setActiveTab('quizzes')}
              className={cn(
                'flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200',
                activeTab === 'quizzes'
                  ? 'bg-card shadow-sm text-foreground border border-border/60'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              id="tab-quizzes"
              aria-selected={activeTab === 'quizzes'}
              role="tab"
            >
              <Zap className="h-4 w-4" />
              Quizzes ao Vivo
            </button>
          </div>
        </div>

        {/* Tab: Simulados */}
        {activeTab === 'simulados' && (
          <div
            role="tabpanel"
            aria-labelledby="tab-simulados"
          >
            {/* Feature highlights */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-8">
              {SIMULADO_FEATURES.map(({ icon: Icon, text }) => (
                <div key={text} className="flex items-center gap-3 p-3 rounded-xl bg-card border hover:shadow-sm transition-shadow">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <span className="text-sm font-medium leading-snug">{text}</span>
                </div>
              ))}
            </div>

            {/* Live simulados from API */}
            <div className="mt-2 mb-6">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                  Simulados disponíveis agora
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onOpenRegister}
                  className="gap-1.5 text-primary hover:text-primary"
                >
                  Ver todos
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>

              {loadingQuizzes ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[1, 2, 3].map(i => (
                    <div key={i} className="rounded-2xl border bg-card p-6 space-y-3">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-2/3" />
                      <div className="flex gap-3 pt-2">
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="h-4 w-16" />
                      </div>
                      <Skeleton className="h-9 w-full mt-2" />
                    </div>
                  ))}
                </div>
              ) : quizzes.length === 0 ? (
                <div className="rounded-2xl border bg-card p-10 text-center">
                  <Brain className="h-10 w-10 mx-auto text-muted-foreground/40 mb-4" />
                  <p className="text-muted-foreground font-medium">Nenhum simulado disponível no momento</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Crie sua conta e monte seu próprio simulado com IA!
                  </p>
                  <Button onClick={onOpenRegister} className="mt-6 gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-primary-foreground">
                    Criar minha conta
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {quizzes.map((quiz, i) => (
                    <div
                      key={quiz.id}
                      className="group rounded-2xl border bg-card p-6 hover:shadow-lg hover:-translate-y-1 transition-all duration-200 flex flex-col"
                      style={{
                        opacity: inView ? 1 : 0,
                        transform: inView ? 'translateY(0)' : 'translateY(24px)',
                        transition: `opacity 0.5s ease ${i * 80}ms, transform 0.5s ease ${i * 80}ms, box-shadow 0.2s, translate 0.2s`,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                          <Brain className="h-5 w-5 text-primary" />
                        </div>
                        {quiz.nature_name && (
                          <Badge variant="secondary" className="text-xs shrink-0">{quiz.nature_name}</Badge>
                        )}
                      </div>
                      <h3 className="font-bold text-base mb-2 line-clamp-2 leading-snug">{nomeSimulado(quiz)}</h3>
                      {quiz.description && (
                        <p className="text-sm text-muted-foreground line-clamp-2 mb-3 leading-relaxed">{quiz.description}</p>
                      )}
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground mt-auto pt-3 border-t border-border/50">
                        {quiz.time_limit_minutes && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />{quiz.time_limit_minutes} min
                          </span>
                        )}
                        {quiz.allowed_attempts && (
                          <span className="flex items-center gap-1">
                            <Target className="h-3.5 w-3.5" />{quiz.allowed_attempts} tent.
                          </span>
                        )}
                        {quiz.start_date && (
                          <span className="flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {new Date(quiz.start_date).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </div>
                      <ParticipationConfirmDialog
                        quiz={quiz}
                        onConfirm={onOpenRegister}
                        trigger={
                          <Button
                            className="w-full mt-4 gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-primary-foreground"
                            size="sm"
                          >
                            Participar
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Quizzes */}
        {activeTab === 'quizzes' && (
          <div
            role="tabpanel"
            aria-labelledby="tab-quizzes"
          >
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {QUIZ_FEATURES.map((feature, i) => (
                <div
                  key={feature.title}
                  className="rounded-2xl border bg-card p-6 hover:shadow-lg hover:-translate-y-1 transition-all duration-200"
                  style={{
                    opacity: inView ? 1 : 0,
                    transform: inView ? 'translateY(0)' : 'translateY(24px)',
                    transition: `opacity 0.5s ease ${i * 80}ms, transform 0.5s ease ${i * 80}ms, box-shadow 0.2s, translate 0.2s`,
                  }}
                >
                  <div className={cn(
                    'w-10 h-10 rounded-xl border flex items-center justify-center mb-4',
                    feature.color,
                  )}>
                    <feature.icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bold text-base mb-2 leading-snug">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-2xl border bg-card p-6 flex flex-col sm:flex-row items-center gap-4 justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                  <Play className="h-5 w-5 text-accent" />
                </div>
                <div>
                  <p className="font-semibold">Pronto para desafiar colegas?</p>
                  <p className="text-sm text-muted-foreground">Crie sua conta e monte seu primeiro quiz ao vivo agora.</p>
                </div>
              </div>
              <Button
                onClick={onOpenRegister}
                className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-primary-foreground shrink-0"
              >
                Criar quiz grátis
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
