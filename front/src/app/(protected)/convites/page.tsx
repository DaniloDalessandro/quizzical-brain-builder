'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Layout from '@/components/layout/Layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Pagination, PaginationContent, PaginationEllipsis,
  PaginationItem, PaginationLink, PaginationNext, PaginationPrevious,
} from '@/components/ui/pagination';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { API } from '@/lib/api';
import { useNotifications } from '@/hooks/useNotifications';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  Award, BookOpen, Building2, CalendarDays, CheckCircle2, Clock,
  Copy, ExternalLink, FileText, Globe, Loader2, Lock, Mail,
  MoreHorizontal, Play, RotateCw, Search, Send, Trophy, UserCheck,
  Users, XCircle, Sparkles, ArrowRight, Bell,
} from 'lucide-react';

/* ─── Constants ─────────────────────────────────────────────────────────── */

const PAGE_SIZE = 9;

const TIEBREAK_LABELS: Record<string, string> = {
  maior_idade:     'Maior idade',
  maior_titulacao: 'Maior titulação',
  mesario:         'Mesário eleitoral',
  jurado:          'Jurado',
  servico_militar: 'Serviço militar',
  militar:         'Serviço militar',
  menor_tempo:     'Menor tempo',
};

/* ─── Types ─────────────────────────────────────────────────────────────── */

type InviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired' | 'cancelled';
type InviteTab    = 'all' | 'pending' | 'accepted' | 'declined' | 'expired' | 'sent';

interface Invite {
  id: string;
  email: string;
  status: InviteStatus;
  created_at: string;
  accepted_at: string | null;
  quiz_id: string;
  quiz_title: string;
  quiz_description: string | null;
  quiz_cargo: string;
  quiz_visibility: 'public' | 'private';
  quiz_time_limit: number | null;
  quiz_allowed_attempts: number | null;
  quiz_start_date: string | null;
  quiz_end_date: string | null;
  quiz_tiebreak_criteria: string[];
  quiz_nature_name: string | null;
  quiz_banca_name: string | null;
  quiz_banca_sigla: string | null;
  quiz_question_count: number;
  creator_name: string;
  creator_email: string;
  _sent?: boolean;
}

/* ─── Status config ─────────────────────────────────────────────────────── */

const STATUS_META: Record<InviteStatus, {
  label: string; badge: string; bar: string; dot: string; icon: typeof Mail;
}> = {
  pending:  { label: 'Pendente',  badge: 'bg-amber-500/10 text-amber-600 border-amber-400/40',       bar: 'bg-amber-500',   dot: 'bg-amber-500',   icon: Clock       },
  accepted: { label: 'Aceito',    badge: 'bg-emerald-500/10 text-emerald-600 border-emerald-400/40', bar: 'bg-emerald-500', dot: 'bg-emerald-500', icon: CheckCircle2 },
  declined: { label: 'Recusado',  badge: 'bg-red-500/10 text-red-500 border-red-400/40',             bar: 'bg-red-500',     dot: 'bg-red-400',     icon: XCircle     },
  revoked:  { label: 'Cancelado', badge: 'bg-slate-500/10 text-slate-500 border-slate-300/40',       bar: 'bg-slate-400',   dot: 'bg-slate-400',   icon: XCircle     },
  expired:  { label: 'Expirado',  badge: 'bg-slate-500/10 text-slate-500 border-slate-300/40',       bar: 'bg-slate-400',   dot: 'bg-slate-400',   icon: Clock       },
  cancelled:{ label: 'Cancelado', badge: 'bg-slate-500/10 text-slate-500 border-slate-300/40',       bar: 'bg-slate-400',   dot: 'bg-slate-400',   icon: XCircle     },
};

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function fmtDate(s: string | null | undefined, opts?: Intl.DateTimeFormatOptions) {
  if (!s) return '-';
  return new Date(s).toLocaleDateString('pt-BR', opts ?? { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtRelative(s: string) {
  const diff = Math.floor((Date.now() - new Date(s).getTime()) / 1000);
  if (diff < 60)      return 'agora';
  if (diff < 3600)    return `${Math.floor(diff / 60)}min atrás`;
  if (diff < 86400)   return `${Math.floor(diff / 3600)}h atrás`;
  if (diff < 86400*7) return `${Math.floor(diff / 86400)}d atrás`;
  return fmtDate(s);
}

function getInitials(name: string) {
  return name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}

/* ─── Framer Motion variants ─────────────────────────────────────────────── */

const fadeUp: any = {
  hidden:  { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.34, ease: 'easeOut' } },
};
const stagger: any = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.07 } },
};

/* ─── Skeleton Card ─────────────────────────────────────────────────────── */

function SkeletonCard() {
  return (
    <Card className="overflow-hidden border-border/60 relative">
      <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-muted/60 rounded-l-xl" />
      <CardHeader className="pl-5 pr-4 pt-4 pb-3 space-y-2">
        <div className="flex gap-1.5">
          <Skeleton className="h-4 w-20 rounded-full" />
          <Skeleton className="h-4 w-14 rounded-full" />
        </div>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
      </CardHeader>
      <CardContent className="pl-5 pr-4 pb-4 pt-0 space-y-3">
        <Skeleton className="h-9 w-full rounded-lg" />
        <div className="flex justify-between items-center">
          <div className="flex gap-2 items-center">
            <Skeleton className="h-6 w-6 rounded-full" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
      </CardContent>
    </Card>
  );
}

/* ─── Empty State ───────────────────────────────────────────────────────── */

function EmptyState({ tab, onExplore }: { tab: InviteTab; onExplore: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="col-span-full"
    >
      <Card className="border-dashed border-2 border-border/50 bg-muted/5 overflow-hidden">
        <CardContent className="flex flex-col items-center justify-center py-12 text-center gap-5">
          <div className="relative mb-2">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-muted to-muted/40 border border-border/60 flex items-center justify-center">
              <Mail className="h-9 w-9 text-muted-foreground/30" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-background border border-border flex items-center justify-center">
              <Sparkles className="h-3 w-3 text-muted-foreground/50" />
            </div>
          </div>

          <div className="max-w-sm">
            <p className="font-bold text-lg">Nenhum convite encontrado</p>
            <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
              Você ainda não possui convites ativos. Quando receber ou enviar convites, eles aparecerão aqui.
            </p>
          </div>

          <Button variant="outline" className="gap-2 rounded-full" onClick={onExplore}>
            <BookOpen className="h-4 w-4" />
            Explorar Simulados
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}

/* ─── Stat Card ─────────────────────────────────────────────────────────── */

function StatCard({ label, value, icon: Icon, colorCls, bgCls, borderCls, loading }: {
  label: string; value: number; icon: typeof Mail;
  colorCls: string; bgCls: string; borderCls: string; loading?: boolean;
}) {
  if (loading) return <Skeleton className="h-[88px] rounded-xl" />;
  return (
    <motion.div variants={fadeUp} whileHover={{ y: -4, transition: { duration: 0.18 } }}>
      <Card className={cn('border shadow-sm cursor-default select-none', bgCls, borderCls)}>
        <CardContent className="p-4 flex items-center gap-3">
          <div className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
            'bg-white/40 dark:bg-black/15 border border-white/30',
            colorCls,
          )}>
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums leading-none">{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5 font-medium">{label}</p>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

/* ─── Invite Card ────────────────────────────────────────────────────────── */

function InviteCard({ invite, onAccept, onDecline, responding, onDetail }: {
  invite: Invite; onAccept: () => void; onDecline: () => void;
  responding: boolean; onDetail: () => void;
}) {
  const meta       = STATUS_META[invite.status];
  const isPending  = invite.status === 'pending' && !invite._sent;
  const isAccepted = invite.status === 'accepted';

  return (
    <motion.div variants={fadeUp} className="h-full">
      <motion.div
        whileHover={{ y: -3, boxShadow: '0 8px 28px rgba(0,0,0,.10)' }}
        transition={{ duration: 0.18 }}
        className="h-full"
      >
        <Card className={cn(
          'h-full overflow-hidden border-border/60 relative flex flex-col',
          isPending && 'ring-1 ring-amber-400/50',
        )}>
          {/* Status accent border */}
          <div className={cn('absolute left-0 top-0 bottom-0 w-[3px] rounded-l-xl', meta.bar)} />

          <CardHeader className="pl-5 pr-4 pt-4 pb-3 space-y-0">
            {/* Badges row + status + dropdown */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {invite.quiz_nature_name && (
                  <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0">
                    {invite.quiz_nature_name}
                  </span>
                )}
                {(invite.quiz_banca_sigla || invite.quiz_banca_name) && (
                  <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/60 font-mono flex items-center gap-1 shrink-0">
                    <Building2 className="h-2.5 w-2.5" />
                    {invite.quiz_banca_sigla ?? invite.quiz_banca_name}
                  </span>
                )}
                {invite.quiz_visibility === 'private' && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/60 flex items-center gap-0.5 shrink-0">
                    <Lock className="h-2.5 w-2.5" />Privado
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Badge variant="outline" className={cn('text-[10px] rounded-full px-2 py-0.5 border font-medium shrink-0', meta.badge)}>
                  <span className={cn('w-1.5 h-1.5 rounded-full mr-1.5 inline-block shrink-0', meta.dot)} />
                  {meta.label}
                </Badge>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem className="gap-2" onClick={onDetail}>
                      <Mail className="h-4 w-4" />Visualizar detalhes
                    </DropdownMenuItem>
                    <DropdownMenuItem className="gap-2" onClick={() => window.open(`/simulados/${invite.quiz_id}/informacoes`, '_blank')}>
                      <ExternalLink className="h-4 w-4" />Mais informações
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-2"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/simulados/${invite.quiz_id}/informacoes`);
                        toast.success('Link copiado!');
                      }}
                    >
                      <Copy className="h-4 w-4" />Copiar link
                    </DropdownMenuItem>
                    {isPending && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="gap-2 text-emerald-600 focus:text-emerald-600" onClick={onAccept} disabled={responding}>
                          <CheckCircle2 className="h-4 w-4" />Aceitar convite
                        </DropdownMenuItem>
                        <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" onClick={onDecline} disabled={responding}>
                          <XCircle className="h-4 w-4" />Recusar convite
                        </DropdownMenuItem>
                      </>
                    )}
                    {isAccepted && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="gap-2 text-emerald-600 focus:text-emerald-600" onClick={() => { window.location.href = `/simulados/${invite.quiz_id}/participar`; }}>
                          <Play className="h-4 w-4" />Participar agora
                        </DropdownMenuItem>
                      </>
                    )}
                    {invite._sent && invite.status === 'pending' && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="gap-2" onClick={() => window.open(`/simulados/${invite.quiz_id}/convites`, '_blank')}>
                          <Users className="h-4 w-4" />Gerenciar convites
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Title + cargo */}
            <div className="mt-2.5 min-w-0">
              <h3 className="font-bold text-sm leading-snug line-clamp-2">{invite.quiz_title}</h3>
              {invite.quiz_cargo && (
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">{invite.quiz_cargo}</p>
              )}
            </div>
          </CardHeader>

          <CardContent className="pl-5 pr-4 pb-4 pt-0 flex flex-col gap-3 flex-1">
            {/* Meta pills */}
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground bg-muted/40 rounded-lg px-3 py-2 border border-border/40">
              <span className="flex items-center gap-1 font-medium">
                <FileText className="h-3 w-3 text-primary/50" />{invite.quiz_question_count} questões
              </span>
              {invite.quiz_time_limit && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{invite.quiz_time_limit}min</span>}
              {invite.quiz_allowed_attempts && <span className="flex items-center gap-1"><Award className="h-3 w-3" />{invite.quiz_allowed_attempts}x</span>}
              {invite.quiz_end_date && (
                <span className="flex items-center gap-1 text-destructive/70 ml-auto">
                  <CalendarDays className="h-3 w-3" />até {fmtDate(invite.quiz_end_date, { day: '2-digit', month: 'short' })}
                </span>
              )}
            </div>

            {/* Creator + actions */}
            <div className="flex items-center justify-between gap-2 mt-auto">
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="w-6 h-6 shrink-0">
                  <AvatarFallback className="text-[9px] font-bold bg-gradient-to-br from-primary/20 to-accent/20 text-primary border border-primary/20">
                    {invite._sent ? invite.email[0]?.toUpperCase() : getInitials(invite.creator_name)}
                  </AvatarFallback>
                </Avatar>
                <span className="text-[11px] font-medium text-foreground/80 truncate">
                  {invite._sent ? invite.email : invite.creator_name}
                </span>
                <span className="text-[10px] text-muted-foreground/50 shrink-0">· {fmtRelative(invite.created_at)}</span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isPending && (
                  <>
                    <Button
                      variant="outline" size="sm" disabled={responding} onClick={onDecline}
                      className="h-7 text-[11px] px-2.5 gap-1 rounded-full text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5"
                    >
                      {responding ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3" />}
                      Recusar
                    </Button>
                    <Button
                      size="sm" disabled={responding} onClick={onAccept}
                      className="h-7 text-[11px] px-2.5 gap-1 rounded-full bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white"
                    >
                      {responding ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                      Aceitar
                    </Button>
                  </>
                )}
                {isAccepted && (
                  <Button
                    size="sm" onClick={() => { window.location.href = `/simulados/${invite.quiz_id}/participar`; }}
                    className="h-7 text-[11px] px-2.5 gap-1 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 hover:opacity-90 border-0 text-white"
                  >
                    <Play className="h-3 w-3" />Participar
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  );
}

/* ─── Detail Sheet ──────────────────────────────────────────────────────── */

function DetailSheet({ invite, open, onClose, onAccept, onDecline, responding }: {
  invite: Invite | null; open: boolean; onClose: () => void;
  onAccept: () => void; onDecline: () => void; responding: boolean;
}) {
  if (!invite) return null;
  const meta = STATUS_META[invite.status];
  const Icon = meta.icon;

  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-[480px] p-0 flex flex-col overflow-hidden">
        <div className={cn('h-1 w-full shrink-0', meta.bar)} />
        <SheetHeader className="px-6 pt-5 pb-4 border-b shrink-0">
          <div className="flex items-start gap-3">
            <div className={cn(
              'mt-0.5 w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
              invite.status === 'pending'  ? 'bg-amber-500/10 text-amber-600 border-amber-400/30' :
              invite.status === 'accepted' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-400/30' :
              'bg-muted text-muted-foreground border-border'
            )}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-base font-bold leading-snug line-clamp-2">{invite.quiz_title}</SheetTitle>
              <SheetDescription className="text-xs mt-0.5">
                {invite._sent ? `Para: ${invite.email}` : `De: ${invite.creator_name}`}
                {' · '}{fmtRelative(invite.created_at)}
              </SheetDescription>
            </div>
            <Badge variant="outline" className={cn('text-[10px] shrink-0 rounded-full', meta.badge)}>
              <span className={cn('w-1.5 h-1.5 rounded-full mr-1.5', meta.dot)} />
              {meta.label}
            </Badge>
          </div>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="px-6 py-5 space-y-4">
            {invite.quiz_cargo && (
              <div className="rounded-xl bg-primary/5 border border-primary/15 px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-primary/70 mb-1">Cargo</p>
                <p className="text-sm font-semibold">{invite.quiz_cargo}</p>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {[
                { icon: FileText,  label: 'Questões',   value: `${invite.quiz_question_count}` },
                { icon: Clock,     label: 'Tempo',      value: invite.quiz_time_limit ? `${invite.quiz_time_limit}min` : '∞' },
                { icon: Award,     label: 'Tentativas', value: invite.quiz_allowed_attempts ? `${invite.quiz_allowed_attempts}x` : '∞' },
                { icon: Building2, label: 'Banca',      value: invite.quiz_banca_sigla ?? invite.quiz_banca_name ?? '-' },
                { icon: FileText,  label: 'Tipo',       value: invite.quiz_nature_name ?? '-' },
                { icon: invite.quiz_visibility === 'private' ? Lock : Globe, label: 'Acesso', value: invite.quiz_visibility === 'private' ? 'Privado' : 'Público' },
              ].map(({ icon: RowIcon, label, value }) => (
                <div key={label} className="flex flex-col gap-1.5 rounded-lg bg-muted/40 border border-border/50 px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <RowIcon className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                    <p className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
                  </div>
                  <p className="text-xs font-bold truncate">{value}</p>
                </div>
              ))}
            </div>
            {(invite.quiz_start_date || invite.quiz_end_date) && (
              <div className="flex gap-2">
                {invite.quiz_start_date && (
                  <div className="flex-1 rounded-lg bg-muted/40 border border-border/50 px-3 py-2.5">
                    <p className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1 mb-1"><CalendarDays className="h-3 w-3" />Início</p>
                    <p className="text-xs font-bold">{fmtDate(invite.quiz_start_date)}</p>
                  </div>
                )}
                {invite.quiz_end_date && (
                  <div className="flex-1 rounded-lg bg-red-500/5 border border-red-400/20 px-3 py-2.5">
                    <p className="text-[9px] font-semibold uppercase tracking-widest text-red-500/70 flex items-center gap-1 mb-1"><CalendarDays className="h-3 w-3" />Término</p>
                    <p className="text-xs font-bold text-red-600">{fmtDate(invite.quiz_end_date)}</p>
                  </div>
                )}
              </div>
            )}
            {invite.quiz_description && (
              <div className="rounded-xl border bg-card px-4 py-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">Descrição</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{invite.quiz_description}</p>
              </div>
            )}
            {invite.quiz_tiebreak_criteria?.length > 0 && (
              <div className="rounded-xl bg-blue-500/5 border border-blue-400/20 px-4 py-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400 mb-2.5">Critérios de desempate</p>
                <div className="flex flex-wrap gap-1.5">
                  {invite.quiz_tiebreak_criteria.map((k, i) => (
                    <Badge key={i} variant="outline" className="text-[10px] bg-background rounded-full">
                      {i + 1}. {TIEBREAK_LABELS[k] ?? k}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                {invite._sent ? 'Destinatário' : 'Criador do simulado'}
              </p>
              <div className="flex items-center gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{invite._sent ? invite.email : invite.creator_name}</p>
                  {!invite._sent && <p className="text-xs text-muted-foreground truncate">{invite.creator_email}</p>}
                </div>
              </div>
            </div>
            {invite.accepted_at && (
              <p className="text-xs text-muted-foreground text-center pb-2">Aceito em {fmtDate(invite.accepted_at)}</p>
            )}
          </div>
        </ScrollArea>

        <div className="shrink-0 border-t bg-muted/20 px-6 py-4 flex gap-2">
          {invite.status === 'pending' && !invite._sent ? (
            <>
              <Button variant="outline" className="flex-1 gap-2 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5" disabled={responding} onClick={onDecline}>
                {responding ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}Recusar
              </Button>
              <Button className="flex-1 gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white" disabled={responding} onClick={onAccept}>
                {responding ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Aceitar convite
              </Button>
            </>
          ) : invite.status === 'accepted' ? (
            <Button className="flex-1 gap-2 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:opacity-90 border-0 text-white" onClick={() => { onClose(); window.location.href = `/simulados/${invite.quiz_id}/participar`; }}>
              <Play className="h-4 w-4" />Participar agora
            </Button>
          ) : (
            <Button variant="outline" className="flex-1 gap-2" onClick={onClose}>Fechar</Button>
          )}
          <Button variant="ghost" size="icon" className="shrink-0" onClick={() => { onClose(); window.open(`/simulados/${invite.quiz_id}/informacoes`, '_blank'); }}>
            <ExternalLink className="h-4 w-4" />
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ─── Page ──────────────────────────────────────────────────────────────── */

export default function InvitesPage() {
  const router = useRouter();
  const { refetch: refetchNotifications } = useNotifications();

  useEffect(() => { document.title = 'NexusIA | Convites'; }, []);

  const [received,     setReceived]     = useState<Invite[]>([]);
  const [sent,         setSent]         = useState<Invite[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [refreshing,   setRefreshing]   = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [activeTab,    setActiveTab]    = useState<InviteTab>('all');
  const [search,       setSearch]       = useState('');
  const [page,         setPage]         = useState(1);
  const [detail,       setDetail]       = useState<Invite | null>(null);
  const [detailOpen,   setDetailOpen]   = useState(false);

  /* ── load ── */
  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const [recRes, sentRes] = await Promise.all([
        fetch(`${API}/simulados/my-invites/`,      { credentials: 'include' }),
        fetch(`${API}/simulados/my-sent-invites/`, { credentials: 'include' }),
      ]);
      if (recRes.ok)  setReceived((await recRes.json() as Invite[]).map(i => ({ ...i, _sent: false })));
      if (sentRes.ok) setSent((await sentRes.json() as Invite[]).map(i => ({ ...i, _sent: true })));
    } catch {
      toast.error('Erro ao carregar convites');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  /* ── respond ── */
  const respond = async (invite: Invite, action: 'accept' | 'decline') => {
    setRespondingId(invite.id);
    try {
      const res = await fetch(
        `${API}/simulados/${invite.quiz_id}/invites/${invite.id}/respond/`,
        { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) },
      );
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? 'Erro ao responder.');
      const updated: Invite = await res.json();
      setReceived(prev => prev.map(i => i.id === updated.id ? { ...i, ...updated } : i));
      if (detail?.id === invite.id) setDetail(prev => prev ? { ...prev, ...updated } : null);
      toast.success(action === 'accept' ? 'Convite aceito!' : 'Convite recusado.', {
        description: action === 'accept' ? `Você pode participar de "${invite.quiz_title}" agora.` : undefined,
      });
      refetchNotifications();
    } catch (err: unknown) {
      toast.error('Erro', { description: err instanceof Error ? err.message : 'Erro desconhecido' });
    } finally {
      setRespondingId(null);
    }
  };

  /* ── derived state ── */
  const allInvites = useMemo(() => {
    const combined = [...received, ...sent.filter(s => !received.some(r => r.id === s.id))];
    return combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [received, sent]);

  const counts = useMemo(() => ({
    all:      allInvites.length,
    pending:  received.filter(i => i.status === 'pending').length,
    accepted: received.filter(i => i.status === 'accepted').length,
    declined: received.filter(i => ['declined', 'revoked', 'cancelled'].includes(i.status)).length,
    expired:  received.filter(i => i.status === 'expired').length,
    sent:     sent.length,
  }), [allInvites, received, sent]);

  const baseList = useMemo(() => {
    if (activeTab === 'sent')     return sent;
    if (activeTab === 'pending')  return received.filter(i => i.status === 'pending');
    if (activeTab === 'accepted') return received.filter(i => i.status === 'accepted');
    if (activeTab === 'declined') return received.filter(i => ['declined', 'revoked', 'cancelled'].includes(i.status));
    if (activeTab === 'expired')  return received.filter(i => i.status === 'expired');
    return allInvites;
  }, [activeTab, allInvites, received, sent]);

  const filtered = useMemo(() => {
    if (!search.trim()) return baseList;
    const q = search.toLowerCase();
    return baseList.filter(i =>
      i.quiz_title.toLowerCase().includes(q) ||
      i.creator_name.toLowerCase().includes(q) ||
      i.creator_email.toLowerCase().includes(q) ||
      (i.quiz_banca_name ?? '').toLowerCase().includes(q) ||
      i.email.toLowerCase().includes(q),
    );
  }, [baseList, search]);

  const totalPages  = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated   = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => { setPage(1); }, [activeTab, search]);

  /* ── render ── */
  return (
    <TooltipProvider>
      <Layout>
        <div className="min-h-[calc(100vh-4rem)]">

          {/* ══ Hero Header ══ */}
          <div className="relative bg-gradient-to-br from-primary/8 via-background to-background overflow-hidden">
            <div className="container max-w-6xl px-4 py-7">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight">Meus Convites</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {loading ? (
                        <Skeleton className="h-3.5 w-52 mt-1 inline-block" />
                      ) : counts.pending > 0 ? (
                        <span className="text-amber-600 font-medium flex items-center gap-1.5">
                          <Bell className="h-3.5 w-3.5" />
                          {counts.pending} convite{counts.pending !== 1 ? 's' : ''} aguardando sua resposta
                        </span>
                      ) : (
                        'Central de convites de simulados'
                      )}
                    </p>
                  </div>
                </div>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline" size="sm"
                      onClick={() => loadData(true)}
                      disabled={refreshing || loading}
                      className="gap-2 rounded-full shadow-sm"
                    >
                      <RotateCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                      {refreshing ? 'Atualizando…' : 'Atualizar'}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Recarregar convites</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>

          <div className="container max-w-6xl px-4 py-6 space-y-5">

            {/* ══ Stats ══ */}
            <motion.div variants={stagger} initial="hidden" animate="visible"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
            >
              <StatCard label="Total"     value={counts.all}      icon={Mail}        colorCls="text-foreground"    bgCls="bg-card"               borderCls="border-border/60"      loading={loading} />
              <StatCard label="Pendentes" value={counts.pending}  icon={Clock}       colorCls="text-amber-600"    bgCls="bg-amber-500/5"         borderCls="border-amber-400/25"   loading={loading} />
              <StatCard label="Aceitos"   value={counts.accepted} icon={CheckCircle2} colorCls="text-emerald-600" bgCls="bg-emerald-500/5"       borderCls="border-emerald-400/25" loading={loading} />
              <StatCard label="Recusados" value={counts.declined} icon={XCircle}     colorCls="text-red-500"      bgCls="bg-red-500/5"           borderCls="border-red-400/25"     loading={loading} />
              <StatCard label="Expirados" value={counts.expired}  icon={Trophy}      colorCls="text-slate-500"    bgCls="bg-muted/40"            borderCls="border-border/60"      loading={loading} />
            </motion.div>

            {/* ══ Pending banner ══ */}
            <AnimatePresence>
              {!loading && counts.pending > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                  className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/8 to-amber-400/5 px-5 py-4"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                    <Clock className="h-5 w-5 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-amber-700 dark:text-amber-400">
                      {counts.pending} convite{counts.pending !== 1 ? 's' : ''} pendente{counts.pending !== 1 ? 's' : ''}
                    </p>
                    <p className="text-xs text-amber-600/70 mt-0.5">Responda antes que expirem.</p>
                  </div>
                  <Button size="sm" onClick={() => setActiveTab('pending')}
                    className="gap-1.5 text-xs rounded-full bg-amber-500 hover:bg-amber-600 border-0 text-white shrink-0"
                  >
                    Ver pendentes <ArrowRight className="h-3 w-3" />
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ══ Search ══ */}
            <div className="relative max-w-xl">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Buscar por simulado, edital, concurso, banca ou participante..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-10 h-10 rounded-xl border-border/60 bg-muted/20 focus-visible:bg-background text-sm"
              />
            </div>

            {/* ══ Tabs ══ */}
            <div className="overflow-x-auto -mx-4 px-4 pb-0.5">
              <Tabs value={activeTab} onValueChange={v => setActiveTab(v as InviteTab)}>
                <TabsList className="h-9 gap-0.5 w-max min-w-full sm:w-auto rounded-xl bg-muted/50">
                  {([
                    { id: 'all',      label: 'Todos'     },
                    { id: 'pending',  label: 'Pendentes' },
                    { id: 'accepted', label: 'Aceitos'   },
                    { id: 'declined', label: 'Recusados' },
                    { id: 'expired',  label: 'Expirados' },
                    { id: 'sent',     label: 'Enviados'  },
                  ] as { id: InviteTab; label: string }[]).map(tab => (
                    <TabsTrigger key={tab.id} value={tab.id} className="text-xs h-8 px-3 rounded-lg gap-1.5">
                      {tab.label}
                      {counts[tab.id] > 0 && (
                        <span
                          className={cn(
                            'min-w-[18px] px-1.5 rounded-full text-[9px] font-bold inline-flex items-center justify-center',
                            tab.id === 'pending' ? 'bg-amber-500 text-white' : 'bg-muted-foreground/15 text-muted-foreground',
                          )}
                          style={{ height: '1.1rem' }}
                        >
                          {counts[tab.id]}
                        </span>
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            {/* ══ Content ══ */}
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div key="skeleton" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {[1,2,3,4,5,6].map(i => <SkeletonCard key={i} />)}
                </motion.div>
              ) : paginated.length === 0 ? (
                <EmptyState key="empty" tab={activeTab} onExplore={() => router.push('/simulados/disponiveis')} />
              ) : (
                <motion.div
                  key={`${activeTab}-${search}-${currentPage}`}
                  variants={stagger} initial="hidden" animate="visible"
                  className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {paginated.map(invite => (
                    <InviteCard
                      key={`${invite.id}-${invite._sent}`}
                      invite={invite}
                      responding={respondingId === invite.id}
                      onAccept={() => respond(invite, 'accept')}
                      onDecline={() => respond(invite, 'decline')}
                      onDetail={() => { setDetail(invite); setDetailOpen(true); }}
                    />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ══ Pagination ══ */}
            {!loading && totalPages > 1 && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center gap-2 pt-2">
                <p className="text-xs text-muted-foreground">
                  Página {currentPage} de {totalPages} · {filtered.length} convite{filtered.length !== 1 ? 's' : ''}
                </p>
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        onClick={e => { e.preventDefault(); setPage(p => Math.max(1, p - 1)); }}
                        className={cn(currentPage === 1 && 'pointer-events-none opacity-40')}
                      />
                    </PaginationItem>
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                      .reduce<(number | 'e')[]>((acc, p, idx, arr) => {
                        if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) acc.push('e');
                        acc.push(p);
                        return acc;
                      }, [])
                      .map((p, i) => p === 'e' ? (
                        <PaginationItem key={`e${i}`}><PaginationEllipsis /></PaginationItem>
                      ) : (
                        <PaginationItem key={p}>
                          <PaginationLink href="#" isActive={p === currentPage}
                            onClick={e => { e.preventDefault(); setPage(p as number); }}
                          >{p}</PaginationLink>
                        </PaginationItem>
                      ))
                    }
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        onClick={e => { e.preventDefault(); setPage(p => Math.min(totalPages, p + 1)); }}
                        className={cn(currentPage === totalPages && 'pointer-events-none opacity-40')}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </motion.div>
            )}

            {/* ══ Accepted CTA ══ */}
            <AnimatePresence>
              {!loading && counts.accepted > 0 && activeTab !== 'sent' && activeTab !== 'accepted' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-gradient-to-r from-emerald-500/8 to-emerald-400/5 px-5 py-4"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <Trophy className="h-5 w-5 text-emerald-600" />
                  </div>
                  <p className="text-sm text-emerald-700 dark:text-emerald-400 flex-1">
                    Você tem <strong>{counts.accepted}</strong> simulado{counts.accepted !== 1 ? 's' : ''} aceito{counts.accepted !== 1 ? 's' : ''} disponível{counts.accepted !== 1 ? 'is' : ''}.
                  </p>
                  <Button size="sm" onClick={() => setActiveTab('accepted')}
                    className="gap-1.5 text-xs rounded-full bg-transparent border border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/8 shrink-0"
                  >
                    <Play className="h-3 w-3" />Ver aceitos
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        </div>

        {/* Detail Sheet */}
        <DetailSheet
          invite={detail} open={detailOpen}
          onClose={() => setDetailOpen(false)}
          onAccept={() => detail && respond(detail, 'accept')}
          onDecline={() => detail && respond(detail, 'decline')}
          responding={!!(detail && respondingId === detail.id)}
        />
      </Layout>
    </TooltipProvider>
  );
}
