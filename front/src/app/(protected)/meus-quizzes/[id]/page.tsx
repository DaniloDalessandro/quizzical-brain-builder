'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Play, X, Users, Loader2, Copy, Check, UserX, Share2, Mail, MessageCircle, Brain } from 'lucide-react';
import Layout from '@/components/layout/Layout';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLiveQuizSocket } from '@/hooks/useLiveQuizSocket';
import type { LiveQuizDetail, QuizParticipant, WsEvent } from '@/types/liveQuiz';
import QuizQrCode from '@/components/live-quiz/QuizQrCode';
import { joinUrl } from '@/lib/quizJoin';

const AVATAR_COLORS = [
  'hsl(217 80% 55%)',
  'hsl(330 70% 55%)',
  'hsl(160 60% 40%)',
  'hsl(30 85% 55%)',
  'hsl(260 70% 55%)',
  'hsl(190 70% 45%)',
  'hsl(15 80% 50%)',
  'hsl(280 65% 55%)',
];

function getAvatarColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function QuizRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [quiz, setQuiz] = useState<LiveQuizDetail | null>(null);
  const [participants, setParticipants] = useState<QuizParticipant[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const hasJoined = useRef(false);

  const copyCode = useCallback(async (code: string) => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
    toast.success(`Código ${code} copiado!`);
  }, []);

  const fetchQuiz = useCallback(async () => {
    try {
      const res = await fetch(`${API}/live-quiz/${id}/`, { credentials: 'include' });
      if (!res.ok) { router.replace('/meus-quizzes'); return; }
      const data: LiveQuizDetail = await res.json();
      setQuiz(data);
      setParticipants(data.participants ?? []);
      if (data.status === 'finished') { router.replace(`/meus-quizzes/${id}/resultado`); return; }
    } catch {
      toast.error('Erro ao carregar quiz.');
      router.replace('/meus-quizzes');
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    if (!id || hasJoined.current) return;
    hasJoined.current = true;
    (async () => {
      try { await fetch(`${API}/live-quiz/${id}/join/`, { method: 'POST', credentials: 'include' }); } catch {}
      fetchQuiz();
    })();
  }, [id, fetchQuiz]);

  const handleRemoveParticipant = useCallback(async (participantId: string) => {
    setRemovingId(participantId);
    try {
      const res = await fetch(`${API}/live-quiz/${id}/participants/${participantId}/remove/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Removido pelo criador.' }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao remover.');
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao remover participante.');
    } finally {
      setRemovingId(null);
    }
  }, [id]);

  const removedHandledRef = useRef(false);
  const isCreatorRef = useRef(false);
  isCreatorRef.current = !!quiz?.is_creator;
  const leaveRemoved = useCallback(() => {
    if (removedHandledRef.current) return;
    removedHandledRef.current = true;
    toast.error('Você foi removido do quiz pelo organizador.');
    router.replace('/meus-quizzes');
  }, [router]);

  const handleWsEvent = useCallback((event: WsEvent) => {
    switch (event.event) {
      case 'participant_removed':
        if (user && String(event.user_id) === String(user.id)) {
          leaveRemoved();
          break;
        }
        setParticipants(event.ranking as QuizParticipant[]);
        break;
      case 'participant_joined':
      case 'participant_connected':
      case 'participant_disconnected':
        setParticipants(event.ranking as QuizParticipant[]);
        if ('status' in event && event.status)
          setQuiz(prev => prev ? { ...prev, status: event.status as LiveQuizDetail['status'] } : prev);
        break;
      case 'quiz_started':
        router.replace(`/meus-quizzes/${id}/jogar`);
        break;
      case 'quiz_cancelled':
        // O criador já recebe o aviso de quem cancelou (handleCancel)
        if (!isCreatorRef.current) toast.error('O quiz foi cancelado.');
        router.replace('/meus-quizzes');
        break;
      case 'quiz_restarted':
        setStarting(false);
        setParticipants(event.ranking as QuizParticipant[]);
        setQuiz(prev => prev ? { ...prev, status: event.status } : prev);
        break;
    }
  }, [id, router, user, leaveRemoved]);

  const { state: wsState } = useLiveQuizSocket({
    quizId: id, onEvent: handleWsEvent, enabled: !!quiz,
    // O criador nunca é removido; para os demais, 4003 = removido da sala
    onForbidden: quiz?.is_creator ? undefined : leaveRemoved,
  });

  const handleStart = async () => {
    setStarting(true);
    try {
      const res = await fetch(`${API}/live-quiz/${id}/start/`, { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao iniciar.');
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao iniciar quiz.');
      setStarting(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const res = await fetch(`${API}/live-quiz/${id}/cancel/`, { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao cancelar quiz.');
      }
      toast.success('Quiz cancelado.');
      router.replace('/meus-quizzes');
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Erro ao cancelar quiz.');
    } finally {
      setCancelling(false);
      setConfirmCancelOpen(false);
    }
  };

  if (loading || !quiz) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  const isCreator = quiz.is_creator;
  const isActive = quiz.status === 'active';
  const activeParticipants = participants.filter(p => !p.is_removed);
  const canStart = isCreator && activeParticipants.length > 0 && quiz.status === 'waiting';

  return (
    <Layout>
      <style>{`
        @keyframes we-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes we-pop {
          0% { transform: scale(0.8); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
        .we-pulse { animation: we-pulse 1.6s ease-in-out infinite; }
        .we-pop { animation: we-pop 0.3s ease-out; }
      `}</style>

      {/* Page: full-screen centered column */}
      <div
        className="min-h-[calc(100vh-4rem)] overflow-auto flex flex-col items-center"
        style={{ padding: '40px 24px' }}
      >

        {/* NexusIA logo */}
        <div className="flex items-center gap-2.5 mb-1.5">
          <div
            className="w-8 h-8 rounded-[9px] flex items-center justify-center"
            style={{ background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))' }}
          >
            <Brain className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="text-[16px] font-extrabold text-foreground">NexusIA</span>
        </div>

        {/* Quiz name */}
        <p
          className="text-muted-foreground font-bold uppercase"
          style={{ fontSize: 13, letterSpacing: '0.08em', margin: '22px 0 6px' }}
        >
          {quiz.name}
        </p>

        {/* PIN block */}
        <div className="flex flex-col items-center gap-2" style={{ marginBottom: 8 }}>
          <p className="text-[13px] text-muted-foreground">PIN da partida</p>
          <div
            className={cn(
              'flex items-center gap-2.5 border shadow-md rounded-[18px] cursor-pointer hover:border-primary/40 transition-colors',
              codeCopied && 'border-green-500/50',
            )}
            style={{ padding: '18px 34px', background: 'hsl(var(--card))' }}
            onClick={() => copyCode(quiz.join_code ?? '')}
            title="Clique para copiar"
          >
            <span
              style={{
                fontSize: 48,
                fontWeight: 900,
                letterSpacing: '0.12em',
                fontVariantNumeric: 'tabular-nums',
                background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                lineHeight: 1.1,
              }}
            >
              {quiz.join_code ?? '------'}
            </span>
            <span
              className={cn(
                'self-center flex items-center justify-center rounded-full transition-all duration-200',
                codeCopied
                  ? 'w-7 h-7 bg-green-500/15 text-green-500 scale-110'
                  : 'w-7 h-7 text-muted-foreground hover:text-foreground',
              )}
            >
              {codeCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </span>
          </div>
        </div>

        {/* QR code: quem estiver na sala aponta a câmera e entra */}
        {quiz.join_code && quiz.status !== 'cancelled' && (
          <QuizQrCode pin={quiz.join_code} size={176} className="mt-4" />
        )}

        {/* Status */}
        <p
          className="text-[13px] text-muted-foreground flex items-center gap-2"
          style={{ margin: '14px 0 30px' }}
        >
          <span
            className="we-pulse inline-block rounded-full shrink-0"
            style={{ width: 7, height: 7, background: isActive ? 'hsl(38 92% 45%)' : 'hsl(152 60% 42%)' }}
          />
          {isActive
            ? 'Partida em andamento'
            : isCreator
              ? 'Aguardando participantes para iniciar a partida...'
              : 'Aguardando o apresentador iniciar a partida...'}
        </p>

        {/* Participants header */}
        <div
          className="flex items-center justify-between"
          style={{ width: '100%', maxWidth: 780, marginBottom: 14 }}
        >
          <p className="flex items-center gap-2 text-[14px] font-bold text-foreground">
            <Users className="h-4 w-4" />
            Participantes
          </p>
          <span className="text-[14px] font-extrabold text-primary">{activeParticipants.length}</span>
        </div>

        {/* Participants grid */}
        {activeParticipants.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center text-center text-muted-foreground"
            style={{ width: '100%', maxWidth: 780, marginBottom: 36, paddingTop: 40, paddingBottom: 40 }}
          >
            <Users className="h-10 w-10 mb-3 opacity-25" />
            <p className="text-sm">Nenhum participante ainda.</p>
            <p className="text-xs mt-1 opacity-60">Compartilhe o código PIN acima.</p>
          </div>
        ) : (
          <div
            style={{
              width: '100%',
              maxWidth: 780,
              maxHeight: 320,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
              gap: 12,
              marginBottom: 36,
              paddingRight: 4,
            }}
          >
            {activeParticipants.map(p => (
              <ParticipantCard
                key={p.id}
                participant={p}
                isCurrentUser={p.user_id === String((user as { id?: unknown } | null)?.id ?? '')}
                isCreatorOfQuiz={quiz.creator_name === p.name}
                canRemove={isCreator && quiz.creator_name !== p.name}
                removing={removingId === p.id}
                onRemove={() => handleRemoveParticipant(p.id)}
              />
            ))}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-3 flex-wrap justify-center">
          {/* Compartilhar — visible for all */}
          <div className="relative">
            <button
              onClick={() => setShareOpen(v => !v)}
              className="flex items-center gap-2 border bg-card text-foreground font-bold cursor-pointer hover:bg-muted transition-colors rounded-full"
              style={{ height: 48, padding: '0 22px', fontSize: 14, fontFamily: 'inherit' }}
            >
              <Share2 className="h-4 w-4" />
              Compartilhar
            </button>
            {shareOpen && (
              <ShareMenu
                joinCode={quiz.join_code ?? ''}
                quizName={quiz.name}
                quizUrl={quiz.join_code ? joinUrl(quiz.join_code) : ''}
                onCopy={() => { copyCode(quiz.join_code ?? ''); setShareOpen(false); }}
                onClose={() => setShareOpen(false)}
              />
            )}
          </div>

          {/* Entrar na Partida — quiz active */}
          {isActive && (
            <button
              onClick={() => router.push(`/meus-quizzes/${id}/jogar`)}
              className="flex items-center gap-2.5 rounded-full border-none text-white font-extrabold cursor-pointer transition-all"
              style={{
                height: 52,
                padding: '0 32px',
                fontSize: 15,
                fontFamily: 'inherit',
                background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))',
                boxShadow: '0 8px 24px hsl(var(--primary) / 0.3)',
              }}
            >
              <Play className="h-[18px] w-[18px] fill-current" />
              Entrar na Partida
            </button>
          )}

          {/* Iniciar Partida — creator only, status waiting */}
          {isCreator && !isActive && (
            <button
              onClick={handleStart}
              disabled={!canStart || starting}
              className={cn(
                'flex items-center gap-2.5 rounded-full border-none text-white font-extrabold transition-all',
                canStart && !starting ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-50',
              )}
              style={{
                height: 52,
                padding: '0 32px',
                fontSize: 15,
                fontFamily: 'inherit',
                background: 'var(--gradient-brand, linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent, var(--primary)))))',
                boxShadow: '0 8px 24px hsl(var(--primary) / 0.3)',
              }}
            >
              {starting
                ? <Loader2 className="h-5 w-5 animate-spin" />
                : <Play className="h-[18px] w-[18px] fill-current" />}
              Iniciar Partida
            </button>
          )}

          {/* Cancelar Quiz — creator only, not active */}
          {isCreator && !isActive && (
            <button
              onClick={() => setConfirmCancelOpen(true)}
              disabled={cancelling}
              className="flex items-center gap-2 rounded-full font-bold cursor-pointer transition-colors disabled:opacity-50"
              style={{
                height: 48,
                padding: '0 22px',
                fontSize: 14,
                fontFamily: 'inherit',
                border: '1px solid hsl(var(--destructive) / 0.4)',
                background: 'hsl(var(--destructive) / 0.08)',
                color: 'hsl(var(--destructive))',
              }}
            >
              {cancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
              Cancelar Quiz
            </button>
          )}
        </div>

        <AlertDialog open={confirmCancelOpen} onOpenChange={o => { if (!cancelling) setConfirmCancelOpen(o); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancelar quiz?</AlertDialogTitle>
              <AlertDialogDescription>
                Todos os participantes saem da sala e o quiz não poderá ser iniciado novamente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cancelling}>Voltar</AlertDialogCancel>
              <AlertDialogAction
                onClick={e => { e.preventDefault(); handleCancel(); }}
                disabled={cancelling}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {cancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cancelar quiz'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

      </div>
    </Layout>
  );
}

/* ── Share menu ───────────────────────────────────────────────────────────── */
function ShareMenu({ joinCode, quizName, quizUrl, onCopy, onClose }: {
  joinCode: string;
  quizName: string;
  quizUrl: string;
  onCopy: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const message = `🎮 Você foi convidado para o quiz ao vivo "${quizName}" no NexusIA!\n\n📌 PIN de acesso: ${joinCode}\n🔗 Link direto: ${quizUrl}\n\nVocê pode entrar pelo PIN ou clicando no link acima. Nos vemos lá!`;
  const encodedMsg = encodeURIComponent(message);

  const options = [
    {
      label: 'WhatsApp',
      color: '#25D366',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
          <path d="M12 0C5.373 0 0 5.373 0 12c0 2.117.549 4.103 1.51 5.832L.057 23.25l5.563-1.459A11.932 11.932 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.794 9.794 0 0 1-5.001-1.373l-.359-.213-3.3.866.878-3.21-.233-.371A9.799 9.799 0 0 1 2.182 12C2.182 6.566 6.566 2.182 12 2.182S21.818 6.566 21.818 12 17.434 21.818 12 21.818z"/>
        </svg>
      ),
      href: `https://wa.me/?text=${encodedMsg}`,
    },
    {
      label: 'Telegram',
      color: '#229ED9',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
        </svg>
      ),
      href: `https://t.me/share/url?url=${encodeURIComponent(quizUrl)}&text=${encodedMsg}`,
    },
    {
      label: 'E-mail',
      color: '#EA4335',
      icon: <Mail size={18} />,
      href: `mailto:?subject=${encodeURIComponent('Quiz ao vivo - NexusIA')}&body=${encodedMsg}`,
    },
    {
      label: 'SMS',
      color: '#6366f1',
      icon: <MessageCircle size={18} />,
      href: `sms:?body=${encodedMsg}`,
    },
  ];

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="absolute bottom-[calc(100%+8px)] left-0 z-50 border bg-card shadow-xl rounded-[16px] overflow-hidden"
      style={{ minWidth: 210 }}
    >
      <p className="text-[11px] text-muted-foreground font-semibold uppercase px-4 pt-3 pb-1.5" style={{ letterSpacing: '0.07em' }}>
        Compartilhar via
      </p>
      {options.map(opt => (
        <a
          key={opt.label}
          href={opt.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors text-foreground"
          style={{ fontSize: 14, fontWeight: 600, textDecoration: 'none' }}
        >
          <span style={{ color: opt.color }}>{opt.icon}</span>
          {opt.label}
        </a>
      ))}
      <div className="border-t mx-3 my-1" />
      <button
        onClick={onCopy}
        className="flex items-center gap-3 px-4 py-2.5 w-full hover:bg-muted transition-colors text-foreground rounded-b-[16px]"
        style={{ fontSize: 14, fontWeight: 600, fontFamily: 'inherit', background: 'transparent', border: 'none', cursor: 'pointer' }}
      >
        <Copy size={18} className="text-muted-foreground" />
        Copiar PIN
      </button>
    </div>
  );
}

/* ── Participant card ─────────────────────────────────────────────────────── */
function ParticipantCard({ participant, isCurrentUser, isCreatorOfQuiz, canRemove, removing, onRemove }: {
  participant: QuizParticipant;
  isCurrentUser: boolean;
  isCreatorOfQuiz: boolean;
  canRemove: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  const color = getAvatarColor(participant.name);

  return (
    <div
      className={cn(
        'we-pop relative flex flex-col items-center gap-2 rounded-[14px] border bg-card shadow-sm group transition-shadow hover:shadow-md',
        isCurrentUser && 'border-primary/50 bg-primary/5',
      )}
      style={{ padding: '16px 10px' }}
    >
      {/* Remove button */}
      {canRemove && (
        <button
          onClick={onRemove}
          disabled={removing}
          title="Remover participante"
          className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive disabled:opacity-50"
        >
          {removing ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserX className="h-3 w-3" />}
        </button>
      )}

      {/* Avatar */}
      <div
        className="rounded-full flex items-center justify-center overflow-hidden shrink-0"
        style={{ width: 40, height: 40, background: color }}
      >
        {participant.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={participant.avatar_url} alt={participant.name} className="w-full h-full object-cover" />
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" />
          </svg>
        )}
      </div>

      {/* Name */}
      <span
        className="font-semibold text-foreground text-center truncate w-full"
        style={{ fontSize: 12.5, maxWidth: '100%' }}
      >
        {participant.name}
        {isCurrentUser && <span className="block text-[10px] text-primary">(você)</span>}
      </span>

      {/* Creator badge */}
      {isCreatorOfQuiz && (
        <span className="text-[10px] text-yellow-500 font-bold">Criador</span>
      )}
    </div>
  );
}
