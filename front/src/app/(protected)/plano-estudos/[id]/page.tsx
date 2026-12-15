'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Check, ChevronDown, ChevronRight, Download,
  GraduationCap, Loader2, Share2, Sparkles,
} from 'lucide-react';
import { downloadStudyPlanPDF } from '@/components/study-plan/StudyPlanPDF';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Layout from '@/components/layout/Layout';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface Topic {
  id: string;
  name: string;
  order: number;
  from_edital: boolean;
  is_done: boolean;
}

interface Discipline {
  id: string;
  name: string;
  priority: number;
  order: number;
  from_edital: boolean;
  total_hours: number;
  weekly_hours: number;
  recommendation: string;
  topics: Topic[];
  progress_pct: number;
}

interface StudyPlan {
  id: string;
  title: string;
  concurso: string;
  orgao: string;
  cargo: string;
  edital_name: string;
  strategy: string;
  total_hours: number;
  daily_hours: number;
  weekly_hours: number;
  generated_at: string;
  progress_pct: number;
  disciplines: Discipline[];
  discipline_count: number;
  topic_count: number;
  done_count: number;
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

const PRIORITY_LABEL: Record<number, string> = { 1: 'Alta', 2: 'Média', 3: 'Baixa' };
const PRIORITY_COLOR: Record<number, string> = {
  1: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  2: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  3: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
};

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

/* ─── Discipline Card ────────────────────────────────────────────────────── */

function DisciplineCard({ disc, onToggle, pendingId }: {
  disc: Discipline;
  onToggle: (topic: Topic) => void;
  pendingId: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const done = disc.topics.filter(t => t.is_done).length;

  return (
    <Card className="border border-border/60">
      <CardHeader
        className="cursor-pointer select-none py-3"
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-muted-foreground">
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </span>
          <div className="flex-1 flex items-center gap-2 flex-wrap">
            <CardTitle className="text-sm font-bold">{disc.name}</CardTitle>
            {!disc.from_edital && (
              <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-violet-600 border-violet-300">IA</Badge>
            )}
            <Badge className={cn('text-[10px] h-4 px-1.5 font-medium', PRIORITY_COLOR[disc.priority])}>
              {PRIORITY_LABEL[disc.priority]}
            </Badge>
            <span className="text-xs text-muted-foreground ml-auto">
              {disc.total_hours}h · {done}/{disc.topics.length} tópicos
            </span>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="pt-0 pb-4 border-t">
          <ul className="space-y-1.5 pt-3">
            {disc.topics.map(topic => (
              <li key={topic.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={topic.is_done}
                  disabled={pendingId === topic.id}
                  onClick={() => onToggle(topic)}
                  className="w-full flex items-start gap-2 px-2 py-0.5 rounded-md text-left hover:bg-muted/60 transition-colors disabled:opacity-60"
                >
                <span className={cn(
                  'mt-0.5 h-4 w-4 rounded border shrink-0 flex items-center justify-center',
                  topic.is_done ? 'bg-violet-500 border-violet-500 text-white' : 'border-muted-foreground/40',
                )}>
                  {topic.is_done && <Check className="h-3 w-3" />}
                </span>
                <span className={cn('text-sm leading-snug', topic.is_done ? 'line-through text-muted-foreground/70' : 'text-muted-foreground')}>
                  {topic.name}
                  {!topic.from_edital && (
                    <span className="ml-1.5 text-[10px] text-violet-500 font-medium">IA</span>
                  )}
                </span>
                </button>
              </li>
            ))}
          </ul>

          {disc.recommendation && (
            <div className="mt-4 rounded-lg bg-violet-50 dark:bg-violet-950 border border-violet-200 dark:border-violet-800 px-4 py-3">
              <div className="flex items-start gap-2">
                <Sparkles className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
                <p className="text-xs text-violet-700 dark:text-violet-300 leading-relaxed">
                  {disc.recommendation}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

/* ─── Page ─────────────────────────────────────────────────────────────── */

export default function StudyPlanDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [pendingTopic, setPendingTopic] = useState<string | null>(null);

  // Marca/desmarca um tópico como estudado (atualiza a tela na hora e desfaz se falhar)
  const toggleTopic = async (topic: Topic) => {
    if (!plan) return;
    const setDone = (value: boolean) => setPlan(prev => {
      if (!prev) return prev;
      const disciplines = prev.disciplines.map(d => ({
        ...d,
        topics: d.topics.map(t => t.id === topic.id ? { ...t, is_done: value } : t),
      }));
      const all = disciplines.flatMap(d => d.topics);
      const doneCount = all.filter(t => t.is_done).length;
      return {
        ...prev,
        disciplines,
        done_count: doneCount,
        progress_pct: all.length ? Math.round((doneCount * 100) / all.length) : 0,
      };
    });
    setPendingTopic(topic.id);
    setDone(!topic.is_done);
    try {
      const res = await fetch(`${API}/study-plans/${plan.id}/topics/${topic.id}/toggle/`, {
        method: 'PATCH', credentials: 'include',
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDone(!!data.is_done);
    } catch {
      setDone(topic.is_done);
      toast.error('Não foi possível atualizar o tópico.');
    } finally {
      setPendingTopic(null);
    }
  };

  useEffect(() => { document.title = plan ? `NexusIA | ${plan.cargo}` : 'NexusIA | Plano de Estudos'; }, [plan]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/study-plans/${params.id}/`, { credentials: 'include' });
        if (!res.ok) { setNotFound(true); return; }
        setPlan(await res.json());
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [params.id]);

  if (loading) {
    return (
      <Layout>
        <div className="container py-6 space-y-4">
          <div className="h-8 w-48 bg-muted animate-pulse rounded-lg" />
          <div className="h-24 bg-muted animate-pulse rounded-xl" />
          <div className="space-y-3">
            {[1, 2, 3].map(i => <div key={i} className="h-14 bg-muted animate-pulse rounded-xl" />)}
          </div>
        </div>
      </Layout>
    );
  }

  if (notFound || !plan) {
    return (
      <Layout>
        <div className="container py-16 text-center">
          <GraduationCap className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-lg font-bold mb-2">Plano não encontrado</p>
          <Button variant="outline" onClick={() => router.push('/plano-estudos')}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Meus Planos
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container flex flex-col gap-5 py-6 min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] lg:overflow-auto">

        {/* Back + actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => router.push('/plano-estudos')}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Meus Planos
          </button>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true);
                try {
                  await downloadStudyPlanPDF(plan);
                } catch (err) {
                  console.error('Erro ao gerar PDF:', err);
                  toast.error('Erro ao gerar PDF. Tente novamente.');
                } finally {
                  setDownloading(false);
                }
              }}
            >
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {downloading ? 'Gerando...' : 'Baixar PDF'}
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              toast.success('Link copiado!');
            }}>
              <Share2 className="h-3.5 w-3.5" /> Compartilhar
            </Button>
          </div>
        </div>

        {/* Header card */}
        <Card className="bg-gradient-to-br from-violet-500/10 via-purple-500/5 to-background border-violet-200 dark:border-violet-800">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shrink-0">
                <GraduationCap className="h-5 w-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {[plan.orgao, plan.concurso].filter(Boolean).join(' · ')}
                </p>
                <h1 className="text-lg font-bold leading-snug mt-0.5">{plan.cargo}</h1>
                <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                  <span>{plan.discipline_count} disciplinas</span>
                  <span>·</span>
                  <span>{plan.done_count}/{plan.topic_count} tópicos estudados ({plan.progress_pct}%)</span>
                  <span>·</span>
                  <span>{plan.total_hours}h totais</span>
                  <span>·</span>
                  <span>Gerado em {fmtDate(plan.generated_at)}</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Disciplines */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Disciplinas
          </h2>
          {plan.disciplines.map(disc => (
            <DisciplineCard key={disc.id} disc={disc} onToggle={toggleTopic} pendingId={pendingTopic} />
          ))}
        </div>

      </div>
    </Layout>
  );
}
