'use client';

import { getAvatarUrl } from '@/lib/avatars';
import { cn } from '@/lib/utils';

interface UserAvatarProps {
  avatarUrl?: string | null;
  name?:      string;
  size?:      'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  ring?:      boolean;
  ringColor?: string;
  /** Assinante Premium: anel dourado em volta da foto. */
  premium?:   boolean;
}

/** Anel dourado do Premium (também usado no botão do menu, que recorta o conteúdo). */
export const PREMIUM_RING = 'ring-2 ring-amber-400 ring-offset-2 ring-offset-background';

const SIZE_MAP = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
  xl: 'w-20 h-20',
} as const;

export function UserAvatar({
  avatarUrl,
  name = 'Usuário',
  size = 'md',
  className,
  ring = false,
  ringColor = 'ring-border/40',
  premium = false,
}: UserAvatarProps) {
  const src = getAvatarUrl(avatarUrl);

  return (
    <img
      src={src}
      alt={name}
      title={premium ? `${name} · Premium` : undefined}
      data-premium={premium || undefined}
      className={cn(
        SIZE_MAP[size],
        'rounded-full object-cover shrink-0 bg-muted',
        premium ? PREMIUM_RING : ring && `ring-2 ${ringColor}`,
        className,
      )}
      onError={(e) => {
        // Fallback se DiceBear estiver indisponível: exibe fundo sólido com a cor
        (e.target as HTMLImageElement).style.display = 'none';
      }}
    />
  );
}
