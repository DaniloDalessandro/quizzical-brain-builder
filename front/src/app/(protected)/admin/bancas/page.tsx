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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Building2, Plus, SlidersHorizontal } from 'lucide-react';

interface ScoringRule {
  id: string;
  name: string;
  correct_points: number;
  wrong_points: number;
  blank_points: number;
  is_system: boolean;
}

interface BancaItem {
  id: string;
  name: string;
  slug: string;
  sigla: string | null;
  is_active: boolean;
  scoring_rule_id: string | null;
  scoring_rule_name: string | null;
  correct_points: number | null;
  wrong_points: number | null;
  blank_points: number | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

export default function BancasPage() {
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Bancas'; }, []);

  const [data,          setData]          = useState<BancaItem[]>([]);
  const [scoringRules,  setScoringRules]  = useState<ScoringRule[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [pageIndex,     setPageIndex]     = useState(0);
  const pageSize = 15;

  const [sheetOpen,  setSheetOpen]  = useState(false);
  const [editing,    setEditing]    = useState<BancaItem | null>(null);
  const [formName,   setFormName]   = useState('');
  const [formSigla,  setFormSigla]  = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formRuleId, setFormRuleId] = useState<string>('');
  const [saving,     setSaving]     = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BancaItem | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ is_active: 'true' });

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'bancas',
    ['name', 'sigla', 'is_active', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    ['created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    5,
    ['is_active'],
  );

  const filteredData = useMemo(() => data.filter(b => {
    if (columnFilters.name && !b.name.toLowerCase().includes(columnFilters.name.toLowerCase()))      return false;
    if (columnFilters.is_active && String(b.is_active) !== columnFilters.is_active)                  return false;
    return true;
  }), [data, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [bancasRes, rulesRes] = await Promise.all([
        fetch(`${API}/simulados/catalog/bancas/?all=1`,   { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/scoring-rules/`,  { credentials: 'include' }),
      ]);
      const bancasJson = await bancasRes.json();
      const rulesJson  = await rulesRes.json();
      setData(Array.isArray(bancasJson) ? bancasJson : []);
      setScoringRules(Array.isArray(rulesJson) ? rulesJson : []);
    } catch {
      toast.error('Erro ao carregar bancas');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const defaultRuleId = useMemo(
    () => scoringRules.find(r => r.name === 'Padrão')?.id ?? scoringRules[0]?.id ?? '',
    [scoringRules],
  );

  const openAdd = useCallback(() => {
    setEditing(null); setFormName(''); setFormSigla(''); setFormActive(true);
    setFormRuleId(defaultRuleId);
    setSheetOpen(true);
  }, [defaultRuleId]);

  const openEdit = useCallback((row: BancaItem) => {
    setEditing(row); setFormName(row.name); setFormSigla(row.sigla ?? ''); setFormActive(row.is_active);
    setFormRuleId(row.scoring_rule_id ?? defaultRuleId);
    setSheetOpen(true);
  }, [defaultRuleId]);

  const handleSave = async () => {
    if (!formName.trim()) { toast.error('Nome é obrigatório.'); return; }
    if (!formSigla.trim()) { toast.error('Sigla é obrigatória.'); return; }
    if (!formRuleId) { toast.error('Selecione uma regra de correção.'); return; }

    // Validação de nome duplicado no cliente (case-insensitive)
    const nameLower = formName.trim().toLowerCase();
    const duplicate = data.find(b =>
      b.name.toLowerCase() === nameLower && b.id !== editing?.id
    );
    if (duplicate) {
      toast.error(`Já existe uma banca com o nome "${duplicate.name}".`);
      return;
    }

    setSaving(true);
    try {
      const url    = editing ? `${API}/simulados/catalog/bancas/${editing.id}/` : `${API}/simulados/catalog/bancas/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName.trim(),
          sigla: formSigla.trim().toUpperCase(),
          is_active: formActive,
          scoring_rule_id: formRuleId,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        const msg = err.name?.[0] ?? err.sigla?.[0] ?? err.detail ?? 'Erro ao salvar.';
        throw new Error(msg);
      }
      toast(editing ? 'Banca atualizada.' : 'Banca criada.');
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
      const res = await fetch(`${API}/simulados/catalog/bancas/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir');
      toast('Banca excluída', { description: 'Removida logicamente do sistema.' });
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false); setDeleteTarget(null);
    }
  };

  const columns = useMemo<ColumnDef<BancaItem>[]>(() => [
    {
      accessorKey: 'name',
      header: 'Nome',
      meta: { label: 'Nome', filterable: true, filterType: 'text' },
    },
    {
      accessorKey: 'sigla',
      header: 'Sigla',
      meta: { label: 'Sigla' },
      cell: ({ getValue }) => (
        <span className="font-mono text-sm font-semibold">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'scoring_rule_name',
      header: 'Regra de Correção',
      meta: { label: 'Regra de Correção' },
      cell: ({ row }) => {
        const name = row.original.scoring_rule_name;
        const cp   = row.original.correct_points;
        const wp   = row.original.wrong_points;
        if (!name) return <span className="text-muted-foreground/40">-</span>;
        const detail = `✓ +${cp}  ✗ ${wp && wp < 0 ? wp : (wp === 0 ? '0' : `+${wp}`)}`;
        return (
          <div>
            <span className="font-medium text-sm">{name}</span>
            <span className="ml-2 text-[11px] text-muted-foreground font-mono">{detail}</span>
          </div>
        );
      },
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
    ...makeAuditColumns<BancaItem>(),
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
                <Building2 className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Bancas</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  {loading ? (
                    <span className="inline-block w-24 h-3 rounded bg-muted-foreground/20 animate-pulse" />
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{filteredData.length}</span>
                      {' '}{filteredData.length === 1 ? 'banca' : 'bancas'}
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
                <Plus className="h-4 w-4" />Nova Banca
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
                    .filter(col => {
                      const meta = (col as any).meta;
                      const hasLabel = !!meta?.label;
                      const hasAccessorKey = !!(col as any).accessorKey;
                      return hasLabel || hasAccessorKey;
                    })
                    .map(col => {
                      const id = (col as any).accessorKey ?? (col as any).id;
                      const meta = (col as any).meta;
                      const label = meta?.label ?? id;
                      const isAudit = !!meta?.audit;
                      const isVisible = columnVisibility[id] !== false;
                      return (
                        <DropdownMenuCheckboxItem
                          key={id}
                          checked={isVisible}
                          onCheckedChange={v => setColumnVisibility(prev => ({ ...prev, [id]: v }))}
                          onSelect={e => e.preventDefault()}
                          className="text-sm"
                        >
                          <span className={isAudit ? 'text-muted-foreground' : ''}>{label}</span>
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

          <DataTable<BancaItem>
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
          icon={<Building2 className="h-5 w-5 text-primary" />}
          title={editing ? 'Editar Banca' : 'Nova Banca'}
          description={editing ? 'Altere os dados da banca.' : 'Preencha os dados para criar uma nova banca.'}
          onSave={handleSave}
          saving={saving}
          saveLabel={editing ? 'Salvar' : 'Criar'}
        >
          <div className="space-y-1.5">
            <Label htmlFor="banca-name">Nome <span className="text-destructive">*</span></Label>
            <Input
              id="banca-name"
              placeholder="Ex: Centro de Seleção e de Promoção de Eventos"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="banca-sigla">Sigla <span className="text-destructive">*</span></Label>
            <Input
              id="banca-sigla"
              placeholder="Ex: CESPE, FCC, FGV, VUNESP…"
              value={formSigla}
              onChange={e => setFormSigla(e.target.value.toUpperCase())}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="banca-rule">Regra de Correção <span className="text-destructive">*</span></Label>
            <Select value={formRuleId} onValueChange={setFormRuleId}>
              <SelectTrigger id="banca-rule">
                <SelectValue placeholder="Selecione a regra…" />
              </SelectTrigger>
              <SelectContent>
                {scoringRules.map(r => {
                  const detail = `  ✓ +${r.correct_points}  ✗ ${r.wrong_points < 0 ? r.wrong_points : (r.wrong_points === 0 ? '0' : `+${r.wrong_points}`)}`;
                  return (
                    <SelectItem key={r.id} value={r.id}>
                      <span className="font-medium">{r.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground font-mono">{detail}</span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <ActiveToggle
            checked={formActive}
            onCheckedChange={setFormActive}
            label="Ativa"
            description="Visível para uso nas disciplinas e perguntas"
          />
        </CatalogSheet>

        <DeleteConfirmDialog
          open={!!deleteTarget}
          onOpenChange={v => !v && setDeleteTarget(null)}
          title="Excluir Banca"
          description={
            <>
              Deseja excluir a banca <strong>&quot;{deleteTarget?.name}&quot;</strong>?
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
