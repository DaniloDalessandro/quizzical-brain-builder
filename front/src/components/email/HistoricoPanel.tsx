'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { cn } from '@/lib/utils';
import {
  Loader2, Mail, MoreHorizontal, RefreshCw,
  CheckCircle, XCircle, Clock, Send, AlertCircle,
  SlidersHorizontal, Eye, MousePointerClick, User,
  Calendar, FileText, History, MailOpen,
} from 'lucide-react';

/* ─── Tipos ─────────────────────────────────────────────────────────────────── */

interface HistoryItem {
  id: string;
  to_email: string;
  subject: string;
  provider: string;
  status: string;
  status_label: string;
  template_name: string | null;
  sent_at: string;
  error: string;
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

const STATUS_MAP: Record<string, { label: string; icon: React.ElementType; className: string }> = {
  sent:      { label: 'Enviado',    icon: Send,             className: 'text-blue-600   bg-blue-500/10   border-blue-200'   },
  delivered: { label: 'Entregue',   icon: CheckCircle,      className: 'text-green-600  bg-green-500/10  border-green-200'  },
  opened:    { label: 'Aberto',     icon: MailOpen,          className: 'text-purple-600 bg-purple-500/10 border-purple-200' },
  clicked:   { label: 'Clicado',    icon: MousePointerClick, className: 'text-indigo-600 bg-indigo-500/10 border-indigo-200' },
  bounced:   { label: 'Rejeitado',  icon: XCircle,           className: 'text-orange-600 bg-orange-500/10 border-orange-200' },
  failed:    { label: 'Falhou',     icon: XCircle,           className: 'text-red-600    bg-red-500/10    border-red-200'    },
  spam:      { label: 'Spam',       icon: AlertCircle,       className: 'text-yellow-600 bg-yellow-500/10 border-yellow-200' },
};

function fmt(d: string | null) {
  if (!d) return '-';
  return format(new Date(d), 'dd/MM/yy HH:mm', { locale: ptBR });
}

function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = STATUS_MAP[status] ?? { label: label ?? status, icon: Clock, className: 'text-muted-foreground bg-muted border-border' };
  const Icon = s.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border', s.className)}>
      <Icon className="h-3 w-3" />{label ?? s.label}
    </span>
  );
}

/* ─── Stats row ─────────────────────────────────────────────────────────────── */

function StatsRow({ data }: { data: HistoryItem[] }) {
  const counts = useMemo(() => {
    // So 'sent' e 'failed' acontecem: o envio e sincrono e nada no backend
    // acompanha entrega, abertura ou clique depois que o e-mail sai.
    const c = { total: data.length, sent: 0, failed: 0 };
    for (const m of data) {
      if      (m.status === 'failed') c.failed++;
      else if (m.status === 'sent')   c.sent++;
    }
    return c;
  }, [data]);

  const cards = [
    { label: 'Total',    value: counts.total,  icon: History,    className: 'text-foreground' },
    { label: 'Enviados', value: counts.sent,   icon: CheckCircle, className: 'text-green-600' },
    { label: 'Falhou',   value: counts.failed, icon: XCircle,     className: 'text-red-600'   },
  ];

  return (
    <div className="grid grid-cols-3 gap-2">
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

function EmailDetailDialog({ item, open, onClose }: { item: HistoryItem | null; open: boolean; onClose: () => void }) {
  if (!item) return null;

  const rows: { icon: React.ElementType; label: string; value: React.ReactNode }[] = [
    { icon: User,              label: 'Destinatário', value: item.to_email },
    { icon: Mail,              label: 'Assunto',      value: item.subject },
    { icon: Calendar,          label: 'Enviado em',   value: fmt(item.sent_at) },
    { icon: FileText,          label: 'Template',     value: item.template_name || '-' },
    { icon: Send,              label: 'Provider',     value: item.provider || '-' },
  ];

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            Detalhes do E-mail
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge status={item.status} label={item.status_label} />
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

          {item.error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex gap-2">
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-red-600 mb-1">ERRO</p>
                <p className="text-xs text-red-700 whitespace-pre-wrap">{item.error}</p>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Componente principal ──────────────────────────────────────────────────── */

// Sem a coluna "Engajamento": nada no backend registra abertura ou clique,
// entao ela aparecia sempre vazia.
const ALL_COLS   = ['to_email', 'subject', 'status', 'template_name', 'provider', 'sent_at'];
// Os unicos status que um envio realmente alcanca.
const FILTER_STATUSES = ['sent', 'failed'] as const;
const AUDIT_COLS = ['provider', 'sent_at'];
const ALWAYS_VIS = ['status'];

export function HistoricoPanel() {
  const [data,      setData]      = useState<HistoryItem[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 20;

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [detail,        setDetail]        = useState<HistoryItem | null>(null);

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'email-history-v1',
    ALL_COLS,
    AUDIT_COLS,
    4,
    ALWAYS_VIS,
  );

  /* ── Filtragem client-side ─────────────────────────────────────────────── */

  const filteredData = useMemo(() => data.filter(d => {
    if (columnFilters.to_email) {
      if (!d.to_email.toLowerCase().includes(columnFilters.to_email.toLowerCase())) return false;
    }
    if (columnFilters.subject) {
      if (!d.subject.toLowerCase().includes(columnFilters.subject.toLowerCase())) return false;
    }
    if (columnFilters.status && d.status !== columnFilters.status) return false;
    if (columnFilters.template_name) {
      if (!(d.template_name ?? '').toLowerCase().includes(columnFilters.template_name.toLowerCase())) return false;
    }
    if (columnFilters.provider) {
      if (!d.provider.toLowerCase().includes(columnFilters.provider.toLowerCase())) return false;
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
      const res  = await fetch(`${API}/emails/history/?page_size=500`, { credentials: 'include' });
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

  /* ── Columns ────────────────────────────────────────────────────────────── */

  const columns = useMemo<ColumnDef<HistoryItem>[]>(() => [
    {
      accessorKey: 'to_email',
      header: 'Destinatário',
      meta: { label: 'Destinatário', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div className="min-w-[160px]">
          <p className="font-medium text-xs truncate max-w-[200px]">{row.original.to_email}</p>
        </div>
      ),
    },
    {
      accessorKey: 'subject',
      header: 'Assunto',
      meta: { label: 'Assunto', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div className="max-w-[240px]">
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{row.original.subject}</p>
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
      cell: ({ row }) => <StatusBadge status={row.original.status} label={row.original.status_label} />,
    },
    {
      accessorKey: 'template_name',
      header: 'Template',
      meta: { label: 'Template', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground">{(getValue() as string | null) ?? '-'}</span>
      ),
    },
    {
      accessorKey: 'provider',
      header: 'Provider',
      meta: { label: 'Provider', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground">{(getValue() as string) || '-'}</span>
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
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => setDetail(row.original)}>
              <Eye className="h-4 w-4 mr-2 text-primary" />Ver detalhes
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ], []);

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
      <DataTable<HistoryItem>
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

      <EmailDetailDialog
        item={detail}
        open={!!detail}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}
