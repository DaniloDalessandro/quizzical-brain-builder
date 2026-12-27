'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Gem, Loader2, Search, Shield, User as UserIcon, Users } from 'lucide-react';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { UserAvatar } from '@/components/common/UserAvatar';

export type RecipientCategory = 'premium' | 'comum' | 'admin';

export interface Recipient {
  id: string;
  email: string;
  name: string;
  whatsapp: string;
  avatar_url?: string | null;
  premium?: boolean;
  is_admin?: boolean;
  category?: RecipientCategory;
}

type Filter = 'all' | RecipientCategory;

export const CATEGORY_META: Record<RecipientCategory, { label: string; plural: string; icon: typeof Users; chip: string }> = {
  premium: { label: 'Premium', plural: 'Premium', icon: Gem,      chip: 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300' },
  comum:   { label: 'Comum',   plural: 'Comuns',  icon: UserIcon, chip: 'bg-muted text-muted-foreground border-border' },
  admin:   { label: 'Admin',   plural: 'Admins',  icon: Shield,   chip: 'bg-primary/10 text-primary border-primary/30' },
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all',     label: 'Todos'   },
  { id: 'premium', label: 'Premium' },
  { id: 'comum',   label: 'Comuns'  },
  { id: 'admin',   label: 'Admins'  },
];

/** Quantos usuários renderizar de uma vez; "marcar todos" vale para o filtro inteiro. */
const RENDER_LIMIT = 300;

const categoryOf = (u: Recipient): RecipientCategory => u.category ?? (u.is_admin ? 'admin' : u.premium ? 'premium' : 'comum');

/** Resumo por categoria: "3 Premium · 5 Comuns". */
export function summarizeRecipients(users: Recipient[]): string {
  const counts: Record<RecipientCategory, number> = { premium: 0, comum: 0, admin: 0 };
  users.forEach(u => { counts[categoryOf(u)] += 1; });
  return (Object.keys(counts) as RecipientCategory[])
    .filter(c => counts[c] > 0)
    .map(c => `${counts[c]} ${counts[c] === 1 ? CATEGORY_META[c].label : CATEGORY_META[c].plural}`)
    .join(' · ');
}

interface Props {
  channel?: 'whatsapp' | 'email';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: Recipient[];
  onConfirm: (users: Recipient[]) => void;
}

interface EmailUser {
  id: string;
  email: string;
  is_active?: boolean;
  profile?: { full_name?: string; avatar_url?: string | null } | null;
  roles?: string[];
  premium?: unknown;
}

export function RecipientsDialog({ channel = 'whatsapp', open, onOpenChange, selected, onConfirm }: Props) {
  const [users, setUsers]     = useState<Recipient[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [search, setSearch]   = useState('');
  const [filter, setFilter]   = useState<Filter>('all');
  const [draft, setDraft]     = useState<Set<string>>(new Set());

  // Ao abrir: parte da seleção atual da página (cancelar descarta as mudanças).
  useEffect(() => {
    if (open) {
      setDraft(new Set(selected.map(u => u.id)));
      setSearch('');
      setFilter('all');
    }
  }, [open, selected]);

  // Carrega a lista uma vez; os filtros rodam no navegador.
  useEffect(() => {
    if (!open || users) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const endpoint = channel === 'email' ? '/accounts/users/' : '/whatsapp/users/';
    fetch(`${API}${endpoint}`, { credentials: 'include' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(json => {
        const list = Array.isArray(json) ? json : (json.results ?? []);
        const recipients: Recipient[] = channel === 'email'
          ? list.filter((u: EmailUser) => u.is_active !== false && u.email?.trim()).map((u: EmailUser) => ({
            id: u.id,
            email: u.email,
            name: u.profile?.full_name || u.email,
            avatar_url: u.profile?.avatar_url,
            whatsapp: '',
            premium: !!u.premium,
            is_admin: u.roles?.includes('admin') ?? false,
          }))
          : list;
        if (!cancelled) setUsers(recipients);
      })
      .catch(() => { if (!cancelled) setError('Não foi possível carregar os usuários.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, users, channel]);

  const all = useMemo(() => users ?? [], [users]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: all.length, premium: 0, comum: 0, admin: 0 };
    all.forEach(u => { c[categoryOf(u)] += 1; });
    return c;
  }, [all]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(u => {
      if (filter !== 'all' && categoryOf(u) !== filter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q)
        || u.email.toLowerCase().includes(q)
        || (u.whatsapp ?? '').includes(q)
      );
    });
  }, [all, filter, search]);

  const visibleSelected = visible.filter(u => draft.has(u.id)).length;
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;

  const toggle = (id: string) => {
    setDraft(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleVisible = () => {
    setDraft(prev => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach(u => next.delete(u.id));
      else visible.forEach(u => next.add(u.id));
      return next;
    });
  };

  const confirm = () => {
    // Mantém quem já estava selecionado mesmo que não venha mais na lista.
    const byId = new Map<string, Recipient>(selected.map(u => [u.id, u]));
    all.forEach(u => byId.set(u.id, u));
    onConfirm(Array.from(draft).map(id => byId.get(id)).filter((u): u is Recipient => !!u));
    onOpenChange(false);
  };

  const filterName = filter === 'all' ? '' : ` ${FILTERS.find(f => f.id === filter)?.label.toLowerCase()}`;
  const bulkLabel = allVisibleSelected
    ? `Desmarcar${search ? ' resultados' : ' todos' + filterName}`
    : `Marcar${search ? ' resultados' : ' todos' + filterName} (${visible.length})`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden flex flex-col max-h-[90vh]">
        <DialogHeader className="px-6 pt-6 pb-4 space-y-1.5">
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />Selecionar destinatários
          </DialogTitle>
          <DialogDescription>
            {channel === 'email' ? 'Usuários com e-mail cadastrado.' : 'Usuários com WhatsApp cadastrado.'} Filtre por tipo, marque todos de uma vez ou escolha um por um.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={channel === 'email' ? 'Buscar por nome ou e-mail...' : 'Buscar por nome, e-mail ou WhatsApp...'}
              className="pl-9"
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Buscar usuários"
            />
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por tipo de usuário">
            {FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 h-8 rounded-full border text-xs font-medium transition-colors',
                  filter === f.id
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:bg-muted/60',
                )}
              >
                {f.label}
                <span className={cn(
                  'tabular-nums rounded-full px-1.5 text-[10px]',
                  filter === f.id ? 'bg-primary-foreground/20' : 'bg-muted',
                )}>
                  {counts[f.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 py-1">
            <p className="text-xs text-muted-foreground">
              {visible.length} usuário(s) · <span className="tabular-nums">{visibleSelected}</span> marcado(s) aqui
            </p>
            <Button
              type="button" variant="outline" size="sm" className="h-8 text-xs"
              onClick={toggleVisible} disabled={visible.length === 0}
            >
              {bulkLabel}
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-[240px] overflow-y-auto border-y mx-0">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />Carregando usuários...
            </div>
          )}
          {error && !loading && (
            <div className="py-16 text-center text-sm text-destructive">
              {error}{' '}
              <button type="button" className="underline" onClick={() => setUsers(null)}>Tentar de novo</button>
            </div>
          )}
          {!loading && !error && users && visible.length === 0 && (
            <p className="py-16 text-center text-sm text-muted-foreground">Nenhum usuário encontrado.</p>
          )}
          {!loading && !error && (
            <ul className="divide-y">
              {visible.slice(0, RENDER_LIMIT).map(u => {
                const cat = categoryOf(u);
                const meta = CATEGORY_META[cat];
                const checked = draft.has(u.id);
                return (
                  <li key={u.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggle(u.id)}
                      className={cn(
                        'w-full flex items-center gap-3 px-6 py-2.5 text-left transition-colors',
                        checked ? 'bg-primary/5' : 'hover:bg-muted/50',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-4 w-4 shrink-0 rounded border flex items-center justify-center transition-colors',
                          checked ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/40',
                        )}
                      >
                        {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <UserAvatar avatarUrl={u.avatar_url} name={u.name} size="sm" premium={cat === 'premium'} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium truncate">{u.name}</span>
                        <span className="block text-xs text-muted-foreground truncate">{u.email}{channel === 'whatsapp' && ` · ${u.whatsapp}`}</span>
                      </span>
                      <span className={cn('inline-flex items-center gap-1 shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold', meta.chip)}>
                        <meta.icon className="h-3 w-3" />{meta.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {visible.length > RENDER_LIMIT && (
            <p className="px-6 py-3 text-center text-xs text-muted-foreground">
              Mostrando {RENDER_LIMIT} de {visible.length}. Use a busca para achar alguém, ou &ldquo;Marcar todos&rdquo; para incluir o filtro inteiro.
            </p>
          )}
        </div>

        <DialogFooter className="px-6 py-4 flex-row items-center sm:justify-between gap-2">
          <div className="flex items-center gap-3 mr-auto">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground px-2.5 py-1 text-xs font-semibold tabular-nums" data-testid="draft-count">
              <Users className="h-3.5 w-3.5" />{draft.size}
            </span>
            {draft.size > 0 && (
              <button type="button" onClick={() => setDraft(new Set())} className="text-xs text-muted-foreground hover:text-foreground underline">
                Limpar seleção
              </button>
            )}
          </div>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" onClick={confirm}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
