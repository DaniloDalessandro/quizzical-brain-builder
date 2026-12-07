'use client';

import { useEffect, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAuth } from '@/hooks/useAuth';
import { API } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  Megaphone, X, ChevronLeft, ChevronRight, AlertTriangle,
  Calendar, CheckCircle,
} from 'lucide-react';

interface Notice {
  id: string;
  title: string;
  message: string;
  notice_type: 'single' | 'period';
  priority: 'low' | 'medium' | 'high';
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
}

const PRIORITY_MAP = {
  low:    { label: 'Informativo', color: 'text-blue-500',   bg: 'bg-blue-500/10',   border: 'border-blue-200 dark:border-blue-800'   },
  medium: { label: 'Atenção',     color: 'text-yellow-600', bg: 'bg-yellow-500/10', border: 'border-yellow-200 dark:border-yellow-800' },
  high:   { label: 'Urgente',     color: 'text-red-500',    bg: 'bg-red-500/10',    border: 'border-red-200 dark:border-red-800'       },
};

const SESSION_KEY = 'nexusia_dismissed_period_notices';

function getSessionDismissed(): Set<string> {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function addSessionDismissed(id: string) {
  try {
    const current = getSessionDismissed();
    current.add(id);
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // ignorar
  }
}

export function GlobalNoticeModal() {
  const { user } = useAuth();
  const [notices,  setNotices]  = useState<Notice[]>([]);
  const [current,  setCurrent]  = useState(0);
  const [open,     setOpen]     = useState(false);
  const [fetched,  setFetched]  = useState(false);

  const fetchNotices = useCallback(async () => {
    if (!user) return;
    try {
      const res  = await fetch(`${API}/simulados/notices/`, { credentials: 'include' });
      if (!res.ok) return;
      const data: Notice[] = await res.json();
      // Remove avisos periódicos dispensados nesta sessão
      const sessionDismissed = getSessionDismissed();
      const filtered = data.filter(n => !sessionDismissed.has(n.id));
      if (filtered.length > 0) {
        setNotices(filtered);
        setCurrent(0);
        setOpen(true);
      }
    } catch {
      // não-crítico
    } finally {
      setFetched(true);
    }
  }, [user]);

  useEffect(() => {
    if (user && !fetched) {
      fetchNotices();
    }
  }, [user, fetched, fetchNotices]);

  const dismissCurrent = useCallback(async () => {
    const notice = notices[current];
    if (!notice) return;

    if (notice.notice_type === 'single') {
      // Persiste dispensa no backend
      try {
        await fetch(`${API}/simulados/notices/${notice.id}/dismiss/`, {
          method: 'POST', credentials: 'include',
        });
      } catch {
        // não-crítico
      }
    } else {
      // Aviso periódico: dispensa apenas nesta sessão
      addSessionDismissed(notice.id);
    }

    const remaining = notices.filter((_, i) => i !== current);
    if (remaining.length === 0) {
      setOpen(false);
      setNotices([]);
    } else {
      setNotices(remaining);
      setCurrent(c => Math.min(c, remaining.length - 1));
    }
  }, [notices, current]);

  const handleOpenChange = (v: boolean) => {
    if (!v) dismissCurrent();
  };

  if (!open || notices.length === 0) return null;

  const notice   = notices[current];
  const priority = PRIORITY_MAP[notice.priority] ?? PRIORITY_MAP.medium;
  const total    = notices.length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={cn(
          'w-[calc(100vw-2rem)] max-w-md p-0 overflow-hidden gap-0',
          'border-2', priority.border,
        )}
        onEscapeKeyDown={dismissCurrent}
      >
        {/* Coloured top bar */}
        <div className={cn('px-5 pt-4 pb-3', priority.bg)}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-6">
              <div className={cn('p-1.5 rounded-lg', priority.bg)}>
                <Megaphone className={cn('h-4 w-4', priority.color)} />
              </div>
              <span className="text-base font-semibold leading-snug">{notice.title}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <Badge className={cn('text-[10px] border-0', priority.bg, priority.color)}>
              <AlertTriangle className="h-3 w-3 mr-1" />{priority.label}
            </Badge>
            {notice.notice_type === 'single'
              ? <Badge variant="secondary" className="text-[10px] gap-1"><CheckCircle className="h-3 w-3" />Aviso único</Badge>
              : <Badge variant="outline"   className="text-[10px] gap-1"><Calendar   className="h-3 w-3" />Por período</Badge>
            }
          </div>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
            {notice.message}
          </p>
          {notice.starts_at && (
            <p className="text-xs text-muted-foreground">
              Válido de {format(new Date(notice.starts_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
              {' '}até {notice.ends_at ? format(new Date(notice.ends_at), "dd/MM/yyyy HH:mm", { locale: ptBR }) : 'indeterminado'}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Publicado em {format(new Date(notice.created_at), "dd/MM/yyyy", { locale: ptBR })}
          </p>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t flex items-center justify-between gap-3">
          {/* Carousel navigation */}
          {total > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost" size="icon" className="h-7 w-7"
                disabled={current === 0}
                onClick={() => setCurrent(c => c - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {current + 1} / {total}
              </span>
              <Button
                variant="ghost" size="icon" className="h-7 w-7"
                disabled={current === total - 1}
                onClick={() => setCurrent(c => c + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <span />
          )}
          <Button onClick={dismissCurrent} className="gap-2">
            <X className="h-4 w-4" />Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
