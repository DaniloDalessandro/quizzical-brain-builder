'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Brain, CheckCircle2, FileText, Loader2, Search,
  Sparkles, Upload, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { API } from '@/lib/api';
// ScrollArea foi substituída por overflow-y-auto nativo (suporta qualquer n° de itens)
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface Cargo { cargo: string; escolaridade: string; vagas: number | null }
interface AnalyzeResult { concurso: string; orgao: string; cargos: Cargo[] }
interface JobStatus {
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  message: string;
  result?: AnalyzeResult;
  plan_id?: string;
  error?: string;
}

/* ─── Progress Ring ─────────────────────────────────────────────────────── */

function AiAvatar({ progress, done }: { progress: number; done?: boolean }) {
  const isDone = done ?? progress >= 100;
  return (
    <div className="relative flex items-center justify-center w-20 h-20 mx-auto">
      <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="36" fill="none" stroke="#ede9fe" strokeWidth="3" />
        <circle
          cx="40" cy="40" r="36"
          fill="none"
          stroke={isDone ? '#10b981' : '#7c3aed'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 36}`}
          strokeDashoffset={`${2 * Math.PI * 36 * (1 - progress / 100)}`}
          className="transition-all duration-700"
        />
      </svg>
      <div className={cn(
        'relative z-10 w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-500',
        isDone ? 'bg-emerald-50' : 'bg-violet-50',
      )}>
        {isDone
          ? <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          : <Brain className="h-6 w-6 text-violet-600 animate-pulse" />
        }
      </div>
    </div>
  );
}

/* ─── Upload Zone ─────────────────────────────────────────────────────── */

function UploadZone({ file, onChange }: { file: File | null; onChange: (f: File | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const fmt = (b: number) =>
    b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`;

  const accept = (f: File) => {
    if (!f.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Apenas arquivos PDF são aceitos.');
      return;
    }
    onChange(f);
  };

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'rounded-xl border-2 border-dashed p-8 transition-all cursor-pointer hover:border-violet-300 hover:bg-gray-50 dark:hover:bg-gray-900',
          drag ? 'border-violet-400 bg-violet-50 dark:bg-violet-950' : 'border-gray-200 dark:border-gray-700',
        )}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) accept(f); }}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef} type="file" accept=".pdf,application/pdf" className="sr-only"
          onChange={e => { const f = e.target.files?.[0]; if (f) accept(f); e.target.value = ''; }}
        />
        <div className="flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <Upload className="h-6 w-6 text-gray-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Arraste o edital aqui
            </p>
            <p className="text-xs text-gray-400 mt-0.5">ou clique para selecionar · apenas PDF</p>
          </div>
        </div>
      </div>

      {file && (
        <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950 px-3 py-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900 flex items-center justify-center shrink-0">
            <FileText className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0">
            {/* truncate + title tooltip para nomes longos */}
            <p className="text-sm font-medium truncate" title={file.name}>{file.name}</p>
            <p className="text-xs text-muted-foreground">{fmt(file.size)} · PDF</p>
          </div>
          <button
            type="button"
            className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors shrink-0"
            onClick={e => { e.stopPropagation(); onChange(null); }}
          >
            <X className="h-3.5 w-3.5 text-gray-500" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Main Dialog ─────────────────────────────────────────────────────── */

type Step = 'upload' | 'analyzing' | 'select-cargo' | 'generating' | 'done';

export interface QuizData {
  quizId?: string;
  title: string;
  cargo: string;
  orgao?: string;
  description?: string | null;
  discipline_names?: string[];
  banca_name?: string | null;
  banca_sigla?: string | null;
  nature_name?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional: pre-selected PDF (e.g. from quiz edital) */
  initialFile?: File;
  /** Optional: pre-select cargo */
  initialCargo?: string;
  /** If true, skip cargo selection step and use initialCargo directly */
  skipCargoSelection?: boolean;
  /** When set, skip upload entirely and generate plan from quiz data */
  quizData?: QuizData;
  onSuccess?: () => void;
}

export function GenerateStudyPlanDialog({ open, onOpenChange, initialFile, initialCargo, skipCargoSelection, quizData, onSuccess }: Props) {
  const router = useRouter();

  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [analyzeJobId, setAnalyzeJobId] = useState<string | null>(null);
  const [analyzeResult, setAnalyzeResult] = useState<AnalyzeResult | null>(null);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzeMsg, setAnalyzeMsg] = useState('');
  const [selectedCargo, setSelectedCargo] = useState<string | null>(initialCargo ?? null);
  const [genJobId, setGenJobId] = useState<string | null>(null);
  const [genProgress, setGenProgress] = useState(0);
  const [genMsg, setGenMsg] = useState('');
  const [planId, setPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cargoSearch, setCargoSearch] = useState('');

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPoll = () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };

  // Reseta ao abrir/fechar
  useEffect(() => {
    if (open) {
      setStep('upload');
      setFile(initialFile ?? null);
      setAnalyzeJobId(null);
      setAnalyzeResult(null);
      setAnalyzeProgress(0);
      setAnalyzeMsg('');
      setSelectedCargo(initialCargo ?? null);
      setGenJobId(null);
      setGenProgress(0);
      setGenMsg('');
      setPlanId(null);
      setError(null);
      setSubmitting(false);
      setCargoSearch('');

      // Se quizData fornecido, vai direto para geração (sem upload necessário)
      if (quizData?.cargo) {
        setSelectedCargo(quizData.cargo);
        setStep('generating');
        handleGenerateFromQuiz(quizData);
      }
    } else {
      stopPoll();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => stopPoll(), []);

  /* ── Generate from quiz data (no PDF) ────────────────────────────────── */

  const handleGenerateFromQuiz = useCallback(async (data: QuizData) => {
    try {
      const res = await fetch(`${API}/study-plans/generate-from-quiz/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ...data, quiz_id: data.quizId }),
      });
      if (res.status === 409) {
        // Plano já existe para este quiz — redireciona para a lista
        onOpenChange(false);
        router.push('/plano-estudos');
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? 'Erro ao iniciar a geração do plano.');
        setStep('upload');
        return;
      }
      const { job_id } = await res.json();
      setGenJobId(job_id);

      let fakeProgress = 10;
      pollRef.current = setInterval(async () => {
        fakeProgress = Math.min(fakeProgress + 6, 92);
        setGenProgress(fakeProgress);

        const sRes = await fetch(`${API}/study-plans/generate-from-quiz/${job_id}/status/`, { credentials: 'include' });
        if (!sRes.ok) return;
        const job: JobStatus = await sRes.json();
        setGenMsg(job.message);
        if (job.status === 'done') {
          stopPoll();
          setGenProgress(100);
          setPlanId(job.plan_id!);
          setStep('done');
          onSuccess?.();
        } else if (job.status === 'error') {
          stopPoll();
          setError(job.error ?? 'Erro ao gerar o plano de estudos.');
          setStep('upload');
        }
      }, 1500);
    } catch (e: any) {
      setError(e.message);
      setStep('upload');
    }
  }, [onSuccess]);

  /* ── Step 1: Upload & analyze ─────────────────────────────────────────── */

  const handleAnalyze = useCallback(async () => {
    if (!file) return;
    setError(null);
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('pdf', file);
      const res = await fetch(`${API}/study-plans/analyze/`, {
        method: 'POST', body: fd, credentials: 'include',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? 'Erro ao enviar o edital.');
      }
      const { job_id } = await res.json();
      setAnalyzeJobId(job_id);
      setStep('analyzing');
      setSubmitting(false);

      // Consulta status do job
      let fakeProgress = 5;
      pollRef.current = setInterval(async () => {
        fakeProgress = Math.min(fakeProgress + 8, 90);
        setAnalyzeProgress(fakeProgress);

        const sRes = await fetch(`${API}/study-plans/analyze/${job_id}/status/`, { credentials: 'include' });
        if (!sRes.ok) return;
        const job: JobStatus = await sRes.json();
        setAnalyzeMsg(job.message);
        if (job.status === 'done') {
          stopPoll();
          setAnalyzeProgress(100);
          setAnalyzeResult(job.result!);

          // Validação de renderização
          console.log('Cargos retornados:', job.result?.cargos);
          console.log('Quantidade:', job.result?.cargos?.length ?? 0);

          if (skipCargoSelection && initialCargo) {
            // Pula seleção de cargo — vai direto para geração
            setSelectedCargo(initialCargo);
            triggerGenerate(job_id, initialCargo);
          } else {
            setStep('select-cargo');
            if (initialCargo && job.result?.cargos.some(c => c.cargo === initialCargo)) {
              setSelectedCargo(initialCargo);
            }
          }
        } else if (job.status === 'error') {
          stopPoll();
          setError(job.error ?? 'Erro na análise do edital.');
          setStep('upload');
        }
      }, 1500);
    } catch (e: any) {
      setError(e.message);
      setSubmitting(false);
    }
  }, [file, initialCargo]);

  /* ── Step 2: Generate plan ─────────────────────────────────────────────── */

  const triggerGenerate = useCallback(async (jobId: string, cargo: string) => {
    setError(null);
    setSubmitting(true);
    setStep('generating');

    try {
      const res = await fetch(`${API}/study-plans/generate/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ job_id: jobId, cargo }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? 'Erro ao iniciar a geração do plano.');
      }
      const { job_id: genId } = await res.json();
      setGenJobId(genId);
      setSubmitting(false);

      let fakeProgress = 5;
      pollRef.current = setInterval(async () => {
        fakeProgress = Math.min(fakeProgress + 5, 92);
        setGenProgress(fakeProgress);

        const sRes = await fetch(`${API}/study-plans/generate/${genId}/status/`, { credentials: 'include' });
        if (!sRes.ok) return;
        const job: JobStatus = await sRes.json();
        setGenMsg(job.message);
        if (job.status === 'done') {
          stopPoll();
          setGenProgress(100);
          setPlanId(job.plan_id!);
          setStep('done');
          onSuccess?.();
        } else if (job.status === 'error') {
          stopPoll();
          setError(job.error ?? 'Erro ao gerar o plano de estudos.');
          setStep('select-cargo');
          setSubmitting(false);
        }
      }, 1500);
    } catch (e: any) {
      setError(e.message);
      setSubmitting(false);
      setStep('select-cargo');
    }
  }, [onSuccess]);

  const handleGenerate = useCallback(async () => {
    if (!analyzeJobId || !selectedCargo) return;
    await triggerGenerate(analyzeJobId, selectedCargo);
  }, [analyzeJobId, selectedCargo, triggerGenerate]);

  /* ── Navigate to plan list ────────────────────────────────────────────── */

  const handleViewPlan = () => {
    onOpenChange(false);
    router.push('/plano-estudos');
  };

  /* ── Render ─────────────────────────────────────────────────────────────── */

  // Cargos filtrados pelo campo de busca
  const filteredCargos = (analyzeResult?.cargos ?? []).filter(c =>
    c.cargo.toLowerCase().includes(cargoSearch.toLowerCase())
  );

  // Log de validação (atualizado a cada render do step select-cargo)
  if (step === 'select-cargo' && analyzeResult) {
    console.log('Frontend renderizado:', filteredCargos.length, 'de', analyzeResult.cargos.length, 'cargos');
  }

  const btnClass = 'w-full bg-gradient-to-r from-violet-500 to-purple-600 hover:opacity-90 text-white border-0 gap-2';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* max-h-[90vh] + flex flex-col garante que o modal nunca ultrapasse a viewport */}
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg p-0 overflow-hidden gap-0 flex flex-col max-h-[90vh]">

        {/* ── Header fixo ──────────────────────────────────────────────── */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shrink-0">
              <Sparkles className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">Gerar Plano de Estudos com IA</DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {step === 'upload' && 'Faça o upload do edital em PDF'}
                {step === 'analyzing' && 'Analisando o edital...'}
                {step === 'select-cargo' && 'Selecione o cargo desejado'}
                {step === 'generating' && (quizData ? 'Gerando plano a partir do simulado...' : 'Gerando seu plano personalizado...')}
                {step === 'done' && 'Plano gerado com sucesso!'}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* ── Área de conteúdo — flex-1 + min-h-0 para respeitar max-h ── */}
        <div className={cn(
          'flex-1 min-h-0',
          step === 'select-cargo' ? 'flex flex-col overflow-hidden' : 'overflow-y-auto',
        )}>

          {/* ── Upload ──────────────────────────────────────────────────── */}
          {step === 'upload' && (
            <div className="px-6 py-5 space-y-4">
              <UploadZone file={file} onChange={setFile} />
              {error && (
                <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                  {error}
                </div>
              )}
            </div>
          )}

          {/* ── Analisando ──────────────────────────────────────────────── */}
          {step === 'analyzing' && (
            <div className="px-6 py-5 space-y-6 py-4">
              <AiAvatar progress={analyzeProgress} />
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{analyzeMsg || 'Analisando...'}</span>
                  <span>{analyzeProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-600 transition-all duration-700"
                    style={{ width: `${analyzeProgress}%` }}
                  />
                </div>
              </div>
              <p className="text-xs text-center text-muted-foreground">
                O agente está lendo o edital e identificando os cargos disponíveis...
              </p>
            </div>
          )}

          {/* ── Selecionar cargo ────────────────────────────────────────── */}
          {step === 'select-cargo' && analyzeResult && (
            <>
              {/* Topo fixo: concurso + contador + busca */}
              <div className="px-6 pt-5 pb-3 space-y-3 shrink-0">
                {/* Concurso */}
                <div className="rounded-lg bg-muted/40 border px-4 py-3">
                  <p className="text-xs text-muted-foreground">Concurso identificado</p>
                  <p className="text-sm font-semibold mt-0.5">
                    {analyzeResult.concurso || analyzeResult.orgao || 'Concurso Público'}
                  </p>
                  {analyzeResult.orgao && analyzeResult.orgao !== analyzeResult.concurso && (
                    <p className="text-xs text-muted-foreground mt-0.5">{analyzeResult.orgao}</p>
                  )}
                </div>

                {/* Contador + Selecionar Todos / Limpar */}
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {filteredCargos.length}{cargoSearch ? ` de ${analyzeResult.cargos.length}` : ''}{' '}
                    {analyzeResult.cargos.length === 1 ? 'cargo encontrado' : 'cargos encontrados'}
                    {selectedCargo && (
                      <span className="text-violet-600"> · 1 selecionado</span>
                    )}
                  </p>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      className="text-xs text-violet-600 hover:text-violet-800 font-medium px-2 py-1 rounded hover:bg-violet-50 dark:hover:bg-violet-950 transition-colors"
                      onClick={() => {
                        const first = filteredCargos[0];
                        if (first) setSelectedCargo(first.cargo);
                      }}
                      disabled={filteredCargos.length === 0}
                    >
                      Selecionar 1º
                    </button>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-foreground font-medium px-2 py-1 rounded hover:bg-muted transition-colors"
                      onClick={() => setSelectedCargo(null)}
                      disabled={!selectedCargo}
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {/* Busca */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder="Pesquisar cargo..."
                    value={cargoSearch}
                    onChange={e => setCargoSearch(e.target.value)}
                    className="pl-8 h-9 text-sm"
                  />
                  {cargoSearch && (
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-muted transition-colors"
                      onClick={() => setCargoSearch('')}
                    >
                      <X className="h-3 w-3 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>

              {/* Lista de cargos — scroll interno */}
              <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-2">
                {filteredCargos.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Nenhum cargo encontrado para &ldquo;{cargoSearch}&rdquo;
                  </p>
                ) : (
                  <div className="space-y-1.5 pr-0.5">
                    {filteredCargos.map((c, i) => (
                      <button
                        key={i}
                        onClick={() => setSelectedCargo(c.cargo)}
                        className={cn(
                          'w-full text-left px-4 py-3 rounded-xl border-2 transition-all duration-150',
                          selectedCargo === c.cargo
                            ? 'border-violet-500 bg-violet-50 dark:bg-violet-950'
                            : 'border-border hover:border-violet-200 hover:bg-muted/50',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium leading-snug">{c.cargo}</p>
                            {c.escolaridade && (
                              <p className="text-xs text-muted-foreground mt-0.5">{c.escolaridade}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {c.vagas != null && (
                              <span className="text-xs font-semibold text-muted-foreground">
                                {c.vagas} {c.vagas === 1 ? 'vaga' : 'vagas'}
                              </span>
                            )}
                            {selectedCargo === c.cargo && (
                              <CheckCircle2 className="h-4 w-4 text-violet-500" />
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Erro (shrink-0, acima do footer) */}
              {error && (
                <div className="px-6 pt-2 shrink-0">
                  <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                    {error}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── Gerando ─────────────────────────────────────────────────── */}
          {step === 'generating' && (
            <div className="px-6 py-5 space-y-6 py-4">
              <AiAvatar progress={genProgress} />
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{genMsg || 'Gerando plano...'}</span>
                  <span>{genProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-600 transition-all duration-700"
                    style={{ width: `${genProgress}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-muted-foreground text-center">
                <p>O agente está criando seu plano personalizado para:</p>
                <p className="font-semibold text-foreground">{selectedCargo}</p>
              </div>
            </div>
          )}

          {/* ── Concluído ───────────────────────────────────────────────── */}
          {step === 'done' && (
            <div className="px-6 py-5 space-y-5 py-4">
              <AiAvatar progress={100} done />
              <div className="text-center space-y-1">
                <p className="font-bold text-lg">Plano gerado com sucesso!</p>
                <p className="text-sm text-muted-foreground">
                  Seu plano de estudos para{' '}
                  <span className="font-medium text-foreground">{selectedCargo}</span> está pronto.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── Footer fixo — botão de ação sempre visível ───────────────── */}
        {(step === 'upload' || step === 'select-cargo' || step === 'done') && (
          <div className="px-6 pb-6 pt-4 border-t shrink-0">
            {step === 'upload' && (
              <Button className={btnClass} disabled={!file || submitting} onClick={handleAnalyze}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {submitting ? 'Enviando...' : 'Analisar Edital'}
              </Button>
            )}
            {step === 'select-cargo' && (
              <Button className={btnClass} disabled={!selectedCargo || submitting} onClick={handleGenerate}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {submitting ? 'Iniciando...' : 'Gerar Plano de Estudos'}
              </Button>
            )}
            {step === 'done' && (
              <Button className={btnClass} onClick={handleViewPlan}>
                <Sparkles className="h-4 w-4" />
                Ver Plano de Estudos
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
