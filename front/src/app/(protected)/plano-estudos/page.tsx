'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen, CalendarDays, Download, ExternalLink,
  GraduationCap, Loader2, Sparkles, Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { GenerateStudyPlanDialog } from '@/components/study-plan/GenerateStudyPlanDialog';
import { downloadStudyPlanPDF } from '@/components/study-plan/StudyPlanPDF';
import Layout from '@/components/layout/Layout';
import { API } from '@/lib/api';
import { toast } from 'sonner';

interface Plan {
  id: string;
  title: string;
  concurso: string;
  orgao: string;
  cargo: string;
  total_hours: number;
  generated_at: string;
  discipline_count: number;
  topic_count: number;
  done_count: number;
  progress_pct: number;
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function PlanoEstudosPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => { document.title = 'NexusIA | Meus Planos de Estudo'; }, []);

  const fetchPlans = async () => {
    try {
      const res = await fetch(`${API}/study-plans/`, { credentials: 'include' });
      const data = await res.json();
      setPlans(Array.isArray(data) ? data : []);
    } catch {
      setPlans([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPlans(); }, []);

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await fetch(`${API}/study-plans/${deleteId}/`, { method: 'DELETE', credentials: 'include' });
      setPlans(p => p.filter(pl => pl.id !== deleteId));
      toast.success('Plano excluído.');
    } catch {
      toast.error('Erro ao excluir plano.');
    } finally {
      setDeleteId(null);
    }
  };

  const handleDownload = async (planId: string) => {
    setDownloadingId(planId);
    try {
      const res = await fetch(`${API}/study-plans/${planId}/`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      await downloadStudyPlanPDF(await res.json());
    } catch {
      toast.error('Erro ao gerar PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <Layout>
      <div className="container flex flex-col gap-6 py-6 min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] lg:overflow-auto">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Meus Planos de Estudo</h1>
              <p className="text-sm text-muted-foreground">Planos gerados com IA a partir de editais</p>
            </div>
          </div>
          <Button
            className="bg-gradient-to-r from-violet-500 to-purple-600 hover:opacity-90 text-white border-0 gap-2"
            onClick={() => setDialogOpen(true)}
          >
            <Sparkles className="h-4 w-4" />
            Gerar Plano com IA
          </Button>
        </div>

        {/* List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-20 animate-pulse bg-muted/50 rounded-xl" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <Card className="flex-1 flex items-center justify-center py-20">
            <CardContent className="text-center">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-100 to-purple-100 dark:from-violet-900 dark:to-purple-900 flex items-center justify-center mx-auto mb-4">
                <GraduationCap className="h-8 w-8 text-violet-500" />
              </div>
              <h3 className="text-lg font-bold mb-1">Nenhum plano criado ainda</h3>
              <p className="text-sm text-muted-foreground mb-6 max-w-sm">
                Faça o upload de um edital em PDF e a IA vai gerar um plano personalizado para você.
              </p>
              <Button
                className="bg-gradient-to-r from-violet-500 to-purple-600 hover:opacity-90 text-white border-0 gap-2"
                onClick={() => setDialogOpen(true)}
              >
                <Sparkles className="h-4 w-4" />
                Gerar meu primeiro plano
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {plans.map(plan => (
              <Card key={plan.id} className="group border border-border/60 hover:shadow-sm transition-shadow">
                <CardContent className="py-4 flex items-center gap-4">
                  <div className="w-9 h-9 rounded-lg bg-violet-100 dark:bg-violet-950 flex items-center justify-center shrink-0">
                    <GraduationCap className="h-4.5 w-4.5 text-violet-600" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{plan.cargo}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 text-xs text-muted-foreground">
                      {(plan.orgao || plan.concurso) && (
                        <span>{plan.orgao || plan.concurso}</span>
                      )}
                      <span className="flex items-center gap-1">
                        <BookOpen className="h-3 w-3" />{plan.discipline_count} disciplinas · {plan.topic_count} tópicos
                      </span>
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />{fmtDate(plan.generated_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-8"
                      onClick={() => router.push(`/plano-estudos/${plan.id}`)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-8"
                      disabled={downloadingId === plan.id}
                      onClick={() => handleDownload(plan.id)}
                    >
                      {downloadingId === plan.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Download className="h-3.5 w-3.5" />
                      }
                      PDF
                    </Button>
                    <button
                      onClick={() => setDeleteId(plan.id)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <GenerateStudyPlanDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={fetchPlans}
      />

      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir plano de estudos?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O plano será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
