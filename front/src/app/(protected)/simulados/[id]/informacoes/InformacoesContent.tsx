'use client';

import type { ElementType, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  BarChart3, BookOpen, BrainCircuit, Building2,
  CheckCircle2, Clock, Copy, Edit, FileText, Globe,
  Lock, MapPin, Target, Trophy, TrendingUp, Users,
} from 'lucide-react';
import { ShareSimuladoDialog } from '@/components/quiz/ShareSimuladoDialog';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface QuizDetail {
  id: string; title: string; description: string | null;
  status: 'draft' | 'published'; visibility: 'public' | 'private'; is_active: boolean;
  invite_code: string | null; time_limit_minutes: number | null;
  allowed_attempts: number | null; max_participants: number | null; cargo: string; orgao: string | null;
  scoring_mode: 'standard' | 'negative';
  question_count: number; total_points: number; tiebreak_criteria: string[];
  start_date: string | null; end_date: string | null; is_indeterminate: boolean;
  created_at: string; updated_at: string;
  creator_name: string | null; created_by_name: string | null; updated_by_name: string | null;
  nature_name: string | null; banca_name: string | null; banca_sigla: string | null;
  disciplines: { discipline_id: string; discipline_name: string; question_count: number }[];
  localities: { id: string; label?: string; state_code?: string; state_name?: string; city_name?: string; immediate_vacancies: number; reserve_vacancies: number }[];
  share_url: string | null;
}

interface RankingEntry {
  position: number | null; user_id: string; user_name: string; email: string;
  score: number | null; total_points: number; percentage: number | null;
  correct_count: number | null; wrong_count: number | null; unanswered_count: number | null;
  time_seconds: number | null; status: 'completed' | 'in_progress'; completed_at: string | null;
}

interface RankingResponse {
  quiz?: { total_participants?: number; completed_count?: number; in_progress_count?: number };
  ranking?: RankingEntry[];
}

/* ─── Constants ─────────────────────────────────────────────────────────── */

const DISC_COLORS = [
  '#7c3aed', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#06b6d4',
  '#8b5cf6', '#ec4899', '#84cc16', '#f97316',
];

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function fmtDate(v: string | null | undefined) {
  if (!v) return '-';
  return new Date(v).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtTime(s: number | null | undefined) {
  if (s == null) return '-';
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  if (m > 0) return `${m}m`;
  return `${s % 60}s`;
}

function pct(v: number, t: number) { return t ? Math.round((v / t) * 100) : 0; }

function initials(name: string | null) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function computeStats(
  completed: RankingEntry[], inProgress: RankingEntry[],
  ranking: RankingEntry[], summary?: RankingResponse['quiz'],
) {
  const total     = summary?.total_participants ?? new Set(ranking.map(e => e.user_id)).size;
  const doneCount = summary?.completed_count   ?? completed.length;
  const ongoCount = summary?.in_progress_count ?? inProgress.length;
  const avgPct    = completed.length ? Math.round(completed.reduce((s, e) => s + (e.percentage ?? 0), 0) / completed.length) : 0;
  const timed     = completed.filter(e => e.time_seconds != null);
  const avgTime   = timed.length ? Math.round(timed.reduce((s, e) => s + (e.time_seconds ?? 0), 0) / timed.length) : null;
  const maxScore  = completed.length ? Math.max(...completed.map(e => e.score ?? 0)) : 0;
  const avgScore  = completed.length ? Math.round(completed.reduce((s, e) => s + (e.score ?? 0), 0) / completed.length) : 0;
  const passCount = completed.filter(e => (e.percentage ?? 0) >= 70).length;
  const totalCorrect = completed.reduce((s, e) => s + (e.correct_count   ?? 0), 0);
  const totalWrong   = completed.reduce((s, e) => s + (e.wrong_count     ?? 0), 0);
  const totalBlank   = completed.reduce((s, e) => s + (e.unanswered_count ?? 0), 0);
  return { total, doneCount, ongoCount, avgPct, avgScore, avgTime, maxScore, passCount, totalCorrect, totalWrong, totalBlank };
}

/* ─── Donut Chart ───────────────────────────────────────────────────────── */

function DonutChart({ disciplines, total }: {
  disciplines: { discipline_name: string; question_count: number }[];
  total: number;
}) {
  const R = 45, CX = 60, CY = 60, STROKE = 16;
  const circumference = 2 * Math.PI * R;

  let offset = 0;
  const segments = disciplines.map((d, i) => {
    const fraction = total > 0 ? d.question_count / total : 0;
    const dash     = fraction * circumference;
    const gap      = circumference - dash;
    const rotate   = (offset / circumference) * 360 - 90;
    offset += dash;
    return { dash, gap, rotate, color: DISC_COLORS[i % DISC_COLORS.length] };
  });

  return (
    <svg width={180} height={180} viewBox="0 0 120 120" className="shrink-0">
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="#f1f5f9" strokeWidth={STROKE} />
      {segments.map((s, i) => (
        <circle
          key={i} cx={CX} cy={CY} r={R}
          fill="none" stroke={s.color} strokeWidth={STROKE}
          strokeDasharray={`${s.dash} ${s.gap}`}
          strokeLinecap="butt"
          transform={`rotate(${s.rotate} ${CX} ${CY})`}
        />
      ))}
      <text x={CX} y={CY - 6} textAnchor="middle"
        style={{ fontFamily: 'inherit', fontSize: 22, fontWeight: 800, fill: '#0f172a' }}>
        {total}
      </text>
      <text x={CX} y={CY + 10} textAnchor="middle"
        style={{ fontFamily: 'inherit', fontSize: 8, fontWeight: 700, fill: '#94a3b8', letterSpacing: 1 }}>
        QUESTÕES
      </text>
    </svg>
  );
}

/* ─── Config row ────────────────────────────────────────────────────────── */

function CRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-50 last:border-0">
      <span className="text-xs text-slate-400 shrink-0">{label}</span>
      <span className="text-xs font-semibold text-slate-800 text-right max-w-[180px] truncate" title={typeof value === 'string' ? value : undefined}>{value}</span>
    </div>
  );
}

/* ─── KPI card ──────────────────────────────────────────────────────────── */

function KpiCard({ icon: Icon, label, value, iconBg, iconColor }: {
  icon: ElementType; label: string; value: ReactNode; iconBg: string; iconColor: string;
}) {
  return (
    <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex items-center gap-3">
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
        <Icon className={cn('h-5 w-5', iconColor)} />
      </div>
      <div>
        <span className="block text-xl font-extrabold text-slate-900 tabular-nums leading-tight">{value}</span>
        <span className="block text-xs text-slate-400 font-medium">{label}</span>
      </div>
    </div>
  );
}

/* ─── Loading skeleton ──────────────────────────────────────────────────── */

function LoadingSkeleton() {
  return (
    <Layout>
      <div className="bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-6 flex flex-col lg:flex-row gap-5 items-start">
          <Skeleton className="w-full lg:w-[340px] h-[640px] rounded-2xl shrink-0" />
          <div className="flex-1 space-y-4 w-full">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
            </div>
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-52 rounded-2xl" />
          </div>
        </div>
      </div>
    </Layout>
  );
}

/* ─── Page ──────────────────────────────────────────────────────────────── */

export default function InformacoesContent() {
  const params  = useParams();
  const router  = useRouter();
  const quizId  = params.id as string;
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Detalhes do Simulado'; }, []);

  const [quiz,           setQuiz]           = useState<QuizDetail | null>(null);
  const [ranking,        setRanking]        = useState<RankingEntry[]>([]);
  const [rankingSummary, setRankingSummary] = useState<RankingResponse['quiz']>();
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState<string | null>(null);
  const [hasMyAttempt,   setHasMyAttempt]   = useState(false);
  const [shareOpen,      setShareOpen]      = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [dR, rR, pR] = await Promise.all([
        fetch(`${API}/simulados/${quizId}/`,               { credentials: 'include' }),
        fetch(`${API}/simulados/${quizId}/ranking/`,        { credentials: 'include' }),
        fetch(`${API}/simulados/${quizId}/meu-desempenho/`, { credentials: 'include' }),
      ]);
      if (!dR.ok) throw new Error('Não foi possível carregar o simulado.');
      setQuiz(await dR.json());
      if (rR.ok) {
        const d: RankingResponse = await rR.json();
        setRanking(d.ranking ?? []);
        setRankingSummary(d.quiz);
      }
      if (pR.ok) {
        const pd = await pR.json();
        setHasMyAttempt(pd.has_completed === true);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar.');
    } finally { setLoading(false); }
  }, [quizId]);

  useEffect(() => { loadData(); }, [loadData]);

  const completed  = useMemo(() => ranking.filter(e => e.status === 'completed'),   [ranking]);
  const inProgress = useMemo(() => ranking.filter(e => e.status === 'in_progress'), [ranking]);
  const stats      = useMemo(() => computeStats(completed, inProgress, ranking, rankingSummary), [completed, inProgress, ranking, rankingSummary]);

  if (loading) return <LoadingSkeleton />;

  if (error || !quiz) return (
    <Layout>
      <div className="h-full flex items-center justify-center bg-slate-50">
        <div className="rounded-2xl border bg-white p-10 text-center text-slate-400 shadow-sm max-w-sm w-full">
          <p className="mb-4">{error ?? 'Simulado não encontrado.'}</p>
          <Button variant="outline" size="sm" onClick={() => router.back()}>Voltar</Button>
        </div>
      </div>
    </Layout>
  );

  const passRate        = pct(stats.passCount, stats.doneCount);
  const disciplineCount = quiz.disciplines?.length ?? 0;
  const hasLocalities   = (quiz.localities?.length ?? 0) > 0;
  const answerTotal     = stats.totalCorrect + stats.totalWrong + stats.totalBlank;

  const vigencia = quiz.is_indeterminate
    ? `${fmtDate(quiz.start_date)} a Indeterminado`
    : quiz.start_date && quiz.end_date
      ? `${fmtDate(quiz.start_date)} a ${fmtDate(quiz.end_date)}`
      : quiz.start_date ? `A partir de ${fmtDate(quiz.start_date)}` : '-';

  const creatorDate = quiz.created_at
    ? new Date(quiz.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  return (
    <Layout>
      <div className="bg-slate-50">
        <div className="max-w-7xl w-full mx-auto px-4 md:px-6 lg:px-8 py-6 flex flex-col lg:flex-row gap-5 lg:items-start">

          {/* ══════════════ SIDEBAR ESQUERDA ══════════════ */}
          <aside className="w-full lg:w-[340px] shrink-0 bg-white border border-slate-100 rounded-2xl shadow-sm p-5 flex flex-col gap-4">

            {/* Status badges */}
            <div className="flex items-center justify-between">
              <span className={cn(
                'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full',
                quiz.status === 'published' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600',
              )}>
                <span className={cn('w-1.5 h-1.5 rounded-full', quiz.status === 'published' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500')} />
                {quiz.status === 'published' ? 'Publicado' : 'Rascunho'}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                {quiz.visibility === 'public' ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {quiz.visibility === 'public' ? 'Público' : 'Privado'}
              </span>
            </div>

            {/* Title + subtitle + desc */}
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-slate-900 leading-snug">{quiz.title}</h1>
              {quiz.cargo && (
                <p className="text-sm font-semibold text-slate-500">{quiz.cargo}</p>
              )}
              {quiz.description && (
                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">{quiz.description}</p>
              )}
            </div>

            {/* Tag chips */}
            {(quiz.banca_sigla || quiz.banca_name || quiz.nature_name) && (
              <div className="flex flex-wrap gap-1.5">
                {(quiz.banca_sigla ?? quiz.banca_name) && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                    {quiz.banca_sigla ?? quiz.banca_name}
                  </span>
                )}
                {quiz.nature_name && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                    {quiz.nature_name}
                  </span>
                )}
              </div>
            )}

            <div className="border-t border-slate-100" />

            {/* Config table */}
            <div>
              {quiz.banca_name  && <CRow label="Banca"              value={quiz.banca_name} />}
              {quiz.nature_name && <CRow label="Tipo"               value={quiz.nature_name} />}
              <CRow label="Tempo limite"       value={quiz.time_limit_minutes ? `${quiz.time_limit_minutes} min` : 'Sem limite'} />
              <CRow label="Tentativas"         value={quiz.allowed_attempts != null ? `${quiz.allowed_attempts}x` : 'Ilimitado'} />
              <CRow label="Máx. participantes" value={quiz.max_participants != null ? quiz.max_participants : 'Sem limite'} />
              <CRow label="Visibilidade"       value={quiz.visibility === 'public' ? 'Público' : 'Privado'} />
              <CRow label="Pontuação"          value={quiz.scoring_mode === 'negative' ? 'Negativa (CESPE)' : 'Padrão'} />
              <CRow label="Vigência"           value={vigencia} />
              {quiz.invite_code && (
                <div className="flex items-start justify-between gap-4 py-2">
                  <span className="text-xs text-slate-400 shrink-0">Código de convite</span>
                  <div className="flex items-center gap-1.5">
                    <code className="text-xs font-mono font-bold text-violet-600 bg-violet-50 px-2 py-0.5 rounded-lg border border-violet-100">
                      {quiz.invite_code}
                    </code>
                    <button
                      className="p-1 rounded-lg hover:bg-slate-100 transition-colors"
                      onClick={() => { navigator.clipboard.writeText(quiz.invite_code!); toast.success('Copiado!'); }}
                    >
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100" />

            {/* Creator — card */}
            {quiz.creator_name && (
              <div className="flex items-center gap-3 bg-slate-50 border border-slate-100 rounded-xl p-3">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-blue-600 flex items-center justify-center text-white text-sm font-bold shrink-0 shadow-sm">
                  {initials(quiz.creator_name)}
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none">Criado por</p>
                  <p className="text-sm font-semibold text-slate-800 mt-0.5">
                    {quiz.creator_name}{creatorDate ? ` · ${creatorDate}` : ''}
                  </p>
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="space-y-2 pt-1">
              <Button
                className="w-full h-11 text-sm font-bold rounded-xl shadow-md gap-2 bg-gradient-to-r from-violet-600 via-purple-600 to-pink-500 hover:from-violet-700 hover:via-purple-700 hover:to-pink-600 border-0"
                onClick={() => router.push(`/simulados/${quizId}/ranking`)}
              >
                <Trophy className="h-4 w-4" />Ver Ranking
              </Button>

              <div className="grid grid-cols-2 gap-2">
                {isAdmin ? (
                  <>
                    <Button variant="outline"
                      className="h-10 rounded-xl text-sm font-semibold gap-2 border-slate-200 hover:bg-violet-50 hover:text-violet-600 hover:border-violet-200"
                      onClick={() => router.push(`/simulados/${quizId}/editar`)}>
                      <Edit className="h-3.5 w-3.5" />Editar
                    </Button>
                    <Button variant="outline"
                      className="h-10 rounded-xl text-sm font-semibold gap-2 border-slate-200 hover:bg-sky-50 hover:text-sky-600 hover:border-sky-200"
                      onClick={() => router.push(`/simulados/${quizId}/convites`)}>
                      <Users className="h-3.5 w-3.5" />Convites
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline"
                      className={cn('h-10 rounded-xl text-sm font-semibold gap-2 border-slate-200 hover:bg-violet-50 hover:text-violet-600 hover:border-violet-200', !hasMyAttempt && 'opacity-50')}
                      disabled={!hasMyAttempt}
                      onClick={() => hasMyAttempt && router.push(`/simulados/${quizId}/feedback`)}>
                      <BrainCircuit className="h-3.5 w-3.5" />Análise IA
                    </Button>
                    <Button variant="outline"
                      className="h-10 rounded-xl text-sm font-semibold gap-2 border-slate-200 hover:bg-sky-50 hover:text-sky-600 hover:border-sky-200"
                      onClick={() => router.push(`/simulados/${quizId}/convites`)}>
                      <Users className="h-3.5 w-3.5" />Convites
                    </Button>
                  </>
                )}
              </div>

              {isAdmin && (
                <Button variant="outline"
                  className={cn('w-full h-10 rounded-xl text-sm font-semibold gap-2 border-slate-200 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200', !hasMyAttempt && 'opacity-50')}
                  disabled={!hasMyAttempt}
                  onClick={() => hasMyAttempt && router.push(`/simulados/${quizId}/feedback`)}>
                  <TrendingUp className="h-3.5 w-3.5" />Análise IA
                </Button>
              )}
            </div>
          </aside>

          {/* ══════════════ CONTEÚDO DIREITA ══════════════ */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-4">

            {/* KPI 3×2 */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <KpiCard icon={FileText}     label="Questões"      value={quiz.question_count}    iconBg="bg-violet-50"  iconColor="text-violet-600"  />
              <KpiCard icon={Users}        label="Participantes" value={stats.total}            iconBg="bg-blue-50"    iconColor="text-blue-600"    />
              <KpiCard icon={CheckCircle2} label="Conclusões"    value={stats.doneCount}        iconBg="bg-emerald-50" iconColor="text-emerald-600" />
              <KpiCard icon={Trophy}       label="Aprovação"     value={`${passRate}%`}         iconBg="bg-amber-50"   iconColor="text-amber-600"   />
              <KpiCard icon={Target}       label="Média Geral"   value={`${stats.avgPct}%`}     iconBg="bg-rose-50"    iconColor="text-rose-600"    />
              <KpiCard icon={Clock}        label="Tempo Médio"   value={fmtTime(stats.avgTime)} iconBg="bg-slate-50"   iconColor="text-slate-600"   />
            </div>

            {/* Distribuição por Disciplina */}
            <div className="bg-white border border-slate-100 rounded-2xl shadow-sm p-5 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-violet-600" />
                  <h2 className="text-sm font-bold text-slate-900">Distribuição por Disciplina</h2>
                </div>
                {disciplineCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-violet-50 text-violet-600 border border-violet-100">
                    {disciplineCount} {disciplineCount === 1 ? 'área' : 'áreas'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mb-4">
                {quiz.question_count} questões distribuídas em {disciplineCount} {disciplineCount === 1 ? 'área' : 'áreas'} de conhecimento
              </p>

              {quiz.disciplines?.length ? (
                <div className="grid gap-7 items-center flex-1 min-h-0" style={{ gridTemplateColumns: '200px 1fr' }}>
                  <div className="flex items-center justify-center">
                    <DonutChart disciplines={quiz.disciplines} total={quiz.question_count} />
                  </div>
                  <div className="flex flex-col gap-[13px] max-h-[260px] overflow-y-auto pr-4">
                    {quiz.disciplines.map((d, i) => {
                      const pctVal = pct(d.question_count, quiz.question_count);
                      const color  = DISC_COLORS[i % DISC_COLORS.length];
                      return (
                        <div key={d.discipline_id} className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-[13px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-[9px] h-[9px] rounded-[3px] shrink-0" style={{ backgroundColor: color }} />
                              <span className="font-semibold text-slate-700 truncate">{d.discipline_name}</span>
                            </div>
                            <div className="flex items-center gap-3 shrink-0 ml-3">
                              <span className="text-[11px] font-semibold text-slate-400">{d.question_count}Q</span>
                              <span className="font-bold text-slate-800 w-[34px] text-right tabular-nums">{pctVal}%</span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full overflow-hidden" style={{ height: '7px' }}>
                            <div className="h-full rounded-full" style={{ width: `${pctVal}%`, backgroundColor: color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <BookOpen className="h-10 w-10 text-slate-100 mb-2" />
                  <p className="text-xs text-slate-400">Nenhuma disciplina cadastrada.</p>
                </div>
              )}
            </div>

            {/* Desempenho Geral */}
            <div className="bg-white border border-slate-100 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-violet-600" />
                  <h2 className="text-sm font-bold text-slate-900">Desempenho Geral</h2>
                </div>
                {stats.ongoCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100">
                    <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
                    {stats.ongoCount} em andamento
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">Baseado em {stats.doneCount} tentativas concluídas</p>

              {/* 4 KPI boxes */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {([
                  { label: 'Melhor Nota',    value: stats.maxScore,    color: 'text-violet-600', bg: 'bg-violet-50',  border: 'border-violet-100' },
                  { label: 'Média Geral',    value: stats.avgScore,    color: 'text-amber-600',  bg: 'bg-amber-50',   border: 'border-amber-100'  },
                  { label: 'Taxa Aprovação', value: `${passRate}%`,    color: passRate >= 70 ? 'text-emerald-600' : 'text-red-500', bg: 'bg-emerald-50', border: 'border-emerald-100' },
                  { label: 'Média %',        value: `${stats.avgPct}%`, color: 'text-blue-600',  bg: 'bg-blue-50',    border: 'border-blue-100'   },
                ] as { label: string; value: ReactNode; color: string; bg: string; border: string }[]).map(s => (
                  <div key={s.label} className={cn('rounded-2xl p-4 text-center border', s.bg, s.border)}>
                    <span className={cn('block font-extrabold tabular-nums leading-none', s.color)} style={{ fontSize: 26 }}>{s.value}</span>
                    <span className="block text-xs font-semibold text-slate-500 mt-1.5">{s.label}</span>
                  </div>
                ))}
              </div>

              {/* Answer bars + localities */}
              <div className="grid gap-6 items-center" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
                <div className="flex flex-col gap-2.5">
                  {([
                    { label: 'Acertos',   val: stats.totalCorrect, color: 'bg-emerald-500', text: 'text-emerald-600' },
                    { label: 'Erros',     val: stats.totalWrong,   color: 'bg-red-400',     text: 'text-red-500'    },
                    { label: 'Em branco', val: stats.totalBlank,   color: 'bg-slate-300',   text: 'text-slate-400'  },
                  ]).map(b => (
                    <div key={b.label} className="flex items-center gap-2.5">
                      <span className={cn('text-xs font-semibold w-[70px] shrink-0', b.text)}>{b.label}</span>
                      <div className="flex-1 bg-slate-100 rounded-full overflow-hidden" style={{ height: '8px' }}>
                        <div className={cn('h-full rounded-full', b.color)}
                          style={{ width: answerTotal ? `${pct(b.val, answerTotal)}%` : '0%' }} />
                      </div>
                      <span className="text-xs font-bold text-slate-700 tabular-nums w-[46px] text-right shrink-0">
                        {b.val.toLocaleString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Localidade — always visible; masked when none */}
                <div className="border-l border-slate-200 pl-6">
                  <div className="flex items-center gap-2 mb-2.5">
                    <MapPin className="h-[15px] w-[15px] text-slate-400" />
                    <span className="text-[12.5px] font-semibold text-slate-500">Localidade do concurso</span>
                  </div>
                  {hasLocalities ? (
                    <div className="space-y-2">
                      {quiz.localities.slice(0, 3).map(loc => (
                        <div key={loc.id} className="flex items-center gap-3 px-3.5 py-3 rounded-[14px] border" style={{ background: 'hsl(260 100% 65% / 0.06)', borderColor: 'hsl(260 100% 65% / 0.15)' }}>
                          <div className="w-[38px] h-[38px] rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'hsl(260 100% 65% / 0.12)', color: 'hsl(260 100% 40%)' }}>
                            <MapPin className="h-[18px] w-[18px]" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-800">
                              {loc.city_name ?? loc.label ?? loc.state_name ?? 'Local'}
                              {loc.state_code ? ` / ${loc.state_code}` : ''}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {loc.immediate_vacancies} vagas imediatas · {loc.reserve_vacancies} de reserva
                            </p>
                          </div>
                        </div>
                      ))}
                      {quiz.localities.length > 3 && (
                        <p className="text-[11px] text-slate-400 text-center">+{quiz.localities.length - 3} localidades</p>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 px-3.5 py-3 rounded-[14px] border" style={{ background: 'hsl(260 100% 65% / 0.06)', borderColor: 'hsl(260 100% 65% / 0.15)' }}>
                      <div className="w-[38px] h-[38px] rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'hsl(260 100% 65% / 0.12)', color: 'hsl(260 100% 40%)' }}>
                        <MapPin className="h-[18px] w-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-400 tracking-[0.2em]">*****</p>
                        <p className="text-xs text-slate-300 mt-0.5">Não informado</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      <ShareSimuladoDialog
        quiz={{ id: quiz.id, title: quiz.title, description: quiz.description, nature_name: quiz.nature_name, banca_name: quiz.banca_name, banca_sigla: quiz.banca_sigla, cargo: quiz.cargo, question_count: quiz.question_count }}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </Layout>
  );
}
