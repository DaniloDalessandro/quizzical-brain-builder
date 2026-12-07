import type { ColumnDef } from '@tanstack/react-table';

function formatDateShort(d: string | null | undefined): string {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('pt-BR');
}

interface WithAudit {
  created_at: string;
  updated_at: string;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

/**
 * Retorna as 4 colunas de auditoria padrão (criado/atualizado em/por).
 * Marcadas com `meta.audit = true` para poderem ser ocultadas pelo DataTable.
 */
export function makeAuditColumns<T extends WithAudit>(): ColumnDef<T>[] {
  return [
    {
      accessorKey: 'created_at',
      header: 'Criado em',
      meta: { label: 'Criado em', audit: true },
      cell: ({ getValue }) => formatDateShort(getValue() as string),
    },
    {
      accessorKey: 'updated_at',
      header: 'Atualizado em',
      meta: { label: 'Atualizado em', audit: true },
      cell: ({ getValue }) => formatDateShort(getValue() as string),
    },
    {
      accessorKey: 'created_by_name',
      header: 'Criado por',
      meta: { label: 'Criado por', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'updated_by_name',
      header: 'Atualizado por',
      meta: { label: 'Atualizado por', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">{(getValue() as string) || '-'}</span>
      ),
    },
  ] as ColumnDef<T>[];
}
