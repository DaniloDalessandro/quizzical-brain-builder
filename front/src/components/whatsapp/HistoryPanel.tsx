'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { cn } from '@/lib/utils';
import { humanizeImageMarkers } from './messageParts';
import {
  Loader2, History, MoreHorizontal, RefreshCw, Ban,
  CheckCircle, XCircle, Clock, Send, AlertCircle,
  SlidersHorizontal, Eye, MessageSquare, User, Phone,
  Calendar, Zap, FileText, Users,
} from 'lucide-react';

/* ─── Tipos ─────────────────────────────────────────────────────────────────── */

interface Message {
  id: string;
  recipient_phone: string;
  recipient_name: string;
  content: string;
  message_type: 'manual' | 'automation' | 'bulk';
  status: 'pending' | 'queued' | 'sending' | 'sent' | 'failed' | 'cancelled';
  status_display: string;
  type_display: string;
  error_message: string;
  attempt: number;
  max_attempts: number;
  template_name: string | null;
  operator_name: string | null;
  evolution_message_id: string;
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

const STATUS_MAP: Record<Message['status'], { label: string; icon: React.ElementType; className: string }> = {
  pending:   { label: 'Pendente',   icon: Clock,        className: 'text-yellow-600 bg-yellow-500/10 border-yellow-200' },
  queued:    { label: 'Na fila',    icon: Clock,        className: 'text-blue-600   bg-blue-500/10   border-blue-200'   },
  sending:   { label: 'Enviando',   icon: Send,         className: 'text-blue-500   bg-blue-500/10   border-blue-200'   },
  sent:      { label: 'Enviado',    icon: CheckCircle,  className: 'text-green-600  bg-green-500/10  border-green-200'  },
  failed:    { label: 'Erro',       icon: XCircle,      className: 'text-red-600    bg-red-500/10    border-red-200'    },
  cancelled: { label: 'Cancelado',  icon: Ban,          className: 'text-muted-foreground bg-muted border-border'       },
};

const TYPE_MAP: Record<Message['message_type'], { label: string; icon: React.ElementType; className: string }> = {
  manual:     { label: 'Manual',     icon: MessageSquare, className: 'text-violet-600 bg-violet-500/10 border-violet-200' },
  automation: { label: 'Automático', icon: Zap,           className: 'text-orange-600 bg-orange-500/10 border-orange-200' },
  bulk:       { label: 'Lote',       icon: Users,         className: 'text-blue-600   bg-blue-500/10   border-blue-200'   },
};

function fmt(d: string | null) {
  if (!d) return '-';
  return format(new Date(d), 'dd/MM/yy HH:mm', { locale: ptBR });
}

function StatusBadge({ status }: { status: Message['status'] }) {
  const s = STATUS_MAP[status] ?? STATUS_MAP.pending;
  const Icon = s.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border', s.className)}>
      <Icon className="h-3 w-3" />{s.label}
    </span>
  );
}

function TypeBadge({ type }: { type: Message['message_type'] }) {
  const t = TYPE_MAP[type] ?? TYPE_MAP.manual;
  const Icon = t.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border', t.className)}>
      <Icon className="h-3 w-3" />{t.label}
    </span>
  );
}

/* ─── Stats row ─────────────────────────────────────────────────────────────── */

function StatsRow({ data }: { data: Message[] }) {
  const counts = useMemo(() => {
    const c = { total: data.length, sent: 0, failed: 0, queued: 0, cancelled: 0 };
    for (const m of data) {
      if      (m.status === 'sent')                               c.sent++;
      else if (m.status === 'failed')                             c.failed++;
      // 'pending' existe no modelo mas nenhum envio cria nesse estado: entra direto na fila.
      else if (m.status === 'queued' || m.status === 'sending' || m.status === 'pending') c.queued++;
      else if (m.status === 'cancelled')                          c.cancelled++;
    }
    return c;
  }, [data]);

  const cards = [
    { label: 'Total',      value: counts.total,     icon: History,     className: 'text-foreground'       },
    { label: 'Enviados',   value: counts.sent,       icon: CheckCircle, className: 'text-green-600'        },
    { label: 'Na fila',    value: counts.queued,     icon: Clock,       className: 'text-blue-600'         },
    { label: 'Com erro',   value: counts.failed,     icon: XCircle,     className: 'text-red-600'          },
    { label: 'Cancelados', value: counts.cancelled,  icon: Ban,         className: 'text-muted-foreground' },
  ];

  return (
    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
      {cards.map(({ label, value, icon: Icon, className }) => (
        <div key={label} className="rounded-xl border bg-card px-3 py-2.5 flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <Icon className={cn('h-3.5 w-3.5', className)} />
            <span className="text-xs text-muted-foreground">{label}</span>
          </div>
          <p className={cn('text-xl font-bold tabular-nums', className)}>{value}</p>
        </div>
      ))}
    </div>
  );
}

/* ─── Detail Dialog ─────────────────────────────────────────────────────────── */

function MessageDetailDialog({ msg, open, onClose }: { msg: Message | null; open: boolean; onClose: () => void }) {
  if (!msg) return null;

  const rows: { icon: React.ElementType; label: string; value: React.ReactNode }[] = [
    { icon: User,     label: 'Destinatário', value: msg.recipient_name || '-' },
    { icon: Phone,    label: 'WhatsApp',     value: <span className="font-mono">{msg.recipient_phone}</span> },
    { icon: Calendar, label: 'Criado em',    value: fmt(msg.created_at) },
    { icon: Send,     label: 'Enviado em',   value: fmt(msg.sent_at) },
    { icon: FileText, label: 'Template',     value: msg.template_name || '-' },
    { icon: User,     label: 'Operador',     value: msg.operator_name || '-' },
  ];

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            Detalhes da Mensagem
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge status={msg.status} />
            <TypeBadge type={msg.message_type} />
            {msg.attempt > 0 && (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full border">
                Tentativa {msg.attempt}/{msg.max_attempts}
              </span>
            )}
            {msg.evolution_message_id && (
              <span className="text-xs font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded-full border truncate max-w-[200px]">
                ID: {msg.evolution_message_id}
              </span>
            )}
          </div>

          <div className="rounded-xl border divide-y text-sm">
            {rows.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-3 px-3 py-2.5">
                <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-muted-foreground w-28 shrink-0">{label}</span>
                <span className="font-medium truncate">{value}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground font-semibold tracking-wide">MENSAGEM</Label>
            <div className="rounded-xl border bg-muted/30 p-3">
              <p className="text-sm whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{humanizeImageMarkers(msg.content)}</p>
            </div>
          </div>

          {msg.error_message && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex gap-2">
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-red-600 mb-1">ERRO</p>
                <p className="text-xs text-red-700 whitespace-pre-wrap">{msg.error_message}</p>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Componente principal ──────────────────────────────────────────────────── */

// A coluna "Tipo" saiu: todo envio pela tela é em lote, então ela era sempre igual.
// O tipo continua visível nos detalhes da mensagem, para registros antigos.
const ALL_COLS   = ['recipient_name', 'content', 'status', 'operator_name', 'created_at', 'sent_at'];
// Só os status que um envio realmente alcança (sem 'pending', que nada cria).
const FILTER_STATUSES = ['queued', 'sending', 'sent', 'failed', 'cancelled'] as const;
const AUDIT_COLS = ['operator_name', 'created_at', 'sent_at'];
const ALWAYS_VIS = ['status'];

export function HistoryPanel() {
  const [data,      setData]      = useState<Message[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 20;

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [detail,        setDetail]        = useState<Message | null>(null);

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'whatsapp-history-v1',
    ALL_COLS,
    AUDIT_COLS,
    4,
    ALWAYS_VIS,
  );

  /* ── Filtragem client-side ─────────────────────────────────────────────── */

  const filteredData = useMemo(() => data.filter(d => {
    if (columnFilters.recipient_name) {
      const q = columnFilters.recipient_name.toLowerCase();
      if (!d.recipient_name.toLowerCase().includes(q) && !d.recipient_phone.toLowerCase().includes(q)) return false;
    }
    if (columnFilters.status && d.status !== columnFilters.status) return false;
    if (columnFilters.operator_name) {
      const q = columnFilters.operator_name.toLowerCase();
      if (!(d.operator_name ?? '').toLowerCase().includes(q)) return false;
    }
    if (columnFilters.created_at) {
      if (!fmt(d.created_at).toLowerCase().includes(columnFilters.created_at.toLowerCase())) return false;
    }
    if (columnFilters.sent_at) {
      if (!fmt(d.sent_at).toLowerCase().includes(columnFilters.sent_at.toLowerCase())) return false;
    }
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  /* ── Fetch ─────────────────────────────────────────────────────────────── */

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/whatsapp/messages/?page_size=500`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : (json.results ?? []));
      setPageIndex(0);
    } catch {
      toast.error('Erro ao carregar histórico');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* ── Ações ─────────────────────────────────────────────────────────────── */

  const handleAction = useCallback(async (msg: Message, action: 'retry' | 'cancel') => {
    try {
      const res = await fetch(`${API}/whatsapp/messages/${msg.id}/${action}/`, {
        method: 'POST', credentials: 'include',
      });
      if (!res.ok) throw new Error();
      toast(action === 'retry' ? 'Mensagem reenfileirada' : 'Mensagem cancelada');
      fetchData();
    } catch {
      toast.error('Erro ao executar ação');
    }
  }, [fetchData]);

  /* ── Columns ────────────────────────────────────────────────────────────── */

  const columns = useMemo<ColumnDef<Message>[]>(() => [
    {
      accessorKey: 'recipient_name',
      header: 'Destinatário',
      meta: { label: 'Destinatário', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div className="min-w-[130px]">
          <p className="font-medium text-xs truncate max-w-[160px]">{row.original.recipient_name || '-'}</p>
          <p className="text-xs text-muted-foreground font-mono">{row.original.recipient_phone}</p>
        </div>
      ),
    },
    {
      accessorKey: 'content',
      header: 'Mensagem',
      meta: { label: 'Mensagem' },
      cell: ({ row }) => (
        <div className="max-w-[240px]">
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">{humanizeImageMarkers(row.original.content)}</p>
          {row.original.error_message && (
            <p className="text-xs text-red-500 mt-0.5 flex items-center gap-1">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span className="truncate">{row.original.error_message}</span>
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: FILTER_STATUSES.map(k => ({ value: k, label: STATUS_MAP[k].label })),
      },
      cell: ({ row }) => (
        <div>
          <StatusBadge status={row.original.status} />
          {row.original.attempt > 1 && (
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {row.original.attempt}/{row.original.max_attempts} tentativas
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'operator_name',
      header: 'Operador',
      meta: { label: 'Operador', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground">{(getValue() as string | null) ?? '-'}</span>
      ),
    },
    {
      accessorKey: 'created_at',
      header: 'Criado em',
      meta: { label: 'Criado em', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground whitespace-nowrap">{fmt(getValue() as string)}</span>
      ),
    },
    {
      accessorKey: 'sent_at',
      header: 'Enviado em',
      meta: { label: 'Enviado em', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground whitespace-nowrap">{fmt(getValue() as string | null)}</span>
      ),
    },
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => {
        const msg       = row.original;
        const canRetry  = msg.status === 'failed';
        const canCancel = msg.status === 'pending' || msg.status === 'queued';
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onClick={() => setDetail(msg)}>
                <Eye className="h-4 w-4 mr-2 text-primary" />Ver detalhes
              </DropdownMenuItem>
              {canRetry && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => handleAction(msg, 'retry')}>
                    <RefreshCw className="h-4 w-4 mr-2 text-blue-500" />Retentar
                  </DropdownMenuItem>
                </>
              )}
              {canCancel && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => handleAction(msg, 'cancel')}
                  >
                    <Ban className="h-4 w-4 mr-2" />Cancelar
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ], [handleAction]);

  /* ── Render ──────────────────────────────────────────────────────────────── */

  return (
    <div className="space-y-4 h-full overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">

      {/* Toolbar */}
      <div className="flex items-center gap-2">
        <div className="flex items-center ml-auto">
          <Button variant="outline" size="icon" className="h-9 w-9 rounded-r-none border-r-0" onClick={fetchData} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs rounded-l-none">
                <SlidersHorizontal className="h-3.5 w-3.5" />Colunas
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground">Colunas visíveis</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {columns.filter(col => !!(col as any).meta?.label).map(col => {
                const id   = (col as any).accessorKey ?? (col as any).id;
                const meta = (col as any).meta;
                return (
                  <DropdownMenuCheckboxItem
                    key={id}
                    checked={columnVisibility[id] !== false}
                    onCheckedChange={v => setColumnVisibility(prev => ({ ...prev, [id]: v }))}
                    onSelect={e => e.preventDefault()}
                    className="text-sm"
                  >
                    <span className={meta?.audit ? 'text-muted-foreground' : ''}>{meta?.label ?? id}</span>
                    {meta?.audit && <span className="ml-auto text-[10px] text-muted-foreground/60 font-normal">auditoria</span>}
                  </DropdownMenuCheckboxItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Tabela */}
      <DataTable<Message>
        title=""
        hideColumnsToggle
        columns={columns}
        data={filteredData}
        pageIndex={pageIndex}
        pageSize={pageSize}
        totalCount={filteredData.length}
        onPageChange={setPageIndex}
        onFilterChange={(col, val) => { setColumnFilters(prev => ({ ...prev, [col]: val })); setPageIndex(0); }}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
      />

      <MessageDetailDialog
        msg={detail}
        open={!!detail}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}
