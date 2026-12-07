'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Zap, CheckCircle2, XCircle, Clock, Users, Trophy,
  Loader2, Wifi, WifiOff, ChevronRight, RotateCcw,
} from 'lucide-react';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLiveQuizSocket } from '@/hooks/useLiveQuizSocket';
import type { LiveQuizDetail, QuizQuestion, QuizParticipant, WsEvent } from '@/types/liveQuiz';

type Phase = 'loading' | 'question' | 'transition' | 'pause' | 'finished';

export default function QuizPlayPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [quiz, setQuiz] = useState<LiveQuizDetail | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestion | null>(null);
  const [ranking, setRanking] = useState<QuizParticipant[]>([]);
  const [myAnswer, setMyAnswer] = useState<string | null>(null);
  const [revealData, setRevealData] = useState<{ question: QuizQuestion; isLast: boolean; answerCounts: Record<string, number> } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [totalParticipants, setTotalParticipants] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [transitionCountdown, setTransitionCountdown] = useState(0);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const transitionRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Fluxo automático: índice da pergunta atual e quais índices já pediram encerramento/avanço
  const currentIndexRef = useRef<number>(-1);
  const closeRequestedRef = useRef<number | null>(null);
  const advanceRequestedRef = useRef<number | null>(null);
  const autoRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origPushRef = useRef<typeof window.history.pushState | null>(null);

  // Navigation guard — block accidental exits while in game
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); return (e.returnValue = ''); };
    window.addEventListener('beforeunload', handleBeforeUnload);

    const origPush = window.history.pushState.bind(window.history);
    origPushRef.current = origPush;
    window.history.pushState = (...args: Parameters<typeof window.history.pushState>) => {
      const url = String(args[2] ?? '');
      // Allow navigation within the quiz route itself
      if (!url || url.includes(`/meus-quizzes/${id}`)) { origPush(...args); return; }
      setPendingUrl(url);
      setShowLeaveModal(true);
    };

    // Intercept browser back button
    window.history.pushState(null, '', window.location.href); // anchor
    const handlePopState = () => {
      window.history.pushState(null, '', window.location.href); // re-anchor
      setPendingUrl('back');
      setShowLeaveModal(true);
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
      if (origPushRef.current) window.history.pushState = origPushRef.current;
    };
  }, [id]);

  const handleConfirmLeave = useCallback(() => {
    setShowLeaveModal(false);
    if (origPushRef.current) window.history.pushState = origPushRef.current;
    if (pendingUrl === 'back') { window.history.go(-2); }
    else if (pendingUrl) { window.location.href = pendingUrl; }
  }, [pendingUrl]);

  // Load initial state
  useEffect(() => {
    fetch(`${API}/live-quiz/${id}/`, { credentials: 'include' })
      .then(r => r.json())
      .then((data: LiveQuizDetail) => {
        setQuiz(data);
        setRanking(data.participants ?? []);
        setTotalParticipants((data.participants ?? []).filter(p => !p.is_removed).length);
        currentIndexRef.current = data.current_question_index;
        if (data.status === 'finished') { router.replace(`/meus-quizzes/${id}/resultado`); return; }
        if (data.status !== 'active') { router.replace(`/meus-quizzes/${id}`); return; }
        if (data.current_question_data) {
          setCurrentQuestion(data.current_question_data);
          setSecondsLeft(Math.ceil(data.seconds_remaining ?? data.time_per_question));
          setPhase('question');
        }
      })
      .catch(() => { toast.error('Erro ao carregar quiz.'); router.replace('/meus-quizzes'); });
  }, [id, router]);

  // Countdown timer
  useEffect(() => {
    if (phase !== 'question') { if (timerRef.current) clearInterval(timerRef.current); return; }
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [phase, currentQuestion]);

  // Transition countdown
  const startTransition = useCallback((seconds: number) => {
    setTransitionCountdown(seconds);
    if (transitionRef.current) clearInterval(transitionRef.current);
    transitionRef.current = setInterval(() => {
      setTransitionCountdown(prev => {
        if (prev <= 1) { clearInterval(transitionRef.current!); return 0; }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const handleWsEvent = useCallback((event: WsEvent) => {
    switch (event.event) {
      case 'participant_joined':
        setRanking(event.ranking as QuizParticipant[]);
        setTotalParticipants(event.ranking.length);
        break;

      case 'answer_received':
        setAnsweredCount(event.answered_count);
        setTotalParticipants(event.total_participants);
        setRanking(event.ranking as QuizParticipant[]);
        break;

      case 'question_closed': {
        if (timerRef.current) clearInterval(timerRef.current);
        const counts = event.answer_counts ?? {};
        const pauseBetween = event.pause_between_questions ?? false;
        setRevealData({ question: event.question, isLast: event.is_last, answerCounts: counts });
        setRanking(event.ranking as QuizParticipant[]);
        if (pauseBetween) {
          setPhase('pause');
        } else {
          setPhase('transition');
          startTransition(event.transition_seconds);
        }
        break;
      }

      case 'next_question':
        currentIndexRef.current = event.current_question_index;
        setCurrentQuestion(event.question);
        setSecondsLeft(event.seconds_remaining);
        setMyAnswer(null);
        setAnsweredCount(0);
        setRevealData(null);
        setPhase('question');
        break;

      case 'quiz_finished':
        setRanking(event.ranking as QuizParticipant[]);
        setPhase('finished');
        setTimeout(() => router.replace(`/meus-quizzes/${id}/resultado`), 2000);
        break;

      case 'participant_removed': {
        const myId = String((user as { id?: unknown } | null)?.id ?? ''); // user captured in closure
        if (event.user_id === myId) {
          toast.error('Você foi removido do quiz pelo criador.');
          router.replace('/meus-quizzes');
        } else {
          setRanking(event.ranking as QuizParticipant[]);
          setTotalParticipants(event.ranking.length);
        }
        break;
      }
      case 'quiz_cancelled':
        toast.error('Quiz cancelado.');
        router.replace('/meus-quizzes');
        break;

      case 'quiz_restarted':
        // Criador reiniciou: todos voltam para a sala com a pontuação zerada
        if (timerRef.current) clearInterval(timerRef.current);
        if (transitionRef.current) clearInterval(transitionRef.current);
        toast.info('O quiz foi reiniciado. Aguarde o início na sala.');
        router.replace(`/meus-quizzes/${id}`);
        break;
    }
  }, [id, router, startTransition, user]);

  const { state: wsState } = useLiveQuizSocket({
    quizId: id, onEvent: handleWsEvent, enabled: true,
    onForbidden: () => {
      toast.error('Você foi removido do quiz pelo criador.');
      router.replace('/meus-quizzes');
    },
  });

  // Chama o endpoint e tenta de novo algumas vezes em caso de falha de rede.
  // Os endpoints são idempotentes no servidor.
  const autoRequest = useCallback((path: string, body: object, attempt = 0) => {
    fetch(`${API}/live-quiz/${id}/${path}/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(async res => {
        if (res.status < 500 || attempt >= 5) return;
        autoRetryRef.current = setTimeout(() => autoRequest(path, body, attempt + 1), 1000);
      })
      .catch(() => {
        if (attempt < 5) autoRetryRef.current = setTimeout(() => autoRequest(path, body, attempt + 1), 1000);
      });
  }, [id]);

  useEffect(() => () => { if (autoRetryRef.current) clearTimeout(autoRetryRef.current); }, []);

  // Tempo esgotado: a tela do criador encerra a pergunta
  useEffect(() => {
    if (!quiz?.is_creator) return;
    if (phase !== 'question' || secondsLeft > 0 || !currentQuestion) return;
    const idx = currentIndexRef.current;
    if (closeRequestedRef.current === idx) return;
    closeRequestedRef.current = idx;
    autoRequest('close-question', {});
  }, [quiz?.is_creator, phase, secondsLeft, currentQuestion, autoRequest]);

  // Fim da transição (sem pausa entre questões): a tela do criador avança sozinha
  useEffect(() => {
    if (!quiz?.is_creator) return;
    if (phase !== 'transition' || transitionCountdown > 0 || !revealData || revealData.isLast) return;
    const idx = currentIndexRef.current;
    if (advanceRequestedRef.current === idx) return;
    advanceRequestedRef.current = idx;
    autoRequest('next', { from_index: idx });
  }, [quiz?.is_creator, phase, transitionCountdown, revealData, autoRequest]);

  const submitAnswer = async (optionId: string) => {
    if (myAnswer || submitting || phase !== 'question') return;
    setMyAnswer(optionId);
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/live-quiz/${id}/answer/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option_id: optionId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.detail ?? 'Erro ao enviar resposta.');
        setMyAnswer(null);
      }
    } catch {
      toast.error('Erro de conexão.');
      setMyAnswer(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextQuestion = async () => {
    try {
      await fetch(`${API}/live-quiz/${id}/next/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from_index: currentIndexRef.current }),
      });
    } catch {
      toast.error('Erro ao avançar.');
    }
  };

  const handleRestart = async () => {
    setRestarting(true);
    try {
      const res = await fetch(`${API}/live-quiz/${id}/restart/`, { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao reiniciar.');
      }
      setShowRestartModal(false);
      router.replace(`/meus-quizzes/${id}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao reiniciar o quiz.');
    } finally {
      setRestarting(false);
    }
  };

  const handleCloseQuestion = async () => {
    try {
      await fetch(`${API}/live-quiz/${id}/close-question/`, { method: 'POST', credentials: 'include' });
    } catch {
      toast.error('Erro ao encerrar rodada.');
    }
  };

  if (phase === 'loading' || !quiz) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  if (phase === 'finished') {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] gap-4">
          <Trophy className="h-16 w-16 text-yellow-500 animate-bounce" />
          <p className="text-2xl font-bold">Quiz Finalizado!</p>
          <p className="text-muted-foreground">Redirecionando para o ranking...</p>
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  const myUserId = String((user as { id?: unknown } | null)?.id ?? '');
  const myParticipant = ranking.find(p => p.user_id === myUserId);
  const progressPct = quiz.time_per_question > 0 ? (secondsLeft / quiz.time_per_question) * 100 : 0;
  const isCreator = quiz.is_creator;
  // Creator with creator_participates=false acts as admin only — no answering, no ranking entry
  const isAdminOnly = isCreator && !quiz.creator_participates;
  const isUrgent = secondsLeft <= 5 && secondsLeft > 0;

  return (
    <Layout>
      {/* Leave confirmation modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-card border rounded-[20px] shadow-2xl p-6 max-w-[340px] w-[calc(100vw-2rem)] flex flex-col gap-4 animate-in fade-in zoom-in-95">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[17px] font-extrabold text-foreground">Sair do quiz?</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Você está em uma partida ao vivo. Se sair agora, sua pontuação atual será mantida mas você não poderá responder as próximas questões.
              </p>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => { setShowLeaveModal(false); setPendingUrl(null); }}
                className="px-4 py-2 rounded-[10px] border bg-card text-foreground font-semibold text-sm hover:bg-muted transition-colors cursor-pointer"
              >
                Continuar jogando
              </button>
              <button
                onClick={handleConfirmLeave}
                className="px-4 py-2 rounded-[10px] font-semibold text-sm transition-opacity hover:opacity-90 cursor-pointer"
                style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' }}
              >
                Sair mesmo assim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restart confirmation modal (criador) */}
      {showRestartModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-card border rounded-[20px] shadow-2xl p-6 max-w-[360px] w-[calc(100vw-2rem)] flex flex-col gap-4 animate-in fade-in zoom-in-95">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[17px] font-extrabold text-foreground">Reiniciar o quiz?</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                A partida volta para a sala de espera e as respostas e pontuações de todos os participantes são zeradas.
                Os participantes continuam na sala.
              </p>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowRestartModal(false)}
                disabled={restarting}
                className="px-4 py-2 rounded-[10px] border bg-card text-foreground font-semibold text-sm hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
              >
                Voltar
              </button>
              <button
                onClick={handleRestart}
                disabled={restarting}
                className="px-4 py-2 rounded-[10px] font-semibold text-sm transition-opacity hover:opacity-90 cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' }}
              >
                {restarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                Reiniciar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] overflow-auto lg:overflow-hidden flex flex-col">
        {/* Top bar */}
        <div className="border-b bg-background/95 backdrop-blur px-4 lg:px-6 py-2.5 shrink-0">
          <div className="max-w-[1100px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-[28px] h-[28px] rounded-[8px] bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
                <Zap className="h-3.5 w-3.5 text-white" />
              </div>
              <span className="font-semibold text-sm truncate">{quiz.name}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {phase === 'question' && currentQuestion && (
                <span className="text-sm text-muted-foreground tabular-nums">
                  {currentQuestion.order + 1}/{quiz.question_count}
                </span>
              )}
              {isCreator && (
                <button
                  onClick={() => setShowRestartModal(true)}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-[8px] border bg-card text-foreground text-xs font-bold hover:bg-muted transition-colors cursor-pointer"
                  title="Reiniciar o quiz"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Reiniciar</span>
                </button>
              )}
              <WsIndicator state={wsState} />
              {myParticipant && (
                <div className="flex items-center gap-1.5">
                  <Trophy className="h-4 w-4 text-yellow-500" />
                  <span className="font-bold tabular-nums">{Number.isInteger(myParticipant.score) ? myParticipant.score : myParticipant.score.toFixed(1)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <div className="max-w-[1100px] mx-auto px-4 lg:px-6 py-6 lg:py-8">
            <div className="rounded-[22px] border bg-card shadow-md p-5 flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row gap-5">
              {/* Main content */}
              <div className="flex-1 min-w-0 space-y-4">
                {phase === 'question' && currentQuestion && (
                  <>
                    {/* Timer */}
                    <div className="px-4 py-3 rounded-[14px] bg-muted/40 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={cn(
                          'font-bold tabular-nums text-2xl flex items-center gap-1.5',
                          isUrgent ? 'text-destructive animate-pulse' : 'text-foreground',
                        )}>
                          <Clock className="h-5 w-5" />
                          {secondsLeft}s
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground shrink-0">
                        <Users className="h-4 w-4" />
                        {answeredCount}/{totalParticipants} responderam
                      </div>
                    </div>
                    <div className="h-[5px] rounded-full bg-border overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-1000 linear',
                          isUrgent ? 'bg-destructive' : 'bg-primary',
                        )}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>

                    {/* Question */}
                    <div className="rounded-[12px] bg-muted/50 border p-5 space-y-4">
                      <p className="text-[17px] font-semibold leading-relaxed">{currentQuestion.text}</p>
                      {currentQuestion.image && (
                        <img
                          src={currentQuestion.image}
                          alt="Imagem da questão"
                          className="rounded-lg max-h-64 object-contain w-full"
                        />
                      )}
                    </div>

                    {/* Options — hidden for admin-only creator */}
                    {isAdminOnly ? (
                      <div className="flex items-center gap-2 px-4 py-3 rounded-[12px] bg-muted/40 text-sm text-muted-foreground">
                        <Users className="h-4 w-4 shrink-0" />
                        Você está administrando este quiz. Acompanhe o progresso dos participantes.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {currentQuestion.options.map((opt, i) => {
                          const isSelected = myAnswer === opt.id;
                          const letters = ['A', 'B', 'C', 'D', 'E'];
                          return (
                            <button
                              key={opt.id}
                              onClick={() => submitAnswer(opt.id)}
                              disabled={!!myAnswer || submitting || secondsLeft === 0}
                              className={cn(
                                'w-full flex items-center gap-3 px-4 py-3.5 rounded-[12px] border-[1.5px] text-left transition-all font-sans',
                                'disabled:cursor-not-allowed',
                                isSelected
                                  ? 'border-primary bg-primary/10'
                                  : 'border-border bg-card hover:border-primary/50 hover:bg-primary/5',
                              )}
                            >
                              <span className={cn(
                                'shrink-0 w-[30px] h-[30px] rounded-[8px] flex items-center justify-center text-[13px] font-extrabold',
                                isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                              )}>
                                {letters[i] ?? i + 1}
                              </span>
                              <span className="text-sm leading-snug">{opt.text}</span>
                              {isSelected && (
                                <CheckCircle2 className="h-5 w-5 text-primary ml-auto shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {myAnswer && !isAdminOnly && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground animate-in fade-in">
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                        Resposta enviada! Aguardando encerramento da rodada...
                      </div>
                    )}
                  </>
                )}

                {phase === 'transition' && revealData && (
                  <TransitionScreen
                    question={revealData.question}
                    myAnswer={myAnswer}
                    isLast={revealData.isLast}
                    isCreator={isCreator}
                    countdown={transitionCountdown}
                    answerCounts={revealData.answerCounts}
                    onNext={handleNextQuestion}
                  />
                )}

                {phase === 'pause' && revealData && (
                  <PauseRankingScreen
                    ranking={ranking}
                    myUserId={myUserId}
                    isLast={revealData.isLast}
                    isCreator={isCreator}
                    onNext={handleNextQuestion}
                  />
                )}
              </div>

              {/* Ranking sidebar */}
              <div className="lg:w-[280px] shrink-0">
                <RankingSidebar
                  ranking={ranking}
                  myUserId={myUserId}
                />
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

/* ── Transition screen ──────────────────────────────────────────────────────── */
function TransitionScreen({ question, myAnswer, isLast, isCreator, countdown, answerCounts, onNext }: {
  question: QuizQuestion;
  myAnswer: string | null;
  isLast: boolean;
  isCreator: boolean;
  countdown: number;
  answerCounts: Record<string, number>;
  onNext: () => void;
}) {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const myOption = question.options.find(o => o.id === myAnswer);
  const wasCorrect = myOption?.is_correct === true;
  const didAnswer = !!myAnswer;

  const totalAnswers = Object.values(answerCounts).reduce((a, b) => a + b, 0);

  return (
    <div className="rounded-[14px] border bg-card shadow-sm p-5 flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4">
      {/* Result banner */}
      <div className={cn(
        'flex items-center gap-3.5 px-4 py-4 rounded-[12px] border',
        !didAnswer
          ? 'bg-muted/60 border-border'
          : wasCorrect
            ? 'bg-green-500/8 border-green-500/20'
            : 'bg-destructive/8 border-destructive/20',
      )}>
        {!didAnswer ? (
          <XCircle className="h-8 w-8 text-muted-foreground shrink-0" />
        ) : wasCorrect ? (
          <CheckCircle2 className="h-8 w-8 text-green-500 shrink-0" />
        ) : (
          <XCircle className="h-8 w-8 text-destructive shrink-0" />
        )}
        <div>
          <p className="text-[17px] font-extrabold text-foreground leading-tight">
            {!didAnswer ? 'Não respondeu' : wasCorrect ? 'Correto! +1 ponto' : 'Incorreto'}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {!didAnswer ? 'Você não enviou uma resposta a tempo.'
              : wasCorrect ? 'Boa! Você acertou esta questão.'
              : 'Não foi desta vez.'}
          </p>
        </div>
      </div>

      {/* Question + options with % bars */}
      <div className="rounded-[12px] bg-muted/50 border p-4 lg:p-5 flex flex-col gap-3">
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-muted-foreground">Enunciado</p>
        <p className="text-[15px] font-semibold leading-relaxed text-foreground">{question.text}</p>
        {question.image && (
          <img src={question.image} alt="" className="rounded-lg max-h-48 object-contain" />
        )}
        <div className="flex flex-col gap-2 mt-1">
          {question.options.map((opt, i) => {
            const isCorrect = !!opt.is_correct;
            const isMyWrong = opt.id === myAnswer && !isCorrect;
            const count = answerCounts[opt.id] ?? 0;
            const pct = totalAnswers > 0 ? Math.round((count / totalAnswers) * 100) : 0;

            return (
              <div key={opt.id} className="flex flex-col gap-1.5">
                <div className={cn(
                  'flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] border text-sm',
                  isCorrect
                    ? 'border-green-500/30 bg-green-500/8'
                    : isMyWrong
                      ? 'border-destructive/30 bg-destructive/8'
                      : 'border-border bg-card',
                )}>
                  <span className="shrink-0 w-6 h-6 rounded-[6px] flex items-center justify-center text-[11px] font-extrabold bg-card text-muted-foreground">
                    {letters[i] ?? i + 1}
                  </span>
                  <span className={cn(
                    'flex-1 text-[13px]',
                    isCorrect ? 'text-green-700 dark:text-green-400'
                      : isMyWrong ? 'text-destructive'
                      : 'text-foreground',
                  )}>
                    {opt.text}
                  </span>
                  <span className="text-[11.5px] font-bold text-muted-foreground shrink-0">
                    {`${pct}% (${count})`}
                  </span>
                  {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />}
                  {isMyWrong && <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
                </div>
                {/* % bar */}
                <div className="h-[5px] rounded-full bg-border/50 overflow-hidden mx-3">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-700',
                      isCorrect ? 'bg-green-500'
                        : isMyWrong ? 'bg-destructive'
                        : 'bg-muted-foreground/40',
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {question.explanation && (
          <div className="mt-1 p-3 rounded-lg bg-primary/5 border border-primary/10">
            <p className="text-xs font-medium text-primary mb-1">Explicação</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{question.explanation}</p>
          </div>
        )}
      </div>

      {/* Next / countdown */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {isLast ? 'Última questão!' : countdown > 0 ? `Próxima em ${countdown}s` : 'Avançando...'}
        </p>
        {isCreator && (
          <Button onClick={onNext} className="gap-2 rounded-[9px]">
            <ChevronRight className="h-4 w-4" />
            {isLast ? 'Ver ranking final' : 'Próxima pergunta'}
          </Button>
        )}
      </div>
    </div>
  );
}

/* ── Pause ranking screen ───────────────────────────────────────────────────── */
function PauseRankingScreen({ ranking, myUserId, isLast, isCreator, onNext }: {
  ranking: QuizParticipant[];
  myUserId: string;
  isLast: boolean;
  isCreator: boolean;
  onNext: () => void;
}) {
  const sorted = [...ranking]
    .filter(p => !p.is_removed)
    .sort((a, b) => b.score - a.score || a.correct_time_sum - b.correct_time_sum);

  return (
    <div className="rounded-[14px] border bg-card shadow-sm p-5 flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 fill-yellow-400 text-yellow-400" />
          <h3 className="text-[15px] font-extrabold text-foreground">Ranking Parcial</h3>
        </div>
        <span className="text-[12px] text-muted-foreground">{sorted.length} participantes</span>
      </div>

      {/* Ranking list */}
      <div className="flex flex-col gap-2">
        {sorted.map((p, i) => {
          const isMe = p.user_id === myUserId;
          const medals = ['🥇', '🥈', '🥉'];
          return (
            <div
              key={p.id}
              className={cn(
                'flex items-center gap-3 px-4 py-3 rounded-[12px] border transition-colors',
                isMe ? 'border-primary/30 bg-primary/5' : 'border-border bg-muted/30',
              )}
            >
              <span className="text-base w-7 text-center shrink-0">
                {i < 3 ? medals[i] : <span className="text-xs font-bold text-muted-foreground">{i + 1}</span>}
              </span>
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage src={p.avatar_url ?? undefined} />
                <AvatarFallback className="text-[11px]">{p.name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className={cn('text-[13.5px] font-semibold truncate', isMe && 'text-primary')}>
                  {p.name}{isMe && <span className="ml-1.5 text-[11px] font-bold text-primary/70">(você)</span>}
                </p>
                <p className="text-[11px] text-muted-foreground">{p.correct_count} acerto{p.correct_count !== 1 ? 's' : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[17px] font-extrabold tabular-nums text-foreground">
                  {Number.isInteger(p.score) ? p.score : p.score.toFixed(1)}
                </p>
                <p className="text-[10px] text-muted-foreground">pts</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1 border-t">
        {isCreator ? (
          <>
            <p className="text-[13px] text-muted-foreground">
              {isLast ? 'Última questão respondida.' : 'Avance quando estiver pronto.'}
            </p>
            <Button onClick={onNext} className="gap-2 rounded-[10px] h-10">
              <ChevronRight className="h-4 w-4" />
              {isLast ? 'Ver ranking final' : 'Próxima Pergunta'}
            </Button>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground flex items-center gap-2 w-full justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            Aguardando o organizador avançar...
          </p>
        )}
      </div>
    </div>
  );
}

/* ── Ranking sidebar ────────────────────────────────────────────────────────── */
function RankingSidebar({ ranking, myUserId }: { ranking: QuizParticipant[]; myUserId?: string }) {
  const sorted = [...ranking].filter(p => !p.is_removed).sort((a, b) => b.score - a.score || a.correct_time_sum - b.correct_time_sum);
  return (
    <div className="rounded-[14px] border bg-muted/30 sticky top-4">
      <div className="px-4 py-3.5 border-b">
        <h3 className="text-[13px] font-extrabold text-foreground flex items-center gap-1.5">
          <Trophy className="h-[15px] w-[15px] fill-yellow-400 text-yellow-400" />
          Ranking ao vivo
        </h3>
      </div>
      <ScrollArea className="max-h-[60vh] lg:max-h-[calc(100vh-14rem)]">
        {sorted.map((p, i) => (
          <div key={p.id} className={cn(
            'flex items-center gap-2 px-4 py-2.5 border-b last:border-0 transition-colors',
            p.user_id === myUserId && 'bg-primary/5',
          )}>
            <PositionBadge position={i + 1} />
            <Avatar className="h-7 w-7 shrink-0">
              <AvatarImage src={p.avatar_url ?? undefined} />
              <AvatarFallback className="text-[10px]">{p.name.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate">{p.name}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-bold text-sm tabular-nums">{Number.isInteger(p.score) ? p.score : p.score.toFixed(1)}</span>
              <div className={cn('h-1.5 w-1.5 rounded-full', p.is_connected ? 'bg-green-500' : 'bg-muted-foreground/30')} />
            </div>
          </div>
        ))}
      </ScrollArea>
    </div>
  );
}

function PositionBadge({ position }: { position: number }) {
  if (position === 1) return <span className="text-yellow-500 text-sm font-bold w-5 text-center">🥇</span>;
  if (position === 2) return <span className="text-slate-400 text-sm font-bold w-5 text-center">🥈</span>;
  if (position === 3) return <span className="text-amber-700 text-sm font-bold w-5 text-center">🥉</span>;
  return <span className="text-xs text-muted-foreground w-5 text-center tabular-nums">{position}</span>;
}

function WsIndicator({ state }: { state: string }) {
  if (state === 'open') return <Wifi className="h-4 w-4 text-green-500" />;
  if (state === 'error' || state === 'closed') return <WifiOff className="h-4 w-4 text-destructive" />;
  return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
}
