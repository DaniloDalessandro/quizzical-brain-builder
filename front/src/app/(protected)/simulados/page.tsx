'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Brain, ChevronLeft, ChevronRight,
  Plus, Search, X, LayoutGrid, List, Play, ChevronDown, Check, GraduationCap,
} from 'lucide-react';
import { SimuladosSkeleton } from '@/components/loading';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
/* ─── MultiSelectFilter ────────────────────────────────────────────────────── */

function MultiSelectFilter({
  label,
  options,
  selected,
  onChange,
  width = 'w-36',
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
  width?: string;
}) {
  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);

  const display =
    selected.length === 0
      ? label
      : selected.length === 1
      ? selected[0]
      : `${label} (${selected.length})`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={cn(
            'h-8 text-xs rounded-lg bg-background border border-input px-2.5 flex items-center justify-between gap-1.5 shrink-0 hover:bg-muted/50 transition-colors',
            width,
            selected.length > 0 && 'border-primary/50 text-primary',
          )}
        >
          <span className="truncate">{display}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-1 w-52" align="start" side="bottom">
        {options.length === 0 ? (
          <p className="text-xs text-muted-foreground px-2 py-1.5">Sem opções</p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {options.map(opt => (
              <label
                key={opt}
                className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted cursor-pointer text-xs"
              >
                <Checkbox
                  checked={selected.includes(opt)}
                  onCheckedChange={() => toggle(opt)}
                  className="h-3.5 w-3.5"
                />
                <span className="truncate">{opt}</span>
                {selected.includes(opt) && <Check className="h-3 w-3 ml-auto text-primary shrink-0" />}
              </label>
            ))}
          </div>
        )}
        {selected.length > 0 && (
          <div className="border-t mt-1 pt-1">
            <button
              onClick={() => onChange([])}
              className="w-full text-left text-xs text-muted-foreground hover:text-destructive px-2 py-1 rounded-md hover:bg-muted"
            >
              Limpar seleção
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

import { MyQuizCard, MyQuizSkeletonCard, isActive, fmtDate } from '@/components/quiz/MyQuizCard';
import type { MyQuiz, CardActions } from '@/components/quiz/MyQuizCard';
import { CreateQuizWithAiDialog } from '@/components/quiz/CreateQuizWithAiDialog';
import { QuizActionsMenu } from '@/components/quiz/QuizActionsMenu';
import { GenerateStudyPlanDialog } from '@/components/study-plan/GenerateStudyPlanDialog';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { nomeSimulado } from '@/lib/nomeSimulado';

const PAGE_SIZE = 9;

/* ─── helpers ─────────────────────────────────────────────────────────────── */

/** Converte payload bruto do quiz público para o shape MyQuiz usado pelo MyQuizCard */
function toMyQuiz(q: any): MyQuiz {
  return {
    id:                    q.id,
    title:                 q.title,
    description:           q.description ?? null,
    nature_name:           q.nature_name ?? null,
    banca_name:            q.banca_name  ?? null,
    banca_sigla:           q.banca_sigla ?? null,
    status:                q.status      ?? 'published',
    visibility:            q.visibility  ?? 'public',
    allowed_attempts:      q.allowed_attempts   ?? null,
    my_attempts_used:      q.my_attempts_used   ?? 0,
    time_limit_minutes:    q.time_limit_minutes ?? null,
    start_date:            q.start_date ?? null,
    end_date:              q.end_date   ?? null,
    is_indeterminate:      q.is_indeterminate ?? !q.end_date,
    question_count:        q.question_count ?? 0,
    discipline_names:      (q.disciplines ?? q.discipline_names ?? []).map((d: any) =>
                             typeof d === 'string' ? d : d.discipline_name),
    tag_names:             q.tag_names ?? [],
    participant_count:     q.participant_count ?? 0,
    locality_summary:      q.locality_summary  ?? [],
    creator_name:          q.creator_name ?? '',
    cargo:                 q.cargo        ?? '',
    scoring_mode:          q.scoring_mode ?? 'standard',
    orgao:                 q.orgao        ?? '',
    origin:                'incorporated' as const,
    shortcut_id:           null,
    my_last_participation: null,
    is_active:             q.is_active ?? true,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════
   Page
══════════════════════════════════════════════════════════════════════════════ */

export default function SimuladosPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  useEffect(() => { document.title = 'NexusIA | Simulados'; }, []);

  const [quizzes,      setQuizzes]      = useState<MyQuiz[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [page,         setPage]         = useState(0);
  const [viewMode,     setViewMode]     = useState<'cards' | 'list'>('cards');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [deleteTarget,  setDeleteTarget]  = useState<MyQuiz | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MyQuiz | null>(null);

  const [search,            setSearch]            = useState('');
  const [filterNature,      setFilterNature]      = useState<string[]>([]);
  const [filterBanca,       setFilterBanca]       = useState<string[]>([]);
  const [filterDisc,        setFilterDisc]        = useState<string[]>([]);
  const [filterTags,        setFilterTags]        = useState<string[]>([]);
  const [filterVisibility,  setFilterVisibility]  = useState<string[]>([]);
  const [studyPlanOpen,     setStudyPlanOpen]     = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  /* ── Fetch: all published + user's own, merged ── */
  const fetchQuizzes = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [allRes, meusRes] = await Promise.all([
        fetch(`${API}/simulados/`,       { credentials: 'include' }),
        fetch(`${API}/simulados/meus/`,  { credentials: 'include' }),
      ]);

      const allData:  any[] = allRes.ok  ? await allRes.json()  : [];
      const meusData: MyQuiz[] = meusRes.ok ? await meusRes.json() : [];

      // Mapa de meus simulados por ID (já têm origin, last participation, etc.)
      const meusById = new Map<string, MyQuiz>(meusData.map(q => [q.id, q]));

      // Começa com todos os meus simulados
      const merged: MyQuiz[] = [...meusData];
      const seenIds = new Set(meusData.map(q => q.id));

      // Adiciona quizzes públicos não cobertos por meus simulados
      for (const raw of Array.isArray(allData) ? allData : []) {
        if (!seenIds.has(raw.id)) {
          merged.push(toMyQuiz(raw));
          seenIds.add(raw.id);
        }
      }

      setQuizzes(merged);
    } catch {
      toast.error('Erro ao carregar simulados.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchQuizzes(); }, [fetchQuizzes]);

  /* ── Card actions ── */

  const handlePublishToggle = useCallback(async (quiz: MyQuiz) => {
    setProcessingId(quiz.id);
    // Só permite toggle entre draft e published; outros status (ex: 'closed') devem ser tratados separadamente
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
  }, []);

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
  }, []);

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
  }, [deleteTarget]);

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

  const natureOptions = useMemo(() =>
    Array.from(new Set(quizzes.map(q => q.nature_name).filter(Boolean) as string[])).sort(), [quizzes]);

  const bancaOptions = useMemo(() => {
    const map = new Map<string, string>();
    quizzes.forEach(q => { const k = q.banca_sigla ?? q.banca_name ?? ''; if (k) map.set(k, q.banca_name ?? k); });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [quizzes]);

  const discOptions = useMemo(() => {
    const s = new Set<string>();
    quizzes.forEach(q => (q.discipline_names ?? []).forEach(d => s.add(d)));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [quizzes]);

  const tagOptions = useMemo(() => {
    const s = new Set<string>();
    quizzes.forEach(q => (q.tag_names ?? []).forEach(t => s.add(t)));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [quizzes]);

  /* ── Filtering ── */
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return quizzes.filter(quiz => {
      if (q) {
        const hit =
          quiz.title.toLowerCase().includes(q) ||
          (quiz.banca_name  ?? '').toLowerCase().includes(q) ||
          (quiz.banca_sigla ?? '').toLowerCase().includes(q) ||
          (quiz.nature_name ?? '').toLowerCase().includes(q) ||
          (quiz.cargo       ?? '').toLowerCase().includes(q) ||
          (quiz.discipline_names ?? []).some(d => d.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (filterNature.length     && !filterNature.includes(quiz.nature_name ?? ''))                               return false;
      if (filterBanca.length      && !filterBanca.includes(quiz.banca_sigla ?? quiz.banca_name ?? ''))            return false;
      if (filterDisc.length       && !filterDisc.some(d => (quiz.discipline_names ?? []).includes(d)))            return false;
      if (filterTags.length       && !filterTags.some(t => (quiz.tag_names ?? []).includes(t)))                   return false;
      if (filterVisibility.length && !filterVisibility.includes(quiz.visibility === 'public' ? 'Público' : 'Privado')) return false;
      return true;
    });
  }, [quizzes, search, filterNature, filterBanca, filterDisc, filterTags, filterVisibility]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paged      = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const hasFilters = !!(search || filterNature.length || filterBanca.length || filterDisc.length || filterTags.length || filterVisibility.length);

  const resetFilters = () => {
    setSearch(''); setFilterNature([]); setFilterBanca([]); setFilterDisc([]); setFilterTags([]); setFilterVisibility([]); setPage(0);
  };

  useEffect(() => { setPage(0); }, [search, filterNature, filterBanca, filterDisc, filterTags, filterVisibility]);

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
            <CreateQuizWithAiDialog onSuccess={fetchQuizzes} />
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
          <MultiSelectFilter
            label="Tipos"
            options={natureOptions}
            selected={filterNature}
            onChange={setFilterNature}
            width="w-32"
          />
          <MultiSelectFilter
            label="Bancas"
            options={bancaOptions.map(([k]) => k)}
            selected={filterBanca}
            onChange={setFilterBanca}
            width="w-32"
          />
          <MultiSelectFilter
            label="Disciplinas"
            options={discOptions}
            selected={filterDisc}
            onChange={setFilterDisc}
            width="w-36"
          />
          <MultiSelectFilter
            label="Tags"
            options={tagOptions}
            selected={filterTags}
            onChange={setFilterTags}
            width="w-32"
          />
          <MultiSelectFilter
            label="Visibilidade"
            options={['Público', 'Privado']}
            selected={filterVisibility}
            onChange={setFilterVisibility}
            width="w-36"
          />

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

        {/* ══ FILTER BADGES - espaço sempre reservado para não deslocar o conteúdo ══ */}
        <div className="min-h-[28px] flex items-center gap-1.5 flex-wrap">
          {filterNature.map(v => (
            <span key={v} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              Tipo: {v}
              <button onClick={() => setFilterNature(prev => prev.filter(x => x !== v))} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {filterBanca.map(v => (
            <span key={v} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              Banca: {v}
              <button onClick={() => setFilterBanca(prev => prev.filter(x => x !== v))} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {filterDisc.map(v => (
            <span key={v} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              Disc.: {v}
              <button onClick={() => setFilterDisc(prev => prev.filter(x => x !== v))} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {filterTags.map(v => (
            <span key={v} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              Tag: {v}
              <button onClick={() => setFilterTags(prev => prev.filter(x => x !== v))} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {filterVisibility.map(v => (
            <span key={v} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              {v}
              <button onClick={() => setFilterVisibility(prev => prev.filter(x => x !== v))} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {search && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              "{search}"
              <button onClick={() => setSearch('')} className="hover:text-primary/60 ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        {/* ══ RESULT COUNT ══ */}
        {!loading && (
          <div className="flex items-center justify-between gap-4">
            {filtered.length > 0 && (
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{filtered.length}</span> simulado{filtered.length !== 1 ? 's' : ''}
              </p>
            )}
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
              {hasFilters ? 'Nenhum resultado' : 'Nenhum simulado disponível'}
            </p>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
              {hasFilters
                ? 'Tente ajustar os filtros ou a busca acima.'
                : 'Crie seu primeiro simulado para começar.'}
            </p>
            <div className="flex gap-2 mt-6">
              {hasFilters ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>Limpar filtros</Button>
              ) : (
                <Button
                  size="sm"
                  className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white"
                  onClick={() => router.push('/simulados/criar')}
                >
                  <Plus className="h-4 w-4" />Criar Simulado
                </Button>
              )}
            </div>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {paged.map(quiz => (
              <MyQuizCard
                key={quiz.id}
                quiz={quiz}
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
                  <div className={cn(
                    'w-1 h-10 rounded-full shrink-0',
                    active && quiz.status === 'published'
                      ? 'bg-gradient-to-b from-primary to-accent'
                      : quiz.status === 'draft' ? 'bg-amber-400/70' : 'bg-border/60',
                  )} />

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
                      ) : quiz.my_last_participation ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-950/30 dark:text-violet-400">
                          Participante
                        </span>
                      ) : null}
                    </div>
                  </div>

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

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      className={cn(
                        'h-8 text-xs gap-1.5',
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
                    <QuizActionsMenu quiz={{ ...quiz, allowed_attempts: quiz.allowed_attempts ?? undefined }} />
                  </div>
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
