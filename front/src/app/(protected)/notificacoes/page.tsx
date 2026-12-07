'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { useNotifications } from '@/hooks/useNotifications';
import type { Notification } from '@/hooks/useNotifications';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  Bell, Mail, CheckCheck, Info, Trophy, Clock, AlertTriangle,
  TrendingDown, Sparkles, CheckCheck as MarkRead, Trash2,
  ArrowRight, InboxIcon, Gem, CalendarClock,
} from 'lucide-react';
import { API } from '@/lib/api';

/* ── Icon + color per type ─────────────────────────────────────────────────── */
const TYPE_META: Record<string, { icon: typeof Bell; color: string; bg: string; label: string }> = {
  quiz_invite:      { icon: Mail,          color: 'text-blue-500',   bg: 'bg-blue-500/10',   label: 'Convite'             },
  invite_accepted:  { icon: CheckCheck,    color: 'text-green-500',  bg: 'bg-green-500/10',  label: 'Convite aceito'      },
  invite_declined:  { icon: Info,          color: 'text-red-500',    bg: 'bg-red-500/10',    label: 'Convite recusado'    },
  quiz_finished:    { icon: Trophy,        color: 'text-yellow-500', bg: 'bg-yellow-500/10', label: 'Concluído'           },
  quiz_status:      { icon: Info,          color: 'text-slate-500',  bg: 'bg-slate-500/10',  label: 'Status'              },
  quiz_ending_72h:  { icon: Clock,         color: 'text-orange-500', bg: 'bg-orange-500/10', label: 'Encerrando em 72h'   },
  quiz_ending_24h:  { icon: AlertTriangle, color: 'text-red-500',    bg: 'bg-red-500/10',    label: 'Encerrando em 24h'   },
  ranking_drop:     { icon: TrendingDown,  color: 'text-purple-500', bg: 'bg-purple-500/10', label: 'Queda no ranking'    },
  performance_agent:{ icon: Sparkles,      color: 'text-primary',    bg: 'bg-primary/10',    label: 'Agente de desempenho'},
  premium_welcome:  { icon: Gem,           color: 'text-amber-500',  bg: 'bg-amber-500/10',  label: 'Plano Premium'       },
  premium_expiring: { icon: CalendarClock, color: 'text-amber-600',  bg: 'bg-amber-500/10',  label: 'Premium vencendo'    },
};

const DEFAULT_META = { icon: Bell, color: 'text-muted-foreground', bg: 'bg-muted', label: 'Notificação' };

function fmtRelative(dateStr: string) {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60)    return 'agora mesmo';
  if (diff < 3600)  return `${Math.floor(diff / 60)} min atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  if (diff < 172800) return 'ontem';
  return new Date(dateStr).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function groupByDate(items: Notification[]): { label: string; items: Notification[] }[] {
  const map = new Map<string, Notification[]>();
  const today     = new Date(); today.setHours(0,0,0,0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);

  for (const n of items) {
    const d = new Date(n.created_at); d.setHours(0,0,0,0);
    let label: string;
    if (d.getTime() === today.getTime())     label = 'Hoje';
    else if (d.getTime() === yesterday.getTime()) label = 'Ontem';
    else label = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    if (!map.has(label)) map.set(label, []);
    map.get(label)!.push(n);
  }
  return Array.from(map.entries()).map(([label, items]) => ({ label, items }));
}

export default function NotificacoesPage() {
  const { notifications, unreadCount, markRead, markAllRead, refetch } = useNotifications();
  const router = useRouter();
  const [tab, setTab] = useState<'all' | 'unread' | 'read'>('all');
  const [deleting, setDeleting] = useState<Set<string>>(new Set());

  useEffect(() => { document.title = 'NexusIA | Notificações'; }, []);

  const filtered = notifications.filter(n => {
    if (tab === 'unread') return !n.is_read;
    if (tab === 'read')   return n.is_read;
    return true;
  });

  const groups = groupByDate(filtered);

  const handleDelete = async (id: string) => {
    setDeleting(prev => new Set(prev).add(id));
    try {
      await fetch(`${API}/simulados/notifications/${id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      await refetch();
    } catch { /* silent */ } finally {
      setDeleting(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  };

  const handleClick = (n: Notification) => {
    if (!n.is_read) markRead(n.id);
    if (n.link) router.push(n.link);
  };

  return (
    <Layout>
      <div className="container max-w-2xl py-8 space-y-5">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 relative">
              <Bell className="h-6 w-6 text-primary" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center px-1">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </div>
            <div>
              <h1 className="text-2xl font-bold">Notificações</h1>
              <p className="text-sm text-muted-foreground">
                {unreadCount > 0 ? `${unreadCount} não lida${unreadCount !== 1 ? 's' : ''}` : 'Tudo em dia'}
              </p>
            </div>
          </div>
          {unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead} className="gap-2">
              <MarkRead className="h-3.5 w-3.5" />
              Marcar tudo como lido
            </Button>
          )}
        </div>

        {/* Tabs */}
        <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="all">
              Todas
              <Badge variant="secondary" className="ml-1.5 text-[10px] h-4 px-1.5">
                {notifications.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="unread">
              Não lidas
              {unreadCount > 0 && (
                <Badge className="ml-1.5 text-[10px] h-4 px-1.5">
                  {unreadCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="read">Lidas</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Notification list */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
              <InboxIcon className="h-8 w-8 text-muted-foreground/40" />
            </div>
            <p className="text-sm font-medium text-muted-foreground">
              {tab === 'unread' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groups.map(group => (
              <div key={group.label}>
                {/* Date group header */}
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {group.label}
                  </span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {/* Notifications in group */}
                <div className="space-y-1">
                  {group.items.map(n => {
                    const meta = TYPE_META[n.type] ?? DEFAULT_META;
                    const Icon = meta.icon;
                    const isDeleting = deleting.has(n.id);

                    return (
                      <div
                        key={n.id}
                        className={cn(
                          'group relative flex items-start gap-3 px-4 py-3 rounded-xl border transition-colors',
                          !n.is_read
                            ? 'bg-primary/5 border-primary/20 hover:bg-primary/8'
                            : 'bg-card border-border hover:bg-muted/40',
                          isDeleting && 'opacity-50 pointer-events-none',
                        )}
                      >
                        {/* Icon */}
                        <div className={cn('shrink-0 w-9 h-9 rounded-full flex items-center justify-center mt-0.5', meta.bg)}>
                          <Icon className={cn('h-4 w-4', meta.color)} />
                        </div>

                        {/* Content - clickable area */}
                        <button
                          className="flex-1 min-w-0 text-left"
                          onClick={() => handleClick(n)}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className={cn('text-sm leading-snug', !n.is_read && 'font-semibold')}>
                              {n.title}
                            </p>
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 font-normal shrink-0">
                              {meta.label}
                            </Badge>
                          </div>
                          {n.body && (
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>
                          )}
                          <p className="text-[10px] text-muted-foreground/60 mt-1">{fmtRelative(n.created_at)}</p>
                        </button>

                        {/* Actions */}
                        <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {!n.is_read && (
                            <button
                              onClick={e => { e.stopPropagation(); markRead(n.id); }}
                              title="Marcar como lida"
                              className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <MarkRead className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {n.link && (
                            <Link
                              href={n.link}
                              onClick={() => { if (!n.is_read) markRead(n.id); }}
                              title="Abrir"
                              className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          <button
                            onClick={e => { e.stopPropagation(); handleDelete(n.id); }}
                            title="Remover"
                            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Unread dot */}
                        {!n.is_read && (
                          <div className="absolute right-3 top-3 w-2 h-2 rounded-full bg-primary" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
