'use client';

import { useState, useCallback } from 'react';
import {
  ColumnDef,
  SortingState,
  ColumnFiltersState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
  Plus,
  Eye,
  SlidersHorizontal,
  Filter,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════════ */
/*  Types                                                       */
/* ═══════════════════════════════════════════════════════════ */

export interface FilterOption {
  label: string;
  value: string;
}

export interface ColumnFilter {
  id: string;
  value: any;
}

/** Metadados extras que podem ser adicionados a uma ColumnDef via `meta` */
export interface ColumnMeta {
  label?: string;
  filterable?: boolean;
  filterType?: 'text' | 'select';
  filterOptions?: FilterOption[];
  /** Colunas de auditoria ficam ocultas por padrão */
  audit?: boolean;
}

export interface DataTableProps<TData, TValue = unknown> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  title: string;
  subtitle?: string;

  /* Paginação controlada externamente */
  pageSize?: number;
  pageIndex?: number;
  totalCount?: number;
  onPageChange?: (pageIndex: number) => void;
  onPageSizeChange?: (pageSize: number) => void;

  /* Ordenação */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;

  /* Filtros */
  initialFilters?: ColumnFilter[];
  onFilterChange?: (columnId: string, value: any) => void;

  /* Ações */
  onAdd?: () => void;
  onViewDetails?: (row: TData) => void;

  /** Desabilita ações de escrita (Adicionar, Editar, Excluir) */
  readOnly?: boolean;

  /** Campo de busca embutido no header */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;

  /** Visibilidade de colunas controlada externamente (persistência via hook) */
  columnVisibility?: VisibilityState;
  onColumnVisibilityChange?: (state: VisibilityState) => void;

  /** Oculta o botão de colunas interno (útil quando ele é renderizado fora do DataTable) */
  hideColumnsToggle?: boolean;

  /** Conteúdo extra renderizado no lado direito do header (substitui ou complementa os botões) */
  rightContent?: React.ReactNode;

  /** `data` já é só a página atual (paginação no servidor): não fatiar de novo */
  serverPaginated?: boolean;
  /** Mostra linhas de carregamento no lugar de "Nenhum registro encontrado" */
  loading?: boolean;
  /** Mensagem de erro ao carregar; mostra aviso com "Tentar de novo" */
  error?: string | null;
  onRetry?: () => void;
}

/* ═══════════════════════════════════════════════════════════ */
/*  Constante - filtro padrão que NÃO deve gerar badge          */
/* ═══════════════════════════════════════════════════════════ */
const DEFAULT_HIDDEN_FILTER: ColumnFilter = { id: 'is_active', value: 'true' };

function isHiddenFilter(f: ColumnFilter): boolean {
  return (
    f.value === 'all' ||
    (f.id === DEFAULT_HIDDEN_FILTER.id && f.value === DEFAULT_HIDDEN_FILTER.value)
  );
}

/* ═══════════════════════════════════════════════════════════ */
/*  Componente                                                  */
/* ═══════════════════════════════════════════════════════════ */

export function DataTable<TData, TValue = unknown>({
  columns,
  data,
  title,
  subtitle,
  pageSize = 15,
  pageIndex = 0,
  totalCount = 0,
  onPageChange,
  onPageSizeChange,
  sorting: externalSorting,
  onSortingChange,
  initialFilters = [],
  onFilterChange,
  onAdd,
  onViewDetails,
  readOnly = false,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Buscar...',
  columnVisibility: externalVisibility,
  onColumnVisibilityChange,
  hideColumnsToggle = false,
  rightContent,
  serverPaginated = false,
  loading = false,
  error = null,
  onRetry,
}: DataTableProps<TData, TValue>) {

  /* ── Estado local ── */
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [activeFilters, setActiveFilters]  = useState<ColumnFilter[]>(initialFilters);
  const [sorting, setSorting]              = useState<SortingState>(externalSorting ?? []);

  /* Visibilidade local - fallback quando nenhuma prop externa é fornecida */
  const [localVisibility, setLocalVisibility] = useState<VisibilityState>(() => {
    const init: VisibilityState = {};
    columns.forEach(col => {
      const meta = (col as any).meta as ColumnMeta | undefined;
      if (meta?.audit) {
        const id = (col as any).accessorKey ?? (col as any).id;
        if (id) init[id] = false;
      }
    });
    return init;
  });

  const activeVisibility = externalVisibility ?? localVisibility;

  const handleVisibilityChange = (updater: any) => {
    const next = typeof updater === 'function' ? updater(activeVisibility) : updater;
    setLocalVisibility(next);
    onColumnVisibilityChange?.(next);
  };

  /* ── Tabela (ordenação client-side, paginação manual) ── */
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility: activeVisibility,
      pagination: { pageIndex, pageSize },
    },
    manualPagination: true,
    manualFiltering: true,
    pageCount: Math.ceil(totalCount / pageSize),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: updater => {
      const next = typeof updater === 'function' ? updater(sorting) : updater;
      setSorting(next);
      onSortingChange?.(next);
      onPageChange?.(0);
    },
    onColumnVisibilityChange: handleVisibilityChange,
  });

  /* ── Linha selecionada ── */
  const selectedRow = selectedRowId !== null
    ? table.getRowModel().rows.find(r => r.id === selectedRowId)
    : null;
  const selectedData = selectedRow?.original ?? null;

  const handleRowClick = useCallback((rowId: string) => {
    setSelectedRowId(prev => prev === rowId ? null : rowId);
  }, []);

  /* ── Filtros ── */
  const getFilterValue = (columnId: string) =>
    activeFilters.find(f => f.id === columnId)?.value ?? '';

  const handleFilter = (columnId: string, value: any) => {
    setActiveFilters(prev => {
      const without = prev.filter(f => f.id !== columnId);
      return value !== '' && value !== undefined ? [...without, { id: columnId, value }] : without;
    });
    onFilterChange?.(columnId, value);
  };

  const clearFilter = (columnId: string) => handleFilter(columnId, '');

  const visibleFilters = activeFilters.filter(f => !isHiddenFilter(f));
  const hasVisibleFilters = visibleFilters.length > 0;

  const clearAllFilters = () => {
    const defaultFilters = activeFilters.filter(isHiddenFilter);
    setActiveFilters(defaultFilters);
    activeFilters.filter(f => !isHiddenFilter(f)).forEach(f => onFilterChange?.(f.id, ''));
  };

  /* ── Paginação ── */
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const canPrevious = pageIndex > 0;
  const canNext     = pageIndex < totalPages - 1;

  /* ═══════════════════════════════════════════════════════════ */
  /*  Render                                                      */
  /* ═══════════════════════════════════════════════════════════ */
  return (
    <Card className="border-border/60 shadow-sm">

      {/* ── Header ── */}
      {(() => {
        const hasHeaderRow = !!(title || subtitle || onSearchChange !== undefined || (!readOnly && onAdd) || onViewDetails || !hideColumnsToggle);
        if (!hasHeaderRow && !hasVisibleFilters) return null;
        return (
      <CardHeader className="pb-3">
        {hasHeaderRow && <div className="flex flex-wrap items-start justify-between gap-4">

          {/* Título + Busca (agrupados à esquerda) */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {(title || subtitle) && (
              <div className="shrink-0">
                {title && <CardTitle className="text-base">{title}</CardTitle>}
                {subtitle && <CardDescription className="mt-0.5">{subtitle}</CardDescription>}
              </div>
            )}

            {onSearchChange !== undefined && (
              <div className="relative w-full max-w-[26rem]">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder={searchPlaceholder}
                  value={searchValue ?? ''}
                  onChange={e => onSearchChange(e.target.value)}
                  className="h-8 pl-8 text-sm"
                />
              </div>
            )}
          </div>

          {/* Botões de ação */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {rightContent}
            {!readOnly && onAdd && (
              <Button size="sm" onClick={onAdd} className="gap-1.5 h-8">
                <Plus className="h-3.5 w-3.5" />
                Adicionar
              </Button>
            )}

            {onViewDetails && (
              <Button
                size="sm"
                variant="outline"
                disabled={!selectedData}
                onClick={() => selectedData && onViewDetails(selectedData)}
                className="gap-1.5 h-8"
              >
                <Eye className="h-3.5 w-3.5" />
                Detalhes
              </Button>
            )}

            {/* Visibilidade de colunas */}
            {!hideColumnsToggle && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-muted-foreground hover:text-foreground">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="text-xs hidden sm:inline">Colunas</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="flex items-center justify-between px-2 py-1.5">
                  <DropdownMenuLabel className="text-xs text-muted-foreground p-0">
                    Colunas visíveis
                  </DropdownMenuLabel>
                </div>
                <DropdownMenuSeparator />
                {table.getAllColumns()
                  .filter(col => {
                    if (!col.getCanHide()) return false;
                    const meta = col.columnDef.meta as ColumnMeta | undefined;
                    // exclui colunas sem label E sem accessorKey (ex: coluna de ações)
                    const hasLabel = !!meta?.label;
                    const hasAccessorKey = !!(col.columnDef as any).accessorKey;
                    return hasLabel || hasAccessorKey;
                  })
                  .map(col => {
                    const meta = col.columnDef.meta as ColumnMeta | undefined;
                    const label = meta?.label ?? col.id;
                    const isAudit = !!meta?.audit;
                    return (
                      <DropdownMenuCheckboxItem
                        key={col.id}
                        checked={col.getIsVisible()}
                        onCheckedChange={v => col.toggleVisibility(v)}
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
            </DropdownMenu>}
          </div>
        </div>}

        {/* Badges de filtros ativos */}
        {hasVisibleFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {visibleFilters.map(f => {
              const col = table.getColumn(f.id);
              const meta = col?.columnDef.meta as ColumnMeta | undefined;
              const label = meta?.label ?? f.id;
              const display = meta?.filterOptions?.find(o => o.value === f.value)?.label ?? f.value;
              return (
                <Badge key={f.id} variant="secondary" className="gap-1 pr-1 text-xs">
                  <span className="text-muted-foreground">{label}:</span> {display}
                  <button
                    type="button"
                    onClick={() => clearFilter(f.id)}
                    className="ml-0.5 rounded-full hover:bg-muted-foreground/20 p-0.5"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              );
            })}
            <Button
              variant="ghost"
              size="sm"
              onClick={clearAllFilters}
              className="h-6 px-2 text-xs text-muted-foreground"
            >
              Limpar filtros
            </Button>
          </div>
        )}
      </CardHeader>
        );
      })()}

      {/* ── Tabela ── */}
      <CardContent className="p-0">
        <div className="border-t border-border/60 overflow-x-auto">
          <Table aria-busy={loading}>
            <TableHeader className="sticky top-0 z-10 bg-card">
              {table.getHeaderGroups().map(hg => (
                <TableRow key={hg.id} className="hover:bg-transparent">
                  {hg.headers.map(header => {
                    const meta  = header.column.columnDef.meta as ColumnMeta | undefined;
                    const canSort   = header.column.getCanSort();
                    const sorted    = header.column.getIsSorted();
                    const filterable = meta?.filterable;
                    const filterType = meta?.filterType ?? 'text';
                    const filterOpts = meta?.filterOptions ?? [];

                    return (
                      <TableHead key={header.id} className="whitespace-nowrap">
                        {header.isPlaceholder ? null : (
                          <div className="flex items-center gap-1">

                            {/* Label + sort */}
                            <button
                              type="button"
                              disabled={!canSort}
                              onClick={() => canSort && header.column.toggleSorting()}
                              className={cn(
                                'flex items-center gap-1 text-left text-sm font-medium',
                                canSort && 'cursor-pointer hover:text-foreground',
                              )}
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {canSort && (
                                sorted === 'asc'  ? <ArrowUp   className="h-3 w-3" /> :
                                sorted === 'desc' ? <ArrowDown  className="h-3 w-3" /> :
                                                    <ArrowUpDown className="h-3 w-3 opacity-40" />
                              )}
                            </button>

                            {/* Filter popover */}
                            {filterable && (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className={cn(
                                      'ml-0.5 rounded p-0.5 hover:bg-muted transition-colors',
                                      getFilterValue(header.column.id) !== '' && !isHiddenFilter({ id: header.column.id, value: getFilterValue(header.column.id) }) && 'text-primary',
                                    )}
                                  >
                                    <Filter className="h-3 w-3" />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent align="start" className="w-52 p-3 space-y-2">
                                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                    {meta?.label ?? header.column.id}
                                  </p>

                                  {filterType === 'select' ? (
                                    <Select
                                      value={getFilterValue(header.column.id) || 'all'}
                                      onValueChange={v => handleFilter(header.column.id, v === 'all' ? '' : v)}
                                    >
                                      <SelectTrigger className="h-8 text-sm">
                                        <SelectValue placeholder="Todos" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all">Todos</SelectItem>
                                        {filterOpts.map(o => (
                                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  ) : (
                                    <Input
                                      placeholder="Filtrar..."
                                      value={getFilterValue(header.column.id)}
                                      onChange={e => handleFilter(header.column.id, e.target.value)}
                                      className="h-8 text-sm"
                                    />
                                  )}

                                  {getFilterValue(header.column.id) !== '' && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="w-full h-7 text-xs"
                                      onClick={() => clearFilter(header.column.id)}
                                    >
                                      Limpar
                                    </Button>
                                  )}
                                </PopoverContent>
                              </Popover>
                            )}
                          </div>
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {(() => {
                const allRows = table.getRowModel().rows;
                const displayRows = serverPaginated
                  ? allRows
                  : allRows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
                const visibleCols = table.getVisibleLeafColumns().length || columns.length;
                if (loading) {
                  return Array.from({ length: Math.min(pageSize, 8) }).map((_, i) => (
                    <TableRow key={`carregando-${i}`} aria-hidden="true">
                      {Array.from({ length: visibleCols }).map((__, j) => (
                        <TableCell key={j}>
                          <Skeleton className="h-4 w-full max-w-[12rem]" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ));
                }
                if (error) {
                  return (
                    <TableRow>
                      <TableCell colSpan={visibleCols} className="h-32 text-center">
                        <div role="alert" className="flex flex-col items-center gap-3">
                          <p className="text-sm text-destructive">{error}</p>
                          {onRetry && (
                            <Button variant="outline" size="sm" onClick={onRetry}>Tentar de novo</Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }
                return displayRows.length ? (
                  displayRows.map(row => (
                    <TableRow
                      key={row.id}
                      onClick={() => handleRowClick(row.id)}
                      data-state={selectedRowId === row.id ? 'selected' : undefined}
                      className="cursor-pointer"
                    >
                      {row.getVisibleCells().map(cell => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={visibleCols} className="h-32 text-center text-muted-foreground">
                      Nenhum registro encontrado.
                    </TableCell>
                  </TableRow>
                );
              })()}
            </TableBody>
          </Table>
        </div>

        {/* ── Paginação ── */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-border/60 bg-muted/20">
          <p className="text-xs text-muted-foreground">
            {totalPages > 1 && (
              <>
                Página <span className="font-medium">{pageIndex + 1}</span> de{' '}
                <span className="font-medium">{totalPages}</span>
                {' '}-{' '}
              </>
            )}
            <span className="font-medium">{totalCount}</span> registro{totalCount !== 1 ? 's' : ''}
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => onPageChange?.(0)}
                disabled={!canPrevious}
                title="Primeira página"
              >
                <ChevronFirst className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => onPageChange?.(pageIndex - 1)}
                disabled={!canPrevious}
                title="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => onPageChange?.(pageIndex + 1)}
                disabled={!canNext}
                title="Próxima página"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => onPageChange?.(totalPages - 1)}
                disabled={!canNext}
                title="Última página"
              >
                <ChevronLast className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
