'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { toast } from 'sonner';
import Layout from '@/components/layout/Layout';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import {
  ShieldCheck, RefreshCw,
  ChevronRight, ChevronLeft, ChevronsRight, ChevronsLeft,
} from 'lucide-react';

import { API } from '@/lib/api';

interface Permission {
  codename: string;
  name: string;
  description: string;
  category: string;
  roles: string[];
}

const ROLES = [
  { key: 'admin',       label: 'Administrador' },
  { key: 'creator',     label: 'Criador'       },
  { key: 'participant', label: 'Participante'   },
];

const APP_LABEL: Record<string, string> = {
  simulados:  'Simulados',
  ia:         'Inteligência Artificial',
  relatorios: 'Relatórios',
  usuarios:   'Usuários',
  feedback:   'Feedback',
  questoes:   'Banco de Questões',
  catalogo:   'Catálogo',
};

export default function PermissoesPage() {
  return (
    <AdminGuard>
      <Layout>
        <PermissoesContent />
      </Layout>
    </AdminGuard>
  );
}

function PermissoesContent() {
  useEffect(() => { document.title = 'NexusIA | Permissões'; }, []);

  const [permissions, setPermissions]       = useState<Permission[]>([]);
  const [loading, setLoading]               = useState(true);
  const [saving, setSaving]                 = useState(false);
  const [activeRole, setActiveRole]         = useState('participant');
  const [filterAvail, setFilterAvail]       = useState('');
  const [filterChosen, setFilterChosen]     = useState('');
  const [selectedAvail, setSelectedAvail]   = useState<string[]>([]);
  const [selectedChosen, setSelectedChosen] = useState<string[]>([]);

  /* ── Fetch ─────────────────────────────────────────────────────────── */
  const fetchPermissions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/accounts/permissions/`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      setPermissions(await res.json());
    } catch {
      toast.error('Erro ao carregar permissões');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchPermissions(); }, [fetchPermissions]);

  useEffect(() => {
    setSelectedAvail([]);
    setSelectedChosen([]);
    setFilterAvail('');
    setFilterChosen('');
  }, [activeRole]);

  /* ── Toggle via API ─────────────────────────────────────────────────── */
  const togglePerm = useCallback(async (codename: string, role: string) => {
    const res = await fetch(
      `${API}/accounts/permissions/${encodeURIComponent(codename)}/toggle/`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      }
    );
    if (!res.ok) throw new Error();
    const data: { granted: boolean } = await res.json();
    setPermissions(prev =>
      prev.map(p =>
        p.codename !== codename ? p : {
          ...p,
          roles: data.granted
            ? Array.from(new Set([...p.roles, role]))
            : p.roles.filter(r => r !== role),
        }
      )
    );
  }, []);

  /* ── Derived lists ─────────────────────────────────────────────────── */
  const availablePerms = useMemo(
    () => permissions.filter(p => !p.roles.includes(activeRole)),
    [permissions, activeRole]
  );
  const chosenPerms = useMemo(
    () => permissions.filter(p => p.roles.includes(activeRole)),
    [permissions, activeRole]
  );

  const filterFn = (p: Permission, q: string) => {
    const s = q.trim().toLowerCase();
    return !s || p.name.toLowerCase().includes(s) || p.codename.toLowerCase().includes(s)
      || p.category.toLowerCase().includes(s) || (APP_LABEL[p.category] ?? '').toLowerCase().includes(s);
  };

  const filteredAvail  = useMemo(() => availablePerms.filter(p => filterFn(p, filterAvail)),  [availablePerms, filterAvail]);
  const filteredChosen = useMemo(() => chosenPerms.filter(p => filterFn(p, filterChosen)),    [chosenPerms, filterChosen]);

  /* ── Move operations ───────────────────────────────────────────────── */
  const moveToChosen = async (codenames: string[]) => {
    const availSet = new Set(availablePerms.map(p => p.codename));
    const toAdd = codenames.filter(c => availSet.has(c));
    if (!toAdd.length) return;
    setSaving(true);
    try {
      for (const c of toAdd) await togglePerm(c, activeRole);
      setSelectedAvail([]);
    } catch {
      toast.error('Erro ao atribuir permissão');
      // Parte das permissões pode ter sido aplicada antes da falha: recarrega
      // para a tela mostrar o que de fato ficou gravado.
      await fetchPermissions();
    } finally {
      setSaving(false);
    }
  };

  const moveToAvail = async (codenames: string[]) => {
    const chosenSet = new Set(chosenPerms.map(p => p.codename));
    const toRemove = codenames.filter(c => chosenSet.has(c));
    if (!toRemove.length) return;
    setSaving(true);
    try {
      for (const c of toRemove) await togglePerm(c, activeRole);
      setSelectedChosen([]);
    } catch {
      toast.error('Erro ao revogar permissão');
      await fetchPermissions();
    } finally {
      setSaving(false);
    }
  };

  // Mostra "Simulados | Criar Simulado", não o slug cru "simulados".
  const itemLabel = (p: Permission) => `${APP_LABEL[p.category] ?? p.category} | ${p.name}`;

  return (
    <div className="container py-8 space-y-6">

      {/* ── Page header ─────────────────────────────────────────────── */}
      <AdminPageHeader
        icon={<ShieldCheck className="h-6 w-6 text-primary" />}
        title="Permissões"
        description="Gerencie o que cada papel de usuário pode ver e fazer no sistema."
      />

      {/* ── Role tabs ─────────────────────────────────────────────────── */}
      <div className="border-b border-border">
        <div className="flex">
          {ROLES.map(r => (
            <button
              key={r.key}
              onClick={() => setActiveRole(r.key)}
              className={cn(
                'px-5 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
                activeRole === r.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
              )}
            >
              {r.label}
              {!loading && (
                <Badge
                  variant={activeRole === r.key ? 'default' : 'secondary'}
                  className="ml-2 text-[10px] h-4 px-1.5"
                >
                  {permissions.filter(p => p.roles.includes(r.key)).length}/{permissions.length}
                </Badge>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Dual-list widget ──────────────────────────────────────────── */}
      <div className="border border-border rounded-xl bg-card shadow-sm">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <p className="text-sm font-medium">
            Permissões: {ROLES.find(r => r.key === activeRole)?.label}
          </p>
          {saving && (
            <span className="text-xs text-muted-foreground flex items-center gap-1.5">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Salvando…
            </span>
          )}
        </div>

        <div className="p-4 lg:p-5">
          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_48px_1fr] gap-4">
              {[0, 2].map(i => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-64 w-full" />
                </div>
              ))}
              <div className="flex flex-col items-center justify-center gap-2 pt-14">
                {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-8 w-8 rounded-md" />)}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_48px_1fr] gap-4 items-start">

              {/* ── Disponíveis ───────────────────────────────────── */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Disponíveis
                  </label>
                  <span className="text-xs text-muted-foreground">{filteredAvail.length}</span>
                </div>
                <Input
                  placeholder="Filtrar…"
                  value={filterAvail}
                  onChange={e => setFilterAvail(e.target.value)}
                  className="h-8 text-sm"
                />
                <select
                  multiple
                  size={15}
                  disabled={saving}
                  className={cn(
                    'w-full border border-input rounded-lg text-xs bg-background',
                    'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1',
                    'font-mono py-1 disabled:opacity-50',
                  )}
                  value={selectedAvail}
                  onChange={e => setSelectedAvail(Array.from(e.target.selectedOptions).map(o => o.value))}
                  onDoubleClick={() => moveToChosen(selectedAvail)}
                >
                  {filteredAvail.map(p => (
                    <option key={p.codename} value={p.codename} className="px-2 py-0.5 cursor-pointer">
                      {itemLabel(p)}
                    </option>
                  ))}
                  {filteredAvail.length === 0 && (
                    <option disabled className="px-2 py-1 italic text-muted-foreground">
                      Nenhuma disponível
                    </option>
                  )}
                </select>
                <button
                  onClick={() => moveToChosen(filteredAvail.map(p => p.codename))}
                  disabled={saving || filteredAvail.length === 0}
                  className="text-xs text-primary hover:underline disabled:opacity-40 disabled:no-underline"
                >
                  Escolher todos
                </button>
              </div>

              {/* ── Setas ─────────────────────────────────────────── */}
              {/* Empilha na vertical no desktop; no celular vira uma fileira
                  entre as duas listas, que aí ficam uma embaixo da outra. */}
              <div className="flex flex-row lg:flex-col items-center justify-center gap-1.5 lg:pt-[52px]">
                <ArrowBtn title="Adicionar selecionadas" disabled={saving || selectedAvail.length === 0}
                  onClick={() => moveToChosen(selectedAvail)}>
                  <ChevronRight className="h-4 w-4" />
                </ArrowBtn>
                <ArrowBtn title="Adicionar todas" disabled={saving || filteredAvail.length === 0}
                  onClick={() => moveToChosen(filteredAvail.map(p => p.codename))}>
                  <ChevronsRight className="h-4 w-4" />
                </ArrowBtn>
                <ArrowBtn title="Remover selecionadas" disabled={saving || selectedChosen.length === 0}
                  onClick={() => moveToAvail(selectedChosen)}>
                  <ChevronLeft className="h-4 w-4" />
                </ArrowBtn>
                <ArrowBtn title="Remover todas" disabled={saving || filteredChosen.length === 0}
                  onClick={() => moveToAvail(filteredChosen.map(p => p.codename))}>
                  <ChevronsLeft className="h-4 w-4" />
                </ArrowBtn>
              </div>

              {/* ── Escolhidas ────────────────────────────────────── */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Escolhidas
                  </label>
                  <span className="text-xs text-muted-foreground">{filteredChosen.length}</span>
                </div>
                <Input
                  placeholder="Filtrar…"
                  value={filterChosen}
                  onChange={e => setFilterChosen(e.target.value)}
                  className="h-8 text-sm"
                />
                <select
                  multiple
                  size={15}
                  disabled={saving}
                  className={cn(
                    'w-full border border-input rounded-lg text-xs bg-background',
                    'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1',
                    'font-mono py-1 disabled:opacity-50',
                  )}
                  value={selectedChosen}
                  onChange={e => setSelectedChosen(Array.from(e.target.selectedOptions).map(o => o.value))}
                  onDoubleClick={() => moveToAvail(selectedChosen)}
                >
                  {filteredChosen.map(p => (
                    <option key={p.codename} value={p.codename} className="px-2 py-0.5 cursor-pointer">
                      {itemLabel(p)}
                    </option>
                  ))}
                  {filteredChosen.length === 0 && (
                    <option disabled className="px-2 py-1 italic text-muted-foreground">
                      Nenhuma atribuída
                    </option>
                  )}
                </select>
                <button
                  onClick={() => moveToAvail(filteredChosen.map(p => p.codename))}
                  disabled={saving || filteredChosen.length === 0}
                  className="text-xs text-primary hover:underline disabled:opacity-40 disabled:no-underline"
                >
                  Remover todos
                </button>
              </div>
            </div>
          )}

          <p className="mt-4 text-xs text-muted-foreground">
            Segure{' '}
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] font-mono">Ctrl</kbd>
            {' '}para selecionar múltiplos ou{' '}
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] font-mono">Shift</kbd>
            {' '}para selecionar um intervalo. Duplo clique para mover imediatamente.
          </p>
        </div>
      </div>
    </div>
  );
}

function ArrowBtn({
  children, onClick, disabled, title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'w-9 h-9 flex items-center justify-center rounded-lg',
        'border border-border bg-muted text-muted-foreground',
        'hover:bg-primary/10 hover:text-primary hover:border-primary/30',
        'active:scale-95 transition-all',
        'disabled:opacity-30 disabled:cursor-not-allowed disabled:active:scale-100 disabled:hover:bg-muted disabled:hover:text-muted-foreground disabled:hover:border-border',
      )}
    >
      {children}
    </button>
  );
}
