'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useAuth } from '@/hooks/useAuth';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { makeAuditColumns } from '@/lib/columns';
import Layout from '@/components/layout/Layout';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { BookOpen, Plus, SlidersHorizontal } from 'lucide-react';

interface Discipline {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  question_count: number;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

export default function DisciplinesPage() {
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Disciplinas'; }, []);

  const [data,      setData]      = useState<Discipline[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 15;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing,   setEditing]   = useState<Discipline | null>(null);
  const [formName,  setFormName]  = useState('');
  const [formActive,setFormActive]= useState(true);
  const [saving,    setSaving]    = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Discipline | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ is_active: 'true' });

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'disciplines',
    ['name', 'question_count', 'is_active', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    ['created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    5,
    ['is_active'],
  );

  const filteredData = useMemo(() => data.filter(d => {
    if (columnFilters.name && !d.name.toLowerCase().includes(columnFilters.name.toLowerCase())) return false;
    if (columnFilters.is_active && String(d.is_active) !== columnFilters.is_active)             return false;
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/simulados/catalog/disciplines/?all=1`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch {
      toast.error('Erro ao carregar disciplinas');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openAdd = useCallback(() => {
    setEditing(null); setFormName(''); setFormActive(true); setSheetOpen(true);
  }, []);

  const openEdit = useCallback((row: Discipline) => {
    setEditing(row); setFormName(row.name); setFormActive(row.is_active); setSheetOpen(true);
  }, []);

  const handleSave = async () => {
    if (!formName.trim()) { toast.error('Nome obrigatório'); return; }
    setSaving(true);
    try {
      const url    = editing ? `${API}/simulados/catalog/disciplines/${editing.id}/` : `${API}/simulados/catalog/disciplines/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: formName.trim(), is_active: formActive }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.name?.[0] ?? err.detail ?? 'Erro ao salvar');
      }
      toast(editing ? 'Disciplina atualizada' : 'Disciplina criada');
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
      const res = await fetch(`${API}/simulados/catalog/disciplines/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir');
      toast('Disciplina excluída', { description: 'Removida logicamente do sistema.' });
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false); setDeleteTarget(null);
    }
  };

  const columns = useMemo<ColumnDef<Discipline>[]>(() => [
    {
      accessorKey: 'name',
      header: 'Nome',
      meta: { label: 'Nome', filterable: true, filterType: 'text' },
    },
    {
      accessorKey: 'question_count',
      header: 'Perguntas',
      meta: { label: 'Perguntas' },
      cell: ({ getValue }) => (
        <Badge variant="secondary" className="font-mono text-xs">{getValue() as number}</Badge>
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
    ...makeAuditColumns<Discipline>(),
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
                <BookOpen className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Disciplinas</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  {loading ? (
                    <span className="inline-block w-24 h-3 rounded bg-muted-foreground/20 animate-pulse" />
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{filteredData.length}</span>
                      {' '}{filteredData.length === 1 ? 'disciplina' : 'disciplinas'}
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
                <Plus className="h-4 w-4" />Nova Disciplina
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

          <DataTable<Discipline>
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
          icon={<BookOpen className="h-5 w-5 text-primary" />}
          title={editing ? 'Editar Disciplina' : 'Nova Disciplina'}
          description={editing ? 'Altere os dados da disciplina.' : 'Preencha os dados para criar uma nova disciplina.'}
          onSave={handleSave}
          saving={saving}
          saveLabel={editing ? 'Salvar' : 'Criar'}
        >
          <div className="space-y-1.5">
            <Label htmlFor="disc-name">Nome <span className="text-destructive">*</span></Label>
            <Input
              id="disc-name"
              placeholder="Ex: Matemática"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
            />
          </div>
          <ActiveToggle
            checked={formActive}
            onCheckedChange={setFormActive}
            description="Visível na criação de quizzes"
          />
        </CatalogSheet>

        <DeleteConfirmDialog
          open={!!deleteTarget}
          onOpenChange={v => !v && setDeleteTarget(null)}
          title="Excluir Disciplina"
          description={
            <>
              Deseja excluir <strong>&quot;{deleteTarget?.name}&quot;</strong>?
              A disciplina será desativada e não aparecerá mais nos quizzes novos.
              Quizzes existentes não são afetados.
            </>
          }
          onConfirm={handleDelete}
          loading={deleting}
        />
      </Layout>
    </AdminGuard>
  );
}
