'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Building2, Calendar, CalendarDays,
  CheckCircle2, Clock, HelpCircle, Loader2, Medal, Play, RotateCcw,
  Shield, Trophy, XCircle, Zap, X, Info, Sparkles, BarChart3,
  ListChecks, Star, Gift, Brain, Globe, Lock,
} from 'lucide-react';

import { API } from '@/lib/api';
const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

/* ─── Types ─────────────────────────────────────────────────────────────────── */
interface QuizInfo {
  id: string; title: string; description: string | null;
  nature_name: string | null; banca_name: string | null; banca_sigla: string | null;
  cargo: string; orgao: string; edital: string | null; question_count: number; time_limit_minutes: number | null;
  allowed_attempts: number | null; attempts_used: number; scoring_mode: 'standard' | 'negative';
  start_date: string | null; end_date: string | null;
  status: string; is_active: boolean; visibility: string;
  disciplines: { discipline_id: string; discipline_name: string; question_count: number; peso?: number }[];
  total_points?: number;
  nota_minima?: number | null;
  regras_edital?: { num_alternativas?: number; duracao_minutos?: number | null; pontuacao_minima?: number | null; regras_eliminatorias?: string[] } | null;
}

interface QuizOption  { id: string; text: string; image?: string | null; order_index: number }
interface QuizQuestion { id: string; text: string; image: string | null; type: string; points: number; order_index: number; options: QuizOption[]; banca_name: string | null; banca_sigla: string | null }

interface AnswerDetail {
  question_id: string; question_text: string; question_order: number;
  selected_option_id: string | null; selected_option_text: string | null;
  correct_option_id: string | null; correct_option_text: string | null;
  is_correct: boolean; answered: boolean;
}

interface Result {
  score: number; total_points: number; correct_count: number; wrong_count: number;
  unanswered_count: number; total_questions: number; percentage: number;
  scoring_mode: 'standard' | 'negative';
  scoring_rule?: { name: string; correct_points: number; wrong_points: number; blank_points: number } | null;
  time_used_seconds: number; answers: AnswerDetail[];
  nota_minima?: number | null; aprovado?: boolean | null;
}

interface RankingEntry {
  position: number; user_name: string; score: number; total_points: number;
  percentage: number; time_seconds: number | null; is_me: boolean;
}

type Phase = 'loading' | 'intro' | 'blocked' | 'starting' | 'playing' | 'finishing' | 'result';

/* ─── Helpers ────────────────────────────────────────────────────────────────── */
function fmtTime(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtDate(d: string | null | undefined) {
  if (!d) return 'Não informado';
  return new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function fmtSeconds(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m === 0) return `${s}s`;
  return `${m}min ${s}s`;
}

/* ─── Status helpers ─────────────────────────────────────────────────────────── */
function getStatusInfo(quizInfo: QuizInfo) {
  const now = Date.now();
  if (!quizInfo.is_active || quizInfo.status !== 'published') {
    return { label: 'Indisponível', color: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30' };
  }
  if (quizInfo.start_date && now < new Date(quizInfo.start_date).getTime()) {
    return { label: 'Em Breve', color: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30' };
  }
  if (quizInfo.end_date && now > new Date(quizInfo.end_date).getTime()) {
    return { label: 'Encerrado', color: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30' };
  }
  return { label: 'Disponível', color: 'bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30' };
}

/* ─── Main Page ──────────────────────────────────────────────────────────────── */
export default function QuizPlayPage({ params }: { params: { id: string } }) {
  const { id } = params;
  const router  = useRouter();
  const { user } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Fazer Simulado'; }, []);

  const [phase,           setPhase]           = useState<Phase>('loading');
  const [quizInfo,        setQuizInfo]        = useState<QuizInfo | null>(null);
  const [blockedMsg,      setBlockedMsg]      = useState('');
  const [questions,       setQuestions]       = useState<QuizQuestion[]>([]);
  const [participationId, setParticipationId] = useState<string | null>(null);
  const [currentIdx,      setCurrentIdx]      = useState(0);
  const [answers,         setAnswers]         = useState<Record<string, string>>({});
  const [marked,          setMarked]          = useState<Set<string>>(new Set());
  const [saving,          setSaving]          = useState<string | null>(null);
  const [timeRemaining,   setTimeRemaining]   = useState<number | null>(null);
  const [elapsedSecs,     setElapsedSecs]     = useState(0);
  const [result,          setResult]          = useState<Result | null>(null);
  const [ranking,         setRanking]         = useState<RankingEntry[]>([]);
  const [showFinishDlg,   setShowFinishDlg]   = useState(false);
  const [showCancelDlg,   setShowCancelDlg]   = useState(false);
  const [showMapDrawer,   setShowMapDrawer]   = useState(false);

  const timerRef   = useRef<NodeJS.Timeout | null>(null);
  const elapsedRef = useRef<NodeJS.Timeout | null>(null);
  const finishRef  = useRef(false);

  /* ── Load quiz info ──────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!user) return;
    fetch(`${API}/simulados/${id}/participate/`, { credentials: 'include' })
      .then(r => r.json())
      .then(data => {
        if (data.detail) { setBlockedMsg(data.detail); setPhase('blocked'); return; }
        setQuizInfo(data);
        const now = Date.now();
        if (!data.is_active) {
          setBlockedMsg('Este simulado está temporariamente indisponível.'); setPhase('blocked'); return;
        }
        if (data.status !== 'published') {
          setBlockedMsg('Este simulado não está publicado.'); setPhase('blocked'); return;
        }
        if (data.start_date && now < new Date(data.start_date).getTime()) {
          setBlockedMsg(`Este simulado ainda não iniciou. Aguarde até ${fmtDate(data.start_date)}.`);
          setPhase('blocked'); return;
        }
        if (data.end_date && now > new Date(data.end_date).getTime()) {
          setBlockedMsg('Este simulado foi encerrado.'); setPhase('blocked'); return;
        }
        if (data.allowed_attempts !== null && data.attempts_used >= data.allowed_attempts) {
          setBlockedMsg(`Você já utilizou todas as ${data.allowed_attempts} tentativas permitidas.`);
          setPhase('blocked'); return;
        }
        setPhase('intro');
      })
      .catch(() => { setBlockedMsg('Erro ao carregar simulado.'); setPhase('blocked'); });
  }, [id, user]);

  /* ── Start attempt ────────────────────────────────────────────────────────── */
  const handleStart = useCallback(async () => {
    setPhase('starting');
    try {
      const res  = await fetch(`${API}/simulados/${id}/participate/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.detail || 'Erro ao iniciar simulado'); setPhase('intro'); return; }

      setQuestions(data.questions);
      setParticipationId(data.participation_id);
      setCurrentIdx(0);
      setAnswers({});
      setMarked(new Set());
      finishRef.current = false;

      if (quizInfo?.time_limit_minutes) {
        setTimeRemaining(quizInfo.time_limit_minutes * 60);
      }
      setElapsedSecs(0);
      setPhase('playing');
    } catch {
      toast.error('Erro ao iniciar simulado.');
      setPhase('intro');
    }
  }, [id, quizInfo]);

  /* ── Timer countdown ─────────────────────────────────────────────────────── */
  useEffect(() => {
    if (phase !== 'playing') return;
    elapsedRef.current = setInterval(() => setElapsedSecs(e => e + 1), 1000);
    return () => { if (elapsedRef.current) clearInterval(elapsedRef.current); };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing' || timeRemaining === null) return;
    if (timeRemaining <= 0) { handleFinish(true); return; }
    timerRef.current = setTimeout(() => setTimeRemaining(t => (t ?? 1) - 1), 1000);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [phase, timeRemaining]);

  /* ── Save answer ─────────────────────────────────────────────────────────── */
  const saveAnswer = useCallback(async (questionId: string, optionId: string) => {
    if (!participationId) return;
    setSaving(questionId);
    try {
      await fetch(`${API}/simulados/${id}/participate/${participationId}/answer/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: questionId, option_id: optionId }),
      });
    } catch {
      toast.error('Erro ao salvar resposta. Tente novamente.');
    } finally {
      setSaving(null);
    }
  }, [id, participationId]);

  const handleSelectOption = useCallback((questionId: string, optionId: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: optionId }));
    saveAnswer(questionId, optionId);
  }, [saveAnswer]);

  const handleToggleMark = useCallback((questionId: string) => {
    setMarked(prev => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }, []);

  /* ── Finish quiz ─────────────────────────────────────────────────────────── */
  const handleFinish = useCallback(async (auto = false) => {
    if (finishRef.current || !participationId) return;
    finishRef.current = true;
    if (timerRef.current)  clearTimeout(timerRef.current);
    if (elapsedRef.current) clearInterval(elapsedRef.current);
    if (auto) toast.warning('Tempo esgotado! Simulado finalizado automaticamente.');
    setShowFinishDlg(false);
    setPhase('finishing');
    try {
      const resFinish = await fetch(`${API}/simulados/${id}/participate/${participationId}/finish/`, {
        method: 'POST', credentials: 'include',
      });
      const resultData = await resFinish.json();
      if (!resFinish.ok) {
        toast.error(resultData?.detail || 'Erro ao finalizar simulado.');
        finishRef.current = false;
        setPhase('playing');
        return;
      }
      const resRanking  = await fetch(`${API}/simulados/${id}/ranking/`, { credentials: 'include' });
      const rankingData = await resRanking.json().catch(() => []);
      setResult(resultData);
      setRanking(Array.isArray(rankingData) ? rankingData : []);
      setPhase('result');
    } catch {
      toast.error('Erro ao finalizar simulado. Verifique sua conexão e tente novamente.');
      finishRef.current = false;
      setPhase('playing');
    }
  }, [id, participationId]);

  /* ── Cancel handler ──────────────────────────────────────────────────────── */
  const handleCancel = useCallback(() => {
    const hasAnswers = Object.keys(answers).length > 0;
    if (phase === 'playing' && hasAnswers) {
      setShowCancelDlg(true);
    } else {
      router.push('/meus-simulados');
    }
  }, [answers, phase, router]);

  const unansweredCount = questions.length - Object.keys(answers).length;
  const currentQuestion = questions[currentIdx];

  /* ════════════════════════════════════════════════════════════════════════════
     RENDER PHASES
  ════════════════════════════════════════════════════════════════════════════ */

  /* ── Loading ─────────────────────────────────────────────────────────────── */
  if (phase === 'loading') return (
    <Layout>
      <div className="min-h-full flex items-center justify-center p-6">
        <div className="w-full max-w-2xl space-y-6">
          <div className="space-y-3">
            <Skeleton className="h-5 w-32 rounded-full" />
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[1,2,3,4,5,6].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
          <Skeleton className="h-14 w-52 rounded-xl" />
        </div>
      </div>
    </Layout>
  );

  /* ── Blocked ─────────────────────────────────────────────────────────────── */
  if (phase === 'blocked') return (
    <Layout>
      <div className="min-h-full flex items-center justify-center p-6">
        <div className="w-full max-w-md text-center space-y-6">
          <div className="w-20 h-20 rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center mx-auto">
            <XCircle className="h-10 w-10 text-destructive" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold">{quizInfo?.title || 'Simulado Indisponível'}</h2>
            <p className="text-muted-foreground leading-relaxed">{blockedMsg}</p>
          </div>
          <Button variant="outline" onClick={() => router.push('/meus-simulados')} className="gap-2">
            <ArrowLeft className="h-4 w-4" />Ver outros simulados
          </Button>
        </div>
      </div>
    </Layout>
  );

  /* ── Intro ───────────────────────────────────────────────────────────────── */
  if (phase === 'intro' && quizInfo) {
    const unlimited     = quizInfo.allowed_attempts === null;
    const attemptsLeft  = unlimited ? null : (quizInfo.allowed_attempts ?? 0) - quizInfo.attempts_used;
    const isLastAttempt = !unlimited && attemptsLeft === 1;

    const temPesos = quizInfo.disciplines.some(d => (d.peso ?? 1) !== 1);
    const fmtPts   = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const regraPontos = temPesos
      ? `Pesos do edital: ${quizInfo.disciplines
          .map(d => `${d.discipline_name} ${fmtPts(d.peso ?? 1)} ponto${(d.peso ?? 1) !== 1 ? 's' : ''} por questão`)
          .join('; ')}. Total: ${fmtPts(quizInfo.total_points ?? quizInfo.question_count)} pontos.`
      : 'Cada questão vale 1 ponto.';

    const rules: string[] = [
      regraPontos,
      ...(quizInfo.nota_minima != null
        ? [`Nota mínima do edital: ${fmtPts(quizInfo.nota_minima)} pontos para não ser eliminado.`]
        : []),
      ...(quizInfo.regras_edital?.regras_eliminatorias ?? []).map(r => `Regra do edital: ${r}`),
      'Você pode navegar livremente entre as questões antes de finalizar.',
      'Após confirmar o envio, não será possível alterar respostas.',
      ...(quizInfo.time_limit_minutes ? ['Envio automático ao esgotar o tempo.'] : []),
      'Tenha em mãos papel e caneta para possíveis questões de cálculo.',
      unlimited
        ? 'Você pode realizar este simulado quantas vezes quiser.'
        : isLastAttempt
          ? 'Esta é sua última tentativa. Bom desempenho!'
          : `Você possui ${attemptsLeft} tentativa${attemptsLeft !== 1 ? 's' : ''} disponível${attemptsLeft !== 1 ? 'is' : ''}.`,
    ];

    const infoCards: {
      label: string; value: string;
      icon: typeof HelpCircle;
      iconBg: string; iconColor: string;
    }[] = [
      {
        label: 'Questões',
        value: `${quizInfo.question_count} questões`,
        icon: HelpCircle,
        iconBg: 'bg-blue-100 dark:bg-blue-950',
        iconColor: 'text-blue-600 dark:text-blue-400',
      },
      {
        label: 'Tempo',
        value: quizInfo.time_limit_minutes ? `${quizInfo.time_limit_minutes} min` : '∞ sem limite',
        icon: Clock,
        iconBg: 'bg-violet-100 dark:bg-violet-950',
        iconColor: 'text-violet-600 dark:text-violet-400',
      },
      {
        label: 'Tentativas',
        value: unlimited ? '∞ ilimitadas' : `${attemptsLeft} restante${attemptsLeft !== 1 ? 's' : ''}`,
        icon: Zap,
        iconBg: isLastAttempt ? 'bg-red-100 dark:bg-red-950' : 'bg-orange-100 dark:bg-orange-950',
        iconColor: isLastAttempt ? 'text-red-600 dark:text-red-400' : 'text-orange-600 dark:text-orange-400',
      },
      {
        label: 'Tipo',
        value: quizInfo.nature_name || '-',
        icon: ListChecks,
        iconBg: 'bg-green-100 dark:bg-green-950',
        iconColor: 'text-green-600 dark:text-green-400',
      },
      {
        label: 'Início',
        value: quizInfo.start_date ? fmtDate(quizInfo.start_date) : '-',
        icon: Calendar,
        iconBg: 'bg-cyan-100 dark:bg-cyan-950',
        iconColor: 'text-cyan-600 dark:text-cyan-400',
      },
      {
        label: 'Término',
        value: quizInfo.end_date ? fmtDate(quizInfo.end_date) : '-',
        icon: CalendarDays,
        iconBg: 'bg-red-100 dark:bg-red-950',
        iconColor: 'text-red-600 dark:text-red-400',
      },
    ];

    const displayTitle = (() => {
      let t = quizInfo.title;
      if (quizInfo.cargo && t.includes(quizInfo.cargo)) {
        t = t.substring(0, t.lastIndexOf(quizInfo.cargo)).replace(/\s*[-\-–]+\s*$/, '').trim();
      }
      t = t.replace(/\s*[-–]\s*Edital\s+n[oº°]?\.?\s*[\d]+\/[\d]+.*/i, '').trim();
      return t;
    })();

    return (
      <Layout>
        <div className="min-h-full bg-[#F8FAFC] dark:bg-background flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8 pb-24 lg:py-8">
          <div className="w-full max-w-6xl bg-white dark:bg-card border border-[#E2E8F0] dark:border-border rounded-3xl shadow-sm p-6 sm:p-8">

            {/* ── Identification ── */}
            <div className="mb-8 space-y-3">

                      {(quizInfo.banca_sigla || quizInfo.cargo) && (
                <div className="flex items-center gap-2 flex-wrap">
                  {quizInfo.banca_sigla && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-muted border border-[#E2E8F0] dark:border-border px-3 py-1 text-xs font-bold font-mono text-[#64748B] dark:text-muted-foreground shadow-sm">
                      <Building2 className="h-3 w-3" />
                      {quizInfo.banca_sigla}
                    </span>
                  )}
                  {quizInfo.cargo && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-muted border border-[#E2E8F0] dark:border-border px-3 py-1 text-xs font-semibold text-[#64748B] dark:text-muted-foreground shadow-sm">
                      {quizInfo.cargo}
                    </span>
                  )}
                </div>
              )}

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#1E293B] dark:text-foreground leading-tight tracking-tight">
                {displayTitle}
              </h1>

              <div className="space-y-1">
                {quizInfo.orgao && (
                  <p className="text-sm text-[#64748B] dark:text-muted-foreground">
                    <span className="font-semibold text-[#1E293B] dark:text-foreground">Concurso:</span>{' '}
                    {quizInfo.orgao}
                  </p>
                )}
                {quizInfo.edital && (
                  <p className="text-sm text-[#64748B] dark:text-muted-foreground">
                    <span className="font-semibold text-[#1E293B] dark:text-foreground">Edital:</span>{' '}
                    {quizInfo.edital}
                  </p>
                )}
                {quizInfo.cargo && (
                  <p className="text-sm text-[#64748B] dark:text-muted-foreground">
                    <span className="font-semibold text-[#1E293B] dark:text-foreground">Cargo:</span>{' '}
                    {quizInfo.cargo}
                  </p>
                )}
                <p className="text-sm text-[#64748B] dark:text-muted-foreground">
                  <span className="font-semibold text-[#1E293B] dark:text-foreground">Visibilidade:</span>{' '}
                  {quizInfo.visibility === 'public' ? 'Público' : 'Privado'}
                </p>
                <p className="text-sm text-[#64748B] dark:text-muted-foreground">
                  <span className="font-semibold text-[#1E293B] dark:text-foreground">Banca:</span>{' '}
                  {quizInfo.banca_name || quizInfo.banca_sigla || '-'}
                </p>
              </div>

              <p className="text-sm text-[#64748B] dark:text-muted-foreground leading-relaxed">
                Simulado gerado automaticamente pelo Nexus AI.
                {quizInfo.banca_name && (
                  <> Banca: {quizInfo.banca_name}.</>
                )}
              </p>
            </div>

            {/* ── Main grid ── */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 lg:items-stretch">

              {/* Left: info cards + disciplinas */}
              <div className="flex flex-col gap-3">
                {/* 6 cards - mesmo tamanho, mesma fonte, mesmo layout */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {infoCards.map(({ label, value, icon: Icon, iconBg, iconColor }) => (
                    <div
                      key={label}
                      className="bg-white dark:bg-card border border-[#E2E8F0] dark:border-border rounded-2xl p-4 flex flex-col items-center text-center gap-2.5 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-default"
                    >
                      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
                        <Icon className={cn('h-5 w-5', iconColor)} />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#64748B] dark:text-muted-foreground">{label}</p>
                        <p className="text-sm font-bold text-[#1E293B] dark:text-foreground leading-snug mt-0.5">{value}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {quizInfo.disciplines.length > 0 && (
                  <div className="bg-white dark:bg-card border border-[#E2E8F0] dark:border-border rounded-2xl p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center shrink-0">
                        <BookOpen className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      </div>
                      <span className="text-sm font-bold text-[#1E293B] dark:text-foreground">Disciplinas</span>
                      <span className="ml-auto text-xs text-[#64748B] dark:text-muted-foreground">
                        {quizInfo.disciplines.length} área{quizInfo.disciplines.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-[96px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
                      {quizInfo.disciplines.map(d => (
                        <div
                          key={d.discipline_id}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#F8FAFC] dark:bg-muted border border-[#E2E8F0] dark:border-border px-3 py-1.5"
                        >
                          <span className="text-xs font-medium text-[#1E293B] dark:text-foreground">{d.discipline_name}</span>
                          <span className="text-[10px] font-bold text-[#64748B] dark:text-muted-foreground bg-white dark:bg-background border border-[#E2E8F0] dark:border-border rounded-md px-1.5 py-0.5 tabular-nums">
                            {d.question_count}q
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: rules + actions */}
              <div className="flex flex-col gap-3">
                <div className="flex-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-300">Antes de começar</h3>
                  </div>
                  <ul className="space-y-3">
                    {rules.map((rule, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 shrink-0" />
                        <span className="text-sm text-amber-800 dark:text-amber-300 leading-snug">{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={handleStart}
                  aria-label="Iniciar Simulado"
                  className="w-full h-12 rounded-xl font-bold text-white text-sm bg-gradient-to-r from-[#A855F7] to-[#EC4899] hover:opacity-90 active:opacity-80 transition-opacity shadow-lg shadow-purple-500/30 flex items-center justify-center gap-2"
                >
                  <Play className="h-4 w-4" />
                  Iniciar Simulado
                </button>

                <button
                  onClick={() => router.push('/meus-simulados')}
                  aria-label="Voltar para simulados"
                  className="w-full h-12 rounded-xl font-bold text-sm border border-[#E2E8F0] dark:border-border text-[#64748B] dark:text-muted-foreground bg-white dark:bg-card hover:bg-[#F8FAFC] dark:hover:bg-muted hover:shadow-sm transition-all duration-200 flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Voltar
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* Mobile sticky bottom bar */}
        <div className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-white/95 dark:bg-background/95 backdrop-blur-sm border-t border-[#E2E8F0] dark:border-border px-4 py-3 flex gap-3">
          <button
            onClick={() => router.push('/meus-simulados')}
            className="h-11 px-4 rounded-xl font-medium text-[#64748B] dark:text-muted-foreground text-sm border border-[#E2E8F0] dark:border-border hover:bg-muted transition-colors"
            aria-label="Cancelar"
          >
            Cancelar
          </button>
          <button
            onClick={handleStart}
            aria-label="Iniciar Simulado"
            className="flex-1 h-11 rounded-xl font-bold text-white text-sm bg-gradient-to-r from-[#A855F7] to-[#EC4899] hover:opacity-90 transition-opacity shadow-md flex items-center justify-center gap-2"
          >
            <Play className="h-4 w-4" />
            Iniciar Simulado
          </button>
        </div>

      </Layout>
    );
  }

  /* ── Starting / Finishing ────────────────────────────────────────────────── */
  if (phase === 'starting' || phase === 'finishing') return (
    <Layout>
      <div className="min-h-full flex flex-col items-center justify-center gap-5 p-6">
        <div className="relative">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        </div>
        <div className="text-center space-y-1">
          <p className="font-semibold text-lg">
            {phase === 'starting' ? 'Iniciando simulado' : 'Calculando resultado'}
          </p>
          <p className="text-muted-foreground text-sm">
            {phase === 'starting' ? 'Carregando suas questões…' : 'Finalizando e processando sua participação…'}
          </p>
        </div>
      </div>
    </Layout>
  );

  /* ── Result ──────────────────────────────────────────────────────────────── */
  if (phase === 'result' && result && quizInfo) {
    const myRank    = ranking.find(r => r.is_me);
    const pct       = result.percentage;
    const isPassing = pct >= 70;
    const isAverage = pct >= 50;

    const perfColor = isPassing ? 'text-emerald-500' : isAverage ? 'text-amber-500' : 'text-red-500';
    const perfBorder = isPassing ? 'border-emerald-500/25' : isAverage ? 'border-amber-500/25' : 'border-red-500/25';
    const perfGlow  = isPassing ? 'from-emerald-500/8 via-green-500/4'   : isAverage ? 'from-amber-500/8 via-yellow-500/4' : 'from-red-500/8 via-rose-500/4';
    const trophyCol = isPassing ? 'text-yellow-500' : isAverage ? 'text-amber-400' : 'text-muted-foreground';
    const trophyBg  = isPassing ? 'bg-yellow-400/15 border-yellow-400/25' : isAverage ? 'bg-amber-400/15 border-amber-400/25' : 'bg-muted border-border';

    const concursoLabel = quizInfo.orgao || quizInfo.title;

    return (
      <Layout>
        <div className="h-full overflow-y-auto">
          <div className="min-h-full flex items-center py-6 px-4">
            <div className="w-full max-w-4xl mx-auto space-y-3">

              {/* ── Hero ───────────────────────────────────────────────────── */}
              <div className={cn(
                'rounded-2xl border bg-gradient-to-br to-transparent shadow-sm',
                perfBorder, perfGlow,
              )}>
                <div className="p-6 sm:p-8 text-center">
                  {/* Trophy icon */}
                  <div className={cn(
                    'w-16 h-16 rounded-2xl border mx-auto flex items-center justify-center mb-4',
                    trophyBg,
                  )}>
                    <Trophy className={cn('h-8 w-8', trophyCol)} />
                  </div>

                  {/* Title */}
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Simulado Concluído!</h1>
                  <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto line-clamp-1">
                    {concursoLabel}
                  </p>

                  {/* Percentage */}
                  <div className="mt-5">
                    <div className="flex items-end justify-center gap-1 leading-none">
                      <span className={cn('text-7xl font-black tabular-nums', perfColor)}>
                        {pct.toFixed(0)}
                      </span>
                      <span className="text-3xl font-light text-muted-foreground mb-1.5">%</span>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-3 max-w-xs mx-auto">
                      <Progress value={pct} className="h-2 rounded-full" />
                      <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
                        {result.score} de {result.total_points} pontos
                      </p>
                      {result.aprovado != null && result.nota_minima != null && (
                        <p className={cn(
                          'mt-2 text-sm font-semibold',
                          result.aprovado ? 'text-emerald-600' : 'text-red-600',
                        )}>
                          {result.aprovado
                            ? `Atingiu a nota mínima do edital (${result.nota_minima} pontos)`
                            : `Abaixo da nota mínima do edital (${result.nota_minima} pontos): seria eliminado`}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Estatísticas rápidas ────────────────────────────────────── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {([
                  { label: 'Acertos',    value: result.correct_count,              color: 'text-emerald-500', bg: 'bg-emerald-500/10 border-emerald-500/20' },
                  { label: 'Erros',      value: result.wrong_count,                color: 'text-red-500',     bg: 'bg-red-500/10 border-red-500/20'         },
                  { label: 'Em Branco',  value: result.unanswered_count,           color: 'text-amber-500',   bg: 'bg-amber-500/10 border-amber-500/20'     },
                  { label: 'Tempo',      value: fmtSeconds(result.time_used_seconds), color: 'text-blue-500', bg: 'bg-blue-500/10 border-blue-500/20'       },
                ] as const).map(({ label, value, color, bg }) => (
                  <div key={label} className={cn('rounded-xl border p-4 text-center', bg)}>
                    <p className={cn('text-3xl font-black tabular-nums leading-none', color)}>{value}</p>
                    <p className="text-xs text-muted-foreground mt-1.5 font-medium">{label}</p>
                  </div>
                ))}
              </div>

              {/* ── Resumo de desempenho ────────────────────────────────────── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {([
                  { label: 'Total de Questões', value: String(result.total_questions),               icon: HelpCircle, color: 'text-blue-500',   bg: 'bg-blue-500/10'   },
                  { label: 'Pontuação Final',   value: `${result.score} / ${result.total_points}`,   icon: Trophy,     color: 'text-amber-500',  bg: 'bg-amber-500/10'  },
                  { label: 'Desempenho',        value: `${pct.toFixed(1)}%`,                         icon: Zap,        color: perfColor,          bg: isPassing ? 'bg-emerald-500/10' : isAverage ? 'bg-amber-500/10' : 'bg-red-500/10' },
                  { label: 'Posição no Ranking', value: myRank ? `#${myRank.position}` : '-',       icon: Medal,      color: 'text-violet-500',  bg: 'bg-violet-500/10' },
                ] as const).map(({ label, value, icon: Icon, color, bg }) => (
                  <div key={label} className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', bg)}>
                      <Icon className={cn('h-4 w-4', color)} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground leading-none mb-1">{label}</p>
                      <p className="font-bold text-base leading-none tabular-nums truncate">{value}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* ── Regra de correção ───────────────────────────────────────── */}
              {result.scoring_rule && (
                <div className="rounded-xl border border-border bg-card px-4 py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                      <Shield className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium leading-none">Regra de Correção</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Pontuação utilizada no cálculo do resultado
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge variant="secondary" className="font-semibold">
                      {result.scoring_rule.name}
                    </Badge>
                    <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                      <span className="text-emerald-500">✓ +{result.scoring_rule.correct_points}</span>
                      <span className="text-red-500">✗ {result.scoring_rule.wrong_points}</span>
                      <span className="text-amber-500">○ {result.scoring_rule.blank_points}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* ── Ações ───────────────────────────────────────────────────── */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                {participationId && (
                  <Button
                    variant="outline" className="gap-2"
                    onClick={() => router.push(`/simulados/${id}/gabarito/${participationId}`)}
                  >
                    <BookOpen className="h-4 w-4" />Ver Gabarito
                  </Button>
                )}
                <Button
                  variant="outline" className="gap-2"
                  onClick={() => router.push(`/simulados/${id}/ranking`)}
                >
                  <Medal className="h-4 w-4" />Ver Ranking
                </Button>
                <Button
                  variant="outline" className="gap-2"
                  onClick={() => router.push('/meus-simulados')}
                >
                  <RotateCcw className="h-4 w-4" />Novo Simulado
                </Button>
                {participationId && (
                  <Button
                    className="gap-2 sm:ml-auto"
                    onClick={() => router.push(`/simulados/${id}/feedback`)}
                  >
                    <Sparkles className="h-4 w-4" />Ver Análise Completa
                  </Button>
                )}
              </div>

            </div>
          </div>
        </div>
      </Layout>
    );
  }

  /* ── Playing ─────────────────────────────────────────────────────────────── */
  if (phase !== 'playing' || !currentQuestion) return null;

  const answered    = Object.keys(answers).length;
  const markedCount = marked.size;
  const progressPct = (answered / questions.length) * 100;

  const timerUrgent  = timeRemaining !== null && timeRemaining < 60;
  const timerWarning = timeRemaining !== null && timeRemaining >= 60 && timeRemaining < 300;

  // Banca: prioriza banca da questão → banca do quiz → "Nexus IA"
  const resolvedBancaName  = currentQuestion.banca_name  ?? quizInfo?.banca_name  ?? null;
  const resolvedBancaSigla = currentQuestion.banca_sigla ?? quizInfo?.banca_sigla ?? null;
  const displayBancaLabel  = resolvedBancaSigla || resolvedBancaName || 'Nexus IA';
  const isNexusIA          = !resolvedBancaName && !resolvedBancaSigla;
  const isCurrentMarked    = marked.has(currentQuestion.id);

  /* ── Question map shared between sidebar and mobile drawer ── */
  function QuestionMapGrid({ onSelect }: { onSelect?: () => void }) {
    return (
      <div className="grid grid-cols-5 gap-1.5">
        {questions.map((q, i) => {
          const isAns = !!answers[q.id];
          const isMrk = marked.has(q.id);
          const isCur = i === currentIdx;
          return (
            <button
              key={q.id}
              onClick={() => { setCurrentIdx(i); onSelect?.(); }}
              title={`Questão ${i + 1}${isAns ? ' - respondida' : ''}${isMrk ? ' - revisão' : ''}`}
              aria-label={`Ir para questão ${i + 1}`}
              className={cn(
                'h-9 w-full rounded-lg text-xs font-bold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isCur
                  ? 'bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/30'
                  : isMrk && isAns
                  ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/40 hover:bg-blue-500/25'
                  : isMrk
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/40 hover:bg-amber-500/25'
                  : isAns
                  ? 'bg-green-500/15 text-green-700 dark:text-green-400 border border-green-500/40 hover:bg-green-500/25'
                  : 'bg-muted text-muted-foreground border border-border/60 hover:bg-muted/80',
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    );
  }

  const mapLegend = (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1">
      {[
        { color: 'bg-primary',                                 label: 'Atual'      },
        { color: 'bg-green-500/20 border border-green-500/40', label: 'Respondida' },
        { color: 'bg-amber-500/20 border border-amber-500/40', label: 'Revisão'    },
        { color: 'bg-muted border border-border/60',           label: 'Pendente'   },
      ].map(({ color, label }) => (
        <div key={label} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <div className={cn('w-3 h-3 rounded-sm shrink-0', color)} />
          {label}
        </div>
      ))}
    </div>
  );

  return (
    <Layout>
    <div className="h-full flex flex-col overflow-hidden">

      {/* ── Header (h-20 = 80px) ── */}
      <div className="shrink-0 z-30 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 h-20">

            {/* Mobile: map drawer trigger */}
            <button
              onClick={() => setShowMapDrawer(true)}
              aria-label="Abrir mapa de questões"
              className="lg:hidden shrink-0 h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ListChecks className="h-4 w-4" />
            </button>

            {/* Title */}
            <div className="flex-1 min-w-0">
              <p className="font-bold text-base sm:text-lg truncate leading-tight">
                {quizInfo?.orgao || quizInfo?.title}
              </p>
              {quizInfo?.nature_name && (
                <p className="text-xs sm:text-sm text-muted-foreground truncate leading-tight mt-0.5">
                  {quizInfo?.orgao || quizInfo?.title} - ({quizInfo.nature_name})
                </p>
              )}
            </div>

            {/* Timer */}
            <div className={cn(
              'shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border font-mono font-bold tabular-nums transition-all duration-300',
              timerUrgent
                ? 'bg-destructive/10 border-destructive/50 text-destructive animate-pulse'
                : timerWarning
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-600 dark:text-amber-400'
                : 'bg-muted border-border text-foreground',
            )}>
              <Clock className="h-4 w-4 shrink-0" />
              <span className="text-base">{timeRemaining !== null ? fmtTime(timeRemaining) : fmtTime(elapsedSecs)}</span>
              <span className="text-[10px] opacity-60 font-normal hidden sm:inline">
                {timeRemaining !== null ? 'restante' : 'decorrido'}
              </span>
            </div>

            {/* Cancelar + Finalizar */}
            <div className="shrink-0 hidden sm:flex gap-2">
              <Button
                variant="outline"
                className="gap-1.5 h-10"
                onClick={handleCancel}
              >
                <X className="h-4 w-4" />
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="gap-1.5 h-10"
                onClick={() => setShowFinishDlg(true)}
              >
                <Trophy className="h-4 w-4" />
                Finalizar
              </Button>
            </div>
          </div>

          {/* Progress bar */}
          <Progress value={progressPct} className="h-0.5 rounded-none" />
        </div>
      </div>

      {/* ── Main Layout ── */}
      <div className="flex-1 min-h-0 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full">
        <div className="flex gap-6 h-full">

          {/* ── Sidebar (lg+) ── */}
          <aside className="hidden lg:flex w-80 shrink-0 flex-col gap-4 h-full overflow-y-auto py-6 pb-4" style={{ scrollbarWidth: 'thin' }}>

            {/* Gradient Progress Card */}
            <div className="rounded-2xl bg-gradient-to-br from-primary to-primary/70 p-5 space-y-4 text-white shadow-lg shadow-primary/20">
              <div>
                <div className="flex items-end gap-1.5">
                  <span className="text-5xl font-black tabular-nums leading-none">{answered}</span>
                  <span className="text-base opacity-80 mb-1">de {questions.length}</span>
                </div>
                <p className="text-xs opacity-70 mt-1 font-medium">questões respondidas</p>
              </div>

              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-white/30 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-xs opacity-70 text-right font-medium">{progressPct.toFixed(0)}% concluído</p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/20 p-2.5 text-center">
                  <p className="text-xl font-black tabular-nums leading-none mb-1">{answered}</p>
                  <p className="text-[10px] opacity-75 font-medium">Respondidas</p>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5 text-center">
                  <p className="text-xl font-black tabular-nums leading-none mb-1">{questions.length - answered}</p>
                  <p className="text-[10px] opacity-75 font-medium">Pendentes</p>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5 text-center">
                  <p className="text-xl font-black tabular-nums leading-none mb-1">{markedCount}</p>
                  <p className="text-[10px] opacity-75 font-medium">Revisão</p>
                </div>
              </div>
            </div>

            {/* Question map */}
            <Card>
              <CardContent className="pt-5 space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Mapa de questões</p>
                <QuestionMapGrid />
                {mapLegend}
              </CardContent>
            </Card>
          </aside>

          {/* ── Main question area ── */}
          <div className="flex-1 min-w-0 max-w-5xl flex flex-col h-full py-6 pb-20 lg:pb-6 gap-4 overflow-hidden">

            {/* Question Card - top bar fixed, content scrolls */}
            <Card className="overflow-hidden shadow-sm flex-1 flex flex-col min-h-0">
              {/* Card top bar - stays visible */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 border-b border-border bg-muted/30 flex items-center gap-2 flex-wrap">
                {/* Question number badge */}
                <Badge variant="secondary" className="gap-1.5 text-xs font-bold px-2.5 py-1 shrink-0">
                  Questão {currentIdx + 1}
                </Badge>

                {/* Banca badge - ao lado do número */}
                <Badge
                  variant="secondary"
                  className={cn(
                    'gap-1.5 text-xs font-semibold shrink-0',
                    isNexusIA
                      ? 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border border-violet-500/20'
                      : 'border border-border',
                  )}
                >
                  {isNexusIA ? <Brain className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                  {displayBancaLabel}
                </Badge>

                {/* Saving indicator */}
                {saving === currentQuestion.id && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    salvando…
                  </span>
                )}

                {/* Marked badge */}
                {isCurrentMarked && (
                  <Badge variant="outline" className="gap-1 text-xs bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
                    <Star className="h-3 w-3 fill-current" />
                    Revisão
                  </Badge>
                )}

                {/* Points */}
                <Badge variant="outline" className="font-mono text-xs ml-auto shrink-0">
                  {currentQuestion.points} {currentQuestion.points === 1 ? 'ponto' : 'pontos'}
                </Badge>
              </div>

              {/* Enunciado + Imagem + Opções - scrollable */}
              <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
              <CardContent className="px-5 sm:px-6 py-6 space-y-5">
                {/* Enunciado */}
                <p className="text-xl lg:text-2xl font-semibold leading-relaxed text-foreground">
                  {currentQuestion.text}
                </p>

                {/* Image */}
                {currentQuestion.image && (
                  <div className="rounded-xl overflow-hidden border border-border bg-muted/20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQuestion.image}
                      alt="Imagem da questão"
                      className="max-w-full h-auto max-h-96 mx-auto block object-contain p-3"
                    />
                  </div>
                )}

                {/* Options */}
                <div className="space-y-3" role="radiogroup" aria-label="Alternativas">
                  {currentQuestion.options.map((opt, optIdx) => {
                    const isSelected = answers[currentQuestion.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelectOption(currentQuestion.id, opt.id)}
                        className={cn(
                          'w-full flex items-start gap-4 px-4 py-3.5 rounded-xl border-2 text-left transition-all duration-150 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isSelected
                            ? 'border-primary bg-primary/5 shadow-sm'
                            : 'border-border bg-card hover:border-primary/40 hover:bg-primary/[0.03]',
                        )}
                      >
                        <span className={cn(
                          'flex-none w-9 h-9 rounded-lg flex items-center justify-center text-sm font-black transition-all shrink-0',
                          isSelected
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary',
                        )}>
                          {OPTION_LABELS[optIdx] ?? optIdx + 1}
                        </span>
                        <span className={cn(
                          'text-sm sm:text-base leading-relaxed mt-0.5 flex-1 transition-colors',
                          isSelected ? 'text-foreground font-medium' : 'text-foreground/80',
                        )}>
                          {opt.text}
                          {opt.image && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={opt.image}
                              alt={`Imagem da alternativa ${OPTION_LABELS[optIdx] ?? optIdx + 1}`}
                              className={cn('block max-h-48 max-w-full rounded-md border bg-white object-contain', opt.text && 'mt-2')}
                            />
                          )}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
              </div>{/* end scroll wrapper */}
            </Card>

            {/* Footer navigation */}
            <div className="hidden lg:flex items-center justify-between gap-3 shrink-0 pb-4">
              <Button
                variant="outline"
                className="gap-2 h-10"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx(i => i - 1)}
              >
                <ArrowLeft className="h-4 w-4" />
                Anterior
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className={cn(
                    'gap-2 h-10 transition-colors',
                    isCurrentMarked
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20'
                      : '',
                  )}
                  onClick={() => handleToggleMark(currentQuestion.id)}
                >
                  <Star className={cn('h-4 w-4', isCurrentMarked && 'fill-current')} />
                  {isCurrentMarked ? 'Remover revisão' : 'Marcar para revisão'}
                </Button>

                {currentIdx < questions.length - 1 ? (
                  <Button
                    className="gap-2 h-10"
                    onClick={() => setCurrentIdx(i => i + 1)}
                  >
                    Próxima
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    className="gap-2 h-10"
                    onClick={() => setShowFinishDlg(true)}
                  >
                    <Trophy className="h-4 w-4" />
                    Finalizar
                  </Button>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
      </div>{/* end flex-1 overflow wrapper */}

      {/* ── Mobile Sheet drawer (question map) ── */}
      <Sheet open={showMapDrawer} onOpenChange={setShowMapDrawer}>
        <SheetContent side="left" className="w-80 p-0 flex flex-col">
          {/* Mini gradient progress */}
          <div className="bg-gradient-to-br from-primary to-primary/70 p-5 space-y-3 text-white shrink-0">
            <SheetHeader>
              <SheetTitle className="text-white text-base">Mapa de questões</SheetTitle>
            </SheetHeader>
            <div className="flex items-end gap-1.5">
              <span className="text-4xl font-black tabular-nums leading-none">{answered}</span>
              <span className="text-sm opacity-80 mb-1">de {questions.length}</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center gap-3 text-xs opacity-75 font-medium">
              <span>{answered} respondidas</span>
              <span>·</span>
              <span>{questions.length - answered} pendentes</span>
              <span>·</span>
              <span>{markedCount} revisão</span>
            </div>
          </div>

          {/* Map grid */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <QuestionMapGrid onSelect={() => setShowMapDrawer(false)} />
            {mapLegend}
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Mobile sticky bottom bar ── */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur-sm border-t border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-11 p-0 shrink-0"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx(i => i - 1)}
            aria-label="Questão anterior"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            className={cn(
              'h-11 shrink-0 gap-1.5 px-3',
              isCurrentMarked ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-400' : '',
            )}
            onClick={() => handleToggleMark(currentQuestion.id)}
            aria-label={isCurrentMarked ? 'Remover revisão' : 'Marcar para revisão'}
          >
            <Star className={cn('h-4 w-4', isCurrentMarked && 'fill-current')} />
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-11 shrink-0 gap-1.5 px-3 text-xs"
            onClick={handleCancel}
          >
            <X className="h-4 w-4" />
            Cancelar
          </Button>

          <Button
            variant="destructive"
            size="sm"
            className="flex-1 h-11 gap-1.5 text-xs"
            onClick={() => setShowFinishDlg(true)}
          >
            <Trophy className="h-4 w-4" />
            Finalizar
          </Button>

          <Button
            size="sm"
            className="h-11 w-11 p-0 shrink-0"
            disabled={currentIdx >= questions.length - 1}
            onClick={() => setCurrentIdx(i => i + 1)}
            aria-label="Próxima questão"
          >
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* ── Finish confirm dialog ── */}
      <Dialog open={showFinishDlg} onOpenChange={setShowFinishDlg}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              Finalizar Simulado
            </DialogTitle>
            <DialogDescription>
              {unansweredCount > 0
                ? `Você possui ${unansweredCount} ${unansweredCount !== 1 ? 'questões' : 'questão'} não respondida${unansweredCount !== 1 ? 's' : ''}. Deseja finalizar mesmo assim?`
                : 'Todas as questões foram respondidas. Confirma o envio?'}
            </DialogDescription>
          </DialogHeader>
          {unansweredCount > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Questões em branco valem 0 pontos.
            </div>
          )}
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setShowFinishDlg(false)} className="w-full sm:w-auto">
              Continuar revisando
            </Button>
            <Button
              className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white w-full sm:w-auto"
              onClick={() => handleFinish(false)}
            >
              <Trophy className="h-4 w-4" />
              Confirmar envio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Cancel confirm dialog ── */}
      <Dialog open={showCancelDlg} onOpenChange={setShowCancelDlg}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Sair do simulado?
            </DialogTitle>
            <DialogDescription>
              Você já respondeu {Object.keys(answers).length} questão{Object.keys(answers).length !== 1 ? 'ões' : ''}. Se sair agora, seu progresso será perdido e a tentativa poderá ser contabilizada.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setShowCancelDlg(false)} className="w-full sm:w-auto">
              Continuar simulado
            </Button>
            <Button
              variant="destructive"
              onClick={() => router.push('/meus-simulados')}
              className="w-full sm:w-auto"
            >
              Sair mesmo assim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>{/* end h-full flex-col */}
    </Layout>
  );
}
