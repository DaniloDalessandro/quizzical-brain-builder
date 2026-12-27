'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { makeAuditColumns } from '@/lib/columns';
import Layout from '@/components/layout/Layout';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { CatalogSheet } from '@/components/admin/CatalogSheet';
import { VoucherDetailsDialog } from '@/components/vouchers/VoucherDetailsDialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Ban, Copy, Eye, Loader2, Pencil, Plus, SlidersHorizontal, Ticket } from 'lucide-react';

type VoucherStatus = 'active' | 'used' | 'revoked';

interface VoucherItem {
  id: string;
  code: string;
  duration_months: 1 | 3 | 6;
  duration_display: string;
  note: string;
  status: VoucherStatus;
  status_display: string;
  used_by_name: string | null;
  used_by_email: string | null;
  used_at: string | null;
  premium_ends_at: string | null;
  premium_active: boolean;
  revoked_at: string | null;
  revoked_by_name: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

const DURATIONS = [
  { value: '1', label: '1 mês' },
  { value: '3', label: '3 meses' },
  { value: '6', label: '6 meses' },
];

const STATUS_STYLE: Record<VoucherStatus, string> = {
  active:  'text-green-600 border-green-300 bg-green-50 dark:bg-green-950/20',
  used:    'text-blue-600 border-blue-300 bg-blue-50 dark:bg-blue-950/20',
  revoked: 'text-red-500 border-red-300 bg-red-50 dark:bg-red-950/20',
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;

async function copyText(text: string, msg: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(msg);
  } catch {
    toast.error('Não foi possível copiar.');
  }
}

export default function VouchersPage() {
  useEffect(() => { document.title = 'NexusIA | Vouchers'; }, []);

  const [data,      setData]      = useState<VoucherItem[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 15;

  // Sheet (gerar / editar)
  const [sheetOpen,    setSheetOpen]    = useState(false);
  const [editing,      setEditing]      = useState<VoucherItem | null>(null);
  const [formDuration, setFormDuration] = useState('1');
  const [formQuantity, setFormQuantity] = useState('1');
  const [formNote,     setFormNote]     = useState('');
  const [saving,       setSaving]       = useState(false);

  // Detalhes (quem usou)
  const [detailsTarget, setDetailsTarget] = useState<VoucherItem | null>(null);

  // Revogar
  const [revokeTarget, setRevokeTarget] = useState<VoucherItem | null>(null);
  const [revoking,     setRevoking]     = useState(false);

  // Filtro padrão: só ativos
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ status: 'active' });

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'vouchers',
    ['code', 'duration_months', 'status', 'used_by_email', 'used_at', 'premium_ends_at', 'note',
     'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    ['created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    7,
    ['code', 'status'],
  );

  const filteredData = useMemo(() => data.filter(v => {
    if (columnFilters.code && !v.code.toLowerCase().includes(columnFilters.code.toLowerCase().trim())) return false;
    if (columnFilters.status && v.status !== columnFilters.status) return false;
    if (columnFilters.duration_months && String(v.duration_months) !== columnFilters.duration_months) return false;
    if (columnFilters.used_by_email && !(v.used_by_email ?? '').toLowerCase().includes(columnFilters.used_by_email.toLowerCase())) return false;
    if (columnFilters.note && !v.note.toLowerCase().includes(columnFilters.note.toLowerCase())) return false;
    return true;
  }), [data, columnFilters]);

  const counts = useMemo(() => ({
    active:  data.filter(v => v.status === 'active').length,
    used:    data.filter(v => v.status === 'used').length,
    revoked: data.filter(v => v.status === 'revoked').length,
  }), [data]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/accounts/vouchers/`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch {
      toast.error('Erro ao carregar vouchers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openAdd = useCallback(() => {
    setEditing(null); setFormDuration('1'); setFormQuantity('1'); setFormNote('');
    setSheetOpen(true);
  }, []);

  const openEdit = useCallback((row: VoucherItem) => {
    setEditing(row); setFormDuration(String(row.duration_months)); setFormNote(row.note ?? '');
    setSheetOpen(true);
  }, []);

  const handleSave = async () => {
    const quantity = Number(formQuantity);
    if (!editing && (!Number.isInteger(quantity) || quantity < 1 || quantity > 50)) {
      toast.error('Quantidade deve ser entre 1 e 50.');
      return;
    }
    setSaving(true);
    try {
      const url    = editing ? `${API}/accounts/vouchers/${editing.id}/` : `${API}/accounts/vouchers/`;
      const method = editing ? 'PATCH' : 'POST';
      const body   = editing
        ? { duration_months: Number(formDuration), note: formNote.trim() }
        : { duration_months: Number(formDuration), quantity, note: formNote.trim() };
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.detail ?? json.duration_months?.[0] ?? json.quantity?.[0] ?? json.note?.[0] ?? 'Erro ao salvar.';
        throw new Error(msg);
      }
      if (editing) {
        toast('Voucher atualizado.');
      } else {
        const codes = (json as VoucherItem[]).map(v => v.code);
        toast.success(codes.length === 1 ? `Voucher ${codes[0]} gerado.` : `${codes.length} vouchers gerados.`, {
          action: { label: 'Copiar', onClick: () => copyText(codes.join('\n'), 'Códigos copiados!') },
        });
      }
      setSheetOpen(false);
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      const res = await fetch(`${API}/accounts/vouchers/${revokeTarget.id}/revoke/`, {
        method: 'POST', credentials: 'include',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail ?? 'Erro ao revogar.');
      toast('Voucher revogado', {
        description: revokeTarget.status === 'used' ? 'O Premium liberado por ele foi encerrado.' : 'O código não pode mais ser usado.',
      });
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erro ao revogar.');
    } finally {
      setRevoking(false); setRevokeTarget(null);
    }
  };

  const columns = useMemo<ColumnDef<VoucherItem>[]>(() => [
    {
      accessorKey: 'code',
      header: 'Código',
      meta: { label: 'Código', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => {
        const code = getValue() as string;
        return (
          <button
            onClick={e => { e.stopPropagation(); copyText(code, `Código ${code} copiado!`); }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-sm font-semibold tracking-wide hover:text-primary transition-colors"
            title="Copiar código"
          >
            {code}
            <Copy className="h-3 w-3 opacity-50" />
          </button>
        );
      },
    },
    {
      accessorKey: 'duration_months',
      header: 'Duração',
      meta: { label: 'Duração', filterable: true, filterType: 'select', filterOptions: DURATIONS },
      cell: ({ row }) => <span className="text-sm">{row.original.duration_display}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'active', label: 'Ativo' },
          { value: 'used', label: 'Usado' },
          { value: 'revoked', label: 'Revogado' },
        ],
      },
      cell: ({ row }) => (
        <Badge variant="outline" className={STATUS_STYLE[row.original.status]}>
          {row.original.status_display}
        </Badge>
      ),
    },
    {
      accessorKey: 'used_by_email',
      header: 'Usado por',
      meta: { label: 'Usado por', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (getValue() as string | null) ?? <span className="text-muted-foreground/40">-</span>,
    },
    {
      accessorKey: 'used_at',
      header: 'Usado em',
      meta: { label: 'Usado em' },
      cell: ({ getValue }) => fmtDate(getValue() as string | null) ?? <span className="text-muted-foreground/40">-</span>,
    },
    {
      accessorKey: 'premium_ends_at',
      header: 'Premium até',
      meta: { label: 'Premium até' },
      cell: ({ row }) => {
        const v = row.original;
        if (!v.premium_ends_at) return <span className="text-muted-foreground/40">-</span>;
        return (
          <span className={v.status === 'revoked' ? 'line-through text-muted-foreground' : ''}>
            {new Date(v.premium_ends_at).toLocaleDateString('pt-BR')}
          </span>
        );
      },
    },
    {
      accessorKey: 'note',
      header: 'Observação',
      meta: { label: 'Observação', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => {
        const note = getValue() as string;
        return note
          ? <span className="block max-w-[220px] truncate text-sm" title={note}>{note}</span>
          : <span className="text-muted-foreground/40">-</span>;
      },
    },
    ...makeAuditColumns<VoucherItem>(),
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => {
        const v = row.original;
        return (
          <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
            <Button
              size="icon" variant="ghost" className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
              onClick={() => setDetailsTarget(v)} title="Detalhes" aria-label={`Detalhes do voucher ${v.code}`}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon" variant="ghost" className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
              onClick={() => copyText(v.code, `Código ${v.code} copiado!`)} title="Copiar código"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            {v.status === 'active' && (
              <Button
                size="icon" variant="ghost" className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
                onClick={() => openEdit(v)} title="Editar"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            {v.status !== 'revoked' && (
              <Button
                size="icon" variant="ghost" className="h-7 w-7 hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setRevokeTarget(v)} title="Revogar"
              >
                <Ban className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        );
      },
    },
  ], [openEdit]);

  return (
    <AdminGuard>
      <Layout>
        <div className="container py-8 space-y-6">

          {/* Page header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                <Ticket className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Vouchers</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  {loading ? (
                    <span className="inline-block w-24 h-3 rounded bg-muted-foreground/20 animate-pulse" />
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{counts.active}</span> ativos
                      <span className="text-muted-foreground/70"> · {counts.used} usados · {counts.revoked} revogados</span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={openAdd} className="gap-2 shadow-sm">
                <Plus className="h-4 w-4" />Gerar Vouchers
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2 shadow-sm">
                    <SlidersHorizontal className="h-4 w-4" />
                    Colunas
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <div className="flex items-center justify-between px-2 py-1.5">
                    <DropdownMenuLabel className="text-xs text-muted-foreground p-0">
                      Colunas visíveis
                    </DropdownMenuLabel>
                  </div>
                  <DropdownMenuSeparator />
                  {columns
                    .filter(col => !!(col as { meta?: { label?: string } }).meta?.label)
                    .map(col => {
                      const c = col as { accessorKey?: string; id?: string; meta?: { label?: string; audit?: boolean } };
                      const id = c.accessorKey ?? c.id ?? '';
                      const isAudit = !!c.meta?.audit;
                      return (
                        <DropdownMenuCheckboxItem
                          key={id}
                          checked={columnVisibility[id] !== false}
                          onCheckedChange={v => setColumnVisibility(prev => ({ ...prev, [id]: v }))}
                          onSelect={e => e.preventDefault()}
                          className="text-sm"
                        >
                          <span className={isAudit ? 'text-muted-foreground' : ''}>{c.meta?.label ?? id}</span>
                          {isAudit && (
                            <span className="ml-auto text-[10px] text-muted-foreground/60 font-normal">auditoria</span>
                          )}
                        </DropdownMenuCheckboxItem>
                      );
                    })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <DataTable<VoucherItem>
            title=""
            hideColumnsToggle
            columns={columns}
            data={filteredData}
            pageIndex={pageIndex}
            pageSize={pageSize}
            totalCount={filteredData.length}
            onPageChange={setPageIndex}
            initialFilters={[{ id: 'status', value: 'active' }]}
            onFilterChange={(col, val) => { setColumnFilters(prev => ({ ...prev, [col]: val })); setPageIndex(0); }}
            columnVisibility={columnVisibility}
            onColumnVisibilityChange={setColumnVisibility}
          />
        </div>

        {/* Gerar / editar */}
        <CatalogSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          icon={<Ticket className="h-5 w-5 text-primary" />}
          title={editing ? `Editar Voucher ${editing.code}` : 'Gerar Vouchers'}
          description={editing
            ? 'Só vouchers ativos (ainda não usados) podem ser editados.'
            : 'Cada código é de uso único e libera o Premium para um usuário do plano gratuito.'}
          onSave={handleSave}
          saving={saving}
          saveLabel={editing ? 'Salvar' : 'Gerar'}
        >
          <div className="space-y-1.5">
            <Label htmlFor="voucher-duration">Duração do Premium <span className="text-destructive">*</span></Label>
            <Select value={formDuration} onValueChange={setFormDuration}>
              <SelectTrigger id="voucher-duration">
                <SelectValue placeholder="Selecione…" />
              </SelectTrigger>
              <SelectContent>
                {DURATIONS.map(d => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {!editing && (
            <div className="space-y-1.5">
              <Label htmlFor="voucher-quantity">Quantidade <span className="text-destructive">*</span></Label>
              <Input
                id="voucher-quantity"
                type="number" min={1} max={50}
                value={formQuantity}
                onChange={e => setFormQuantity(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">De 1 a 50 códigos por vez.</p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="voucher-note">Observação</Label>
            <Input
              id="voucher-note"
              placeholder="Ex: Campanha de lançamento, parceiro X…"
              maxLength={200}
              value={formNote}
              onChange={e => setFormNote(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
            />
          </div>
        </CatalogSheet>

        <VoucherDetailsDialog
          voucher={detailsTarget}
          statusClassName={detailsTarget ? STATUS_STYLE[detailsTarget.status] : ''}
          onClose={() => setDetailsTarget(null)}
        />

        {/* Revogar */}
        <AlertDialog open={!!revokeTarget} onOpenChange={v => !v && setRevokeTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revogar voucher?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2">
                  <p>
                    O voucher <strong className="font-mono">{revokeTarget?.code}</strong> não poderá mais ser usado.
                  </p>
                  {revokeTarget?.status === 'used' && (
                    <p className="text-destructive font-medium">
                      Ele já foi usado por {revokeTarget.used_by_email}: o Premium liberado por ele será encerrado agora.
                    </p>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleRevoke}
                disabled={revoking}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {revoking && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Revogar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Layout>
    </AdminGuard>
  );
}
