'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { DeleteConfirmDialog } from '@/components/admin/DeleteConfirmDialog';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter,
} from '@/components/ui/sheet';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  Megaphone, MoreHorizontal, Pencil, Trash2,
  Calendar, Clock, Eye,
  Loader2, CheckCircle, XCircle, SlidersHorizontal,
  RefreshCw, Users, Trash,
} from 'lucide-react';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

export interface Notice {
  id: string;
  title: string;
  message: string;
  notice_type: 'single' | 'period';
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_by: string | null;
  created_by_name: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

interface Dismissal {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  dismissed_at: string;
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

function fmt(d: string | null) {
  if (!d) return '-';
  return format(new Date(d), 'dd/MM/yyyy HH:mm', { locale: ptBR });
}

function TypeBadge({ type }: { type: Notice['notice_type'] }) {
  return type === 'single'
    ? <Badge variant="secondary" className="gap-1 text-xs"><CheckCircle className="h-3 w-3" />Único</Badge>
    : <Badge variant="outline"   className="gap-1 text-xs"><Calendar    className="h-3 w-3" />Período</Badge>;
}

/* ─── DismissalsSheet ────────────────────────────────────────────────────────── */

function DismissalsSheet({ notice, open, onClose }: {
  notice: Notice | null;
  open: boolean;
  onClose: () => void;
}) {
  const [dismissals, setDismissals] = useState<Dismissal[]>([]);
  const [loading,    setLoading]    = useState(false);
  const [removing,   setRemoving]   = useState<string | null>(null);

  useEffect(() => {
    if (!notice || !open) return;
    setLoading(true);
    fetch(`${API}/simulados/notices/${notice.id}/dismissals/`, { credentials: 'include' })
      .then(r => r.json())
      .then(d => setDismissals(Array.isArray(d) ? d : []))
      .catch(() => toast.error('Erro ao carregar usuários'))
      .finally(() => setLoading(false));
  }, [notice, open]);

  const handleRemove = async (d: Dismissal) => {
    setRemoving(d.id);
    try {
      const res = await fetch(`${API}/simulados/notices/${notice!.id}/dismissals/${d.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao remover');
      setDismissals(prev => prev.filter(x => x.id !== d.id));
      toast('Registro removido. O usuário verá o aviso novamente.');
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={v => !v && onClose()}>
      <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[520px] w-full">
        <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <SheetTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />Usuários que receberam
          </SheetTitle>
          {notice && <p className="text-sm text-muted-foreground truncate">{notice.title}</p>}
        </SheetHeader>

        {notice && (
          <div className="px-6 py-3 border-b shrink-0 flex items-center gap-2 flex-wrap">
            <TypeBadge type={notice.notice_type} />
            {notice.is_active
              ? <Badge className="bg-green-500/10 text-green-600 border-0 text-xs gap-1"><CheckCircle className="h-3 w-3" />Ativo</Badge>
              : <Badge variant="secondary" className="text-xs gap-1"><XCircle className="h-3 w-3" />Inativo</Badge>
            }
          </div>
        )}

        <ScrollArea className="flex-1">
          {notice?.notice_type === 'period' ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3 px-6">
              <Calendar className="h-10 w-10 opacity-20" />
              <p className="text-sm font-medium">Rastreamento não disponível</p>
              <p className="text-xs text-center opacity-60 max-w-xs">
                Avisos do tipo Período são exibidos para todos os usuários durante o intervalo ativo. Visualizações individuais não são registradas.
              </p>
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : dismissals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
              <Users className="h-10 w-10 opacity-20" />
              <p className="text-sm font-medium">Nenhum usuário dispensou este aviso ainda</p>
            </div>
          ) : (
            <div className="divide-y">
              <div className="px-6 py-2.5 bg-muted/30 shrink-0">
                <p className="text-xs text-muted-foreground font-medium">
                  {dismissals.length} usuário{dismissals.length !== 1 ? 's' : ''} dispensaram este aviso
                </p>
              </div>
              {dismissals.map(d => (
                <div key={d.id} className="flex items-center gap-3 px-6 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{d.user_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{d.user_email}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {format(new Date(d.dismissed_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    </p>
                  </div>
                  <Button
                    variant="ghost" size="sm"
                    className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                    disabled={removing === d.id}
                    onClick={() => handleRemove(d)}
                    title="Remover: o usuário verá o aviso novamente"
                  >
                    {removing === d.id
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <Trash className="h-3.5 w-3.5" />
                    }
                    Remover
                  </Button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="px-6 py-4 border-t shrink-0">
          <Button variant="outline" className="w-full" onClick={onClose}>Fechar</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const emptyForm = (): Partial<Notice> => ({
  title: '', message: '', notice_type: 'single', is_active: true,
  starts_at: null, ends_at: null,
});

/* ─── Componente ─────────────────────────────────────────────────────────────── */

export function AvisosListaPanel() {
  const [data,      setData]      = useState<Notice[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 15;

  const [sheetOpen, setSheetOpen]   = useState(false);
  const [editing,   setEditing]     = useState<Notice | null>(null);
  const [form,      setForm]        = useState<Partial<Notice>>(emptyForm());
  const [saving,    setSaving]      = useState(false);

  const [deleteTarget,     setDeleteTarget]     = useState<Notice | null>(null);
  const [deleting,         setDeleting]         = useState(false);
  const [dismissalsNotice, setDismissalsNotice] = useState<Notice | null>(null);

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ is_active: 'true' });
  const [autoRefresh,   setAutoRefresh]   = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'avisos-v2',
    ['title', 'notice_type', 'starts_at', 'ends_at', 'is_active', 'created_at', 'created_by_name', 'updated_at', 'updated_by_name'],
    ['starts_at', 'ends_at', 'created_at', 'created_by_name', 'updated_at', 'updated_by_name'],
    3,
    ['is_active'],
  );

  const filteredData = useMemo(() => data.filter(d => {
    if (columnFilters.title) {
      const q = columnFilters.title.toLowerCase();
      if (!d.title.toLowerCase().includes(q) && !d.message.toLowerCase().includes(q)) return false;
    }
    if (columnFilters.notice_type && d.notice_type !== columnFilters.notice_type) return false;
    if (columnFilters.is_active    && String(d.is_active) !== columnFilters.is_active) return false;
    if (columnFilters.created_by_name) {
      const q = columnFilters.created_by_name.toLowerCase();
      if (!(d.created_by_name ?? '').toLowerCase().includes(q)) return false;
    }
    if (columnFilters.updated_by_name) {
      const q = columnFilters.updated_by_name.toLowerCase();
      if (!(d.updated_by_name ?? '').toLowerCase().includes(q)) return false;
    }
    if (columnFilters.created_at) {
      const q = columnFilters.created_at.toLowerCase();
      if (!fmt(d.created_at).toLowerCase().includes(q)) return false;
    }
    if (columnFilters.updated_at) {
      const q = columnFilters.updated_at.toLowerCase();
      if (!fmt(d.updated_at).toLowerCase().includes(q)) return false;
    }
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchNotices = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/simulados/notices/admin/`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch {
      toast.error('Erro ao carregar avisos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchNotices(); }, [fetchNotices]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoRefresh) {
      timerRef.current = setInterval(fetchNotices, 30_000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [autoRefresh, fetchNotices]);

  const openEdit = useCallback((row: Notice) => {
    setEditing(row);
    setForm({
      title:       row.title,
      message:     row.message,
      notice_type: row.notice_type,
      is_active:   row.is_active,
      starts_at:   row.starts_at ? row.starts_at.slice(0, 16) : null,
      ends_at:     row.ends_at   ? row.ends_at.slice(0, 16)   : null,
    });
    setSheetOpen(true);
  }, []);

  const handleSave = async () => {
    if (!form.title?.trim())   { toast.error('Título obrigatório');   return; }
    if (!form.message?.trim()) { toast.error('Mensagem obrigatória'); return; }
    if (form.notice_type === 'period') {
      if (!form.starts_at) { toast.error('Data de início obrigatória'); return; }
      if (!form.ends_at)   { toast.error('Data de término obrigatória'); return; }
      if (new Date(form.ends_at) <= new Date(form.starts_at)) {
        toast.error('Data de término deve ser posterior ao início');
        return;
      }
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title:       form.title!.trim(),
        message:     form.message!.trim(),
        notice_type: form.notice_type,
        is_active:   form.is_active,
        starts_at:   form.notice_type === 'period' ? form.starts_at : null,
        ends_at:     form.notice_type === 'period' ? form.ends_at   : null,
      };
      const url    = editing ? `${API}/simulados/notices/${editing.id}/` : `${API}/simulados/notices/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail ?? JSON.stringify(err));
      }
      toast(editing ? 'Aviso atualizado' : 'Aviso criado');
      setSheetOpen(false);
      fetchNotices();
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/simulados/notices/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir');
      toast('Aviso excluído');
      fetchNotices();
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const noticeColumns = useMemo<ColumnDef<Notice>[]>(() => [
    {
      accessorKey: 'title',
      header: 'Título',
      meta: { label: 'Título', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div className="max-w-[220px]">
          <p className="font-medium text-sm truncate">{row.original.title}</p>
          <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{row.original.message}</p>
        </div>
      ),
    },
    {
      accessorKey: 'notice_type',
      header: 'Tipo',
      meta: {
        label: 'Tipo', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'single', label: 'Único'   },
          { value: 'period', label: 'Período' },
        ],
      },
      cell: ({ getValue }) => <TypeBadge type={getValue() as Notice['notice_type']} />,
    },
    {
      accessorKey: 'starts_at',
      header: 'Início',
      meta: { label: 'Início' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{fmt(getValue() as string | null)}</span>,
    },
    {
      accessorKey: 'ends_at',
      header: 'Término',
      meta: { label: 'Término' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{fmt(getValue() as string | null)}</span>,
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'true',  label: 'Ativo'   },
          { value: 'false', label: 'Inativo' },
        ],
      },
      cell: ({ getValue }) => (
        getValue()
          ? <Badge className="bg-green-500/10 text-green-600 border-0 text-xs gap-1"><CheckCircle className="h-3 w-3" />Ativo</Badge>
          : <Badge variant="secondary" className="text-xs gap-1"><XCircle className="h-3 w-3" />Inativo</Badge>
      ),
    },
    {
      accessorKey: 'created_at',
      header: 'Criado em',
      meta: { label: 'Criado em', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{fmt(getValue() as string)}</span>,
    },
    {
      accessorKey: 'created_by_name',
      header: 'Criado por',
      meta: { label: 'Criado por', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{(getValue() as string | null) ?? '-'}</span>,
    },
    {
      accessorKey: 'updated_at',
      header: 'Atualizado em',
      meta: { label: 'Atualizado em', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{fmt(getValue() as string)}</span>,
    },
    {
      accessorKey: 'updated_by_name',
      header: 'Atualizado por',
      meta: { label: 'Atualizado por', audit: true, filterable: true, filterType: 'text' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{(getValue() as string | null) ?? '-'}</span>,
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
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => window.open(`/admin/comunicacao/avisos/${row.original.id}`, '_blank')}>
              <Eye className="h-4 w-4 mr-2" />Visualizar
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setDismissalsNotice(row.original)}>
              <Users className="h-4 w-4 mr-2" />Usuários que receberam
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openEdit(row.original)}>
              <Pencil className="h-4 w-4 mr-2" />Editar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => setDeleteTarget(row.original)}
            >
              <Trash2 className="h-4 w-4 mr-2" />Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ], [openEdit]);

  return (
    <div className="space-y-4 h-full overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">

      {/* Toolbar */}
      <div className="flex items-center gap-2">
        <div className="flex items-center ml-auto">
          <Button variant="outline" size="icon" className="h-9 w-9 rounded-r-none border-r-0" onClick={fetchNotices} disabled={loading}>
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
            {noticeColumns.filter(col => !!(col as any).meta?.label).map(col => {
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

      <DataTable<Notice>
        title=""
        hideColumnsToggle
        columns={noticeColumns}
        data={filteredData}
        pageIndex={pageIndex}
        pageSize={pageSize}
        totalCount={filteredData.length}
        onPageChange={setPageIndex}
        initialFilters={[{ id: 'is_active', value: 'true' }]}
        onFilterChange={(col, val) => { setColumnFilters(prev => ({ ...prev, [col]: val })); setPageIndex(0); }}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
      />

      {/* Sheet Criar/Editar */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[45vw] w-full">
          <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0">
            <SheetTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" />
              {editing ? 'Editar Aviso' : 'Novo Aviso'}
            </SheetTitle>
          </SheetHeader>

          <ScrollArea className="flex-1 min-h-0">
            <div className="px-6 py-5 space-y-5">

              <div className="space-y-1.5">
                <Label htmlFor="notice-title">Título <span className="text-destructive">*</span></Label>
                <Input
                  id="notice-title"
                  placeholder="Ex: Manutenção programada"
                  maxLength={150}
                  value={form.title ?? ''}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                />
                <p className="text-xs text-muted-foreground text-right">{(form.title ?? '').length}/150</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="notice-message">Mensagem <span className="text-destructive">*</span></Label>
                <Textarea
                  id="notice-message"
                  placeholder="Descreva o aviso com detalhes…"
                  className="min-h-[120px] resize-y"
                  value={form.message ?? ''}
                  onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label>Tipo de exibição</Label>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { value: 'single', label: 'Aviso Único',  desc: 'Exibido uma vez por usuário.',             icon: CheckCircle },
                    { value: 'period', label: 'Por Período',  desc: 'Exibido dentro de um intervalo de datas.', icon: Calendar   },
                  ] as const).map(({ value, label, desc, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, notice_type: value }))}
                      className={cn(
                        'text-left p-3 rounded-xl border transition-colors',
                        form.notice_type === value ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40',
                      )}
                    >
                      <Icon className={cn('h-4 w-4 mb-1', form.notice_type === value ? 'text-primary' : 'text-muted-foreground')} />
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {form.notice_type === 'period' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="starts-at" className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />Início <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="starts-at"
                      type="datetime-local"
                      value={form.starts_at ?? ''}
                      onChange={e => setForm(f => ({ ...f, starts_at: e.target.value || null }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ends-at" className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />Término <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="ends-at"
                      type="datetime-local"
                      value={form.ends_at ?? ''}
                      onChange={e => setForm(f => ({ ...f, ends_at: e.target.value || null }))}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between p-3 rounded-xl border">
                <div>
                  <p className="text-sm font-medium">Aviso ativo</p>
                  <p className="text-xs text-muted-foreground">Quando ativo, será exibido aos usuários.</p>
                </div>
                <Switch
                  checked={form.is_active ?? true}
                  onCheckedChange={v => setForm(f => ({ ...f, is_active: v }))}
                />
              </div>

            </div>
          </ScrollArea>

          <SheetFooter className="px-6 py-4 border-t shrink-0 flex gap-2">
            <Button variant="outline" onClick={() => setSheetOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={handleSave} disabled={saving} className="flex-1">
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? 'Salvar' : 'Criar Aviso'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <DismissalsSheet
        notice={dismissalsNotice}
        open={!!dismissalsNotice}
        onClose={() => setDismissalsNotice(null)}
      />

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={v => !v && setDeleteTarget(null)}
        title="Excluir Aviso"
        description={
          <>
            Deseja excluir <strong>&quot;{deleteTarget?.title}&quot;</strong>?
            Esta ação é permanente e não pode ser desfeita.
          </>
        }
        onConfirm={handleDelete}
        loading={deleting}
      />
    </div>
  );
}
