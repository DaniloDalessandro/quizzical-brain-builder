'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ColumnDef } from '@tanstack/react-table';
import Layout from '@/components/layout/Layout';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Lock,
  Loader2,
  Mail,
  MoreHorizontal,
  RefreshCw,
  Search,
  Send,
  TrendingUp,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';

/* ─── CSS animations ─────────────────────────────────────────────────────── */

const ANIM_STYLES = `
  @keyframes iv-blink {
    0%,80%,100% { ry:5.5; }
    88%,94%     { ry:0.8; }
  }
  @keyframes iv-float {
    0%,100% { transform:translateY(0px); }
    50%     { transform:translateY(-8px); }
  }
  @keyframes iv-beckon {
    0%,100% { transform:rotate(0deg);   }
    20%     { transform:rotate(-24deg); }
    45%     { transform:rotate(-20deg); }
    55%     { transform:rotate(-20deg); }
    80%     { transform:rotate(-6deg);  }
  }
  @keyframes iv-wrist {
    0%,100% { transform:rotate(0deg);   }
    30%     { transform:rotate(-28deg); }
    60%     { transform:rotate(-28deg); }
    90%     { transform:rotate(-6deg);  }
  }
  @keyframes iv-glow {
    0%,100% { opacity:.35; }
    50%     { opacity:.85; }
  }
  @keyframes iv-think {
    0%   { opacity:0;   transform:translateY(0px)   scale(.4); }
    14%  { opacity:1;   transform:translateY(-14px) scale(1);  }
    76%  { opacity:.7;  transform:translateY(-56px) scale(.9); }
    100% { opacity:0;   transform:translateY(-74px) scale(.55);}
  }
  @keyframes iv-in {
    from { opacity:0; transform:translateX(8px); }
    to   { opacity:1; transform:translateX(0);   }
  }
  @keyframes iv-badge-pulse {
    0%,100% { box-shadow:0 0 0 0 rgba(124,58,237,0);   border-color:rgba(124,58,237,0.28); }
    50%     { box-shadow:0 0 0 6px rgba(124,58,237,0.10), 0 0 22px rgba(124,58,237,0.18); border-color:rgba(124,58,237,0.72); }
  }
  @keyframes iv-badge-text {
    0%,100% { opacity:1;   transform:scale(1);    }
    50%     { opacity:.82; transform:scale(1.04); }
  }
  @keyframes iv-badge-dot {
    0%,100% { transform:scale(1);   opacity:.5; }
    50%     { transform:scale(1.5); opacity:1;  }
  }
  .iv-eye-l    { animation:iv-blink 4.5s 0s    infinite; transform-box:fill-box; transform-origin:center; }
  .iv-eye-r    { animation:iv-blink 4.5s 0.15s infinite; transform-box:fill-box; transform-origin:center; }
  .iv-avatar   { animation:iv-float       4s ease-in-out infinite; }
  .iv-arm      { animation:iv-beckon    2.6s ease-in-out infinite; transform-box:fill-box; transform-origin:156px 178px; }
  .iv-wrist    { animation:iv-wrist     2.6s ease-in-out infinite; transform-box:fill-box; transform-origin:220px 182px; }
  .iv-glow     { animation:iv-glow      2.5s ease-in-out infinite; }
  .iv-in       { animation:iv-in         .2s ease both; }
  .iv-badge    { animation:iv-badge-pulse 2s ease-in-out infinite; }
  .iv-badge-tx { animation:iv-badge-text  2s ease-in-out infinite; }
  .iv-badge-dt { animation:iv-badge-dot   2s ease-in-out infinite; }
`;

/* ─── Thinking Bubbles ───────────────────────────────────────────────────── */

const THINK_BUBBLES = [
  { x: '6%',  delay: '0s',    dur: '11s', sym: '\u2709'  },
  { x: '24%', delay: '1.6s',  dur: '12s', sym: '@'       },
  { x: '46%', delay: '3.2s',  dur: '10s', sym: '\u2713'  },
  { x: '64%', delay: '4.8s',  dur: '11s', sym: '\u2605'  },
  { x: '80%', delay: '6.4s',  dur: '12s', sym: '\u2192'  },
  { x: '15%', delay: '8.0s',  dur: '11s', sym: '+'       },
  { x: '54%', delay: '9.6s',  dur: '10s', sym: '\u25C6'  },
  { x: '72%', delay: '11.2s', dur: '12s', sym: '\u2606'  },
];

function ThinkingBubbles() {
  return (
    <div className="relative w-full shrink-0 pointer-events-none" style={{ height: 80 }}>
      {THINK_BUBBLES.map((b, i) => (
        <div key={i} className="absolute bottom-0 flex items-center justify-center rounded-full select-none"
          style={{
            left: b.x, width: 28, height: 28, fontSize: 11, fontWeight: 700,
            background: 'rgba(124,58,237,0.12)',
            border: '1px solid rgba(124,58,237,0.28)',
            color: 'rgb(139,92,246)',
            animation: `iv-think ${b.dur} ${b.delay} infinite ease-in-out`,
          }}>
          {b.sym}
        </div>
      ))}
    </div>
  );
}

/* ─── Invite Badge ───────────────────────────────────────────────────────── */

function InviteBadge() {
  return (
    <div className="flex items-center shrink-0">
      {/* speech-bubble tail pointing left */}
      <div style={{
        width: 0, height: 0,
        borderTop: '8px solid transparent',
        borderBottom: '8px solid transparent',
        borderRight: '9px solid rgba(124,58,237,0.28)',
        flexShrink: 0,
      }} />
      <div className="iv-badge rounded-2xl rounded-tl-none border-2 px-4 py-3 text-center"
        style={{ minWidth: 88, borderColor: 'rgba(124,58,237,0.28)', background: 'rgba(124,58,237,0.07)' }}>
        <p className="iv-badge-tx text-base font-black text-violet-600 dark:text-violet-400 leading-none tracking-tight">
          Participe!
        </p>
        <p className="text-[10px] text-muted-foreground mt-1 leading-none">do simulado</p>
        <div className="mt-2.5 flex items-center justify-center gap-1">
          <span className="iv-badge-dt w-1.5 h-1.5 rounded-full bg-violet-500 inline-block" />
          <span className="iv-badge-dt w-1.5 h-1.5 rounded-full bg-violet-500 inline-block" style={{ animationDelay: '.3s' }} />
          <span className="iv-badge-dt w-1.5 h-1.5 rounded-full bg-violet-500 inline-block" style={{ animationDelay: '.6s' }} />
        </div>
      </div>
    </div>
  );
}

/* ─── Professor Avatar (beckoning) ──────────────────────────────────────── */

function ProfessorAvatar({ size = 160 }: { size?: number }) {
  return (
    <svg viewBox="0 0 240 270" xmlns="http://www.w3.org/2000/svg"
      className="iv-avatar drop-shadow-xl overflow-visible"
      style={{ width: size, height: 'auto' }}>
      <defs>
        <radialGradient id="ivGlow" cx="50%" cy="45%" r="50%">
          <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#7c3aed" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ivSkin" cx="45%" cy="35%" r="60%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="100%" stopColor="#fde68a" />
        </radialGradient>
      </defs>

      {/* glow */}
      <ellipse cx="100" cy="125" rx="85" ry="100" fill="url(#ivGlow)" />

      {/* mortarboard */}
      <rect x="46" y="26" width="78" height="11" rx="5" fill="#1e1b4b" />
      <rect x="62" y="37" width="46" height="18" rx="5" fill="#1e1b4b" />
      <rect x="78" y="19" width="14" height="14" rx="4" fill="#1e1b4b" />
      <line x1="124" y1="32" x2="134" y2="54" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="135" cy="59" r="5" fill="#f59e0b" />
      <line x1="135" y1="64" x2="133" y2="72" stroke="#f59e0b" strokeWidth="2" />
      <line x1="135" y1="64" x2="137" y2="73" stroke="#f59e0b" strokeWidth="2" />

      {/* head */}
      <ellipse cx="100" cy="88" rx="36" ry="38" fill="url(#ivSkin)" />
      <circle cx="85"  cy="86" r="13" fill="rgba(255,255,255,0.45)" stroke="#374151" strokeWidth="2.5" />
      <circle cx="115" cy="86" r="13" fill="rgba(255,255,255,0.45)" stroke="#374151" strokeWidth="2.5" />
      <line x1="98" y1="86" x2="102" y2="86" stroke="#374151" strokeWidth="2.5" />
      <line x1="59" y1="82" x2="72"  y2="86" stroke="#374151" strokeWidth="2" strokeLinecap="round" />
      <line x1="128" y1="86" x2="141" y2="82" stroke="#374151" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="85"  cy="86" rx="4.5" ry="5.5" fill="#1e293b" className="iv-eye-l" />
      <ellipse cx="115" cy="86" rx="4.5" ry="5.5" fill="#1e293b" className="iv-eye-r" />
      <circle cx="87"  cy="84" r="1.6" fill="white" opacity="0.85" />
      <circle cx="117" cy="84" r="1.6" fill="white" opacity="0.85" />
      <path d="M73 74 Q85 70 97 74"   stroke="#374151" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M103 74 Q115 70 127 74" stroke="#374151" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* smile */}
      <path d="M86 106 Q100 118 114 106" stroke="#92400e" strokeWidth="2.5" fill="none" strokeLinecap="round" />

      {/* neck + body */}
      <rect x="90" y="122" width="20" height="14" rx="6" fill="#fde68a" />
      <path d="M85 135 L100 150 L115 135 L119 128 L100 132 L81 128 Z" fill="white" />
      <path d="M22 268 Q20 188 48 172 L100 178 L152 172 Q180 188 178 268 Z" fill="#4338ca" />
      <path d="M48 172 L60 165 L81 128 Z" fill="#3730a3" />
      <path d="M119 128 L140 165 L152 172 Z" fill="#3730a3" />
      <path d="M100 150 L94 180 L100 186 L106 180 Z" fill="#7c3aed" />
      <path d="M94 180 L100 186 L106 180 L100 200 Z" fill="#5b21b6" />

      {/* left arm (static) */}
      <path d="M44 178 Q30 195 24 220" stroke="#4338ca" strokeWidth="22" strokeLinecap="round" fill="none" />
      <ellipse cx="23" cy="224" rx="13" ry="11" fill="#fde68a" />

      {/* right arm - beckoning (extends forward/right) */}
      <g className="iv-arm">
        <path d="M156 178 Q182 180 204 178 Q216 177 224 172"
          stroke="#4338ca" strokeWidth="22" strokeLinecap="round" fill="none" />
        {/* hand */}
        <ellipse cx="226" cy="170" rx="14" ry="12" fill="#fde68a" />
        {/* beckoning finger group */}
        <g className="iv-wrist">
          <path d="M232 162 Q240 157 238 165 Q236 173 228 169" stroke="#92400e" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M228 169 Q234 163 232 162" stroke="#fde68a" strokeWidth="8" fill="none" strokeLinecap="round" />
          {/* glow dot on fingertip */}
          <circle cx="238" cy="162" r="4.5" fill="#7c3aed" className="iv-glow" />
        </g>
      </g>
    </svg>
  );
}

/* ─── Types ──────────────────────────────────────────────────────────────── */

type InviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired' | 'cancelled';

interface Invite {
  id: string;
  email: string;
  status: InviteStatus;
  created_at: string;
  accepted_at: string | null;
  creator_name: string;
}

interface QuizBasic {
  id: string;
  title: string;
  status?: string;
  visibility?: string;
}


/* ─── Constants ─────────────────────────────────────────────────────────── */

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STATUS_LABEL: Record<InviteStatus, string> = {
  pending:   'Pendente',
  accepted:  'Aceito',
  declined:  'Recusado',
  revoked:   'Cancelado',
  expired:   'Expirado',
  cancelled: 'Cancelado',
};

const STATUS_BADGE: Record<InviteStatus, string> = {
  pending:   'bg-amber-500/15 text-amber-600 border-amber-500/25',
  accepted:  'bg-emerald-500/15 text-emerald-600 border-emerald-500/25',
  declined:  'bg-red-500/15 text-red-500 border-red-500/25',
  revoked:   'bg-muted text-muted-foreground border-border',
  expired:   'bg-muted text-muted-foreground border-border',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

const STATUS_FILTER_OPTIONS = [
  { value: 'accepted',  label: 'Aceito'    },
  { value: 'pending',   label: 'Pendente'  },
  { value: 'expired',   label: 'Expirado'  },
  { value: 'cancelled', label: 'Cancelado' },
];

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function fmtDate(s: string | null | undefined) {
  if (!s) return '-';
  return new Date(s).toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

/* ─── Status badge ──────────────────────────────────────────────────────── */

function StatusBadge({ status }: { status: InviteStatus }) {
  return (
    <Badge variant="outline" className={cn('text-[10px] font-semibold shrink-0 whitespace-nowrap', STATUS_BADGE[status])}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/* ─── Invite Actions Dropdown ───────────────────────────────────────────── */

function InviteActions({
  invite, onResend, onCancel, onDelete, busy,
}: {
  invite: Invite; onResend: () => void; onCancel: () => void; onDelete: () => void; busy: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-lg" disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MoreHorizontal className="h-3.5 w-3.5" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem className="gap-2 cursor-pointer text-sm" onSelect={onResend}>
          <Send className="h-3.5 w-3.5 text-muted-foreground" />Reenviar
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 cursor-pointer text-sm" onSelect={() => {
          navigator.clipboard.writeText(invite.id);
          toast.success('Copiado!', { description: 'ID do convite copiado.' });
        }}>
          <Copy className="h-3.5 w-3.5 text-muted-foreground" />Copiar Link
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {invite.status === 'pending' && (
          <DropdownMenuItem className="gap-2 cursor-pointer text-sm text-destructive focus:text-destructive" onSelect={onCancel}>
            <UserMinus className="h-3.5 w-3.5" />Cancelar
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="gap-2 cursor-pointer text-sm text-destructive focus:text-destructive" onSelect={onDelete}>
          <Trash2 className="h-3.5 w-3.5" />Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ─── Delete Confirm Dialog ─────────────────────────────────────────────── */

function DeleteConfirmDialog({
  invite, open, onClose, onConfirm, busy,
}: {
  invite: Invite | null; open: boolean; onClose: () => void; onConfirm: () => void; busy: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <div className="w-8 h-8 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0">
              <Trash2 className="h-4 w-4 text-destructive" />
            </div>
            Excluir convite
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Tem certeza que deseja excluir o convite para{' '}
          <span className="font-semibold text-foreground">{invite?.email}</span>?
          Esta ação não pode ser desfeita.
        </p>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button size="sm" variant="destructive" className="gap-1.5" onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Types do autocomplete ──────────────────────────────────────────────── */

interface UserResult {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
}

interface InviteeEntry {
  email: string;
  name?: string;
  avatar_url?: string | null;
  is_registered: boolean;
}

/* ─── Send Invites Dialog ────────────────────────────────────────────────── */

function AvatarCircle({ name, email, avatarUrl, size = 32 }: {
  name?: string; email: string; avatarUrl?: string | null; size?: number;
}) {
  const initials = name
    ? name.split(' ').filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase()
    : email[0].toUpperCase();
  return (
    <div className="shrink-0 rounded-full bg-violet-500/15 flex items-center justify-center overflow-hidden font-bold text-violet-600"
      style={{ width: size, height: size, fontSize: size * 0.35 }}>
      {avatarUrl
        ? <img src={avatarUrl} alt={name || email} className="w-full h-full object-cover" />
        : initials}
    </div>
  );
}

function SendInvitesDialogFull({
  open, onClose, onSent, quizId, existingEmails,
}: {
  open: boolean; onClose: () => void; onSent: () => void; quizId: string; existingEmails: string[];
}) {
  const inputRef     = useRef<HTMLInputElement>(null);
  const dropdownRef  = useRef<HTMLDivElement>(null);

  const [query,       setQuery]       = useState('');
  const [suggestions, setSuggestions] = useState<UserResult[]>([]);
  const [searching,   setSearching]   = useState(false);
  const [activeIdx,   setActiveIdx]   = useState(-1);
  const [invitees,    setInvitees]    = useState<InviteeEntry[]>([]);
  const [sending,     setSending]     = useState(false);

  // busca de usuários com debounce
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); setActiveIdx(-1); return; }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`${API}/simulados/users/search/?q=${encodeURIComponent(q)}`, { credentials: 'include' });
        if (res.ok) setSuggestions(await res.json());
      } catch { /* ignore */ }
      finally { setSearching(false); }
    }, 280);
    return () => clearTimeout(t);
  }, [query, open]);

  // reseta ao abrir/fechar
  useEffect(() => {
    if (!open) { setQuery(''); setSuggestions([]); setInvitees([]); setActiveIdx(-1); }
    else setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const alreadySet = useMemo(
    () => new Set([...existingEmails, ...invitees.map(i => i.email)]),
    [existingEmails, invitees],
  );

  // email digitado manualmente, não vindo de sugestão
  const rawEmail = query.trim().toLowerCase();
  const showRaw  = EMAIL_RX.test(rawEmail) && !alreadySet.has(rawEmail);

  // total de itens do dropdown: sugestões filtradas + entrada manual opcional
  const filteredSuggestions = suggestions.filter(s => !alreadySet.has(s.email));
  const dropdownItems = filteredSuggestions.length + (showRaw ? 1 : 0);

  function addEntry(entry: InviteeEntry) {
    if (alreadySet.has(entry.email)) return;
    setInvitees(prev => [...prev, entry]);
    setQuery(''); setSuggestions([]); setActiveIdx(-1);
    inputRef.current?.focus();
  }

  function addFromSuggestion(s: UserResult) {
    addEntry({ email: s.email, name: s.full_name, avatar_url: s.avatar_url, is_registered: true });
  }

  function addRaw() {
    if (!showRaw) return;
    addEntry({ email: rawEmail, is_registered: false });
  }

  function removeInvitee(email: string) {
    setInvitees(prev => prev.filter(i => i.email !== email));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (dropdownItems > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, dropdownItems - 1)); return; }
      if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); return; }
    }
    if (e.key === 'Escape') { setSuggestions([]); setActiveIdx(-1); return; }
    if (e.key === 'Enter' || e.key === 'Tab' || e.key === ',') {
      e.preventDefault();
      if (activeIdx >= 0 && activeIdx < filteredSuggestions.length) {
        addFromSuggestion(filteredSuggestions[activeIdx]);
      } else if (activeIdx === filteredSuggestions.length && showRaw) {
        addRaw();
      } else if (showRaw) {
        addRaw();
      }
      return;
    }
    if (e.key === 'Backspace' && !query && invitees.length > 0) {
      removeInvitee(invitees[invitees.length - 1].email);
    }
  }

  async function handleSend() {
    if (!invitees.length || sending) return;
    setSending(true);
    const results = await Promise.allSettled(
      invitees.map(({ email }) =>
        fetch(`${API}/simulados/${quizId}/invites/`, {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }).then(async res => {
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail ?? 'Erro');
          return email;
        }),
      ),
    );
    const sent     = results.filter(r => r.status === 'fulfilled').length;
    const failed   = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
    const alreadyN = failed.filter(r => String(r.reason).toLowerCase().includes('já')).length;
    const errCount = failed.length - alreadyN;
    const parts: string[] = [];
    if (sent)     parts.push(`${sent} enviado${sent !== 1 ? 's' : ''}`);
    if (alreadyN) parts.push(`${alreadyN} já convidado${alreadyN !== 1 ? 's' : ''}`);
    if (errCount) parts.push(`${errCount} erro${errCount !== 1 ? 's' : ''}`);
    if (sent > 0)      toast.success('Convites enviados', { description: parts.join(' · ') });
    else if (alreadyN) toast.warning('Já convidados',     { description: parts.join(' · ') });
    else               toast.error('Falha ao enviar',     { description: parts.join(' · ') });
    setSending(false);
    onClose(); onSent();
  }

  const registeredCount = invitees.filter(i => i.is_registered).length;
  const newCount        = invitees.filter(i => !i.is_registered).length;
  const showDropdown    = (filteredSuggestions.length > 0 || showRaw || searching) && query.trim().length >= 2;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg p-0 overflow-visible">

        <DialogHeader className="px-5 pt-5 pb-4 border-b">
          <DialogTitle className="flex items-center gap-2.5 text-base">
            <div className="w-8 h-8 rounded-xl bg-violet-500/10 flex items-center justify-center shrink-0">
              <UserPlus className="h-4 w-4 text-violet-600" />
            </div>
            <div>
              Enviar Convites
              <p className="text-[11px] font-normal text-muted-foreground mt-0.5 leading-none">
                Usuários cadastrados recebem notificação · Novos recebem e-mail com link de cadastro
              </p>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="px-4 pt-4 pb-2 space-y-3">

          {/* ── Campo de busca + chips ── */}
          <div className="relative">
            <div
              className="min-h-[44px] flex flex-wrap gap-1.5 items-center px-3 py-2 rounded-xl border border-border bg-muted/30 focus-within:border-violet-400 focus-within:ring-1 focus-within:ring-violet-400/20 transition-all cursor-text"
              onClick={() => inputRef.current?.focus()}
            >
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />

              {/* chips dos selecionados */}
              {invitees.map(inv => (
                <span key={inv.email}
                  className={cn(
                    'inline-flex items-center gap-1.5 text-xs font-medium pl-1 pr-1 py-0.5 rounded-full border transition-all',
                    inv.is_registered
                      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400'
                      : 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400',
                  )}>
                  <AvatarCircle email={inv.email} name={inv.name} avatarUrl={inv.avatar_url} size={18} />
                  <span className="max-w-[140px] truncate">{inv.name || inv.email}</span>
                  <span className={cn(
                    'text-[9px] font-bold px-1 py-px rounded-full',
                    inv.is_registered ? 'bg-emerald-500/20' : 'bg-amber-500/20',
                  )}>
                    {inv.is_registered ? 'Cadastrado' : 'Novo'}
                  </span>
                  <button onClick={e => { e.stopPropagation(); removeInvitee(inv.email); }}
                    className="rounded-full hover:bg-black/10 p-px ml-0.5">
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}

              <input
                ref={inputRef}
                value={query}
                onChange={e => { setQuery(e.target.value); setActiveIdx(-1); }}
                onKeyDown={handleKeyDown}
                placeholder={invitees.length ? '' : 'Buscar por nome ou e-mail...'}
                className="flex-1 min-w-[160px] bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
              />
              {searching && <Loader2 className="h-3.5 w-3.5 text-muted-foreground animate-spin shrink-0" />}
            </div>

            {/* ── Dropdown de sugestões ── */}
            {showDropdown && (
              <div ref={dropdownRef}
                className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-xl shadow-lg overflow-hidden">
                <ScrollArea className="max-h-52">
                  {filteredSuggestions.map((s, idx) => (
                    <button key={s.id} onMouseDown={e => { e.preventDefault(); addFromSuggestion(s); }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 transition-colors',
                        activeIdx === idx && 'bg-muted/60',
                      )}>
                      <AvatarCircle email={s.email} name={s.full_name} avatarUrl={s.avatar_url} size={32} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate leading-none">{s.full_name}</p>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{s.email}</p>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600">
                        Cadastrado
                      </span>
                    </button>
                  ))}

                  {showRaw && (
                    <button onMouseDown={e => { e.preventDefault(); addRaw(); }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 transition-colors border-t border-border/50',
                        activeIdx === filteredSuggestions.length && 'bg-muted/60',
                      )}>
                      <div className="w-8 h-8 rounded-full border-2 border-dashed border-amber-400/50 bg-amber-500/10 flex items-center justify-center shrink-0">
                        <Mail className="h-3.5 w-3.5 text-amber-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate leading-none">{rawEmail}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Convidar como novo usuário</p>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                        Novo
                      </span>
                    </button>
                  )}

                  {!searching && filteredSuggestions.length === 0 && !showRaw && (
                    <div className="px-4 py-5 text-center text-xs text-muted-foreground">
                      Nenhum usuário encontrado. Digite um e-mail válido para convidar.
                    </div>
                  )}
                </ScrollArea>
              </div>
            )}
          </div>

          {/* ── Resumo dos selecionados ── */}
          {invitees.length > 0 && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground px-1">
              <span className="font-semibold text-foreground">{invitees.length} selecionado{invitees.length !== 1 ? 's' : ''}</span>
              {registeredCount > 0 && (
                <span className="flex items-center gap-1 text-emerald-600">
                  <CheckCircle2 className="h-3 w-3" />
                  {registeredCount} cadastrado{registeredCount !== 1 ? 's' : ''}
                </span>
              )}
              {newCount > 0 && (
                <span className="flex items-center gap-1 text-amber-600">
                  <Mail className="h-3 w-3" />
                  {newCount} novo{newCount !== 1 ? 's' : ''}
                </span>
              )}
              <button onClick={() => setInvitees([])} className="ml-auto hover:text-destructive transition-colors text-[10px]">
                Limpar tudo
              </button>
            </div>
          )}

          {/* ── Info sobre o que acontece ── */}
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-emerald-500/6 border border-emerald-500/20">
              <CheckCircle2 className="h-3 w-3 text-emerald-500 mt-0.5 shrink-0" />
              <span className="text-muted-foreground leading-tight">
                <span className="font-semibold text-emerald-600">Cadastrado</span>: notificação interna + e-mail imediato
              </span>
            </div>
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/6 border border-amber-500/20">
              <Mail className="h-3 w-3 text-amber-500 mt-0.5 shrink-0" />
              <span className="text-muted-foreground leading-tight">
                <span className="font-semibold text-amber-600">Novo</span>: e-mail com link "Criar Conta e Participar"
              </span>
            </div>
          </div>

        </div>

        <DialogFooter className="px-5 py-4 border-t gap-2 sm:gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={sending}>Cancelar</Button>
          <Button size="sm" className="gap-1.5 bg-violet-600 hover:bg-violet-700 text-white"
            disabled={!invitees.length || sending} onClick={handleSend}>
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {invitees.length > 0 ? `Enviar ${invitees.length} convite${invitees.length !== 1 ? 's' : ''}` : 'Enviar Convites'}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

export default function InvitesPage() {
  const params  = useParams();
  const router  = useRouter();
  const quizId  = params.id as string;

  useEffect(() => { document.title = 'NexusIA | Convites do Simulado'; }, []);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const [quiz,       setQuiz]       = useState<QuizBasic | null>(null);
  const [invites,    setInvites]    = useState<Invite[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [pageIndex,    setPageIndex]    = useState(0);

  const [sendOpen,     setSendOpen]     = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Invite | null>(null);
  const [busyId,       setBusyId]       = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const [qRes, iRes] = await Promise.all([
        fetch(`${API}/simulados/${quizId}/`,         { credentials: 'include' }),
        fetch(`${API}/simulados/${quizId}/invites/`, { credentials: 'include' }),
      ]);
      if (qRes.ok) setQuiz(await qRes.json());
      if (iRes.ok) setInvites(await iRes.json());
    } catch { toast.error('Erro ao carregar dados'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [quizId]);

  useEffect(() => { loadData(); }, [loadData]);

  const filtered = useMemo(() =>
    statusFilter === 'all' ? invites : invites.filter(inv => inv.status === statusFilter),
  [invites, statusFilter]);

  useEffect(() => { setPageIndex(0); }, [statusFilter]);

  /* ── columns ─────────────────────────────────────────────────────── */
  const columns = useMemo<ColumnDef<Invite>[]>(() => [
    {
      accessorKey: 'email',
      header: 'E-mail',
      meta: { label: 'E-mail' },
      enableSorting: true,
      cell: ({ row }) => (
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-violet-500/10 flex items-center justify-center text-[10px] font-bold text-violet-600 shrink-0">
            {row.original.email[0].toUpperCase()}
          </div>
          <span className="text-sm font-medium">{row.original.email}</span>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      meta: {
        label: 'Status',
        filterable: true,
        filterType: 'select',
        filterOptions: STATUS_FILTER_OPTIONS,
      },
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'created_at',
      header: 'Convidado em',
      enableSorting: true,
      meta: { label: 'Convidado em' },
      cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.created_at)}</span>,
    },
    {
      accessorKey: 'accepted_at',
      header: 'Aceito em',
      enableSorting: true,
      meta: { label: 'Aceito em' },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.accepted_at ? fmtDate(row.original.accepted_at) : <span className="opacity-30">-</span>}
        </span>
      ),
    },
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <InviteActions
            invite={row.original}
            busy={busyId === row.original.id}
            onResend={() => resendInvite(row.original)}
            onCancel={() => cancelInvite(row.original)}
            onDelete={() => setDeleteTarget(row.original)}
          />
        </div>
      ),
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [busyId]);

  const totalCount    = invites.length;
  const acceptedCount = invites.filter(i => i.status === 'accepted').length;
  const pendingCount  = invites.filter(i => i.status === 'pending').length;
  const acceptRate    = totalCount > 0 ? Math.round((acceptedCount / totalCount) * 100) : 0;

  const resendInvite = async (invite: Invite) => {
    setBusyId(invite.id);
    try {
      const res  = await fetch(`${API}/simulados/${quizId}/invites/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: invite.email }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = body.detail ?? body.email?.[0] ?? 'Erro ao reenviar';
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('já')) {
          toast.warning('Convite já enviado', { description: `${invite.email} já possui um convite ativo.` });
        } else throw new Error(msg);
      } else {
        toast.success('Convite reenviado!', { description: `E-mail enviado para ${invite.email}.` });
        await loadData(true);
      }
    } catch (err: any) { toast.error('Erro', { description: err.message }); }
    finally { setBusyId(null); }
  };

  const cancelInvite = async (invite: Invite) => {
    setBusyId(invite.id);
    try {
      const res = await fetch(`${API}/simulados/${quizId}/invites/${invite.id}/`, { method: 'DELETE', credentials: 'include' });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao cancelar convite.');
      setInvites(prev => prev.map(i => i.id === invite.id ? { ...i, status: 'cancelled' as InviteStatus } : i));
      toast.success('Convite cancelado', { description: `O convite para ${invite.email} foi cancelado.` });
    } catch (err: any) { toast.error('Erro', { description: err.message }); }
    finally { setBusyId(null); }
  };

  const deleteInvite = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`${API}/simulados/${quizId}/invites/${deleteTarget.id}/`, { method: 'DELETE', credentials: 'include' });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir convite.');
      setInvites(prev => prev.filter(i => i.id !== deleteTarget.id));
      toast.success('Convite excluído', { description: `Convite de ${deleteTarget.email} removido.` });
    } catch (err: any) { toast.error('Erro', { description: err.message }); }
    finally { setBusyId(null); setDeleteTarget(null); }
  };

  return (
    <Layout>
      <style>{ANIM_STYLES}</style>

      <div className="flex flex-col overflow-hidden h-full">

        {/* ══ TOP NAV BAR ══ */}
        <div className="shrink-0 border-b bg-background/95 backdrop-blur-md px-4 lg:px-6 py-2.5 flex items-center justify-between gap-4 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => router.push(`/simulados/${quizId}/informacoes`)}
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-muted transition-colors shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-sm">
              <Mail className="h-3.5 w-3.5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground leading-none">Convites</p>
              <p className="text-sm font-semibold truncate leading-tight mt-0.5">{quiz?.title ?? '...'}</p>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              {quiz?.status && (
                <span className={cn(
                  'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-lg border',
                  quiz.status === 'published'
                    ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-600 border-amber-500/25',
                )}>
                  <span className={cn('w-1.5 h-1.5 rounded-full', quiz.status === 'published' ? 'bg-emerald-500' : 'bg-amber-500')} />
                  {quiz.status === 'published' ? 'Publicado' : 'Rascunho'}
                </span>
              )}
              {quiz?.visibility && (
                <span className={cn(
                  'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-lg border',
                  quiz.visibility === 'public'
                    ? 'bg-sky-500/10 text-sky-600 border-sky-500/25'
                    : 'bg-muted text-muted-foreground border-border',
                )}>
                  {quiz.visibility === 'public' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {quiz.visibility === 'public' ? 'Público' : 'Privado'}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs"
              onClick={() => loadData(true)} disabled={refreshing || loading}>
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              <span className="hidden sm:inline">Atualizar</span>
            </Button>
            <Button size="sm" className="gap-1.5 h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white"
              onClick={() => setSendOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Enviar Convites</span>
            </Button>
          </div>
        </div>

        {/* ══ 2-COLUMN LAYOUT ══ */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-[30%_70%]">

          {/* ═══ LEFT: avatar + info ═══ */}
          <div className="hidden lg:flex flex-col overflow-hidden border-r border-border/50 bg-gradient-to-b from-violet-500/5 via-transparent to-transparent">
            <div className="flex flex-col items-center gap-4 px-5 py-5 h-full overflow-y-auto [&::-webkit-scrollbar]:hidden"
              style={{ scrollbarWidth: 'none' } as React.CSSProperties}>

              {/* bubbles above avatar */}
              <div className="shrink-0 w-full overflow-visible">
                <ThinkingBubbles />
              </div>

              {/* avatar + badge side by side */}
              <div className="shrink-0 flex items-center justify-center w-full gap-0 overflow-visible">
                <ProfessorAvatar size={120} />
                <InviteBadge />
              </div>

              {/* identity badge */}
              <div className="shrink-0 text-center">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20">
                  <div className="w-1.5 h-1.5 rounded-full bg-violet-500 iv-glow" />
                  <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">Prof. NexusIA</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">Chamando participantes</p>
              </div>

              {/* spacer - empurra os cards para baixo */}
              <div className="flex-1" />

              {/* stats grid */}
              <div className="shrink-0 w-full grid grid-cols-2 gap-2">
                {[
                  { label: 'Total',       value: String(totalCount),       icon: Mail,         color: 'text-violet-500',  bg: 'bg-violet-500/10'  },
                  { label: 'Aceitos',     value: String(acceptedCount),    icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
                  { label: 'Pendentes',   value: String(pendingCount),     icon: Clock,        color: 'text-amber-500',   bg: 'bg-amber-500/10'   },
                  { label: 'Taxa aceite', value: `${acceptRate}%`,         icon: TrendingUp,   color: 'text-blue-500',    bg: 'bg-blue-500/10'    },
                ].map(s => (
                  <div key={s.label} className={cn('rounded-xl border border-border/60 p-2.5 flex items-center gap-2', s.bg)}>
                    <div className={cn('w-6 h-6 rounded-lg flex items-center justify-center shrink-0', s.bg)}>
                      <s.icon className={cn('h-3 w-3', s.color)} />
                    </div>
                    <div className="min-w-0">
                      <p className={cn('text-sm font-bold tabular-nums leading-none', s.color)}>{loading ? '-' : s.value}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* action */}
              <div className="shrink-0 w-full mt-auto">
                <Button size="sm" className="gap-2 w-full h-9 bg-violet-600 hover:bg-violet-700 text-white"
                  onClick={() => setSendOpen(true)}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Enviar Convites
                </Button>
              </div>

            </div>
          </div>

          {/* ═══ RIGHT: invites DataTable ═══ */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            <DataTable
              columns={columns}
              data={filtered}
              title="Convites"
              totalCount={filtered.length}
              pageIndex={pageIndex}
              pageSize={20}
              onPageChange={setPageIndex}
              onFilterChange={(colId, value) => {
                if (colId === 'status') { setStatusFilter(value || 'all'); setPageIndex(0); }
              }}
              readOnly
              hideColumnsToggle
              rightContent={
                <span className="text-xs text-muted-foreground tabular-nums px-1">
                  <span className="font-semibold text-foreground">{totalCount}</span>{' '}
                  convite{totalCount !== 1 ? 's' : ''} enviado{totalCount !== 1 ? 's' : ''}
                </span>
              }
            />
          </div>
        </div>
      </div>

      <SendInvitesDialogFull
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        onSent={() => loadData(true)}
        quizId={quizId}
        existingEmails={invites.map(i => i.email)}
      />

      <DeleteConfirmDialog
        invite={deleteTarget}
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteInvite}
        busy={busyId === deleteTarget?.id}
      />
    </Layout>
  );
}
