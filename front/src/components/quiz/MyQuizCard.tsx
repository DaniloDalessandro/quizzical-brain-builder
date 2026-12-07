'use client';

import React, { useState } from 'react';
import {
  Archive, BarChart3, BookmarkCheck, BookOpen, BrainCircuit, Building2, CalendarDays,
  CheckCircle2, Edit2, Eye, FileText,
  Globe, GraduationCap, Infinity, Lock, Loader2, MoreVertical,
  Play, RefreshCw, Share2, StopCircle, Tag, Trash2, Trophy, UserPlus, Users, XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { IncorporateQuizButton } from '@/components/quiz/IncorporateQuizButton';
import { SendInvitesDialog } from '@/components/quiz/SendInvitesDialog';
import { ShareSimuladoDialog } from '@/components/quiz/ShareSimuladoDialog';
import { GenerateStudyPlanDialog, type QuizData } from '@/components/study-plan/GenerateStudyPlanDialog';
import { downloadSimuladoPDF } from '@/components/quiz/SimuladoPDF';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

/* ── Types ────────────────────────────────────────────────────────────────── */

export interface MyLastParticipation {
  id:           string;
  score:        number;
  total_points: number;
  percentage:   number;
  finished_at:  string | null;
}

export interface MyQuiz {
  id:                    string;
  title:                 string;
  description:           string | null;
  nature_name:           string | null;
  banca_name:            string | null;
  banca_sigla:           string | null;
  status:                'draft' | 'published';
  visibility:            'public' | 'private';
  allowed_attempts:      number | null;
  my_attempts_used:      number;
  time_limit_minutes:    number | null;
  scoring_mode:          'standard' | 'negative';
  start_date:            string | null;
  end_date:              string | null;
  is_indeterminate:      boolean;
  question_count:        number;
  discipline_names:      string[];
  tag_names:             string[];
  participant_count:     number;
  locality_summary:      string[];
  creator_name:          string;
  cargo:                 string;
  orgao:                 string;
  origin:                'mine' | 'incorporated';
  shortcut_id:           string | null;
  my_last_participation: MyLastParticipation | null;
  is_active:             boolean;
}

export interface CardActions {
  onPublishToggle : (quiz: MyQuiz) => Promise<void>;
  onEnd           : (quiz: MyQuiz) => Promise<void>;
  onDelete        : (quiz: MyQuiz) => void;
  onArchive       : (quiz: MyQuiz) => void;
  onRemoved       : (id: string)   => void;
  processing      : boolean;
}

/* ── Helpers ──────────────────────────────────────────────────────────────── */

export function fmtDate(d: string | null) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function isActive(q: MyQuiz) {
  const now = Date.now();
  const s = q.start_date ? new Date(q.start_date).getTime() : null;
  const e = q.end_date   ? new Date(q.end_date).getTime()   : null;
  if (s && now < s) return false;
  if (e && now > e) return false;
  return true;
}

/* ── MyQuizCard ───────────────────────────────────────────────────────────── */

function cleanTitle(title: string) {
  return title
    .replace(/\s*[-–-]?\s*Edital\b.*?[\d]+\/[\d]+.*/i, '')
    .replace(/\s*[-–-]+\s*$/, '')
    .trim();
}

const TIPO_COLORS: Record<string, string> = {
  'ENEM':                   'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-950/30 dark:text-yellow-400 dark:border-yellow-800/40',
  'Concurso Público':       'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800/40',
  'Seletivo':               'bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-950/30 dark:text-violet-400 dark:border-violet-800/40',
  'Certificação':           'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40',
  'Vestibular Tradicional': 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400 dark:border-orange-800/40',
  'Outros':                 'bg-muted text-muted-foreground border-border',
};

/* ── Stat cell ── */
function Stat({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon?: React.ElementType }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide">{label}</p>
      <p className="text-sm font-semibold text-foreground flex items-center gap-1">
        {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
        {value}
      </p>
    </div>
  );
}

export function MyQuizCard({ quiz, actions, existingPlanId }: { quiz: MyQuiz; actions: CardActions; existingPlanId?: string | null }) {
  const active    = isActive(quiz);
  const published = quiz.status === 'published';
  const isOwner   = quiz.origin === 'mine';
  const canEnd    = isOwner && published && (quiz.is_indeterminate || !quiz.end_date || active);
  const displayTitle = cleanTitle(quiz.title);
  const [inviteOpen,     setInviteOpen]     = useState(false);
  const [shareOpen,      setShareOpen]      = useState(false);
  const [studyPlanOpen,  setStudyPlanOpen]  = useState(false);
  const [pdfLoading,     setPdfLoading]     = useState(false);

  const handleExportPDF = async (e: Event) => {
    e.preventDefault();
    if (pdfLoading) return;
    setPdfLoading(true);
    try {
      await downloadSimuladoPDF(quiz.id, quiz.title);
      toast.success('PDF gerado com sucesso.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar PDF.';
      toast.error(msg);
    } finally {
      setPdfLoading(false);
    }
  };

  const terminoValue = quiz.is_indeterminate
    ? <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400"><Infinity className="h-3.5 w-3.5" />Sem prazo</span>
    : quiz.end_date
      ? <span className={!active ? 'text-destructive/80' : undefined}>{fmtDate(quiz.end_date)}</span>
      : <span className="text-muted-foreground/50">-</span>;

  return (
    <>
    <Card className={cn(
      'group relative flex flex-col rounded-2xl overflow-hidden border-border/60',
      'hover:shadow-lg hover:-translate-y-0.5 hover:border-border transition-all duration-200',
    )}>

      {/* Accent bar */}
      <div className={cn(
        'h-1 w-full shrink-0',
        active && published
          ? 'bg-gradient-to-r from-primary to-accent'
          : quiz.status === 'draft' ? 'bg-amber-400/70' : 'bg-border/60',
      )} />

      {/* ── Header: origem + título + cargo | status + menu ── */}
      <CardHeader className="flex flex-row items-start gap-2 px-4 pt-4 pb-3 space-y-0">
        <div className="flex-1 min-w-0 space-y-1">
          <h3 className="font-bold text-sm leading-snug line-clamp-2 group-hover:text-primary transition-colors">
            {displayTitle}
          </h3>
          {quiz.cargo && (
            <p className="text-xs text-muted-foreground line-clamp-1">{quiz.cargo}</p>
          )}
        </div>

        {/* Status pill + menu */}
        <div className="flex items-center gap-1 shrink-0 -mt-0.5">
          {quiz.status === 'draft' && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40">
              Rascunho
            </span>
          )}
          {published && !active && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
              Encerrado
            </span>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
                disabled={actions.processing}
              >
                {actions.processing
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <MoreVertical className="h-4 w-4" />
                }
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => {
                const url = `/simulados/${quiz.id}/informacoes`;
                const win = window.open(url, '_blank');
                if (!win) { window.location.href = url; }
              }}>
                <Eye className="h-4 w-4 text-muted-foreground" />Informações
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => setShareOpen(true)}>
                <Share2 className="h-4 w-4 text-muted-foreground" />Compartilhar
              </DropdownMenuItem>
              {existingPlanId ? (
                <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => { window.location.href = '/plano-estudos'; }}>
                  <GraduationCap className="h-4 w-4 text-violet-500" />Ver Plano de Estudos
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => setStudyPlanOpen(true)}>
                  <GraduationCap className="h-4 w-4 text-violet-500" />Gerar Plano de Estudos
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => {
                const url = `/simulados/${quiz.id}/feedback`;
                const win = window.open(url, '_blank');
                if (!win) { window.location.href = url; }
              }}>
                <BrainCircuit className="h-4 w-4 text-violet-500" />Feedback Inteligente
              </DropdownMenuItem>
              {isOwner && (
                <DropdownMenuItem
                  className="gap-2 cursor-pointer"
                  disabled={pdfLoading}
                  onSelect={handleExportPDF}
                >
                  {pdfLoading
                    ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    : <FileText className="h-4 w-4 text-red-500" />}
                  Baixar em PDF
                </DropdownMenuItem>
              )}
              {quiz.my_last_participation && (
                <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => {
                  const url = `/simulados/${quiz.id}/gabarito/${quiz.my_last_participation!.id}`;
                  const win = window.open(url, '_blank');
                  if (!win) { window.location.href = url; }
                }}>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />Gabarito
                </DropdownMenuItem>
              )}
              {(isOwner || quiz.my_last_participation) && (
                <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => {
                  const url = `/simulados/${quiz.id}/ranking`;
                  const win = window.open(url, '_blank');
                  if (!win) { window.location.href = url; }
                }}>
                  <Trophy className="h-4 w-4 text-muted-foreground" />Ver Ranking
                </DropdownMenuItem>
              )}
              {(isOwner || quiz.my_last_participation) && (
                <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4 text-muted-foreground" />Convites
                </DropdownMenuItem>
              )}
              {isOwner && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => {
                    const url = `/simulados/${quiz.id}/editar`;
                    const win = window.open(url, '_blank');
                    if (!win) { window.location.href = url; }
                  }}>
                    <Edit2 className="h-4 w-4 text-muted-foreground" />Editar
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {quiz.status === 'draft' ? (
                    <DropdownMenuItem className="gap-2 cursor-pointer text-emerald-600 focus:text-emerald-600" onSelect={() => actions.onPublishToggle(quiz)}>
                      <CheckCircle2 className="h-4 w-4" />Publicar
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => actions.onPublishToggle(quiz)}>
                      <XCircle className="h-4 w-4 text-muted-foreground" />Despublicar
                    </DropdownMenuItem>
                  )}
                  {canEnd && (
                    <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => actions.onEnd(quiz)}>
                      <StopCircle className="h-4 w-4 text-muted-foreground" />Encerrar agora
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="gap-2 cursor-pointer text-amber-600 focus:text-amber-600" onSelect={() => actions.onArchive(quiz)}>
                    <Archive className="h-4 w-4" />Arquivar
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="gap-2 cursor-pointer text-destructive focus:text-destructive" onSelect={() => actions.onDelete(quiz)}>
                    <Trash2 className="h-4 w-4" />Excluir
                  </DropdownMenuItem>
                </>
              )}
              {!isOwner && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="gap-2 cursor-pointer text-destructive focus:text-destructive" onSelect={() => actions.onRemoved(quiz.id)}>
                    <BookmarkCheck className="h-4 w-4" />Remover dos meus
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>

      {/* ── Divider ── */}
      <div className="mx-4 border-t border-border/40" />

      {/* ── Tabs: Informações | Disciplinas ── */}
      <CardContent className="px-4 pt-3 pb-3">
        <Tabs defaultValue="info">
          <TabsList className="h-8 w-full bg-muted/60 p-0.5">
            <TabsTrigger value="info" className="flex-1 h-7 text-xs">Informações</TabsTrigger>
            <TabsTrigger value="regras" className="flex-1 h-7 text-xs">Regras</TabsTrigger>
            <TabsTrigger value="disciplinas" className="flex-1 h-7 text-xs">
              Disciplinas
              {quiz.discipline_names.length > 0 && (
                <span className="ml-1.5 text-[10px] font-bold bg-primary/10 text-primary px-1.5 py-0.5 rounded-full leading-none">
                  {quiz.discipline_names.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          {/* Fixed-height container - keeps card size stable across tabs */}
          <div className="relative mt-4 h-[104px]">
            {/* Tab: Informações */}
            <TabsContent value="info" className="absolute inset-0 flex flex-col gap-3 justify-center">
              <div className="grid grid-cols-2 gap-x-2">
                {[
                  { label: 'Participantes', value: quiz.participant_count,                                                  Icon: Users },
                  { label: 'Tipo',          value: quiz.nature_name || <span className="text-muted-foreground/50">-</span>, Icon: Tag   },
                ].map(({ label, value, Icon }) => (
                  <div key={label} className="flex flex-col items-center text-center space-y-0.5">
                    <p className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide">{label}</p>
                    <p className="text-sm font-semibold text-foreground flex items-center justify-center gap-1">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-x-2">
                {[
                  { label: 'Início',  value: fmtDate(quiz.start_date) ?? <span className="text-muted-foreground/50">-</span> },
                  { label: 'Término', value: terminoValue },
                ].map(({ label, value }) => (
                  <div key={label} className="flex flex-col items-center text-center space-y-0.5">
                    <p className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide">{label}</p>
                    <p className="text-sm font-semibold text-foreground flex items-center justify-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* Tab: Regras */}
            <TabsContent value="regras" className="absolute inset-0 flex items-center justify-center">
              <div className="grid grid-cols-3 gap-x-4 w-full">
                {[
                  { label: 'Questões',   value: quiz.question_count,                                                                                                                        Icon: FileText  },
                  { label: 'Banca',      value: quiz.banca_sigla || <span className="text-muted-foreground/50">-</span>,                                                                    Icon: Building2 },
                  { label: 'Tentativas', value: quiz.allowed_attempts == null ? <span className="flex items-center gap-1"><Infinity className="h-3.5 w-3.5" />Ilimit.</span> : <span>{quiz.my_attempts_used}/{quiz.allowed_attempts}</span>, Icon: RefreshCw },
                ].map(({ label, value, Icon }) => (
                  <div key={label} className="flex flex-col items-center text-center space-y-0.5">
                    <p className="text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide">{label}</p>
                    <p className="text-sm font-semibold text-foreground flex items-center justify-center gap-1">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* Tab: Disciplinas */}
            <TabsContent value="disciplinas" className="absolute inset-0 overflow-y-auto">
              {quiz.discipline_names.length === 0 ? (
                <p className="text-xs text-muted-foreground/60 text-center pt-4">Nenhuma disciplina cadastrada</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {quiz.discipline_names.map(name => (
                    <span
                      key={name}
                      className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/60"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </TabsContent>
          </div>
        </Tabs>
      </CardContent>

      {/* ── Divider ── */}
      <div className="mx-4 border-t border-border/40" />

      {/* ── Origem + Visibilidade (mesma linha) ── */}
      <div className="flex items-center gap-2 px-4 py-2.5">
        {isOwner ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40">
            <BookOpen className="h-3 w-3" />Criador
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-950/30 dark:text-violet-400 dark:border-violet-800/40">
            <BookmarkCheck className="h-3 w-3" />Convidado
          </span>
        )}
        {quiz.visibility === 'public' ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40">
            <Globe className="h-3 w-3" />Público
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
            <Lock className="h-3 w-3" />Privado
          </span>
        )}
      </div>

      {/* ── Participar / Gabarito ── */}
      <CardFooter className="px-4 pb-4 mt-auto flex-col gap-2 items-stretch">
        <Button
          className={cn(
            'w-full h-9 text-sm gap-2 font-semibold',
            active
              ? 'bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white shadow-sm'
              : 'bg-muted text-muted-foreground cursor-not-allowed',
          )}
          disabled={!active}
          onClick={() => {
            if (!active) return;
            const url = `/simulados/${quiz.id}/participar`;
            const win = window.open(url, '_blank');
            if (!win) { window.location.href = url; }
          }}
        >
          <Play className="h-4 w-4" />
          {active ? 'Participar' : 'Encerrado'}
        </Button>

      </CardFooter>
    </Card>

    <SendInvitesDialog
      open={inviteOpen}
      onClose={() => setInviteOpen(false)}
      onSent={() => setInviteOpen(false)}
      quizId={quiz.id}
    />
    <ShareSimuladoDialog
      open={shareOpen}
      onOpenChange={setShareOpen}
      quiz={{ ...quiz, allowed_attempts: quiz.allowed_attempts ?? undefined }}
    />
    <GenerateStudyPlanDialog
      open={studyPlanOpen}
      onOpenChange={setStudyPlanOpen}
      quizData={{
        quizId:           quiz.id,
        title:            quiz.title,
        cargo:            quiz.cargo,
        orgao:            quiz.orgao,
        description:      quiz.description,
        discipline_names: quiz.discipline_names,
        banca_name:       quiz.banca_name,
        banca_sigla:      quiz.banca_sigla,
        nature_name:      quiz.nature_name,
      }}
    />
    </>
  );
}

/* ── MyQuizSkeletonCard ───────────────────────────────────────────────────── */

export function MyQuizSkeletonCard() {
  return (
    <Card className="flex flex-col rounded-2xl overflow-hidden border-border/60">
      <div className="h-1 w-full bg-border/40" />
      <CardHeader className="flex flex-row items-start gap-2 px-4 pt-4 pb-3 space-y-0">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-16 rounded-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <Skeleton className="h-7 w-7 rounded-md shrink-0" />
      </CardHeader>
      <div className="mx-4 border-t border-border/40" />
      <CardContent className="px-4 py-3 grid grid-cols-3 gap-x-2 gap-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-1">
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-4 w-10" />
          </div>
        ))}
      </CardContent>
      <div className="mx-4 border-t border-border/40" />
      <div className="px-4 py-2.5">
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <CardFooter className="px-4 pb-4 flex-col gap-2 items-stretch">
        <Skeleton className="h-9 w-full rounded-lg" />
      </CardFooter>
    </Card>
  );
}
