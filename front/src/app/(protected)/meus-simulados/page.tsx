'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookmarkCheck, Brain,
  ChevronLeft, ChevronRight,
  Plus, Search, X, LayoutGrid, List, Play, GraduationCap,
} from 'lucide-react';
import { SimuladosSkeleton } from '@/components/loading';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { MyQuizCard, MyQuizSkeletonCard, isActive, fmtDate } from '@/components/quiz/MyQuizCard';
import type { MyQuiz, CardActions } from '@/components/quiz/MyQuizCard';
import { CreateQuizWithAiDialog } from '@/components/quiz/CreateQuizWithAiDialog';
import { GenerateStudyPlanDialog } from '@/components/study-plan/GenerateStudyPlanDialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { nomeSimulado } from '@/lib/nomeSimulado';

const PAGE_SIZE = 9;

/* ══════════════════════════════════════════════════════════════════════════════
   Page
══════════════════════════════════════════════════════════════════════════════ */

export default function MeusQuizzesPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  useEffect(() => { document.title = 'NexusIA | Meus Simulados'; }, []);

  const [quizzes,      setQuizzes]      = useState<MyQuiz[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [page,         setPage]         = useState(0);
  const [viewMode,     setViewMode]     = useState<'cards' | 'list'>('cards');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [deleteTarget,  setDeleteTarget]  = useState<MyQuiz | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MyQuiz | null>(null);
  const [studyPlanOpen, setStudyPlanOpen] = useState(false);
  // Mapa quiz_id → id do plano de estudos gerado a partir do card
  const [planByQuiz, setPlanByQuiz] = useState<Record<string, string>>({});

  const [search,       setSearch]       = useState('');
  const [filterNature, setFilterNature] = useState('all');
  const [filterBanca,  setFilterBanca]  = useState('all');
  const [filterDisc,   setFilterDisc]   = useState('all');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  const fetchQuizzes = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [quizRes, planRes] = await Promise.all([
        fetch(`${API}/simulados/meus/`, { credentials: 'include' }),
        fetch(`${API}/study-plans/`, { credentials: 'include' }),
      ]);
      const quizJson = await quizRes.json();
      setQuizzes(Array.isArray(quizJson) ? quizJson : []);

      if (planRes.ok) {
        const planJson = await planRes.json();
        const map: Record<string, string> = {};
        if (Array.isArray(planJson)) {
          planJson.forEach((p: { id: string; source_quiz_id: string | null }) => {
            if (p.source_quiz_id) map[p.source_quiz_id] = p.id;
          });
        }
        setPlanByQuiz(map);
      }
    } catch {
      toast.error('Erro ao carregar seus simulados.');
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => { fetchQuizzes(); }, [fetchQuizzes]);

  /* ── Card actions ── */

  const handlePublishToggle = useCallback(async (quiz: MyQuiz) => {
    setProcessingId(quiz.id);
    const newStatus = quiz.status === 'draft' ? 'published' : 'draft';
    try {
      const res = await fetch(`${API}/simulados/${quiz.id}/`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error();
      setQuizzes(prev => prev.map(q => q.id === quiz.id ? { ...q, status: newStatus } : q));
      toast(newStatus === 'published' ? 'Simulado publicado.' : 'Simulado despublicado.');
    } catch {
      toast.error('Erro ao alterar status.');
    } finally {
      setProcessingId(null);
    }
  }, [toast]);

  const handleEnd = useCallback(async (quiz: MyQuiz) => {
    setProcessingId(quiz.id);
    try {
      const now = new Date().toISOString();
      const res = await fetch(`${API}/simulados/${quiz.id}/`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ end_date: now, is_indeterminate: false }),
      });
      if (!res.ok) throw new Error();
      setQuizzes(prev => prev.map(q =>
        q.id === quiz.id ? { ...q, end_date: now, is_indeterminate: false } : q,
      ));
      toast('Simulado encerrado.');
    } catch {
      toast.error('Erro ao encerrar simulado.');
    } finally {
      setProcessingId(null);
    }
  }, [toast]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setProcessingId(deleteTarget.id);
    setDeleteTarget(null);
    try {
      const res = await fetch(`${API}/simulados/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok) throw new Error();
      setQuizzes(prev => prev.filter(q => q.id !== deleteTarget.id));
      toast('Simulado excluído.');
    } catch {
      toast.error('Erro ao excluir simulado.');
    } finally {
      setProcessingId(null);
    }
  }, [deleteTarget, toast]);

  const confirmArchive = useCallback(async () => {
    if (!archiveTarget) return;
    setProcessingId(archiveTarget.id);
    setArchiveTarget(null);
    try {
      const res = await fetch(`${API}/simulados/${archiveTarget.id}/`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: false }),
      });
      if (!res.ok) throw new Error();
      setQuizzes(prev => prev.filter(q => q.id !== archiveTarget.id));
      toast('Simulado arquivado.');
    } catch {
      toast.error('Erro ao arquivar simulado.');
    } finally {
      setProcessingId(null);
    }
  }, [archiveTarget]);

  const handleRemoved = useCallback((id: string) =>
    setQuizzes(prev => prev.filter(q => q.id !== id)), []);

  /* ── Filter options derived from data ── */

  const natureOptions = useMemo(() => Array.from(new Set(quizzes.map(q => q.nature_name).filter(Boolean) as string[])).sort(), [quizzes]);
  const bancaOptions  = useMemo(() => {
    const map = new Map<string, string>();
    quizzes.forEach(q => { const k = q.banca_sigla ?? q.banca_name ?? ''; if (k) map.set(k, q.banca_name ?? k); });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [quizzes]);
  const discOptions   = useMemo(() => {
    const s = new Set<string>();
    quizzes.forEach(q => (q.discipline_names ?? []).forEach(d => s.add(d)));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [quizzes]);

  /* ── Filtering ── */
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return quizzes.filter(quiz => {
      if (q) {
        const hit = quiz.title.toLowerCase().includes(q) ||
          (quiz.banca_name  ?? '').toLowerCase().includes(q) ||
          (quiz.banca_sigla ?? '').toLowerCase().includes(q) ||
          (quiz.nature_name ?? '').toLowerCase().includes(q) ||
          (quiz.cargo       ?? '').toLowerCase().includes(q) ||
          (quiz.discipline_names ?? []).some(d => d.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (filterNature !== 'all' && quiz.nature_name !== filterNature)                            return false;
      if (filterBanca  !== 'all' && (quiz.banca_sigla ?? quiz.banca_name ?? '') !== filterBanca) return false;
      if (filterDisc   !== 'all' && !(quiz.discipline_names ?? []).includes(filterDisc))         return false;
      return true;
    });
  }, [quizzes, search, filterNature, filterBanca, filterDisc]);


  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paged      = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const hasFilters = !!(search || filterNature !== 'all' || filterBanca !== 'all' || filterDisc !== 'all');

  const resetFilters = () => {
    setSearch(''); setFilterNature('all'); setFilterBanca('all'); setFilterDisc('all'); setPage(0);
  };

  useEffect(() => { setPage(0); }, [search, filterNature, filterBanca, filterDisc]);

  if (authLoading || !user) {
    return (
      <Layout>
        <SimuladosSkeleton />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container py-8 space-y-6">

        {/* ══ HEADER ══ */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div />
          <div className="flex items-center gap-2 flex-wrap">
            <CreateQuizWithAiDialog />
            <Button
              variant="outline"
              className="gap-2 bg-violet-600 text-white hover:bg-violet-700 border-violet-600"
              onClick={() => setStudyPlanOpen(true)}
            >
              <GraduationCap className="h-4 w-4" />
              Gerar Plano com IA
            </Button>
            <Button
              className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white shadow-sm"
              onClick={() => router.push('/simulados/criar')}
            >
              <Plus className="h-4 w-4" />
              Criar Simulado
            </Button>
            <div className="flex border rounded-md overflow-hidden shadow-sm">
              <Button
                variant={viewMode === 'cards' ? 'default' : 'ghost'}
                size="sm"
                className="rounded-none h-9 px-3 border-0"
                onClick={() => { setViewMode('cards'); setPage(0); }}
                title="Visualização em cards"
              >
                <LayoutGrid className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                size="sm"
                className="rounded-none h-9 px-3 border-0 border-l"
                onClick={() => { setViewMode('list'); setPage(0); }}
                title="Visualização em lista"
              >
                <List className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* ══ SEARCH ══ */}
        <div className="flex justify-center">
          <div className="relative w-full max-w-2xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Buscar por nome, banca, disciplina..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-11 h-12 text-sm rounded-xl border-border/60 bg-background"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* ══ FILTERS ══ */}
        <div className="flex items-center justify-center gap-2 p-3 bg-muted/30 border border-border/50 rounded-xl overflow-x-auto scrollbar-none flex-nowrap">
          <Select value={filterNature} onValueChange={setFilterNature}>
            <SelectTrigger className="h-8 text-xs rounded-lg bg-background w-32 shrink-0">
              <span className="text-muted-foreground">Tipos{filterNature !== 'all' && <span className="text-foreground font-medium">: {filterNature}</span>}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {natureOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filterBanca} onValueChange={setFilterBanca}>
            <SelectTrigger className="h-8 text-xs rounded-lg bg-background w-32 shrink-0">
              <span className="text-muted-foreground">Bancas{filterBanca !== 'all' && <span className="text-foreground font-medium">: {filterBanca}</span>}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as bancas</SelectItem>
              {bancaOptions.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filterDisc} onValueChange={setFilterDisc}>
            <SelectTrigger className="h-8 text-xs rounded-lg bg-background w-36 shrink-0">
              <span className="text-muted-foreground">Disciplinas{filterDisc !== 'all' && <span className="text-foreground font-medium">: {filterDisc}</span>}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as disciplinas</SelectItem>
              {discOptions.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors h-8 px-2 shrink-0 ml-auto"
            >
              <X className="h-3.5 w-3.5" />Limpar
            </button>
          )}
        </div>

        {/* ══ ACTIVE FILTER CHIPS ══ */}
        {hasFilters && (
          <div className="flex items-center gap-2 flex-wrap">
            {search && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                Busca: "{search}"
                <button onClick={() => setSearch('')} className="hover:text-primary/70"><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterNature !== 'all' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                Tipo: {filterNature}
                <button onClick={() => setFilterNature('all')} className="hover:text-primary/70"><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterBanca !== 'all' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                Banca: {filterBanca}
                <button onClick={() => setFilterBanca('all')} className="hover:text-primary/70"><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterDisc !== 'all' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                Disciplina: {filterDisc}
                <button onClick={() => setFilterDisc('all')} className="hover:text-primary/70"><X className="h-3 w-3" /></button>
              </span>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-muted-foreground hover:text-destructive transition-colors"
            >
              Limpar tudo
            </button>
          </div>
        )}

        {/* ══ RESULT COUNT ══ */}
        {!loading && (
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              {filtered.length === 0
                ? 'Nenhum simulado encontrado'
                : <><span className="font-semibold text-foreground">{filtered.length}</span> simulado{filtered.length !== 1 ? 's' : ''}</>
              }
            </p>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="text-xs text-primary hover:underline">
                Ver todos ({quizzes.length})
              </button>
            )}
          </div>
        )}

        {/* ══ GRID / LIST ══ */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: PAGE_SIZE }).map((_, i) => <MyQuizSkeletonCard key={i} />)}
          </div>
        ) : paged.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-3xl bg-muted flex items-center justify-center mb-5">
              <Brain className="h-10 w-10 text-muted-foreground/50" />
            </div>
            <p className="text-base font-semibold">
              {hasFilters ? 'Nenhum resultado' : 'Nenhum simulado ainda'}
            </p>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
              {hasFilters
                ? 'Tente ajustar os filtros ou a busca acima.'
                : 'Crie seu primeiro simulado ou incorpore simulados públicos para começar.'}
            </p>
            <div className="flex gap-2 mt-6">
              {hasFilters ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>Limpar filtros</Button>
              ) : (
                <>
                  <Button
                    size="sm"
                    className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white"
                    onClick={() => router.push('/simulados/criar')}
                  >
                    <Plus className="h-4 w-4" />Criar Simulado
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => router.push('/simulados/disponiveis')} className="gap-2">
                    <BookmarkCheck className="h-4 w-4" />Explorar públicos
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {paged.map(quiz => (
              <MyQuizCard
                key={quiz.id}
                quiz={quiz}
                existingPlanId={planByQuiz[quiz.id] ?? null}
                actions={{
                  onPublishToggle: handlePublishToggle,
                  onEnd:           handleEnd,
                  onDelete:        setDeleteTarget,
                  onArchive:       setArchiveTarget,
                  onRemoved:       handleRemoved,
                  processing:      processingId === quiz.id,
                }}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {paged.map(quiz => {
              const active = isActive(quiz);
              return (
                <div
                  key={quiz.id}
                  className="flex items-center gap-3 px-4 py-3 bg-card border border-border/60 rounded-xl hover:border-border hover:shadow-sm transition-all group"
                >
                  {/* Accent bar */}
                  <div className={cn(
                    'w-1 h-10 rounded-full shrink-0',
                    active && quiz.status === 'published'
                      ? 'bg-gradient-to-b from-primary to-accent'
                      : quiz.status === 'draft' ? 'bg-amber-400/70' : 'bg-border/60',
                  )} />

                  {/* Title + badges */}
                  <div className="flex-1 min-w-0">
                    <p title={quiz.title} className="font-semibold text-sm truncate group-hover:text-primary transition-colors">
                      {nomeSimulado(quiz)}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      {quiz.cargo && (
                        <span className="text-xs text-muted-foreground truncate max-w-full">{quiz.cargo}</span>
                      )}
                      {quiz.nature_name && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                          {quiz.nature_name}
                        </span>
                      )}
                      {quiz.status === 'draft' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-400">
                          Rascunho
                        </span>
                      )}
                      {quiz.origin === 'mine' ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400">
                          Criador
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-950/30 dark:text-violet-400">
                          Convidado
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="hidden sm:flex items-center gap-4 text-xs text-muted-foreground shrink-0">
                    <span className="font-mono font-semibold tabular-nums">{quiz.question_count}Q</span>
                    {quiz.start_date && (
                      <span className="hidden md:block">{fmtDate(quiz.start_date)}</span>
                    )}
                    {quiz.end_date && (
                      <span className={cn('hidden md:block', !active ? 'text-destructive/70' : '')}>
                        → {fmtDate(quiz.end_date)}
                      </span>
                    )}
                  </div>

                  {/* Participar */}
                  <Button
                    size="sm"
                    className={cn(
                      'h-8 text-xs gap-1.5 shrink-0',
                      active
                        ? 'bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white'
                        : 'bg-muted text-muted-foreground cursor-not-allowed',
                    )}
                    disabled={!active}
                    onClick={() => active && window.open(`/simulados/${quiz.id}/participar`, '_blank')}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {active ? 'Participar' : 'Encerrado'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {/* ══ PAGINATION ══ */}
        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between gap-4 flex-wrap pt-2">
            <p className="text-sm text-muted-foreground">
              Página <span className="font-medium text-foreground">{page + 1}</span> de{' '}
              <span className="font-medium text-foreground">{totalPages}</span>
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline" size="icon" className="h-8 w-8 rounded-lg"
                disabled={page === 0}
                onClick={() => setPage(p => p - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => {
                const n = totalPages <= 5 ? i : Math.max(0, Math.min(page - 2, totalPages - 5)) + i;
                return (
                  <Button
                    key={n}
                    variant={page === n ? 'default' : 'outline'}
                    size="icon"
                    className="h-8 w-8 rounded-lg text-xs"
                    onClick={() => setPage(n)}
                  >
                    {n + 1}
                  </Button>
                );
              })}
              <Button
                variant="outline" size="icon" className="h-8 w-8 rounded-lg"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(p => p + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

      </div>

      {/* ══ ARCHIVE CONFIRMATION ══ */}
      <AlertDialog open={!!archiveTarget} onOpenChange={open => { if (!open) setArchiveTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Arquivar simulado?</AlertDialogTitle>
            <AlertDialogDescription>
              O simulado <strong>"{archiveTarget?.title}"</strong> será arquivado e ficará inativo.
              Os dados e participações serão mantidos. Você poderá reativá-lo depois pelo painel de administração.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-amber-600 text-white hover:bg-amber-700"
              onClick={confirmArchive}
            >
              Arquivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ══ DELETE CONFIRMATION ══ */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir simulado?</AlertDialogTitle>
            <AlertDialogDescription>
              O simulado <strong>"{deleteTarget?.title}"</strong> será excluído permanentemente.
              Participações e dados relacionados também serão removidos. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GenerateStudyPlanDialog open={studyPlanOpen} onOpenChange={setStudyPlanOpen} />

    </Layout>
  );
}
