'use client';

import { useState } from 'react';
import { BookmarkCheck, BookmarkPlus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Props {
  quizId: string;
  isIncorporated: boolean;
  onToggle?: (incorporated: boolean) => void;
  size?: 'sm' | 'default';
  className?: string;
}

export function IncorporateQuizButton({
  quizId,
  isIncorporated,
  onToggle,
  size = 'sm',
  className,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [state,   setState]   = useState(isIncorporated);

  const handle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);

    try {
      if (state) {
        // Remover
        const res = await fetch(`${API}/simulados/${quizId}/remover-incorporado/`, {
          method: 'DELETE',
          credentials: 'include',
        });
        if (!res.ok && res.status !== 204) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail ?? 'Erro ao remover atalho.');
        }
        setState(false);
        onToggle?.(false);
        toast('Atalho removido', { description: 'Simulado removido dos seus Meus Simulados.' });
      } else {
        // Incorporar
        const res = await fetch(`${API}/simulados/${quizId}/incorporar/`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail ?? 'Erro ao incorporar simulado.');
        }
        setState(true);
        onToggle?.(true);
        toast('Simulado incorporado!', { description: 'Adicionado a Meus Simulados.' });
      }
    } catch (err: any) {
      toast.error('Erro', { description: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      size={size}
      variant={state ? 'secondary' : 'outline'}
      className={cn(
        'gap-1.5 transition-all',
        state && 'text-primary border-primary/30 bg-primary/10 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30',
        className,
      )}
      onClick={handle}
      disabled={loading}
      title={state ? 'Remover dos Meus Simulados' : 'Incorporar em Meus Simulados'}
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : state ? (
        <BookmarkCheck className="h-3.5 w-3.5" />
      ) : (
        <BookmarkPlus className="h-3.5 w-3.5" />
      )}
      {state ? 'Incorporado' : 'Incorporar'}
    </Button>
  );
}
