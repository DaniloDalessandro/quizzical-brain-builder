'use client';

import {
  FormEvent, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, Brain,
  Building2, Calendar, CheckCircle2, Clock,
  ExternalLink, FileText, RotateCcw, Globe, Link2, Lock, Loader2,
  AlertCircle, Mail, MapPin, Play, Search, Send, Sparkles, Timer, Upload, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface JobStatus {
  status:   'pending' | 'running' | 'done' | 'error';
  progress: number;
  message:  string;
  phase:    string;
  result?:  Report;
  error?:   string;
  simulado_id?: string;
}

interface Report {
  concurso:               string;
  orgao:                  string;
  banca:                  string;
  cargo:                  string;
  escolaridade:           string;
  total_questoes:         number;
  total_declarado:        number;
  total_banco:            number;
  total_geradas:          number;
  aderencia_pct:          number;
  aviso_divisao?:         string;
  simulado_id:            string;
  simulado_title:         string;
  disciplines:            { name: string; needed: number; found_in_bank: number; generated: number; total: number }[];
  // Dados do concurso
  vagas_imediatas?:       number;
  cadastro_reserva?:      number;
  vagas_por_cota?:        Record<string, number>;
  salario?:               string;
  taxa_inscricao?:        string;
  carga_horaria?:         string;
  data_prova?:            string;
  data_limite_inscricao?: string;
  data_resultado?:        string;
  link_inscricao?:        string;
  organizadora?:          string;
}

/* ─── 10 Phases ─────────────────────────────────────────────────────────── */

const PHASES = [
  { label: 'Extraindo estrutura do edital',         threshold: 13 },
  { label: 'Filtrando disciplinas do cargo',        threshold: 19 },
  { label: 'Extraindo vagas, salários e datas',     threshold: 24 },
  { label: 'Extraindo datas e cronograma',          threshold: 29 },
  { label: 'Carregando perfil da banca',            threshold: 33 },
  { label: 'Consultando banco de questões',         threshold: 48 },
  { label: 'Criando questões originais',            threshold: 78 },
  { label: 'Verificando estrutura das questões',    threshold: 83 },
  { label: 'Avaliação pedagógica das questões',     threshold: 90 },
  { label: 'Salvando simulado no banco de dados',   threshold: 100 },
];

/* ─── Multi Upload Zone ─────────────────────────────────────────────────── */

function MultiUploadZone({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag]   = useState(false);

  const fmt = (b: number) =>
    b < 1024 ? `${b} B`
    : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB`
    : `${(b / (1024 * 1024)).toFixed(1)} MB`;

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  const accept = (incoming: File[]) => {
    const existingNames = new Set(files.map(f => f.name));
    const toAdd: File[] = [];
    for (const f of incoming) {
      if (!f.name.toLowerCase().endsWith('.pdf')) {
        toast.error(`"${f.name}" não é um PDF.`);
        continue;
      }
      if (existingNames.has(f.name)) {
        toast.error(`"${f.name}" já foi adicionado.`);
        continue;
      }
      toAdd.push(f);
      existingNames.add(f.name);
    }
    if (toAdd.length) onChange([...files, ...toAdd]);
  };

  const remove = (idx: number) => onChange(files.filter((_, i) => i !== idx));

  return (
    <div className="space-y-2">
      {/* Drop zone */}
      <div
        className={cn(
          'rounded-xl border-2 border-dashed p-5 transition-all cursor-pointer hover:border-violet-300 hover:bg-gray-50',
          drag ? 'border-violet-400 bg-violet-50' : 'border-gray-200',
        )}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); accept(Array.from(e.dataTransfer.files)); }}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef} type="file" accept=".pdf,application/pdf" multiple className="sr-only"
          onChange={e => { accept(Array.from(e.target.files ?? [])); e.target.value = ''; }}
        />
        <div className="flex flex-col items-center justify-center gap-2 py-2 text-center">
          <div className="w-11 h-11 rounded-2xl bg-gray-100 flex items-center justify-center">
            <Upload className="h-5 w-5 text-gray-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-700">
              {files.length > 0 ? 'Adicionar mais PDFs' : 'Arraste os PDFs aqui'}
            </p>
            <p className="text-xs text-gray-400 mt-0.5">ou clique para selecionar · apenas PDF · múltiplos permitidos</p>
          </div>
        </div>
      </div>

      {/* Lista de arquivos selecionados */}
      {files.length > 0 && (
        <div className="space-y-1.5">
          {files.map((file, idx) => (
            <div key={idx} className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
                <FileText className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                <p className="text-xs text-gray-500">{fmt(file.size)} · PDF</p>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-lg hover:bg-emerald-100 transition-colors shrink-0"
                onClick={e => { e.stopPropagation(); remove(idx); }}
              >
                <X className="h-3.5 w-3.5 text-gray-500" />
              </button>
            </div>
          ))}
          {files.length > 1 && (
            <p className="text-xs text-gray-400 text-right pr-1">
              {files.length} PDFs · {fmt(totalSize)} total
            </p>
          )}
        </div>
      )}
    </div>
  );
}


/* ─── AiAvatar ──────────────────────────────────────────────────────────── */

function AiAvatar({ progress }: { progress: number }) {
  const done = progress >= 100;
  return (
    <div className="relative flex items-center justify-center w-20 h-20 mx-auto">
      <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="36" fill="none" stroke="#ede9fe" strokeWidth="3" />
        <circle
          cx="40" cy="40" r="36"
          fill="none" stroke={done ? '#10b981' : '#7c3aed'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 36}`}
          strokeDashoffset={`${2 * Math.PI * 36 * (1 - progress / 100)}`}
          className="transition-all duration-700"
        />
      </svg>
      <div className={cn(
        'relative z-10 w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-500',
        done ? 'bg-emerald-50' : 'bg-violet-50',
      )}>
        {done
          ? <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          : <Brain className="h-6 w-6 text-violet-600 animate-pulse" />
        }
      </div>
    </div>
  );
}

/* ─── Formation keyword matching ────────────────────────────────────────── */

const FORMATION_PREFIXES = [
  'licenciatura em ', 'bacharelado em ', 'tecnologia em ', 'técnico em ',
  'especialização em ', 'mba em ', 'mestrado em ', 'doutorado em ',
  'pós-graduação em ', 'pos-graduacao em ', 'graduação em ', 'graduacao em ',
  'engenharia de ', 'engenharia em ',
];
const STOP_WORDS = new Set(['e', 'de', 'da', 'do', 'das', 'dos', 'em', 'para', 'com', 'na', 'no', 'nas', 'nos', 'ao', 'a', 'o', 'um', 'uma']);

function extractFormationKeywords(formations: { course_name: string }[]): string[] {
  const keywords = new Set<string>();
  for (const f of formations) {
    if (!f.course_name) continue;
    let name = f.course_name.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // remove acentos
    for (const prefix of FORMATION_PREFIXES) {
      const p = prefix.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (name.startsWith(p)) { name = name.slice(p.length); break; }
    }
    name.split(/[\s,/()\-]+/).forEach(w => {
      if (w.length > 3 && !STOP_WORDS.has(w)) keywords.add(w);
    });
  }
  return Array.from(keywords);
}

function cargoMatchesKeywords(cargo: string, keywords: string[]): boolean {
  if (!keywords.length) return false;
  const c = cargo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return keywords.some(kw => c.includes(kw));
}

/* ─── Main Component ────────────────────────────────────────────────────── */

interface CreateQuizWithAiDialogProps {
  onSuccess?: () => void;
  /** Controlled open state (from parent). When undefined, component manages its own state. */
  externalOpen?: boolean;
  onExternalOpenChange?: (open: boolean) => void;
  /** Pre-fill PDF files and skip straight to cargo extraction. */
  initialFiles?: File[];
  /** Pre-select this cargo when cargos are loaded. */
  initialCargo?: string;
}

export function CreateQuizWithAiDialog({
  onSuccess,
  externalOpen,
  onExternalOpenChange,
  initialFiles,
  initialCargo,
}: CreateQuizWithAiDialogProps = {}) {
  const router = useRouter();
  const { profile } = useAuth();

  const [openInternal, setOpenInternal] = useState(false);
  const open    = externalOpen !== undefined ? externalOpen : openInternal;
  const setOpen = (v: boolean) => { setOpenInternal(v); onExternalOpenChange?.(v); };
  const [step, setStep]             = useState<'form' | 'cargos' | 'visibility' | 'duration' | 'cotas' | 'localidades' | 'attempts' | 'timelimit' | 'loading' | 'done' | 'invite'>('form');
  const [files, setFiles]           = useState<File[]>([]);
  const [analyzing, setAnalyzing]   = useState(false);
  const [cargos, setCargos]         = useState<string[]>([]);
  const [vagasPorCargo, setVagasPorCargo] = useState<Record<string, number | string | null>>({});
  const [selectedCargo, setSelectedCargo]           = useState<string | null>(null);
  const [selectedVisibility, setSelectedVisibility] = useState<'public' | 'private' | null>(null);
  const [selectedDuration, setSelectedDuration]     = useState<'indeterminate' | '7d' | '30d' | '60d' | '90d' | 'custom' | null>(null);
  const [customStartDate, setCustomStartDate]       = useState('');
  const [customEndDate, setCustomEndDate]           = useState('');
  const [cotas, setCotas]           = useState<string[]>([]);
  const [vagasPorCota, setVagasPorCota] = useState<Record<string, number | null>>({});
  const [selectedCota, setSelectedCota]             = useState<string | null>(null);
  const [loadingCotas, setLoadingCotas]             = useState(false);
  const [localidades, setLocalidades]               = useState<string[]>([]);
  const [vagasPorLocalidade, setVagasPorLocalidade] = useState<Record<string, number | null>>({});
  const [selectedLocalidade, setSelectedLocalidade] = useState<string | null>(null);
  const [loadingLocalidades, setLoadingLocalidades] = useState(false);
  const [selectedAttempts, setSelectedAttempts]     = useState<number | null>(null);
  const [selectedTimeLimit, setSelectedTimeLimit]   = useState<number | null | 'none' | 'edital'>('edital');
  const [jobId, setJobId]           = useState<string | null>(null);
  const [jobStatus, setJobStatus]   = useState<JobStatus | null>(null);
  // Erro da geração: a tela fica no último passo (tempo limite) com a mensagem e
  // "Tentar de novo", em vez de voltar ao envio do edital e perder as respostas.
  const [genError, setGenError]     = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /* ── Invite state ────────────────────────────────────────────────────────── */
  const [inviteQuery,    setInviteQuery]    = useState('');
  const [inviteSuggestions, setInviteSuggestions] = useState<{id:string;full_name:string;email:string;avatar_url?:string|null}[]>([]);
  const [inviteSearching, setInviteSearching] = useState(false);
  const [invitees,       setInvitees]       = useState<{email:string;name?:string;is_registered:boolean}[]>([]);
  const [inviteSending,  setInviteSending]  = useState(false);
  const inviteInputRef = useRef<HTMLInputElement>(null);

  const esRef            = useRef<EventSource | null>(null);
  const analyzeTimerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);

  /* Prefetch de cotas + localidades em background logo apos selecao de cargo */
  type PrefetchCotas = { cotas: string[]; vagas_por_cota: Record<string, number | null> };
  type PrefetchLocalidades = { localidades: string[]; vagas_por_localidade: Record<string, number | null> };
  const prefetchedCotasRef      = useRef<PrefetchCotas | null>(null);
  const prefetchedLocalidadesRef = useRef<PrefetchLocalidades | null>(null);
  const prefetchCargoRef        = useRef<string | null>(null);

  /* ── Cargos filtrados pela formação do usuário ──────────────────────────── */
  const formationKeywords = useMemo(
    () => extractFormationKeywords(profile?.academic_formations ?? []),
    [profile?.academic_formations],
  );

  const { suggestedCargos, otherCargos } = useMemo(() => {
    if (!formationKeywords.length) return { suggestedCargos: [], otherCargos: cargos };
    const suggested: string[] = [];
    const other:     string[] = [];
    for (const c of cargos) {
      if (cargoMatchesKeywords(c, formationKeywords)) suggested.push(c);
      else other.push(c);
    }
    return { suggestedCargos: suggested, otherCargos: other };
  }, [cargos, formationKeywords]);

  /* ── Prefetch cotas + localidades em background ─────────────────────────── */
  const prefetchCotasLocalidades = useCallback(async (cargo: string, currentFiles: File[]) => {
    prefetchCargoRef.current = cargo;
    prefetchedCotasRef.current = null;
    prefetchedLocalidadesRef.current = null;

    const makeForm = () => {
      const f = new FormData();
      currentFiles.forEach(file => f.append('edital', file));
      if (cargo) f.append('cargo', cargo);
      return f;
    };

    const [cotasResult, localResult] = await Promise.allSettled([
      fetch(`${API}/simulados/ai/simulado/cotas/`,       { method: 'POST', credentials: 'include', body: makeForm() }).then(r => r.ok ? r.json() : null),
      fetch(`${API}/simulados/ai/simulado/localidades/`, { method: 'POST', credentials: 'include', body: makeForm() }).then(r => r.ok ? r.json() : null),
    ]);

    if (prefetchCargoRef.current !== cargo) return;

    if (cotasResult.status === 'fulfilled' && cotasResult.value) {
      prefetchedCotasRef.current = cotasResult.value;
    }
    if (localResult.status === 'fulfilled' && localResult.value) {
      prefetchedLocalidadesRef.current = localResult.value;
    }
  }, []);

  /* ── Reset ──────────────────────────────────────────────────────────────── */
  const reset = () => {
    esRef.current?.close();
    esRef.current = null;
    if (analyzeTimerRef.current) { clearInterval(analyzeTimerRef.current); analyzeTimerRef.current = null; }
    setAnalyzeProgress(0);
    prefetchedCotasRef.current = null;
    prefetchedLocalidadesRef.current = null;
    prefetchCargoRef.current = null;
    setStep('form');
    setGenError(null);
    setFiles([]);
    setAnalyzing(false);
    setCargos([]);
    setVagasPorCargo({});
    setSelectedCargo(null);
    setSelectedVisibility(null);
    setSelectedDuration(null);
    setCustomStartDate('');
    setCustomEndDate('');
    setCotas([]);
    setSelectedCota(null);
    setLoadingCotas(false);
    setLocalidades([]);
    setVagasPorLocalidade({});
    setSelectedLocalidade(null);
    setLoadingLocalidades(false);
    setSelectedAttempts(null);
    setSelectedTimeLimit('edital');
    setJobId(null);
    setJobStatus(null);
    setSubmitting(false);
    setInviteQuery('');
    setInviteSuggestions([]);
    setInvitees([]);
    setInviteSending(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && (step === 'loading' || analyzing)) return;
    if (!next) {
      const wasCompleted = step === 'done' || step === 'invite';
      reset();
      if (wasCompleted) onSuccess?.();
    }
    setOpen(next);
  };

  /* ── Auto-fill when opened externally with initialFiles ─────────────────── */
  const autoAnalyzedRef = useRef(false);

  useEffect(() => {
    if (!open) { autoAnalyzedRef.current = false; return; }
    if (!initialFiles?.length || autoAnalyzedRef.current) return;
    autoAnalyzedRef.current = true;
    setFiles(initialFiles);
    // Dispara extração de cargos automaticamente
    const doAnalyze = async () => {
      setAnalyzeProgress(0);
      setAnalyzing(true);
      analyzeTimerRef.current = setInterval(() => {
        setAnalyzeProgress(prev => Math.min(prev + 0.4, 14));
      }, 300);
      try {
        const form = new FormData();
        initialFiles.forEach(f => form.append('edital', f));
        const res = await fetch(`${API}/simulados/ai/simulado/cargos/`, {
          method: 'POST', credentials: 'include', body: form,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail ?? 'Erro ao analisar o edital.');
        }
        const { cargos: lista, vagas_por_cargo: vpc = {} } = await res.json();
        if (analyzeTimerRef.current) { clearInterval(analyzeTimerRef.current); analyzeTimerRef.current = null; }
        setAnalyzeProgress(15);
        setCargos(lista ?? []);
        setVagasPorCargo(vpc);
        if (initialCargo && lista?.includes(initialCargo)) {
          setSelectedCargo(initialCargo);
        } else {
          setSelectedCargo(null);
        }
        setStep('cargos');
      } catch (err: any) {
        if (analyzeTimerRef.current) { clearInterval(analyzeTimerRef.current); analyzeTimerRef.current = null; }
        setAnalyzeProgress(0);
        toast.error(err.message ?? 'Erro ao analisar o edital.');
      } finally {
        setAnalyzing(false);
      }
    };
    doAnalyze();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* ── SSE streaming ──────────────────────────────────────────────────────── */
  const startStream = useCallback((id: string) => {
    esRef.current?.close();

    const es = new EventSource(
      `${API}/simulados/ai/simulado/${id}/stream/`,
      { withCredentials: true },
    );

    es.onmessage = (evt) => {
      try {
        const data: JobStatus = JSON.parse(evt.data);
        setJobStatus(data);

        if (data.status === 'done') {
          setStep('done');
          es.close();
        } else if (data.status === 'error') {
          setGenError(data.error ?? 'Erro ao gerar o simulado.');
          setStep('timelimit');
          setSubmitting(false);
          es.close();
        }
      } catch {/* ignore parse errors */}
    };

    es.onerror = () => {
      // SSE falhou - fallback para polling
      es.close();
      startPollingFallback(id);
    };

    esRef.current = es;
  }, []);

  /* ── Polling fallback (se SSE não suportado) ────────────────────────────── */
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startPollingFallback = useCallback((id: string) => {
    const poll = async () => {
      try {
        const res  = await fetch(`${API}/simulados/ai/simulado/${id}/status/`, { credentials: 'include' });
        if (!res.ok) throw new Error();
        const data: JobStatus = await res.json();
        setJobStatus(data);

        if (data.status === 'done') {
          setStep('done');
        } else if (data.status === 'error') {
          setGenError(data.error ?? 'Erro ao gerar o simulado.');
          setStep('timelimit');
          setSubmitting(false);
        } else {
          pollRef.current = setTimeout(poll, 2500);
        }
      } catch {
        pollRef.current = setTimeout(poll, 3500);
      }
    };
    poll();
  }, []);

  useEffect(() => {
    if (jobId && step === 'loading') startStream(jobId);
    return () => {
      esRef.current?.close();
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [jobId, step, startStream]);

  /* ── Etapa 1: analisar edital e extrair cargos ──────────────────────────── */
  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    if (!files.length) { toast.error('Selecione ao menos um PDF do edital.'); return; }

    setAnalyzeProgress(0);
    setAnalyzing(true);
    analyzeTimerRef.current = setInterval(() => {
      setAnalyzeProgress(prev => Math.min(prev + 0.4, 14));
    }, 300);

    try {
      const form = new FormData();
      files.forEach(f => form.append('edital', f));
      const res = await fetch(`${API}/simulados/ai/simulado/cargos/`, {
        method: 'POST', credentials: 'include', body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao analisar o edital.');
      }
      const { cargos: lista, vagas_por_cargo: vpc = {} } = await res.json();
      if (analyzeTimerRef.current) { clearInterval(analyzeTimerRef.current); analyzeTimerRef.current = null; }
      setAnalyzeProgress(15);
      setCargos(lista ?? []);
      setVagasPorCargo(vpc);
      setSelectedCargo(null);
      setStep('cargos');
    } catch (err: any) {
      if (analyzeTimerRef.current) { clearInterval(analyzeTimerRef.current); analyzeTimerRef.current = null; }
      setAnalyzeProgress(0);
      toast.error(err.message ?? 'Erro ao analisar o edital.');
    } finally {
      setAnalyzing(false);
    }
  };

  /* ── Etapa 4b: buscar cotas ─────────────────────────────────────────────── */
  const handleGoToCotas = async () => {
    if (!files.length) return;

    // Usar dados pre-buscados se disponiveis
    if (prefetchedCotasRef.current) {
      const data = prefetchedCotasRef.current;
      setCotas(data.cotas ?? ['Ampla Concorrencia']);
      setVagasPorCota(data.vagas_por_cota ?? {});
      setSelectedCota(null);
      setStep('cotas');
      return;
    }

    setLoadingCotas(true);
    try {
      const form = new FormData();
      files.forEach(f => form.append('edital', f));
      if (selectedCargo) form.append('cargo', selectedCargo);
      const res = await fetch(`${API}/simulados/ai/simulado/cotas/`, {
        method: 'POST', credentials: 'include', body: form,
      });
      if (res.ok) {
        const data = await res.json();
        setCotas(data.cotas ?? ['Ampla Concorrencia']);
        setVagasPorCota(data.vagas_por_cota ?? {});
      } else {
        setCotas(['Ampla Concorrencia']);
        setVagasPorCota({});
      }
    } catch {
      setCotas(['Ampla Concorrencia']);
      setVagasPorCota({});
    } finally {
      setLoadingCotas(false);
    }
    setSelectedCota(null);
    setStep('cotas');
  };

  /* ── Etapa 4c: buscar localidades ──────────────────────────────────────────── */
  const handleGoToLocalidades = async () => {
    if (!files.length) return;

    // Usar dados pre-buscados se disponiveis
    if (prefetchedLocalidadesRef.current) {
      const data = prefetchedLocalidadesRef.current;
      const lista: string[] = data.localidades ?? [];
      setLocalidades(lista);
      setVagasPorLocalidade(data.vagas_por_localidade ?? {});
      if (lista.length > 1) {
        setSelectedLocalidade(null);
        setStep('localidades');
      } else {
        setSelectedLocalidade(lista[0] ?? null);
        setStep('attempts');
      }
      return;
    }

    setLoadingLocalidades(true);
    try {
      const form = new FormData();
      files.forEach(f => form.append('edital', f));
      if (selectedCargo) form.append('cargo', selectedCargo);
      const res = await fetch(`${API}/simulados/ai/simulado/localidades/`, {
        method: 'POST', credentials: 'include', body: form,
      });
      if (res.ok) {
        const data = await res.json();
        const lista: string[] = data.localidades ?? [];
        setLocalidades(lista);
        setVagasPorLocalidade(data.vagas_por_localidade ?? {});
        if (lista.length > 1) {
          setSelectedLocalidade(null);
          setStep('localidades');
        } else {
          setSelectedLocalidade(lista[0] ?? null);
          setStep('attempts');
        }
      } else {
        setLocalidades([]);
        setVagasPorLocalidade({});
        setSelectedLocalidade(null);
        setStep('attempts');
      }
    } catch {
      setLocalidades([]);
      setVagasPorLocalidade({});
      setSelectedLocalidade(null);
      setStep('attempts');
    } finally {
      setLoadingLocalidades(false);
    }
  };

  /* ── Etapa 5: gerar simulado ─────────────────────────────────────────────── */
  const handleGenerate = async () => {
    if (!files.length || selectedVisibility === null || selectedDuration === null) return;

    const localDate = (d: Date) => {
      const y   = d.getFullYear();
      const m   = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    const addDays = (d: Date, n: number) => {
      const r = new Date(d); r.setDate(r.getDate() + n); return localDate(r);
    };
    const today = new Date();

    let isIndeterminate = true;
    let startDate: string | null = null;
    let endDate: string | null = null;

    if (selectedDuration !== 'indeterminate') {
      isIndeterminate = false;
      if (selectedDuration === 'custom') {
        startDate = customStartDate || null;
        endDate   = customEndDate   || null;
      } else {
        startDate = localDate(today);
        const days = { '7d': 7, '30d': 30, '60d': 60, '90d': 90 }[selectedDuration];
        endDate = addDays(today, days);
      }
    }

    setGenError(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      files.forEach(f => form.append('edital', f));
      if (selectedCargo) form.append('cargo', selectedCargo);
      form.append('visibility', selectedVisibility);
      form.append('is_indeterminate', String(isIndeterminate));
      if (selectedCota) form.append('cota', selectedCota);
      if (selectedLocalidade) {
        form.append('localidade', selectedLocalidade);
        const vagasLocal = vagasPorLocalidade[selectedLocalidade];
        if (vagasLocal != null) form.append('localidade_vagas', String(vagasLocal));
      }
      if (startDate) form.append('start_date', startDate);
      if (endDate)   form.append('end_date', endDate);
      form.append('max_attempts', String(selectedAttempts ?? 0));
      form.append('scoring_mode', 'standard');
      if (selectedTimeLimit && selectedTimeLimit !== 'none') {
        form.append('time_limit_minutes', String(selectedTimeLimit));
      }

      const res = await fetch(`${API}/simulados/ai/simulado/gerar/`, {
        method: 'POST', credentials: 'include', body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao iniciar a geração.');
      }
      const { job_id } = await res.json();
      setJobId(job_id);
      setStep('loading');
    } catch (err: any) {
      setGenError(err.message ?? 'Erro ao gerar o simulado.');
      setSubmitting(false);
    }
  };

  /* ── Invite search ───────────────────────────────────────────────────────── */
  useEffect(() => {
    const q = inviteQuery.trim();
    if (q.length < 2) { setInviteSuggestions([]); return; }
    const t = setTimeout(async () => {
      setInviteSearching(true);
      try {
        const res = await fetch(`${API}/simulados/users/search/?q=${encodeURIComponent(q)}`, { credentials: 'include' });
        if (res.ok) setInviteSuggestions(await res.json());
      } catch { /* ignore */ }
      finally { setInviteSearching(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [inviteQuery]);

  const inviteeEmails = new Set(invitees.map(i => i.email));
  const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const rawInviteEmail = inviteQuery.trim().toLowerCase();
  const showRawInvite = EMAIL_RX.test(rawInviteEmail) && !inviteeEmails.has(rawInviteEmail);
  const filteredSuggestions = inviteSuggestions.filter(s => !inviteeEmails.has(s.email));

  const addInvitee = (entry: {email:string;name?:string;is_registered:boolean}) => {
    if (inviteeEmails.has(entry.email)) return;
    setInvitees(prev => [...prev, entry]);
    setInviteQuery('');
    setInviteSuggestions([]);
    setTimeout(() => inviteInputRef.current?.focus(), 0);
  };

  const handleSendInvites = async () => {
    if (!invitees.length || inviteSending || !report?.simulado_id) return;
    setInviteSending(true);
    const results = await Promise.allSettled(
      invitees.map(({ email }) =>
        fetch(`${API}/simulados/${report.simulado_id}/invites/`, {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }).then(async res => {
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? 'Erro');
          return email;
        }),
      ),
    );
    const sent   = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;
    if (sent > 0) toast.success(`${sent} convite${sent !== 1 ? 's' : ''} enviado${sent !== 1 ? 's' : ''}!`);
    if (failed > 0) toast.error(`${failed} convite${failed !== 1 ? 's' : ''} falharam.`);
    setInviteSending(false);
    setOpen(false);
    router.push(`/simulados/${report.simulado_id}/participar`);
  };

  const rawProgress    = jobStatus?.progress ?? 0;
  const globalProgress = (() => {
    if (step === 'done' || step === 'invite') return 100;
    if (step === 'loading') return Math.round(55 + rawProgress * 45 / 100);
    if (submitting)         return 55;
    if (step === 'timelimit')   return 52;
    if (step === 'attempts')    return 47;
    if (step === 'localidades') return 43;
    if (loadingLocalidades)     return 40;
    if (step === 'cotas')       return 35;
    if (loadingCotas)           return 32;
    if (step === 'duration')    return 27;
    if (step === 'visibility')  return 22;
    if (step === 'cargos')      return 17;
    if (analyzing) return Math.round(3 + analyzeProgress * 12 / 15);
    return 3;
  })();
  const displayMessage = analyzing
    ? 'Analisando edital e identificando cargos...'
    : loadingCotas
      ? 'Identificando modalidades de participação...'
      : loadingLocalidades
        ? 'Mapeando localidades disponíveis...'
        : submitting
          ? 'Iniciando geração do simulado...'
          : (jobStatus?.message ?? 'Iniciando...');
  const report = jobStatus?.result as Report | undefined;

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        className="gap-2 bg-gradient-to-r from-violet-600 to-violet-500 hover:from-violet-700 hover:to-violet-600 text-white shadow-sm border-0"
      >
        <Sparkles className="h-4 w-4" />
        Criar Simulado com IA
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-[780px] w-[calc(100vw-2rem)] p-0 overflow-hidden gap-0 flex flex-col h-[660px] max-h-[calc(100vh-2rem)]">

          {/* ── Barra de progresso global - sempre visível ── */}
          <div className="h-1 w-full bg-gray-100 shrink-0">
            <div
              className="h-full bg-gradient-to-r from-violet-600 via-violet-500 to-purple-400 transition-all duration-700"
              style={{ width: `${globalProgress}%` }}
            />
          </div>

          {/* ══ STEP: FORM ══════════════════════════════════════════════════ */}
          {step === 'form' && !analyzing && (
            <form onSubmit={handleAnalyze} className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Brain className="h-4 w-4 text-violet-600" />
                  </div>
                  Criar Simulado com IA
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">
                  Envie o edital do concurso. O Nexus AI irá ler, interpretar e montar
                  automaticamente um simulado fiel à prova.
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-5 space-y-5">
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium text-gray-700">
                      Edital do Concurso <span className="text-red-500">*</span>
                    </Label>
                    <MultiUploadZone files={files} onChange={setFiles} />
                  </div>

                  <div className="rounded-xl bg-violet-50 border border-violet-100 p-3.5">
                    <p className="text-xs font-semibold text-violet-700 mb-1.5">O que o Nexus AI fará:</p>
                    <ul className="text-xs text-violet-600 space-y-0.5">
                      <li>• Identificar banca, cargo e distribuição de questões</li>
                      <li>• Extrair conteúdo programático por disciplina</li>
                      <li>• Extrair vagas, salários, datas e link de inscrição</li>
                      <li>• Gerar e revisar questões originais no estilo da banca</li>
                    </ul>
                    <p className="text-xs text-violet-500 mt-2 border-t border-violet-100 pt-2">
                      Você pode enviar múltiplos PDFs: edital principal, anexos e retificações serão consolidados automaticamente.
                    </p>
                  </div>
                </div>
              </ScrollArea>

              <div className="flex justify-end gap-2 px-6 py-4 border-t bg-gray-50/60">
                {!analyzing && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                    Cancelar
                  </Button>
                )}
                <Button
                  type="submit" size="sm"
                  disabled={files.length === 0 || analyzing}
                  className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                >
                  {analyzing
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Analisando...</>
                    : <><Sparkles className="h-3.5 w-3.5" />Analisar Edital</>}
                </Button>
              </div>
            </form>
          )}

          {/* ══ STEP: CARGOS ════════════════════════════════════════════════ */}
          {step === 'cargos' && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Users className="h-4 w-4 text-violet-600" />
                  </div>
                  Escolha o cargo
                  {cargos.length > 0 && (
                    <span className="ml-auto text-xs font-normal text-gray-400">{cargos.length} cargo{cargos.length !== 1 ? 's' : ''}</span>
                  )}
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">
                  {cargos.length > 0
                    ? 'O Nexus AI identificou os cargos abaixo no edital. Selecione um para gerar o simulado.'
                    : 'Não foi possível identificar cargos específicos. O simulado será gerado para o edital completo.'}
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0 px-6 py-5">
                <div className="space-y-2 pr-1">

                  {/* Sugeridos pela formação */}
                  {suggestedCargos.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold text-violet-600 uppercase tracking-wider px-1 pb-0.5 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-500 inline-block" />
                        Compatível com sua formação
                      </p>
                      {suggestedCargos.map(cargo => {
                        const vagas = vagasPorCargo[cargo];
                        return (
                          <button
                            key={cargo} type="button"
                            title={cargo}
                            onClick={() => setSelectedCargo(cargo)}
                            className={cn(
                              'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all flex items-start justify-between gap-3',
                              selectedCargo === cargo
                                ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                                : 'border-violet-200 bg-violet-50/40 hover:border-violet-300 hover:bg-violet-50 text-gray-700',
                            )}
                          >
                            <span className="min-w-0 break-words leading-snug">{cargo}</span>
                            {vagas != null && (
                              <span className={cn(
                                'shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap',
                                selectedCargo === cargo ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-500',
                              )}>
                                {typeof vagas === 'string' ? vagas : `${vagas} vaga${vagas !== 1 ? 's' : ''}`}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {otherCargos.length > 0 && (
                        <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-1 pt-2 pb-0.5">
                          Outros cargos
                        </p>
                      )}
                    </>
                  )}

                  {/* Outros cargos (ou todos se não há sugestões) */}
                  {otherCargos.map(cargo => {
                    const vagas = vagasPorCargo[cargo];
                    return (
                      <button
                        key={cargo} type="button"
                        title={cargo}
                        onClick={() => setSelectedCargo(cargo)}
                        className={cn(
                          'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all flex items-start justify-between gap-3',
                          selectedCargo === cargo
                            ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                            : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                        )}
                      >
                        <span className="min-w-0 break-words leading-snug">{cargo}</span>
                        {vagas != null && (
                          <span className={cn(
                            'shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap',
                            selectedCargo === cargo ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-500',
                          )}>
                            {typeof vagas === 'string' ? vagas : `${vagas} vaga${vagas !== 1 ? 's' : ''}`}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Todo simulado tem um cargo: "Todos os cargos" só quando o edital não lista nenhum. */}
                  {cargos.length === 0 && (
                  <div className="pt-1 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setSelectedCargo('')}
                      className={cn(
                        'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all',
                        selectedCargo === ''
                          ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                          : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                      )}
                    >
                      <span className="font-medium">Todos os cargos</span>
                      <span className="block text-xs text-gray-400 mt-0.5">Gerar simulado abrangendo o edital completo</span>
                    </button>
                  </div>
                  )}

                </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => { setStep('form'); setSelectedCargo(null); }}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedCargo === null}
                    onClick={() => {
                      setSelectedVisibility(null);
                      setStep('visibility');
                      prefetchCotasLocalidades(selectedCargo ?? '', files);
                    }}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: VISIBILITY ════════════════════════════════════════════ */}
          {step === 'visibility' && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Globe className="h-4 w-4 text-violet-600" />
                  </div>
                  Visibilidade do simulado
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">Defina quem poderá acessar o simulado gerado.</p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
              <div className="px-6 py-6 space-y-3">
                {[
                  {
                    value: 'public' as const,
                    icon: Globe,
                    label: 'Público',
                    desc: 'Qualquer usuário pode encontrar e participar do simulado',
                  },
                  {
                    value: 'private' as const,
                    icon: Lock,
                    label: 'Privado',
                    desc: 'Somente você e quem tiver o link ou convite pode participar',
                  },
                ].map(({ value, icon: Icon, label, desc }) => (
                  <button key={value} type="button"
                    onClick={() => setSelectedVisibility(value)}
                    className={cn(
                      'w-full text-left rounded-xl border px-4 py-4 transition-all',
                      selectedVisibility === value
                        ? 'border-violet-400 bg-violet-50 ring-1 ring-violet-300'
                        : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 ',
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                        selectedVisibility === value ? 'bg-violet-100' : 'bg-gray-100')}>
                        <Icon className={cn('h-4 w-4', selectedVisibility === value ? 'text-violet-600' : 'text-gray-400')} />
                      </div>
                      <div>
                        <p className={cn('text-sm font-semibold', selectedVisibility === value ? 'text-violet-800' : 'text-gray-800')}>
                          {label}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep('cargos')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedVisibility === null}
                    onClick={() => { setSelectedDuration(null); setStep('duration'); }}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: DURATION ══════════════════════════════════════════════ */}
          {step === 'duration' && !loadingCotas && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Clock className="h-4 w-4 text-violet-600" />
                  </div>
                  Período de vigência
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">Por quanto tempo o simulado ficará disponível para participação?</p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
              <div className="px-6 py-5 space-y-2">
                {([
                  { value: 'indeterminate', label: 'Sem prazo definido', desc: 'O simulado ficará ativo indefinidamente' },
                  { value: '7d',  label: '7 dias',  desc: 'Encerrará em 7 dias a partir de hoje' },
                  { value: '30d', label: '30 dias', desc: 'Encerrará em 30 dias a partir de hoje' },
                  { value: '60d', label: '60 dias', desc: 'Encerrará em 60 dias a partir de hoje' },
                  { value: '90d', label: '90 dias', desc: 'Encerrará em 90 dias a partir de hoje' },
                  { value: 'custom', label: 'Datas personalizadas', desc: 'Escolha início e término manualmente' },
                ] as const).map(({ value, label, desc }) => (
                  <button
                    key={value} type="button"
                    onClick={() => setSelectedDuration(value)}
                    className={cn(
                      'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all',
                      selectedDuration === value
                        ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                        : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                    )}
                  >
                    <span className="font-medium">{label}</span>
                    <span className="block text-xs text-gray-400 mt-0.5">{desc}</span>
                  </button>
                ))}

                {selectedDuration === 'custom' && (
                  <div className="rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="flex-1 space-y-1">
                        <label className="text-xs font-medium text-gray-600">Data de início</label>
                        <input
                          type="date"
                          value={customStartDate}
                          onChange={e => setCustomStartDate(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                        />
                      </div>
                      <div className="flex-1 space-y-1">
                        <label className="text-xs font-medium text-gray-600">Data de término</label>
                        <input
                          type="date"
                          value={customEndDate}
                          onChange={e => setCustomEndDate(e.target.value)}
                          min={customStartDate || undefined}
                          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep('visibility')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2 ml-auto">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={
                      selectedDuration === null ||
                      (selectedDuration === 'custom' && !customEndDate)
                    }
                    onClick={handleGoToCotas}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: COTAS ═════════════════════════════════════════════════ */}
          {step === 'cotas' && !loadingLocalidades && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Users className="h-4 w-4 text-violet-600" />
                  </div>
                  Modalidade de participação
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">
                  {cotas.length > 1
                    ? 'O Nexus AI identificou as modalidades abaixo no edital. Em qual você irá concorrer?'
                    : 'Confirme a modalidade de participação para este simulado.'}
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-5 space-y-2">
                  {cotas.map(cota => {
                    const vagas = vagasPorCota[cota];
                    return (
                      <button
                        key={cota} type="button"
                        onClick={() => setSelectedCota(cota)}
                        className={cn(
                          'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all flex items-center justify-between gap-3',
                          selectedCota === cota
                            ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                            : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                        )}
                      >
                        <span className="font-medium">{cota}</span>
                        {vagas != null && (
                          <span className={cn(
                            'shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full',
                            selectedCota === cota
                              ? 'bg-violet-100 text-violet-700'
                              : 'bg-gray-100 text-gray-500',
                          )}>
                            {vagas} vaga{vagas !== 1 ? 's' : ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 mt-2">
                    <p className="text-xs text-amber-700">
                      Esta informação será usada para personalizar o ranking e os critérios de desempate do simulado.
                    </p>
                  </div>
                </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep('duration')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2 ml-auto">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedCota === null}
                    onClick={handleGoToLocalidades}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: LOCALIDADES ═══════════════════════════════════════════════ */}
          {step === 'localidades' && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <MapPin className="h-4 w-4 text-violet-600" />
                  </div>
                  Localidade das vagas
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">
                  O Nexus AI identificou vagas em múltiplas localidades. Para qual cidade você vai concorrer?
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-5 space-y-2">
                  {localidades.map(loc => {
                    const vagas = vagasPorLocalidade[loc];
                    return (
                      <button
                        key={loc} type="button"
                        onClick={() => setSelectedLocalidade(loc)}
                        className={cn(
                          'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all flex items-center justify-between gap-3',
                          selectedLocalidade === loc
                            ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                            : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <MapPin className={cn('h-3.5 w-3.5 shrink-0',
                            selectedLocalidade === loc ? 'text-violet-500' : 'text-gray-400')} />
                          <span className="font-medium">{loc}</span>
                        </span>
                        {vagas != null && (
                          <span className={cn(
                            'shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full',
                            selectedLocalidade === loc
                              ? 'bg-violet-100 text-violet-700'
                              : 'bg-gray-100 text-gray-500',
                          )}>
                            {vagas} vaga{vagas !== 1 ? 's' : ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 mt-2">
                    <p className="text-xs text-blue-700">
                      Esta informação será usada para personalizar o título e o ranking do simulado.
                    </p>
                  </div>
                </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep('cotas')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedLocalidade === null}
                    onClick={() => { setSelectedAttempts(null); setStep('attempts'); }}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: ATTEMPTS ══════════════════════════════════════════════ */}
          {step === 'attempts' && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <BarChart3 className="h-4 w-4 text-violet-600" />
                  </div>
                  Tentativas por usuário
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">
                  Quantas vezes cada participante poderá realizar este simulado?
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-5 space-y-2">
                  {([
                    { value: 0,  label: 'Ilimitado',    desc: 'O participante pode refazer o simulado quantas vezes quiser' },
                    { value: 1,  label: '1 tentativa',  desc: 'Apenas uma chance para realizar o simulado' },
                    { value: 2,  label: '2 tentativas', desc: 'O participante pode tentar até 2 vezes' },
                    { value: 3,  label: '3 tentativas', desc: 'O participante pode tentar até 3 vezes' },
                    { value: 5,  label: '5 tentativas', desc: 'O participante pode tentar até 5 vezes' },
                  ] as const).map(({ value, label, desc }) => (
                    <button
                      key={value} type="button"
                      onClick={() => setSelectedAttempts(value)}
                      className={cn(
                        'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all',
                        selectedAttempts === value
                          ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                          : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                      )}
                    >
                      <span className="font-medium">{label}</span>
                      <span className="block text-xs text-gray-400 mt-0.5">{desc}</span>
                    </button>
                  ))}
                </div>
              </ScrollArea>

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep(localidades.length > 1 ? 'localidades' : 'cotas')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedAttempts === null}
                    onClick={() => { setSelectedTimeLimit('edital'); setStep('timelimit'); }}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    Continuar<ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: TIMELIMIT ══════════════════════════════════════════════ */}
          {step === 'timelimit' && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <Timer className="h-4 w-4 text-violet-600" />
                  </div>
                  Tempo limite por tentativa
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5">
                  Cada participante terá quanto tempo para concluir o simulado?
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-5 space-y-2">
                  {([
                    { value: 'edital' as const, label: 'Tempo da prova no edital', desc: 'Usa a duração da prova definida no edital do cargo (sem limite se o edital não informar)' },
                    { value: 'none' as const, label: 'Sem limite de tempo', desc: 'O participante pode levar o tempo que precisar' },
                    { value: 60,              label: '60 minutos',          desc: '1 hora para concluir' },
                    { value: 90,              label: '90 minutos',          desc: '1h30 para concluir' },
                    { value: 120,             label: '120 minutos',         desc: '2 horas para concluir' },
                    { value: 180,             label: '180 minutos',         desc: '3 horas para concluir' },
                    { value: 240,             label: '240 minutos',         desc: '4 horas para concluir' },
                    { value: 300,             label: '300 minutos',         desc: '5 horas para concluir' },
                    { value: 360,             label: '360 minutos',         desc: '6 horas para concluir' },
                  ] as const).map(({ value, label, desc }) => (
                    <button
                      key={String(value)} type="button"
                      onClick={() => setSelectedTimeLimit(value)}
                      className={cn(
                        'w-full text-left rounded-xl border px-4 py-3 text-sm transition-all',
                        selectedTimeLimit === value
                          ? 'border-violet-400 bg-violet-50 text-violet-800 font-medium ring-1 ring-violet-300'
                          : 'border-gray-200 hover:border-violet-200 hover:bg-gray-50 text-gray-700',
                      )}
                    >
                      <span className="font-medium">{label}</span>
                      <span className="block text-xs text-gray-400 mt-0.5">{desc}</span>
                    </button>
                  ))}
                </div>
              </ScrollArea>

              {genError && (
                <div role="alert" className="mx-6 mb-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shrink-0">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">Não foi possível gerar o simulado.</p>
                    <p className="text-red-700 mt-0.5">{genError}</p>
                    <p className="text-xs text-red-600 mt-1">Suas respostas foram mantidas. Tente de novo ou volte e ajuste as escolhas.</p>
                  </div>
                </div>
              )}

              <div className="flex justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setStep('attempts')}>
                  <ArrowLeft className="h-3.5 w-3.5" />Voltar
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); setOpen(false); }}>
                    Cancelar
                  </Button>
                  <Button size="sm"
                    disabled={selectedTimeLimit === null || submitting}
                    onClick={handleGenerate}
                    className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[140px]"
                  >
                    {submitting
                      ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Enviando...</>
                      : genError
                        ? <><RotateCcw className="h-3.5 w-3.5" />Tentar de novo</>
                        : <><Sparkles className="h-3.5 w-3.5" />Gerar Simulado</>}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ══ STEP: LOADING (unified - analyzing, loadingCotas, loadingLocalidades, loading) ══ */}
          {(analyzing || loadingCotas || loadingLocalidades || step === 'loading') && (
            <div className="flex flex-col flex-1 min-h-0 items-center justify-center px-8 py-10 gap-6">
              {/* Avatar animado */}
              <AiAvatar progress={globalProgress} />

              {/* Título */}
              <div className="text-center">
                <h3 className="text-base font-semibold text-gray-900">Nexus AI está trabalhando</h3>
                <p className="text-sm text-gray-400 mt-1">Não feche esta janela.</p>
              </div>

              {/* Barra de progresso contínua */}
              <div className="w-full max-w-sm">
                <div className="flex justify-between items-baseline text-xs mb-2">
                  <span className="text-gray-500 truncate pr-3">{displayMessage}</span>
                  <span className="font-bold text-violet-600 shrink-0 text-sm">{globalProgress}%</span>
                </div>
                <div className="h-3 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-600 via-violet-500 to-purple-400 transition-all duration-700"
                    style={{ width: `${globalProgress}%` }}
                  />
                </div>
              </div>

              {/* Fases - visíveis apenas durante a geração final */}
              {step === 'loading' && (
                <div className="w-full max-w-sm space-y-1.5">
                  {PHASES.map((phase, idx) => {
                    const done   = rawProgress >= phase.threshold;
                    const prev   = idx === 0 ? 0 : PHASES[idx - 1].threshold;
                    const active = !done && rawProgress >= prev;
                    return (
                      <div key={phase.label} className="flex items-center gap-2">
                        <div className={cn(
                          'w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-300',
                          done   ? 'bg-emerald-400'
                          : active ? 'bg-violet-500'
                          :          'bg-gray-200',
                        )} />
                        <span className={cn(
                          'text-xs transition-colors duration-300',
                          done   ? 'text-gray-300 line-through'
                          : active ? 'text-violet-700 font-medium'
                          :          'text-gray-300',
                        )}>
                          {phase.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => { reset(); setOpen(false); }}
              >
                Cancelar
              </Button>
            </div>
          )}

          {/* ══ STEP: DONE ══════════════════════════════════════════════════ */}
          {step === 'done' && report && (
            <div className="flex flex-col min-h-0 flex-1">
              {/* Header */}
              <div className="px-6 pt-5 pb-4 border-b shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">Simulado criado com sucesso!</h3>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{report.simulado_title}</p>
                  </div>
                </div>
              </div>

              <ScrollArea className="flex-1 min-h-0">
                <div className="px-6 py-4 space-y-4">

                  {/* KPIs de questões */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { icon: BookOpen,  label: 'Total',     value: report.total_questoes,  color: 'text-gray-900' },
                      { icon: BarChart3, label: 'Do edital', value: `${report.total_questoes}/${report.total_declarado || report.total_questoes}`, color: report.total_questoes === (report.total_declarado || report.total_questoes) ? 'text-emerald-600' : 'text-amber-600' },
                      { icon: FileText,  label: 'Do banco',  value: report.total_banco,     color: 'text-blue-600' },
                      { icon: Sparkles,  label: 'Geradas',   value: report.total_geradas,   color: 'text-violet-600' },
                    ].map(k => (
                      <div key={k.label} className="rounded-xl bg-gray-50 border border-gray-100 p-3 text-center">
                        <k.icon className="h-3.5 w-3.5 text-gray-400 mx-auto mb-1" />
                        <p className={cn('text-lg font-bold leading-none', k.color)}>{k.value}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">{k.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Edital que só dá o total por grupo: a divisão por disciplina foi estimada */}
                  {report.aviso_divisao && (
                    <div role="note" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                      <p>{report.aviso_divisao}</p>
                    </div>
                  )}

                  {/* Dados do concurso */}
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
                      Dados do concurso
                    </p>
                    <div className="rounded-xl border border-gray-100 overflow-hidden">
                      {[
                        { icon: BookOpen,   label: 'Concurso',    value: report.concurso },
                        { icon: Building2,  label: 'Órgão',       value: report.orgao },
                        { icon: Users,      label: 'Banca',       value: report.banca },
                        { icon: FileText,   label: 'Cargo',       value: report.cargo },
                        { icon: Wallet,     label: 'Salário',     value: report.salario },
                        { icon: Wallet,     label: 'Taxa',        value: report.taxa_inscricao },
                        { icon: Clock,      label: 'Carga horária',value: report.carga_horaria },
                        { icon: Calendar,   label: 'Data da prova',value: report.data_prova },
                        { icon: Calendar,   label: 'Inscrições até',value: report.data_limite_inscricao },
                        { icon: Calendar,   label: 'Resultado',   value: report.data_resultado },
                      ]
                        .filter(r => r.value && r.value !== 'Não identificado')
                        .map((r, i, arr) => (
                          <div
                            key={r.label}
                            className={cn(
                              'flex items-center justify-between px-3 py-2 text-sm gap-2',
                              i < arr.length - 1 && 'border-b border-gray-50',
                            )}
                          >
                            <div className="flex items-center gap-2 text-gray-500 shrink-0">
                              <r.icon className="h-3 w-3" />
                              <span className="text-xs">{r.label}</span>
                            </div>
                            <span className="font-medium text-gray-900 text-right text-xs break-words min-w-0">{r.value}</span>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Vagas e cotas */}
                  {cotas.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
                        Modalidades de participação
                      </p>
                      <div className="space-y-1.5">
                        {cotas.map(cota => {
                          const vagasCota = report.vagas_por_cota?.[cota];
                          const isSelected = cota === selectedCota;
                          return (
                            <div
                              key={cota}
                              className={cn(
                                'flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs gap-2',
                                isSelected
                                  ? 'border-violet-300 bg-violet-50'
                                  : 'border-gray-100 bg-gray-50/50',
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isSelected && (
                                  <div className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" />
                                )}
                                <span className={cn(
                                  'truncate',
                                  isSelected ? 'font-semibold text-violet-800' : 'text-gray-600',
                                )}>
                                  {cota}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {vagasCota != null && (
                                  <span className="text-[10px] text-gray-500">
                                    {vagasCota} vaga{vagasCota !== 1 ? 's' : ''}
                                  </span>
                                )}
                                {isSelected && (
                                  <span className="text-[10px] bg-violet-100 text-violet-700 rounded-full px-2 py-0.5 font-semibold">
                                    Sua cota
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Vagas totais (quando não há breakdown por cota) */}
                  {cotas.length === 0 && (report.vagas_imediatas != null || report.cadastro_reserva != null) && (
                    <div className="grid grid-cols-2 gap-2">
                      {report.vagas_imediatas != null && (
                        <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 text-center">
                          <p className="text-xl font-bold text-blue-700 leading-none">{report.vagas_imediatas}</p>
                          <p className="text-[10px] text-blue-500 mt-0.5">Vagas imediatas</p>
                        </div>
                      )}
                      {report.cadastro_reserva != null && (
                        <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-center">
                          <p className="text-xl font-bold text-indigo-700 leading-none">{report.cadastro_reserva}</p>
                          <p className="text-[10px] text-indigo-500 mt-0.5">Cadastro de reserva</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Link de inscrição */}
                  {report.link_inscricao && (
                    <a
                      href={report.link_inscricao}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 w-full rounded-xl border border-violet-100 bg-violet-50 px-4 py-3 text-sm text-violet-700 hover:bg-violet-100 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-medium">Site oficial de inscrição</span>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  )}

                  {/* Distribuição por disciplina */}
                  {report.disciplines.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
                        Distribuição por disciplina
                      </p>
                      <div className="space-y-1.5">
                        {report.disciplines.map(d => (
                          <div key={d.name} className="flex items-center justify-between gap-2 text-sm">
                            <span className="text-gray-700 truncate text-xs">{d.name}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {d.found_in_bank > 0 && (
                                <span className="text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded px-1.5 py-0.5">
                                  {d.found_in_bank}B
                                </span>
                              )}
                              {d.generated > 0 && (
                                <span className="text-[10px] font-medium text-violet-700 bg-violet-50 border border-violet-100 rounded px-1.5 py-0.5">
                                  {d.generated}G
                                </span>
                              )}
                              <span className="text-[10px] font-bold text-gray-600 bg-gray-100 rounded px-1.5 py-0.5">
                                {d.total}Q
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-2">
                        <span className="font-medium text-blue-600">B</span> = do banco &nbsp;·&nbsp;
                        <span className="font-medium text-violet-600">G</span> = gerada pela IA
                      </p>
                    </div>
                  )}

                </div>
              </ScrollArea>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <div className="flex gap-2">
                  <Button
                    size="sm" variant="ghost"
                    className="gap-1.5 text-gray-500"
                    onClick={() => { onSuccess?.(); reset(); setOpen(false); }}
                  >
                    <X className="h-3.5 w-3.5" />
                    Fechar
                  </Button>
                  <Button
                    size="sm" variant="outline"
                    className="gap-1.5"
                    onClick={() => {
                      onSuccess?.();
                      setOpen(false);
                      router.push(`/simulados/${report.simulado_id}/participar`);
                    }}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Vamos lá
                  </Button>
                </div>
                <Button
                  size="sm"
                  className="gap-2 bg-violet-600 hover:bg-violet-700 text-white"
                  onClick={() => { setInviteQuery(''); setInvitees([]); setStep('invite'); }}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Convidar amigos
                </Button>
              </div>
            </div>
          )}

          {/* ══ STEP: INVITE ════════════════════════════════════════════════ */}
          {step === 'invite' && report && (
            <div className="flex flex-col flex-1 min-h-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                <DialogTitle className="flex items-center gap-2.5 text-base">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                    <UserPlus className="h-4 w-4 text-violet-600" />
                  </div>
                  Convidar amigos para o simulado
                </DialogTitle>
                <p className="text-sm text-gray-500 mt-1.5 line-clamp-1">
                  {report.simulado_title}
                </p>
              </DialogHeader>

              <ScrollArea className="flex-1 min-h-0">
              <div className="px-6 py-5 space-y-3">
                {/* Campo de busca + chips */}
                <div className="relative">
                  <div
                    className="min-h-[44px] flex flex-wrap gap-1.5 items-center px-3 py-2 rounded-xl border border-gray-200 bg-gray-50/50 focus-within:border-violet-400 focus-within:ring-1 focus-within:ring-violet-300/30 transition-all cursor-text"
                    onClick={() => inviteInputRef.current?.focus()}
                  >
                    <Search className="h-3.5 w-3.5 text-gray-400 shrink-0" />

                    {/* Chips dos selecionados */}
                    {invitees.map(inv => (
                      <span key={inv.email} className={cn(
                        'inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border',
                        inv.is_registered
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200',
                      )}>
                        <span className="max-w-[140px] truncate">{inv.name || inv.email}</span>
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); setInvitees(prev => prev.filter(i => i.email !== inv.email)); }}
                          className="rounded-full hover:bg-black/10 p-px"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}

                    <input
                      ref={inviteInputRef}
                      value={inviteQuery}
                      onChange={e => setInviteQuery(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Backspace' && !inviteQuery && invitees.length > 0)
                          setInvitees(prev => prev.slice(0, -1));
                        if (e.key === 'Enter' && showRawInvite)
                          addInvitee({ email: rawInviteEmail, is_registered: false });
                      }}
                      placeholder={invitees.length ? '' : 'Buscar por nome ou e-mail...'}
                      className="flex-1 min-w-[160px] bg-transparent text-sm outline-none placeholder:text-gray-400"
                    />
                    {inviteSearching && <Loader2 className="h-3.5 w-3.5 text-gray-400 animate-spin shrink-0" />}
                  </div>

                  {/* Dropdown de sugestões */}
                  {(filteredSuggestions.length > 0 || showRawInvite) && inviteQuery.trim().length >= 2 && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
                      <ScrollArea className="max-h-48">
                        {filteredSuggestions.map(s => (
                          <button
                            key={s.id} type="button"
                            onMouseDown={e => { e.preventDefault(); addInvitee({ email: s.email, name: s.full_name, is_registered: true }); }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors"
                          >
                            <div className="w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center text-xs font-bold text-violet-600 shrink-0">
                              {s.full_name?.[0]?.toUpperCase() ?? s.email[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{s.full_name}</p>
                              <p className="text-xs text-gray-400 truncate">{s.email}</p>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600">
                              Cadastrado
                            </span>
                          </button>
                        ))}
                        {showRawInvite && (
                          <button
                            type="button"
                            onMouseDown={e => { e.preventDefault(); addInvitee({ email: rawInviteEmail, is_registered: false }); }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors border-t border-gray-100"
                          >
                            <div className="w-8 h-8 rounded-full border-2 border-dashed border-amber-300 bg-amber-50 flex items-center justify-center shrink-0">
                              <Mail className="h-3.5 w-3.5 text-amber-500" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{rawInviteEmail}</p>
                              <p className="text-xs text-gray-400">Convidar como novo usuário</p>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-600">
                              Novo
                            </span>
                          </button>
                        )}
                      </ScrollArea>
                    </div>
                  )}
                </div>

                {/* Contagem */}
                {invitees.length > 0 && (
                  <p className="text-xs text-gray-500">
                    {invitees.filter(i => i.is_registered).length > 0 && (
                      <span className="text-emerald-600 font-medium">{invitees.filter(i => i.is_registered).length} cadastrado{invitees.filter(i => i.is_registered).length !== 1 ? 's' : ''}</span>
                    )}
                    {invitees.filter(i => i.is_registered).length > 0 && invitees.filter(i => !i.is_registered).length > 0 && ' · '}
                    {invitees.filter(i => !i.is_registered).length > 0 && (
                      <span className="text-amber-600 font-medium">{invitees.filter(i => !i.is_registered).length} novo{invitees.filter(i => !i.is_registered).length !== 1 ? 's' : ''}</span>
                    )}
                    {' '}selecionado{invitees.length !== 1 ? 's' : ''}
                  </p>
                )}

                <div className="rounded-xl bg-violet-50 border border-violet-100 p-3">
                  <p className="text-xs text-violet-600">
                    Usuários cadastrados recebem notificação. Novos usuários receberão um e-mail com link de cadastro.
                  </p>
                </div>
              </div>
              </ScrollArea>

              <div className="flex items-center justify-between gap-2 px-6 py-4 border-t bg-gray-50/60 shrink-0">
                <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-gray-500"
                  onClick={() => {
                    setOpen(false);
                    router.push(`/simulados/${report.simulado_id}/participar`);
                  }}>
                  Pular
                </Button>
                <Button
                  size="sm"
                  disabled={!invitees.length || inviteSending}
                  onClick={handleSendInvites}
                  className="gap-2 bg-violet-600 hover:bg-violet-700 text-white min-w-[160px]"
                >
                  {inviteSending
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Enviando...</>
                    : <><Send className="h-3.5 w-3.5" />Enviar {invitees.length > 0 ? `${invitees.length} convite${invitees.length !== 1 ? 's' : ''}` : 'convites'}</>
                  }
                </Button>
              </div>
            </div>
          )}

        </DialogContent>
      </Dialog>
    </>
  );
}
