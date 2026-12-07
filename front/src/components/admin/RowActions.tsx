'use client';

import { Button } from '@/components/ui/button';
import { Eye, Pencil, Trash2 } from 'lucide-react';

interface RowActionsProps {
  onEdit?:   () => void;
  onView?:   () => void;
  onDelete?: () => void;
  /** Se false, o botão de excluir é ocultado (padrão: true) */
  canDelete?: boolean;
}

/**
 * Botões de ação padrão (Visualizar / Editar / Excluir) para linhas de tabela admin.
 * Sempre interrompe propagação de clique.
 */
export function RowActions({ onEdit, onView, onDelete, canDelete = true }: RowActionsProps) {
  return (
    <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
      {onView && (
        <Button
          size="icon" variant="ghost"
          className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
          onClick={onView}
          title="Visualizar"
        >
          <Eye className="h-3.5 w-3.5" />
        </Button>
      )}
      {onEdit && (
        <Button
          size="icon" variant="ghost"
          className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
          onClick={onEdit}
          title="Editar"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      )}
      {onDelete && canDelete && (
        <Button
          size="icon" variant="ghost"
          className="h-7 w-7 hover:bg-destructive/10 hover:text-destructive"
          onClick={onDelete}
          title="Excluir"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}
