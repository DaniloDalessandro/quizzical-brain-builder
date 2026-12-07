'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Zap, Plus, Search, Trash2, Pencil, Play, Trophy, Eye,
  Clock, Users, BookOpen, Loader2, X, MoreVertical,
  LogIn, Info, Share2, Copy, Mail, MessageCircle, Ban,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import type { LiveQuizSummary, QuizStatus } from '@/types/liveQuiz';
import CreateLiveQuizDialog from '@/components/live-quiz/CreateLiveQuizDialog';
import QuizQrCode from '@/components/live-quiz/QuizQrCode';
import { joinUrl, normalizePin, PIN_LENGTH } from '@/lib/quizJoin';

const STATUS_BADGE: Record<QuizStatus, { label: string; bg: string; color: string }> = {
  draft:     { label: 'Rascunho',      bg: 'hsl(var(--muted))',           color: 'hsl(var(--muted-foreground))' },
  waiting:   { label: 'Aguardando',    bg: 'hsl(45 100% 50% / 0.15)',     color: 'hsl(38 92% 40%)' },
  active:    { label: 'Em andamento',  bg: 'hsl(152 60% 45% / 0.15)',     color: 'hsl(152 55% 32%)' },
  finished:  { label: 'Finalizado',    bg: 'hsl(var(--primary) / 0.12)',  color: 'hsl(var(--primary))' },
  cancelled: { label: 'Cancelado',     bg: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' },
};

export default function MeusQuizzesPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [quizzes, setQuizzes] = useState<LiveQuizSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LiveQuizSummary | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LiveQuizSummary | null>(null);
  const [creating, setCreating] = useState(false);
  const [editTarget, setEditTarget] = useState<LiveQuizSummary | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [joinCodeModalOpen, setJoinCodeModalOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joinError, setJoinError] = useState('');

  useEffect(() => { document.title = 'NexusIA | Meus Quizzes'; }, []);
  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  const fetchQuizzes = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/live-quiz/`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setQuizzes(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Erro ao carregar quizzes.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchQuizzes(); }, [fetchQuizzes]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setProcessingId(deleteTarget.id);
    try {
      const res = await fetch(`${API}/live-quiz/${deleteTarget.id}/`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao excluir.');
      }
      toast.success('Quiz excluído.');
      setQuizzes(prev => prev.filter(q => q.id !== deleteTarget.id));
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao excluir.');
    } finally {
      setProcessingId(null);
      setDeleteTarget(null);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setProcessingId(target.id);
    try {
      const res = await fetch(`${API}/live-quiz/${target.id}/cancel/`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao cancelar.');
      }
      toast.success('Quiz cancelado.');
      setQuizzes(prev => prev.map(q => (
        q.id === target.id
          ? { ...q, status: 'cancelled', status_display: 'Cancelado', can_join: false }
          : q
      )));
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao cancelar.');
    } finally {
      setProcessingId(null);
      setCancelTarget(null);
    }
  };

  const handleJoin = async (quiz: LiveQuizSummary) => {
    setProcessingId(quiz.id);
    try {
      const res = await fetch(`${API}/live-quiz/${quiz.id}/join/`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao entrar.');
      }
      router.push(`/meus-quizzes/${quiz.id}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao entrar no quiz.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleJoinByCode = async () => {
    const code = normalizePin(joinCodeInput);
    if (code.length !== PIN_LENGTH) { setJoinError('O PIN tem 6 números.'); return; }
    setJoiningByCode(true);
    setJoinError('');
    try {
      const res = await fetch(`${API}/live-quiz/join-by-code/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail ?? 'Código inválido ou quiz não encontrado.');
      router.push(data.status === 'active' ? `/meus-quizzes/${data.id}/jogar` : `/meus-quizzes/${data.id}`);
      setJoinCodeModalOpen(false);
      setJoinCodeInput('');
      setJoinError('');
    } catch (e: unknown) {
      setJoinError(e instanceof Error ? e.message : 'Código inválido. Verifique e tente novamente.');
    } finally {
      setJoiningByCode(false);
    }
  };

  const filtered = quizzes.filter(q =>
    q.name.toLowerCase().includes(search.toLowerCase())
  );

  if (authLoading) return null;

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] overflow-auto lg:overflow-hidden flex flex-col">
        <div className="flex-1 overflow-auto">
          <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-col gap-5">

            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
                  <Zap className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h1 className="text-[21px] font-extrabold text-foreground leading-tight">Meus Quizzes</h1>
                  <p className="text-[13px] text-muted-foreground mt-0.5">Quizzes ao vivo: crie, jogue e veja rankings</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => { setJoinCodeModalOpen(true); setJoinError(''); setJoinCodeInput(''); }}
                  className="flex items-center gap-1.5 h-[38px] px-4 rounded-[10px] border bg-card text-foreground text-[13px] font-bold cursor-pointer hover:bg-muted transition-colors"
                >
                  <LogIn className="h-[15px] w-[15px]" />
                  Ingressar com Código
                </button>
                <button
                  onClick={() => setCreating(true)}
                  className="flex items-center gap-1.5 h-[38px] px-4 rounded-[10px] border-none text-white text-[13px] font-bold cursor-pointer"
                  style={{ background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))', boxShadow: '0 4px 12px hsl(var(--primary) / 0.3)' }}
                >
                  <Plus className="h-4 w-4" />
                  Novo Quiz
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="relative max-w-[340px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-[15px] w-[15px] text-muted-foreground" />
              <Input
                placeholder="Buscar quiz..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 h-[38px] rounded-[10px]"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Content */}
            {loading ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-48 rounded-[16px] border bg-card animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                  <Zap className="h-7 w-7 text-muted-foreground/50" />
                </div>
                <p className="text-base font-semibold text-foreground">
                  {search ? 'Nenhum quiz encontrado' : 'Nenhum quiz ainda'}
                </p>
                <p className="text-[13px] text-muted-foreground mt-1">
                  {search ? 'Tente outro termo de busca.' : 'Crie seu primeiro quiz ao vivo!'}
                </p>
                {!search && (
                  <Button className="mt-4 gap-2" onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" /> Criar Quiz
                  </Button>
                )}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                  gap: 16,
                }}
              >
                {filtered.map(quiz => (
                  <LiveQuizCard
                    key={quiz.id}
                    quiz={quiz}
                    processingId={processingId}
                    onJoin={handleJoin}
                    onEdit={() => setEditTarget(quiz)}
                    onDelete={() => setDeleteTarget(quiz)}
                    onCancel={() => setCancelTarget(quiz)}
                    onViewResult={() => router.push(`/meus-quizzes/${quiz.id}/resultado`)}
                    onViewRoom={() => router.push(`/meus-quizzes/${quiz.id}`)}
                    onViewInfo={() => router.push(`/meus-quizzes/${quiz.id}/informacoes`)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Dialog */}
      <CreateLiveQuizDialog
        open={creating || !!editTarget}
        editQuiz={editTarget}
        onClose={() => { setCreating(false); setEditTarget(null); }}
        onSaved={fetchQuizzes}
      />

      {/* Join by code modal */}
      {joinCodeModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-5"
          style={{ background: 'hsl(240 30% 8% / 0.55)', backdropFilter: 'blur(2px)' }}
          onClick={() => { setJoinCodeModalOpen(false); setJoinCodeInput(''); setJoinError(''); }}
        >
          <div
            className="w-full max-w-[380px] rounded-[16px] bg-card shadow-xl p-6 flex flex-col gap-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-extrabold text-foreground">Ingressar em um Quiz</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">Digite o código fornecido pelo organizador</p>
              </div>
              <button
                onClick={() => { setJoinCodeModalOpen(false); setJoinCodeInput(''); setJoinError(''); }}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="h-[18px] w-[18px]" />
              </button>
            </div>

            <input
              autoFocus
              placeholder="000000"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={joinCodeInput}
              onChange={e => { setJoinCodeInput(normalizePin(e.target.value)); setJoinError(''); }}
              onKeyDown={e => e.key === 'Enter' && handleJoinByCode()}
              className="w-full h-[52px] rounded-[12px] border-[1.5px] border-border bg-muted/40 text-center text-[20px] font-extrabold tracking-[0.2em] uppercase text-foreground outline-none focus:border-primary transition-colors"
              style={{ fontFamily: 'inherit' }}
            />

            {joinError && (
              <p className="text-[12.5px] text-destructive flex items-center gap-1.5">
                <X className="h-3.5 w-3.5 shrink-0" />
                {joinError}
              </p>
            )}

            <button
              onClick={handleJoinByCode}
              disabled={joiningByCode || joinCodeInput.length !== PIN_LENGTH}
              className="w-full h-11 rounded-[10px] border-none text-white text-[14px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
              style={{ background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))', fontFamily: 'inherit' }}
            >
              {joiningByCode ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Entrar
            </button>
          </div>
        </div>
      )}

      {/* Cancel Confirm */}
      <AlertDialog open={!!cancelTarget} onOpenChange={open => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              O quiz <strong>{cancelTarget?.name}</strong> será cancelado e os participantes não poderão mais jogar.
              Ele continua na sua lista com o status &quot;Cancelado&quot;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancel}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!!processingId}
            >
              {processingId ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cancelar quiz'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              O quiz <strong>{deleteTarget?.name}</strong> será excluído permanentemente. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!!processingId}
            >
              {processingId ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}

/* ── Card component ─────────────────────────────────────────────────────────── */

interface CardProps {
  quiz: LiveQuizSummary;
  processingId: string | null;
  onJoin: (q: LiveQuizSummary) => void;
  onEdit: () => void;
  onDelete: () => void;
  onCancel: () => void;
  onViewResult: () => void;
  onViewRoom: () => void;
  onViewInfo: () => void;
}

function LiveQuizCard({ quiz, processingId, onJoin, onEdit, onDelete, onCancel, onViewResult, onViewRoom, onViewInfo }: CardProps) {
  const statusBadge = STATUS_BADGE[quiz.status];
  const isProcessing = processingId === quiz.id;
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  // Primary action button
  const primaryAction = (() => {
    if (quiz.status === 'active' && quiz.can_join) {
      return {
        label: isProcessing ? '' : 'Entrar',
        icon: isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />,
        onClick: () => onJoin(quiz),
        style: { background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))', color: '#fff', border: 'none' },
      };
    }
    if (quiz.status === 'waiting' && quiz.can_join) {
      return {
        label: 'Ver Sala',
        icon: <Eye className="h-3.5 w-3.5" />,
        onClick: onViewRoom,
        style: { background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' },
      };
    }
    if (quiz.status === 'draft' && quiz.can_join) {
      return {
        label: 'Ver Sala',
        icon: <Eye className="h-3.5 w-3.5" />,
        onClick: onViewRoom,
        style: { background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' },
      };
    }
    if (quiz.status === 'finished') {
      return {
        label: 'Ranking Final',
        icon: <Trophy className="h-3.5 w-3.5" />,
        onClick: onViewResult,
        style: { background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' },
      };
    }
    return null;
  })();

  // Dropdown menu items (ordem do protótipo)
  const menuItems = [
    // Informações — sempre
    {
      label: 'Informações do quiz',
      icon: <Info className="h-3.5 w-3.5" />,
      onClick: onViewInfo,
      color: 'hsl(var(--foreground))',
    },
    // Ver Sala (waiting/draft)
    quiz.can_join && (quiz.status === 'waiting' || quiz.status === 'draft') && {
      label: 'Ver Sala', icon: <Eye className="h-3.5 w-3.5" />, onClick: onViewRoom, color: 'hsl(var(--foreground))',
    },
    // Entrar (active)
    quiz.status === 'active' && quiz.can_join && {
      label: 'Entrar', icon: <Play className="h-3.5 w-3.5" />, onClick: () => onJoin(quiz), color: 'hsl(var(--foreground))',
    },
    // Gabarito/Ranking (finished)
    quiz.status === 'finished' && {
      label: 'Ranking Final', icon: <Trophy className="h-3.5 w-3.5" />, onClick: onViewResult, color: 'hsl(var(--foreground))',
    },
    // Editar (owner + draft)
    quiz.can_edit && quiz.status === 'draft' && {
      label: 'Editar', icon: <Pencil className="h-3.5 w-3.5" />, onClick: onEdit, color: 'hsl(var(--foreground))',
    },
    // Compartilhar — só quando há PIN para compartilhar (a listagem só envia o PIN ao dono)
    !!quiz.join_code && quiz.status !== 'finished' && quiz.status !== 'cancelled' && {
      label: 'Compartilhar',
      icon: <Share2 className="h-3.5 w-3.5" />,
      onClick: () => setShareOpen(true),
      color: 'hsl(var(--foreground))',
    },
    // Cancelar (dono) — rascunho, aguardando ou em andamento
    // (can_edit só vale em rascunho; o dono precisa cancelar também aguardando/em andamento)
    quiz.is_creator && ['draft', 'waiting', 'active'].includes(quiz.status) && {
      label: 'Cancelar quiz',
      icon: <Ban className="h-3.5 w-3.5" />,
      onClick: onCancel,
      color: 'hsl(var(--destructive))',
    },
    // Excluir (dono) — não disponível com o quiz em andamento
    quiz.is_creator && quiz.status !== 'active' && {
      label: 'Excluir',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      onClick: onDelete,
      color: 'hsl(var(--destructive))',
    },
  ].filter(Boolean) as { label: string; icon: React.ReactNode; onClick: () => void; color: string }[];

  return (
    <div
      className="flex flex-col h-full rounded-[16px] border bg-card shadow-sm p-4 relative transition-shadow hover:shadow-lg"
      style={{ position: 'relative' }}
    >
      {/* Header: title + status + 3-dot menu */}
      <div className="flex items-start justify-between gap-2">
        <h3
          className="text-[14.5px] font-bold text-foreground leading-[1.35] line-clamp-2 flex-1 h-[2.7em] break-words"
          title={quiz.name}
        >
          {quiz.name}
        </h3>
        <span
          className="shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full"
          style={{ background: statusBadge.bg, color: statusBadge.color }}
        >
          {statusBadge.label}
        </span>
        {/* 3-dot menu */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            onClick={() => setMenuOpen(v => !v)}
            className="w-[26px] h-[26px] rounded-[8px] border-none bg-transparent cursor-pointer text-muted-foreground flex items-center justify-center hover:bg-muted transition-colors"
          >
            <MoreVertical className="h-[15px] w-[15px]" />
          </button>
          {menuOpen && (
            <div
              className="absolute top-[30px] right-0 z-50 w-[190px] rounded-[12px] border bg-card shadow-lg p-1.5 flex flex-col gap-0.5"
            >
              {menuItems.map((item, i) => (
                <button
                  key={i}
                  onClick={() => { item.onClick(); setMenuOpen(false); }}
                  className="flex items-center gap-2.5 w-full h-[34px] px-2.5 rounded-[8px] border-none bg-transparent cursor-pointer text-[12.5px] font-semibold text-left hover:bg-muted transition-colors"
                  style={{ color: item.color, fontFamily: 'inherit' }}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="mt-1 text-xs text-muted-foreground truncate">por {quiz.creator_name}</p>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-2 mt-3.5">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap overflow-hidden">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          {quiz.question_count} questões
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap overflow-hidden">
          <Users className="h-3.5 w-3.5 shrink-0" />
          {quiz.participant_count} participantes
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap overflow-hidden">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          {quiz.time_per_question}s/pergunta
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
          <Trophy className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {quiz.winner_count} {quiz.winner_count === 1 ? 'vencedor' : 'vencedores'}
          </span>
        </span>
      </div>

      <p className="text-[11px] text-muted-foreground/80 mt-3">
        Criado em {new Date(quiz.created_at).toLocaleDateString('pt-BR')}
      </p>

      {/* Primary action — a faixa existe sempre, para o card manter a mesma altura */}
      <div className="flex mt-auto pt-3">
        {primaryAction ? (
          <button
            onClick={primaryAction.onClick}
            disabled={isProcessing}
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-[8px] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
            style={{ ...primaryAction.style, fontFamily: 'inherit' }}
          >
            {primaryAction.icon}
            {primaryAction.label}
          </button>
        ) : (
          <button
            disabled
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-[8px] text-xs font-bold cursor-not-allowed opacity-60"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))', fontFamily: 'inherit' }}
          >
            <Ban className="h-3.5 w-3.5" />
            {statusBadge.label}
          </button>
        )}
      </div>

      {/* Share modal */}
      {shareOpen && (
        <CardShareModal
          joinCode={quiz.join_code ?? ''}
          quizName={quiz.name}
          quizId={quiz.id}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}

/* ── Card Share Modal ────────────────────────────────────────────────────────── */
function CardShareModal({ joinCode, quizName, quizId, onClose }: {
  joinCode: string;
  quizName: string;
  quizId: string;
  onClose: () => void;
}) {
  // Link de entrada pelo PIN: funciona para qualquer pessoa logada (o /meus-quizzes/{id} exige convite)
  const quizUrl = joinCode ? joinUrl(joinCode) : '';
  void quizId;
  const message = `🎮 Você foi convidado para o quiz ao vivo "${quizName}" no NexusIA!\n\n📌 PIN de acesso: ${joinCode}\n🔗 Link direto: ${quizUrl}\n\nVocê pode entrar pelo PIN ou clicando no link acima. Nos vemos lá!`;
  const encodedMsg = encodeURIComponent(message);

  const options = [
    {
      label: 'WhatsApp',
      color: '#25D366',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.117.549 4.103 1.51 5.832L.057 23.25l5.563-1.459A11.932 11.932 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.794 9.794 0 0 1-5.001-1.373l-.359-.213-3.3.866.878-3.21-.233-.371A9.799 9.799 0 0 1 2.182 12C2.182 6.566 6.566 2.182 12 2.182S21.818 6.566 21.818 12 17.434 21.818 12 21.818z"/>
        </svg>
      ),
      href: `https://wa.me/?text=${encodedMsg}`,
    },
    {
      label: 'Telegram',
      color: '#229ED9',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
        </svg>
      ),
      href: `https://t.me/share/url?url=${encodeURIComponent(quizUrl)}&text=${encodedMsg}`,
    },
    {
      label: 'E-mail',
      color: '#EA4335',
      icon: <Mail size={17} />,
      href: `mailto:?subject=${encodeURIComponent('Quiz ao vivo - NexusIA')}&body=${encodedMsg}`,
    },
    {
      label: 'SMS',
      color: '#6366f1',
      icon: <MessageCircle size={17} />,
      href: `sms:?body=${encodedMsg}`,
    },
  ];

  const handleCopy = () => {
    navigator.clipboard.writeText(message).catch(() => {});
    toast.success('Mensagem copiada!');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-5"
      style={{ background: 'hsl(240 30% 8% / 0.55)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[340px] rounded-[18px] border bg-card shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b">
          <p className="text-[14px] font-extrabold text-foreground">Compartilhar Quiz</p>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* QR code para entrar */}
        {joinCode && (
          <div className="px-5 pt-4 pb-3 border-b flex justify-center">
            <QuizQrCode pin={joinCode} size={150} />
          </div>
        )}

        {/* Preview message */}
        <div className="px-5 py-3 border-b bg-muted/40">
          <p className="text-[11.5px] text-muted-foreground font-semibold uppercase mb-1.5" style={{ letterSpacing: '0.06em' }}>Mensagem</p>
          <p className="text-[12.5px] text-foreground leading-[1.55] whitespace-pre-line">{message}</p>
        </div>

        {/* Options */}
        <div className="p-2 flex flex-col gap-0.5">
          <p className="text-[11px] text-muted-foreground font-semibold uppercase px-3 pt-1 pb-1" style={{ letterSpacing: '0.07em' }}>Enviar via</p>
          {options.map(opt => (
            <a
              key={opt.label}
              href={opt.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex items-center gap-3 px-3 py-2.5 rounded-[10px] hover:bg-muted transition-colors text-foreground"
              style={{ fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}
            >
              <span style={{ color: opt.color }}>{opt.icon}</span>
              {opt.label}
            </a>
          ))}
          <div className="border-t mx-1 my-1" />
          <button
            onClick={handleCopy}
            className="flex items-center gap-3 px-3 py-2.5 rounded-[10px] w-full hover:bg-muted transition-colors text-foreground"
            style={{ fontSize: 13.5, fontWeight: 600, fontFamily: 'inherit', background: 'transparent', border: 'none', cursor: 'pointer' }}
          >
            <Copy size={17} className="text-muted-foreground" />
            Copiar mensagem
          </button>
        </div>
      </div>
    </div>
  );
}
