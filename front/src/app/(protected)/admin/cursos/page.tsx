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
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GraduationCap, Plus, SlidersHorizontal } from 'lucide-react';

const NIVEIS = [
  { value: 'TECNICO',        label: 'Técnico' },
  { value: 'SUPERIOR',       label: 'Superior' },
  { value: 'ESPECIALIZACAO', label: 'Especialização' },
  { value: 'MBA',            label: 'MBA' },
  { value: 'MESTRADO',       label: 'Mestrado' },
  { value: 'DOUTORADO',      label: 'Doutorado' },
  { value: 'POS_DOUTORADO',  label: 'Pós-Doutorado' },
];

const GRAUS = [
  { value: 'BACHARELADO',  label: 'Bacharelado' },
  { value: 'LICENCIATURA', label: 'Licenciatura' },
  { value: 'TECNOLOGO',    label: 'Tecnólogo' },
];

interface Curso {
  id: string;
  nome: string;
  nivel_formacao: string;
  nivel_display: string;
  grau_academico: string;
  grau_display: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

export default function CursosPage() {
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Cursos'; }, []);

  const [data,      setData]      = useState<Curso[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 15;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing,   setEditing]   = useState<Curso | null>(null);
  const [fNome,     setFNome]     = useState('');
  const [fNivel,    setFNivel]    = useState('');
  const [fGrau,     setFGrau]     = useState('');
  const [fActive,   setFActive]   = useState(true);
  const [saving,    setSaving]    = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Curso | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ ativo: 'true' });

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'cursos',
    ['nome', 'nivel_display', 'grau_academico', 'ativo', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    ['created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    5,
    ['ativo'],
  );

  const filteredData = useMemo(() => data.filter(c => {
    if (columnFilters.nome && !c.nome.toLowerCase().includes(columnFilters.nome.toLowerCase())) return false;
    if (columnFilters.nivel_formacao && c.nivel_formacao !== columnFilters.nivel_formacao) return false;
    if (columnFilters.grau_academico && c.grau_academico !== columnFilters.grau_academico) return false;
    if (columnFilters.ativo && String(c.ativo) !== columnFilters.ativo) return false;
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/accounts/cursos/admin/`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch {
      toast.error('Erro ao carregar cursos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openCreate = useCallback(() => {
    setEditing(null); setFNome(''); setFNivel(''); setFGrau(''); setFActive(true); setSheetOpen(true);
  }, []);

  const openEdit = useCallback((row: Curso) => {
    setEditing(row);
    setFNome(row.nome);
    setFNivel(row.nivel_formacao);
    setFGrau(row.grau_academico ?? '');
    setFActive(row.ativo);
    setSheetOpen(true);
  }, []);

  const handleSave = async () => {
    if (!fNome.trim()) { toast.error('Nome obrigatório'); return; }
    if (!fNivel)       { toast.error('Nível de formação obrigatório'); return; }
    setSaving(true);
    try {
      const url    = editing
        ? `${API}/accounts/cursos/admin/${editing.id}/`
        : `${API}/accounts/cursos/admin/`;
      const method = editing ? 'PATCH' : 'POST';
      const res    = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: fNome.trim(), nivel_formacao: fNivel, grau_academico: fNivel === 'SUPERIOR' ? fGrau : '', ativo: fActive }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.nome?.[0] ?? err.nivel_formacao?.[0] ?? err.detail ?? 'Erro ao salvar');
      }
      toast(editing ? 'Curso atualizado' : 'Curso criado');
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
      const res = await fetch(`${API}/accounts/cursos/admin/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao desativar');
      toast('Curso desativado', { description: 'O curso não aparecerá mais no autocomplete.' });
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false); setDeleteTarget(null);
    }
  };

  const columns = useMemo<ColumnDef<Curso>[]>(() => [
    {
      accessorKey: 'nome',
      header: 'Nome',
      meta: { label: 'Nome', filterable: true, filterType: 'text' },
    },
    {
      accessorKey: 'nivel_display',
      header: 'Nível',
      meta: {
        label: 'Nível', filterable: true, filterType: 'select',
        filterKey: 'nivel_formacao',
        filterOptions: NIVEIS.map(n => ({ value: n.value, label: n.label })),
      },
      cell: ({ getValue }) => (
        <Badge variant="outline" className="font-mono text-xs">{getValue() as string}</Badge>
      ),
    },
    {
      accessorKey: 'grau_academico',
      header: 'Grau',
      meta: {
        label: 'Grau acadêmico', filterable: true, filterType: 'select',
        filterOptions: [{ value: '', label: 'Todos' }, ...GRAUS.map(g => ({ value: g.value, label: g.label }))],
      },
      cell: ({ row }) => row.original.grau_academico
        ? <Badge variant="secondary" className="font-mono text-xs">{row.original.grau_display}</Badge>
        : <span className="text-muted-foreground text-xs">—</span>,
    },
    {
      accessorKey: 'ativo',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [{ value: 'true', label: 'Ativo' }, { value: 'false', label: 'Inativo' }],
      },
      cell: ({ getValue }) => <StatusBadge active={getValue() as boolean} />,
    },
    ...makeAuditColumns<Curso>(),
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
                <GraduationCap className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Cursos</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  {loading ? (
                    <span className="inline-block w-24 h-3 rounded bg-muted-foreground/20 animate-pulse" />
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{filteredData.length}</span>
                      {' '}{filteredData.length === 1 ? 'curso' : 'cursos'}
                      {filteredData.length !== data.length && (
                        <span className="text-muted-foreground/70"> de {data.length} total</span>
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={openCreate} className="gap-2 shadow-sm">
                <Plus className="h-4 w-4" />Novo Curso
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
                    const id   = (col as any).accessorKey ?? (col as any).id;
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

          <DataTable<Curso>
            title=""
            hideColumnsToggle
            columns={columns}
            data={filteredData}
            pageIndex={pageIndex}
            pageSize={pageSize}
            totalCount={filteredData.length}
            onPageChange={setPageIndex}
            initialFilters={[{ id: 'ativo', value: 'true' }]}
            onFilterChange={(col, val) => {
              const key = col === 'nivel_display' ? 'nivel_formacao' : col;
              setColumnFilters(prev => ({ ...prev, [key]: val }));
              setPageIndex(0);
            }}

            columnVisibility={columnVisibility}
            onColumnVisibilityChange={setColumnVisibility}
          />
        </div>

        {/* Sheet de cadastro/edição */}
        <CatalogSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          icon={<GraduationCap className="h-5 w-5 text-primary" />}
          title={editing ? 'Editar Curso' : 'Novo Curso'}
          description={editing ? 'Altere os dados e salve as modificações.' : 'Preencha os campos para criar um novo curso no catálogo.'}
          onSave={handleSave}
          saving={saving}
          saveLabel={editing ? 'Salvar Alterações' : 'Criar Curso'}
        >
          <div className="space-y-1.5">
            <Label htmlFor="curso-nome">Nome <span className="text-destructive">*</span></Label>
            <Input
              id="curso-nome"
              placeholder="Ex.: Engenharia de Produção, Direito…"
              maxLength={200}
              value={fNome}
              onChange={e => setFNome(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="curso-nivel">Nível de formação <span className="text-destructive">*</span></Label>
            <Select
              value={fNivel || '_none'}
              onValueChange={v => { setFNivel(v === '_none' ? '' : v); setFGrau(''); }}
              disabled={!!editing}
            >
              <SelectTrigger id="curso-nivel" className="h-9 text-sm rounded-lg">
                <SelectValue placeholder="Selecione o nível…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">Selecione o nível…</SelectItem>
                {NIVEIS.map(n => (
                  <SelectItem key={n.value} value={n.value}>{n.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {editing && (
              <p className="text-xs text-muted-foreground">O nível não pode ser alterado após a criação.</p>
            )}
          </div>
          {fNivel === 'SUPERIOR' && (
            <div className="space-y-1.5">
              <Label htmlFor="curso-grau">Grau acadêmico</Label>
              <Select
                value={fGrau || '_none'}
                onValueChange={v => setFGrau(v === '_none' ? '' : v)}
                disabled={!!editing}
              >
                <SelectTrigger id="curso-grau" className="h-9 text-sm rounded-lg">
                  <SelectValue placeholder="Selecione o grau…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">Sem distinção de grau</SelectItem>
                  {GRAUS.map(g => (
                    <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {editing && (
                <p className="text-xs text-muted-foreground">O grau não pode ser alterado após a criação.</p>
              )}
            </div>
          )}
          <ActiveToggle
            checked={fActive}
            onCheckedChange={setFActive}
            description="Visível no autocomplete do cadastro de usuários"
          />
        </CatalogSheet>

        <DeleteConfirmDialog
          open={!!deleteTarget}
          onOpenChange={v => !v && setDeleteTarget(null)}
          title="Desativar Curso"
          description={
            <>
              Deseja desativar <strong>&quot;{deleteTarget?.nome}&quot;</strong>?
              O curso não aparecerá mais no autocomplete do cadastro de usuários.
              Formações já registradas não são afetadas.
            </>
          }
          onConfirm={handleDelete}
          loading={deleting}
        />
      </Layout>
    </AdminGuard>
  );
}
