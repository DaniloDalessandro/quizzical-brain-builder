'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Mail, Search, Send, UserPlus, X } from 'lucide-react';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function SendInvitesDialog({
  open, onClose, onSent, quizId, existingEmails = [],
}: {
  open: boolean;
  onClose: () => void;
  onSent: () => void;
  quizId: string;
  existingEmails?: string[];
}) {
  const inputRef    = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [query,       setQuery]       = useState('');
  const [suggestions, setSuggestions] = useState<UserResult[]>([]);
  const [searching,   setSearching]   = useState(false);
  const [activeIdx,   setActiveIdx]   = useState(-1);
  const [invitees,    setInvitees]    = useState<InviteeEntry[]>([]);
  const [sending,     setSending]     = useState(false);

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

  useEffect(() => {
    if (!open) { setQuery(''); setSuggestions([]); setInvitees([]); setActiveIdx(-1); }
    else setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const alreadySet = useMemo(
    () => new Set([...existingEmails, ...invitees.map(i => i.email)]),
    [existingEmails, invitees],
  );

  const rawEmail            = query.trim().toLowerCase();
  const showRaw             = EMAIL_RX.test(rawEmail) && !alreadySet.has(rawEmail);
  const filteredSuggestions = suggestions.filter(s => !alreadySet.has(s.email));
  const dropdownItems       = filteredSuggestions.length + (showRaw ? 1 : 0);
  const showDropdown        = (filteredSuggestions.length > 0 || showRaw || searching) && query.trim().length >= 2;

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

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl p-0 overflow-visible">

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

          {/* Campo de busca + chips */}
          <div className="relative">
            <div
              className="min-h-[44px] flex flex-wrap gap-1.5 items-center px-3 py-2 rounded-xl border border-border bg-muted/30 focus-within:border-violet-400 focus-within:ring-1 focus-within:ring-violet-400/20 transition-all cursor-text"
              onClick={() => inputRef.current?.focus()}
            >
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />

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
