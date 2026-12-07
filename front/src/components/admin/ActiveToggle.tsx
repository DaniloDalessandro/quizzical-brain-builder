'use client';

import { Switch } from '@/components/ui/switch';
import { StatusBadge } from '@/components/ui/status-badge';

interface ActiveToggleProps {
  checked: boolean;
  onCheckedChange?: (v: boolean) => void;
  label?: string;
  description?: string;
  /** Modo somente leitura: exibe StatusBadge em vez de Switch */
  readOnly?: boolean;
}

/**
 * Linha padronizada de toggle "Ativo / Inativo" usada nos formulários admin.
 */
export function ActiveToggle({
  checked,
  onCheckedChange,
  label = 'Ativo',
  description,
  readOnly = false,
}: ActiveToggleProps) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border/60 px-4 py-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {readOnly ? (
        <StatusBadge active={checked} />
      ) : (
        <Switch checked={checked} onCheckedChange={onCheckedChange} />
      )}
    </div>
  );
}
