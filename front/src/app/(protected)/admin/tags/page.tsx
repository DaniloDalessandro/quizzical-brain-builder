'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useAuth } from '@/hooks/useAuth';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { makeAuditColumns } from '@/lib/columns';
import { cn } from '@/lib/utils';
import Layout from '@/components/layout/Layout';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { StatusBadge } from '@/components/ui/status-badge';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { CatalogSheet } from '@/components/admin/CatalogSheet';
import { ActiveToggle } from '@/components/admin/ActiveToggle';
import { DeleteConfirmDialog } from '@/components/admin/DeleteConfirmDialog';
import { RowActions } from '@/components/admin/RowActions';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tag, Plus, SlidersHorizontal } from 'lucide-react';

interface TagItem {
  id: string;
  name: string;
  slug: string;
  color: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

const COLOR_PALETTE = [
  { value: '#6366f1', label: 'Índigo'   },
  { value: '#8b5cf6', label: 'Violeta'  },
  { value: '#ec4899', label: 'Rosa'     },
  { value: '#ef4444', label: 'Vermelho' },
  { value: '#f97316', label: 'Laranja'  },
  { value: '#eab308', label: 'Amarelo'  },
  { value: '#22c55e', label: 'Verde'    },
  { value: '#06b6d4', label: 'Ciano'    },
  { value: '#3b82f6', label: 'Azul'     },
  { value: '#64748b', label: 'Cinza'    },
];

export default function TagsPage() {
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Tags'; }, []);

  const [data,       setData]       = useState<TagItem[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [pageIndex,  setPageIndex]  = useState(0);
  const pageSize = 15;

  const [sheetOpen,  setSheetOpen]  = useState(false);
  const [editing,    setEditing]    = useState<TagItem | null>(null);
  const [formName,   setFormName]   = useState('');
  const [formColor,  setFormColor]  = useState('#6366f1');
  const [formActive, setFormActive] = useState(true);
  const [saving,     setSaving]     = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TagItem | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ is_active: 'true' });

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'tags',
    ['name', 'is_active', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    ['created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    5,
    ['is_active'],
  );

  const filteredData = useMemo(() => data.filter(t => {
    if (columnFilters.name && !t.name.toLowerCase().includes(columnFilters.name.toLowerCase())) return false;
    if (columnFilters.is_active && String(t.is_active) !== columnFilters.is_active)             return false;
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/simulados/catalog/tags/?all=1`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch {
      toast.error('Erro ao carregar tags');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openAdd = useCallback(() => {
    setEditing(null); setFormName(''); setFormColor('#6366f1'); setFormActive(true); setSheetOpen(true);
  }, []);

  const openEdit = useCallback((row: TagItem) => {
    setEditing(row); setFormName(row.name); setFormColor(row.color || '#6366f1'); setFormActive(row.is_active); setSheetOpen(true);
  }, []);

  const handleSave = async () => {
    if (!formName.trim()) { toast.error('Nome obrigatório'); return; }
    setSaving(true);
    try {
      const url    = editing ? `${API}/simulados/catalog/tags/${editing.id}/` : `${API}/simulados/catalog/tags/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: formName.trim(), color: formColor, is_active: formActive }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.name?.[0] ?? err.detail ?? 'Erro ao salvar');
      }
      toast(editing ? 'Tag atualizada' : 'Tag criada');
      setSheetOpen(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/simulados/catalog/tags/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir');
      toast('Tag excluída', { description: 'Removida logicamente do sistema.' });
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false); setDeleteTarget(null);
    }
  };

  const columns = useMemo<ColumnDef<TagItem>[]>(() => [
    {
      accessorKey: 'name',
      header: 'Nome',
      meta: { label: 'Nome', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div className="flex items-center gap-2.5">
          <span
            className="shrink-0 w-3 h-3 rounded-full ring-1 ring-border/60"
            style={{ backgroundColor: row.original.color || '#6366f1' }}
          />
          <span className="font-medium text-sm">{row.original.name}</span>
        </div>
      ),
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [{ value: 'true', label: 'Ativa' }, { value: 'false', label: 'Inativa' }],
      },
      cell: ({ getValue }) => (
        <StatusBadge active={getValue() as boolean} activeLabel="Ativa" inactiveLabel="Inativa" />
      ),
    },
    ...makeAuditColumns<TagItem>(),
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => (
        <RowActions
          onEdit={() => openEdit(row.original)}
          onDelete={() => setDeleteTarget(row.original)}
          canDelete={isAdmin}
        />
      ),
    },
  ], [openEdit, isAdmin]);

  return (
    <AdminGuard>
      <Layout>
        <div className="container py-8 space-y-6">

          {/* Page header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                <Tag className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Tags</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  {loading ? (
                    <span className="inline-block w-24 h-3 rounded bg-muted-foreground/20 animate-pulse" />
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{filteredData.length}</span>
                      {' '}{filteredData.length === 1 ? 'tag' : 'tags'}
                      {filteredData.length !== data.length && (
                        <span className="text-muted-foreground/70"> de {data.length} total</span>
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={openAdd} className="gap-2 shadow-sm">
                <Plus className="h-4 w-4" />Nova Tag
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
                    <DropdownMenuLabel className="text-xs text-muted-foreground p-0">Colunas visíveis</DropdownMenuLabel>
                  </div>
                  <DropdownMenuSeparator />
                  {columns.filter(col => !!(col as any).meta?.label || !!(col as any).accessorKey).map(col => {
                    const id = (col as any).accessorKey ?? (col as any).id;
                    const meta = (col as any).meta;
                    const isAudit = !!meta?.audit;
                    return (
                      <DropdownMenuCheckboxItem key={id} checked={columnVisibility[id] !== false}
                        onCheckedChange={v => setColumnVisibility(prev => ({ ...prev, [id]: v }))}
                        onSelect={e => e.preventDefault()} className="text-sm">
                        <span className={isAudit ? 'text-muted-foreground' : ''}>{meta?.label ?? id}</span>
                        {isAudit && <span className="ml-auto text-[10px] text-muted-foreground/60 font-normal">auditoria</span>}
                      </DropdownMenuCheckboxItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <DataTable<TagItem>
            title=""
            hideColumnsToggle
            columns={columns}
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
        </div>

        <CatalogSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          icon={<Tag className="h-5 w-5" style={{ color: formColor }} />}
          iconContainerClassName="p-2 rounded-lg shrink-0"
          iconContainerStyle={{ backgroundColor: `${formColor}25` }}
          title={editing ? 'Editar Tag' : 'Nova Tag'}
          description={editing ? 'Altere os dados da tag.' : 'Preencha os dados para criar uma nova tag.'}
          onSave={handleSave}
          saving={saving}
          saveLabel={editing ? 'Salvar' : 'Criar'}
        >
          <div className="space-y-1.5">
            <Label htmlFor="tag-name">Nome <span className="text-destructive">*</span></Label>
            <Input
              id="tag-name"
              placeholder="Ex: Concurso, Vestibular, Difícil…"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
            />
          </div>

          <Separator />

          <div className="space-y-3">
            <Label>Cor / Tag visual</Label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map(c => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => setFormColor(c.value)}
                  className={cn(
                    'w-8 h-8 rounded-full ring-offset-2 transition-all hover:scale-110',
                    formColor === c.value ? 'ring-2 ring-primary scale-110' : 'ring-1 ring-border/40',
                  )}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Personalizado:</span>
              <input
                type="color"
                value={formColor}
                onChange={e => setFormColor(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-border/60 bg-transparent p-0.5"
              />
              <span className="text-xs font-mono text-muted-foreground">{formColor}</span>
            </div>
          </div>

          <Separator />

          <ActiveToggle
            checked={formActive}
            onCheckedChange={setFormActive}
            label="Ativa"
            description="Visível para uso nos quizzes"
          />
        </CatalogSheet>

        <DeleteConfirmDialog
          open={!!deleteTarget}
          onOpenChange={v => !v && setDeleteTarget(null)}
          title="Excluir Tag"
          description={
            <>
              Deseja excluir a tag <strong>&quot;{deleteTarget?.name}&quot;</strong>?
              Ela será removida logicamente do sistema.
            </>
          }
          onConfirm={handleDelete}
          loading={deleting}
        />
      </Layout>
    </AdminGuard>
  );
}
