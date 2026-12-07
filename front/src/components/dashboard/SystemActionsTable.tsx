'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Activity, AlertTriangle, Brain, CheckCircle2, ChevronLeft, ChevronRight,
  ChevronUp, ChevronDown, ChevronsUpDown, Filter,
  HelpCircle, LogIn, Mail, RefreshCw, Shield, Trophy,
  UserPlus, XCircle, Zap, Clock, BookOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';

interface AuditLog {
  id:           string;
  timestamp:    string;
  user_name:    string;
  action:       string;
  action_label: string;
  module:       string;
  module_label: string;
  ip_address:   string;
  status:       'success' | 'warning' | 'error';
}

interface ApiResponse {
  results:  AuditLog[];
  total:    number;
  page:     number;
  page_size: number;
}

const ACTION_ICONS: Record<string, typeof Activity> = {
  quiz_created:           Brain,
  quiz_updated:           Brain,
  quiz_deleted:           XCircle,
  quiz_published:         Zap,
  question_created:       HelpCircle,
  question_updated:       HelpCircle,
  question_deleted:       XCircle,
  participation_started:  BookOpen,
  participation_finished: Trophy,
  invite_sent:            Mail,
  login:                  LogIn,
  register:               UserPlus,
  ranking_updated:        Trophy,
};

function StatusBadge({ status }: { status: string }) {
  if (status === 'success') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-500/10 text-green-600 dark:text-green-400 whitespace-nowrap">
      <CheckCircle2 className="h-3 w-3" />Sucesso
    </span>
  );
  if (status === 'warning') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 whitespace-nowrap">
      <AlertTriangle className="h-3 w-3" />Aviso
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-500/10 text-red-600 dark:text-red-400 whitespace-nowrap">
      <XCircle className="h-3 w-3" />Erro
    </span>
  );
}

function fmtDateTime(iso: string) {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('pt-BR'),
    time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

type SortField = 'timestamp' | 'user_name' | 'status';
type SortDir   = 'asc' | 'desc';

function useDebounce<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/* ── Filter icon button that highlights when a filter is active ── */
function FilterPopover({
  label,
  active,
  children,
}: {
  label: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'ml-0.5 rounded p-0.5 hover:bg-muted transition-colors',
            active && 'text-primary',
          )}
        >
          <Filter className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-52 p-3 space-y-2">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function SystemActionsTable() {
  const [logs,        setLogs]        = useState<AuditLog[]>([]);
  const [total,       setTotal]       = useState(0);
  const [page,        setPage]        = useState(1);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [lastUpdate,  setLastUpdate]  = useState<Date | null>(null);

  /* sort */
  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortDir,   setSortDir]   = useState<SortDir>('desc');

  /* filters */
  const [filterDate,   setFilterDate]   = useState('');
  const [filterUser,   setFilterUser]   = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const debouncedUser   = useDebounce(filterUser);
  const debouncedAction = useDebounce(filterAction);

  const PAGE_SIZE = 20;
  const ordering  = `${sortDir === 'desc' ? '-' : ''}${sortField}`;

  const handleSort = (field: SortField) => {
    if (field === sortField) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
    setPage(1);
  };

  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return; }
    setPage(1);
  }, [sortField, sortDir, filterDate, debouncedUser, debouncedAction, filterStatus]);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE), ordering });
      if (filterDate)      params.set('date',   filterDate);
      if (debouncedUser)   params.set('user',   debouncedUser);
      if (debouncedAction) params.set('search', debouncedAction);
      if (filterStatus)    params.set('status', filterStatus);
      const res = await fetch(`${API}/accounts/audit/logs/?${params}`, { credentials: 'include' });
      if (!res.ok) return;
      const json: ApiResponse = await res.json();
      setLogs(json.results ?? []);
      setTotal(json.total  ?? 0);
      setLastUpdate(new Date());
    } catch { /* silent */ }
    finally { setLoading(false); setRefreshing(false); }
  }, [page, ordering, filterDate, debouncedUser, debouncedAction, filterStatus]);

  useEffect(() => { fetchData(false); }, [fetchData]);
  useEffect(() => {
    const id = setInterval(() => fetchData(true), 10_000);
    return () => clearInterval(id);
  }, [fetchData]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  /* sort icon helper */
  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ChevronsUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />;
  };

  return (
    <section className="flex flex-col flex-1 min-h-0 gap-3">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <h2 className="text-xl font-bold tracking-tight">Últimas Ações do Sistema</h2>
        <div className="flex items-center gap-2">
          {lastUpdate && (
            <span className="text-[11px] text-muted-foreground hidden sm:flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {lastUpdate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <Button size="sm" variant="outline" onClick={() => fetchData(true)} disabled={refreshing} className="gap-1.5 h-8">
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Card com tabela + scroll interno */}
      <Card className="flex flex-col flex-1 min-h-0 overflow-hidden">

        <div className="flex-1 overflow-auto min-h-0 [scrollbar-gutter:stable]">
          <table className="w-full text-sm table-fixed min-w-[620px]">
            <colgroup>
              <col className="w-[160px]" />
              <col className="w-[190px]" />
              <col className="w-[240px]" />
              <col className="w-[130px]" />
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr className="bg-card border-b text-xs font-medium text-muted-foreground uppercase tracking-wide">

                {/* Data / Hora - sort + filter */}
                <th className="px-3 py-3 text-left">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      Data / Hora <SortIcon field="timestamp" />
                    </button>
                    <FilterPopover label="Data / Hora" active={!!filterDate}>
                      <Input
                        type="date"
                        value={filterDate}
                        onChange={e => setFilterDate(e.target.value)}
                        className="h-8 text-sm"
                      />
                      {filterDate && (
                        <Button variant="ghost" size="sm" className="w-full h-7 text-xs" onClick={() => setFilterDate('')}>
                          Limpar
                        </Button>
                      )}
                    </FilterPopover>
                  </div>
                </th>

                {/* Usuário - sort + filter */}
                <th className="px-3 py-3 text-left">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleSort('user_name')}
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      Usuário <SortIcon field="user_name" />
                    </button>
                    <FilterPopover label="Usuário" active={!!filterUser}>
                      <Input
                        placeholder="Filtrar..."
                        value={filterUser}
                        onChange={e => setFilterUser(e.target.value)}
                        className="h-8 text-sm"
                      />
                      {filterUser && (
                        <Button variant="ghost" size="sm" className="w-full h-7 text-xs" onClick={() => setFilterUser('')}>
                          Limpar
                        </Button>
                      )}
                    </FilterPopover>
                  </div>
                </th>

                {/* Ação - filter only */}
                <th className="px-3 py-3 text-left">
                  <div className="flex items-center gap-1">
                    <span>Ação</span>
                    <FilterPopover label="Ação" active={!!filterAction}>
                      <Input
                        placeholder="Filtrar..."
                        value={filterAction}
                        onChange={e => setFilterAction(e.target.value)}
                        className="h-8 text-sm"
                      />
                      {filterAction && (
                        <Button variant="ghost" size="sm" className="w-full h-7 text-xs" onClick={() => setFilterAction('')}>
                          Limpar
                        </Button>
                      )}
                    </FilterPopover>
                  </div>
                </th>

                {/* Status - sort + filter */}
                <th className="px-3 py-3 text-left">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      Status <SortIcon field="status" />
                    </button>
                    <FilterPopover label="Status" active={!!filterStatus}>
                      <Select
                        value={filterStatus || 'all'}
                        onValueChange={v => setFilterStatus(v === 'all' ? '' : v)}
                      >
                        <SelectTrigger className="h-8 text-sm">
                          <SelectValue placeholder="Todos" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos</SelectItem>
                          <SelectItem value="success">Sucesso</SelectItem>
                          <SelectItem value="warning">Aviso</SelectItem>
                          <SelectItem value="error">Erro</SelectItem>
                        </SelectContent>
                      </Select>
                      {filterStatus && (
                        <Button variant="ghost" size="sm" className="w-full h-7 text-xs" onClick={() => setFilterStatus('')}>
                          Limpar
                        </Button>
                      )}
                    </FilterPopover>
                  </div>
                </th>

              </tr>
            </thead>

            <tbody className="divide-y divide-border/40">
              {loading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-3"><Skeleton className="h-4 w-20" /><Skeleton className="h-3 w-16 mt-1" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-16" /></td>
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="p-4 rounded-full bg-muted">
                        <Shield className="h-8 w-8 text-muted-foreground/40" />
                      </div>
                      <p className="font-medium text-muted-foreground">Nenhuma ação registrada</p>
                      <p className="text-xs text-muted-foreground/60">As ações aparecerão aqui conforme ocorrerem.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                logs.map(log => {
                  const Icon = ACTION_ICONS[log.action] ?? Activity;
                  const dt   = fmtDateTime(log.timestamp);
                  return (
                    <tr key={log.id} className="hover:bg-muted/30 transition-colors duration-100 group">
                      <td className="px-4 py-2.5">
                        <div className="text-xs font-medium tabular-nums">{dt.date}</div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">{dt.time}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-sm font-medium truncate block">{log.user_name}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/60 group-hover:bg-muted transition-colors max-w-full">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="text-xs font-medium truncate">{log.action_label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={log.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && total > 0 && (
          <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-t bg-muted/20 flex-wrap gap-2">
            <p className="text-xs text-muted-foreground">
              {totalPages > 1
                ? <>Página <span className="font-medium">{page}</span> de <span className="font-medium">{totalPages}</span> - </>
                : null}
              {total.toLocaleString('pt-BR')} {total === 1 ? 'registro' : 'registros'}
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                {(() => {
                  const count = Math.min(5, totalPages);
                  const start = Math.min(Math.max(1, page - 2), Math.max(1, totalPages - count + 1));
                  return Array.from({ length: count }, (_, i) => start + i).map(p => (
                    <Button key={p} size="sm" variant={p === page ? 'default' : 'outline'} className="h-7 w-7 text-xs" onClick={() => setPage(p)}>{p}</Button>
                  ));
                })()}
                <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
