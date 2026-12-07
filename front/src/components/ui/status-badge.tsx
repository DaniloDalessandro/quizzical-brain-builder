import { Badge } from '@/components/ui/badge';

interface StatusBadgeProps {
  active: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}

export function StatusBadge({
  active,
  activeLabel = 'Ativo',
  inactiveLabel = 'Inativo',
}: StatusBadgeProps) {
  return active ? (
    <Badge variant="outline" className="text-green-600 border-green-300 bg-green-50 dark:bg-green-950/20">
      {activeLabel}
    </Badge>
  ) : (
    <Badge variant="outline" className="text-red-500 border-red-300 bg-red-50 dark:bg-red-950/20">
      {inactiveLabel}
    </Badge>
  );
}
