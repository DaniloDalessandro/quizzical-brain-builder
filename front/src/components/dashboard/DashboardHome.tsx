'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart2, BookOpen, Brain, Building2, CalendarDays,
  GraduationCap, HelpCircle, LayoutGrid, List, Play,
  Tag, Trophy, Users, ArrowRight, ExternalLink, Layers,
  CheckCircle2, Mail, TrendingUp,
} from 'lucide-react';
import { DashboardSkeleton } from '@/components/loading';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import ParticipationConfirmDialog from '@/components/quiz/ParticipationConfirmDialog';
import { QuizActionsMenu } from '@/components/quiz/QuizActionsMenu';
import { SystemActionsTable } from '@/components/dashboard/SystemActionsTable';
import { cn } from '@/lib/utils';

import { API } from '@/lib/api';
import { nomeSimulado } from '@/lib/nomeSimulado';

interface DisciplineEntry {
  discipline_id: string;
  discipline_name: string;
  question_count: number;
}

interface Quiz {
  id: string;
  title: string;
  description: string | null;
  status: 'draft' | 'published';
  visibility: 'public' | 'private';
  allowed_attempts: number;
  time_limit_minutes: number | null;
  start_date: string | null;
  end_date: string | null;
  question_count: number;
  nature_name: string | null;
  banca_name: string | null;
  banca_sigla: string | null;
  creator_name: string;
  disciplines: DisciplineEntry[];
  cargo: string;
  orgao?: string | null;
}

function fmt(d: string | null) {
  return d
    ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: '2-digit' })
    : null;
}

/* ─── Simulado Card ────────────────────────────────────────────────────────── */
function QuizCard({ quiz }: { quiz: Quiz }) {
  return (
    <Card className="group flex flex-col hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 border border-border/60">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            {(quiz.nature_name || quiz.banca_sigla || quiz.banca_name) && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {quiz.nature_name && (
                  <Badge variant="secondary" className="text-xs">{quiz.nature_name}</Badge>
                )}
                {(quiz.banca_sigla || quiz.banca_name) && (
                  <Badge variant="outline" className="text-xs font-mono font-semibold">
                    {quiz.banca_sigla ?? quiz.banca_name}
                  </Badge>
                )}
              </div>
            )}
            <CardTitle className="text-sm font-bold line-clamp-2 leading-snug group-hover:text-primary transition-colors">
              {nomeSimulado(quiz)}
            </CardTitle>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <Badge variant="secondary" className="font-mono text-xs tabular-nums">
              {quiz.question_count}Q
            </Badge>
            <QuizActionsMenu quiz={quiz} />
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col gap-3 pt-0">
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {fmt(quiz.start_date) && (
            <span className="flex items-center gap-1.5">
              <CalendarDays className="h-3 w-3 shrink-0" />
              Início: {fmt(quiz.start_date)}
            </span>
          )}
          {fmt(quiz.end_date) && (
            <span className="flex items-center gap-1.5">
              <CalendarDays className="h-3 w-3 shrink-0" />
              Término: {fmt(quiz.end_date)}
            </span>
          )}
        </div>

        <div className="mt-auto">
          <ParticipationConfirmDialog
            quiz={quiz}
            trigger={
              <Button className="w-full h-8 text-xs gap-1.5 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white">
                <Play className="h-3.5 w-3.5" />Participar
              </Button>
            }
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ─── Simulado List Row ────────────────────────────────────────────────────── */
function QuizListRow({ quiz }: { quiz: Quiz }) {
  return (
    <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_100px_100px_60px_100px] items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors group">
      <div className="min-w-0">
        <p className="font-medium text-sm truncate group-hover:text-primary transition-colors">{nomeSimulado(quiz)}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {quiz.nature_name && (
            <span className="text-[11px] text-muted-foreground">{quiz.nature_name}</span>
          )}
          {(quiz.banca_sigla || quiz.banca_name) && (
            <Badge variant="outline" className="text-[10px] font-mono h-4 px-1">
              {quiz.banca_sigla ?? quiz.banca_name}
            </Badge>
          )}
        </div>
      </div>
      <span className="hidden sm:block text-xs text-muted-foreground text-center tabular-nums">
        {fmt(quiz.start_date) ?? '-'}
      </span>
      <span className="hidden sm:block text-xs text-muted-foreground text-center tabular-nums">
        {fmt(quiz.end_date) ?? '-'}
      </span>
      <Badge variant="secondary" className="hidden sm:flex font-mono text-xs justify-center w-12">
        {quiz.question_count}
      </Badge>
      <div className="flex items-center justify-end gap-1">
        <QuizActionsMenu quiz={quiz} />
        <ParticipationConfirmDialog
          quiz={quiz}
          trigger={
            <Button size="sm" className="h-7 text-xs gap-1 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white">
              <Play className="h-3 w-3" />Participar
            </Button>
          }
        />
      </div>
    </div>
  );
}

/* ─── Dashboard ────────────────────────────────────────────────────────────── */
export default function DashboardHome() {
  const router = useRouter();
  const { user, isAdmin, loading: authLoading } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Dashboard'; }, []);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total_quizzes: 0, active_quizzes: 0, active_participants: 0 });
  const [participantStats, setParticipantStats] = useState({ meus: 0, pendingInvites: 0, completed: 0, avgPct: 0 });
  const [viewMode, setViewMode] = useState<'card' | 'list'>('card');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    setLoading(true);

    if (isAdmin) {
      Promise.all([
        fetch(`${API}/simulados/stats/`, { credentials: 'include' }).then(r => r.json()).catch(() => ({})),
        fetch(`${API}/simulados/`, { credentials: 'include' }).then(r => r.json()).catch(() => []),
      ]).then(([s, q]) => {
        if (s?.total_quizzes !== undefined) setStats(s);
        setQuizzes(Array.isArray(q) ? q : []);
      }).catch((err) => {
        console.error('Erro ao carregar dados do dashboard:', err);
      }).finally(() => setLoading(false));
    } else {
      Promise.all([
        fetch(`${API}/simulados/`, { credentials: 'include' }).then(r => r.json()).catch(() => []),
        fetch(`${API}/simulados/meus/`, { credentials: 'include' }).then(r => r.json()).catch(() => []),
        fetch(`${API}/simulados/my-invites/`, { credentials: 'include' }).then(r => r.json()).catch(() => []),
      ]).then(([q, meus, invites]) => {
        // "Simulados Disponíveis": sem os já encerrados (a tela /simulados mostra
        // todos, com o selo "Encerrado").
        const agora = Date.now();
        const disponiveis = (Array.isArray(q) ? q : []).filter((x: any) =>
          x?.is_indeterminate || !x?.end_date || new Date(x.end_date).getTime() > agora,
        );
        setQuizzes(disponiveis);
        const meusArr = Array.isArray(meus) ? meus : [];
        const invArr = Array.isArray(invites) ? invites : [];
        const completed = meusArr.filter((m: any) => m?.my_last_participation);
        const totalPct = completed.reduce((acc: number, m: any) => acc + (m?.my_last_participation?.percentage ?? 0), 0);
        const pendingInvites = invArr.filter((i: any) => i.status === 'pending').length;
        setParticipantStats({
          meus: meusArr.length,
          pendingInvites,
          completed: completed.length,
          avgPct: completed.length > 0 ? Math.round(totalPct / completed.length) : 0,
        });
      }).catch((err) => {
        console.error('Erro ao carregar dados do dashboard:', err);
      }).finally(() => setLoading(false));
    }
  }, [user, isAdmin]);

  if (authLoading || !user) {
    return (
      <Layout>
        <DashboardSkeleton />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container flex flex-col gap-6 py-6 min-h-full lg:h-full lg:overflow-auto">

        {/* Stats */}
        {isAdmin ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Total de Simulados</CardTitle>
                <BarChart2 className="h-5 w-5 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.total_quizzes}</div>
                <p className="text-xs text-muted-foreground">simulados cadastrados</p>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-accent/10 to-accent/5 border-accent/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Simulados Ativos</CardTitle>
                <Trophy className="h-5 w-5 text-accent" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.active_quizzes}</div>
                <p className="text-xs text-muted-foreground">publicados e disponíveis</p>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-green-500/10 to-green-500/5 border-green-500/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Usuários Ativos</CardTitle>
                <Users className="h-5 w-5 text-green-500" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.active_participants}</div>
                <p className="text-xs text-muted-foreground">participantes em simulados</p>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Meus Simulados</CardTitle>
                <Brain className="h-5 w-5 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{participantStats.meus}</div>
                <p className="text-xs text-muted-foreground">simulados incorporados</p>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-accent/10 to-accent/5 border-accent/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Completados</CardTitle>
                <CheckCircle2 className="h-5 w-5 text-accent" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{participantStats.completed}</div>
                <p className="text-xs text-muted-foreground">
                  {participantStats.avgPct > 0 ? `média de ${participantStats.avgPct}% de acerto` : 'nenhuma tentativa ainda'}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-orange-500/10 to-orange-500/5 border-orange-500/20">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Convites Pendentes</CardTitle>
                <Mail className="h-5 w-5 text-orange-500" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{participantStats.pendingInvites}</div>
                <p className="text-xs text-muted-foreground">aguardando sua resposta</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Quick access */}
        <section>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            <Link href="/admin/cursos" target="_blank" rel="noopener noreferrer" className="group">
              <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm transition-all cursor-pointer text-center">
                <div className="p-2.5 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors">
                  <GraduationCap className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Cursos</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Catálogo de cursos</p>
                </div>
                <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-primary/60 transition-colors" />
              </div>
            </Link>
            <Link href="/admin/perguntas" target="_blank" rel="noopener noreferrer" className="group">
              <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm transition-all cursor-pointer text-center">
                <div className="p-2.5 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors">
                  <HelpCircle className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Perguntas</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Banco de perguntas</p>
                </div>
                <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-primary/60 transition-colors" />
              </div>
            </Link>
              {isAdmin && (
                <Link href="/admin/tipos" target="_blank" rel="noopener noreferrer" className="group">
                  <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-accent/40 hover:bg-accent/5 hover:shadow-sm transition-all cursor-pointer text-center">
                    <div className="p-2.5 rounded-lg bg-accent/10 group-hover:bg-accent/20 transition-colors">
                      <Layers className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Tipos</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Tipos de simulado</p>
                    </div>
                    <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-accent/60 transition-colors" />
                  </div>
                </Link>
              )}
              {isAdmin && (
                <Link href="/admin/disciplinas" target="_blank" rel="noopener noreferrer" className="group">
                  <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-accent/40 hover:bg-accent/5 hover:shadow-sm transition-all cursor-pointer text-center">
                    <div className="p-2.5 rounded-lg bg-accent/10 group-hover:bg-accent/20 transition-colors">
                      <BookOpen className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Disciplinas</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Áreas do conhecimento</p>
                    </div>
                    <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-accent/60 transition-colors" />
                  </div>
                </Link>
              )}
              {isAdmin && (
                <Link href="/admin/tags" target="_blank" rel="noopener noreferrer" className="group">
                  <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-accent/40 hover:bg-accent/5 hover:shadow-sm transition-all cursor-pointer text-center">
                    <div className="p-2.5 rounded-lg bg-accent/10 group-hover:bg-accent/20 transition-colors">
                      <Tag className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Tags</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Etiquetas</p>
                    </div>
                    <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-accent/60 transition-colors" />
                  </div>
                </Link>
              )}
              {isAdmin && (
                <Link href="/admin/bancas" target="_blank" rel="noopener noreferrer" className="group">
                  <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-accent/40 hover:bg-accent/5 hover:shadow-sm transition-all cursor-pointer text-center">
                    <div className="p-2.5 rounded-lg bg-accent/10 group-hover:bg-accent/20 transition-colors">
                      <Building2 className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Bancas</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Organizações</p>
                    </div>
                    <ExternalLink className="h-3 w-3 text-muted-foreground/40 group-hover:text-accent/60 transition-colors" />
                  </div>
                </Link>
              )}
            </div>
          </section>

        {/* System audit log - admin only */}
        {isAdmin && <SystemActionsTable />}

        {/* Quizzes disponíveis - non-admin users */}
        {!isAdmin && (
        <section>
          <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-bold">Simulados Disponíveis</h2>
              {!loading && (
                <p className="text-sm text-muted-foreground mt-0.5">
                  {quizzes.length} {quizzes.length === 1 ? 'simulado encontrado' : 'simulados encontrados'}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center border border-border rounded-lg p-0.5 bg-muted/30">
                <button
                  onClick={() => setViewMode('card')}
                  className={cn(
                    'flex items-center justify-center h-7 w-7 rounded-md transition-all duration-150',
                    viewMode === 'card'
                      ? 'bg-background shadow-sm text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  title="Visualização em cards"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={cn(
                    'flex items-center justify-center h-7 w-7 rounded-md transition-all duration-150',
                    viewMode === 'list'
                      ? 'bg-background shadow-sm text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  title="Visualização em lista"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
              <Link href="/simulados">
                <Button variant="ghost" size="sm" className="gap-1.5 text-sm">
                  Ver todos <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>

          {loading ? (
            viewMode === 'card' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <Card key={i} className="h-[180px]">
                    <CardHeader className="pb-2">
                      <div className="flex gap-1.5 mb-2"><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-12" /></div>
                      <Skeleton className="h-4 w-3/4" />
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <Skeleton className="h-3 w-32" /><Skeleton className="h-3 w-28" />
                      <Skeleton className="h-8 w-full mt-3" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <div className="divide-y">
                  {[1, 2, 3, 4, 5].map(i => (
                    <div key={i} className="flex items-center gap-4 px-4 py-3">
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-4 w-20 ml-auto" />
                      <Skeleton className="h-4 w-20" />
                      <Skeleton className="h-4 w-10" />
                      <Skeleton className="h-7 w-20" />
                    </div>
                  ))}
                </div>
              </Card>
            )
          ) : quizzes.length === 0 ? (
            <Card className="text-center py-12">
              <CardContent>
                <Brain className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">Nenhum simulado disponível no momento</p>
              </CardContent>
            </Card>
          ) : viewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {quizzes.slice(0, 6).map(quiz => <QuizCard key={quiz.id} quiz={quiz} />)}
              {quizzes.length > 6 && (
                <Link href="/simulados" className="flex">
                  <Card className="flex-1 flex items-center justify-center min-h-[160px] border-dashed text-muted-foreground hover:text-foreground hover:border-border transition-colors cursor-pointer group">
                    <div className="text-center">
                      <p className="text-sm font-medium group-hover:text-foreground transition-colors">
                        +{quizzes.length - 6} simulados
                      </p>
                      <p className="text-xs mt-0.5">Ver todos →</p>
                    </div>
                  </Card>
                </Link>
              )}
            </div>
          ) : (
            <Card className="overflow-hidden">
              <div className="hidden sm:grid grid-cols-[1fr_100px_100px_60px_100px] gap-4 px-4 py-2 bg-muted/40 border-b text-xs font-medium text-muted-foreground">
                <span>Nome</span>
                <span className="text-center">Início</span>
                <span className="text-center">Término</span>
                <span className="text-center">Q</span>
                <span />
              </div>
              <div className="divide-y">
                {quizzes.slice(0, 10).map(quiz => <QuizListRow key={quiz.id} quiz={quiz} />)}
              </div>
              {quizzes.length > 10 && (
                <div className="px-4 py-3 bg-muted/20 border-t text-center">
                  <Link href="/simulados">
                    <Button variant="ghost" size="sm" className="gap-1.5 text-xs">
                      Ver todos os {quizzes.length} simulados <ArrowRight className="h-3 w-3" />
                    </Button>
                  </Link>
                </div>
              )}
            </Card>
          )}
        </section>
        )}

      </div>
    </Layout>
  );
}
