'use client';

import React, {
  useCallback, useEffect, useRef, useState,
} from 'react';
import {
  Brain, FileText, MapPin, Send, Upload, X,
  Briefcase, Clock, Users, Wallet, Sparkles, Loader2,
  ChevronRight, GraduationCap, Building2, CheckCircle2,
  ArrowRight, Shield,
} from 'lucide-react';
import { motion } from 'framer-motion';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { toast } from 'sonner';

/* ─── Types ────────────────────────────────────────────────────────────────── */

interface CidadeInfo {
  cidade:           string;
  estado:           string;
  vagas?:           number | null;
  distancia_km?:    number;
  tempo_estimado?:  string;
}

interface CargoInfo {
  cargo:          string;
  escolaridade:   string;
  requisitos?:    string | null;
  salario?:       string | null;
  carga_horaria?: string | null;
  vagas_total?:   number | null;
  cidades:        CidadeInfo[];
}

type MessageType =
  | { kind: 'text'; role: 'user' | 'assistant'; content: string }
  | { kind: 'cargo_cards'; cargos: CargoInfo[] }
  | { kind: 'typing' };

interface Message {
  id:   string;
  type: MessageType;
}

type Phase = 'initial' | 'analyzing' | 'chat';

// Mesmo limite do backend (agents.views._MAX_PDF_BYTES)
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/* ─── Helpers ──────────────────────────────────────────────────────────────── */

function uid() { return Math.random().toString(36).slice(2); }

function fmt(bytes: number): string {
  if (bytes < 1024)      return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/* ─── Animation Variants ──────────────────────────────────────────────────── */

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, delay: i * 0.09, ease: 'easeOut' as const },
  }),
};

const fadeIn = {
  hidden: { opacity: 0 },
  visible: (i: number = 0) => ({
    opacity: 1,
    transition: { duration: 0.4, delay: i * 0.08, ease: 'easeOut' as const },
  }),
};

/* ─── UploadZone ──────────────────────────────────────────────────────────── */

function UploadZone({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const ref  = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const accept = (incoming: File[]) => {
    const existing = new Set(files.map(f => f.name));
    const toAdd: File[] = [];
    for (const f of incoming) {
      if (!f.name.toLowerCase().endsWith('.pdf')) { toast.error(`"${f.name}" não é um PDF.`); continue; }
      if (f.size > MAX_PDF_BYTES) { toast.error(`"${f.name}" passa de 20 MB.`); continue; }
      if (existing.has(f.name)) continue;
      toAdd.push(f);
      existing.add(f.name);
    }
    if (toAdd.length) onChange([...files, ...toAdd]);
  };

  return (
    <div className="space-y-4">
      <motion.div
        animate={drag ? { scale: 1.015 } : { scale: 1 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className={cn(
          'rounded-2xl border-2 border-dashed px-6 py-14 flex flex-col items-center gap-5 cursor-pointer transition-colors duration-200',
          drag
            ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/30'
            : 'border-slate-200 dark:border-zinc-700 hover:border-violet-400 hover:bg-violet-50/40 dark:hover:bg-violet-950/10',
        )}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); accept(Array.from(e.dataTransfer.files)); }}
        onClick={() => ref.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Área de upload de arquivos PDF"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') ref.current?.click(); }}
      >
        <input
          ref={ref} type="file" accept=".pdf,application/pdf" multiple className="sr-only"
          aria-label="Selecionar arquivos PDF"
          onChange={e => { accept(Array.from(e.target.files ?? [])); e.target.value = ''; }}
        />

        <motion.div
          animate={drag ? { scale: 1.12, rotate: -8 } : { scale: 1, rotate: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className={cn(
            'w-18 h-18 w-[4.5rem] h-[4.5rem] rounded-2xl flex items-center justify-center transition-colors shadow-sm',
            drag
              ? 'bg-violet-100 dark:bg-violet-900/60 shadow-violet-200 dark:shadow-violet-900/30'
              : 'bg-slate-100 dark:bg-zinc-800',
          )}
        >
          <Upload className={cn('h-7 w-7 transition-colors', drag ? 'text-violet-600' : 'text-slate-400')} />
        </motion.div>

        <div className="text-center space-y-2">
          <p className={cn(
            'font-semibold text-base transition-colors',
            drag ? 'text-violet-700 dark:text-violet-300' : 'text-foreground',
          )}>
            {drag ? 'Solte os arquivos aqui' : 'Arraste e solte os arquivos aqui'}
          </p>
          <p className="text-sm text-muted-foreground">ou</p>
          <motion.span
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            className="inline-flex items-center gap-2 text-sm text-violet-600 dark:text-violet-400 font-semibold border border-violet-200 dark:border-violet-800 rounded-xl px-5 py-2.5 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors shadow-sm cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Selecionar arquivos
          </motion.span>
        </div>
      </motion.div>

      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file, i) => (
            <motion.div
              key={file.name + i}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: i * 0.05 }}
              className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-4 py-3 group hover:border-violet-200 dark:hover:border-violet-900 transition-all"
            >
              <div className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950 flex items-center justify-center shrink-0">
                <FileText className="h-4 w-4 text-violet-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate leading-tight">{file.name}</p>
                <p className="text-xs text-muted-foreground">{fmt(file.size)}</p>
              </div>
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 group-hover:hidden" />
              <button
                type="button"
                aria-label={`Remover ${file.name}`}
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors shrink-0 hidden group-hover:flex items-center justify-center"
                onClick={e => { e.stopPropagation(); onChange(files.filter((_, j) => j !== i)); }}
              >
                <X className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            </motion.div>
          ))}
          {files.length > 1 && (
            <p className="text-xs text-muted-foreground text-right pr-1">
              {files.length} arquivos · {fmt(files.reduce((a, f) => a + f.size, 0))} total
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── CargoCard ───────────────────────────────────────────────────────────── */

function CargoCard({ cargo }: { cargo: CargoInfo }) {
  const [expanded, setExpanded] = useState(false);
  const visibleCidades = expanded ? cargo.cidades : cargo.cidades.slice(0, 3);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-violet-200 dark:hover:border-violet-800 hover:shadow-md transition-all overflow-hidden">
      <div className="p-4 space-y-3">
        {/* Header */}
        <div className="flex items-start gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-violet-100 dark:bg-violet-950 flex items-center justify-center shrink-0 mt-0.5">
            <Briefcase className="h-3.5 w-3.5 text-violet-600" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-sm leading-snug line-clamp-2">{cargo.cargo}</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <GraduationCap className="h-3 w-3 text-muted-foreground shrink-0" />
              <p className="text-xs text-muted-foreground line-clamp-2">{cargo.escolaridade}</p>
            </div>
          </div>
        </div>

        {/* Stats */}
        {(cargo.salario || cargo.carga_horaria || (cargo.vagas_total != null && cargo.vagas_total > 0)) && (
          <div className="flex flex-wrap gap-1.5">
            {cargo.salario && (
              <span className="inline-flex items-center gap-1 text-xs bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 rounded-lg px-2 py-1 font-semibold border border-emerald-100 dark:border-emerald-900">
                <Wallet className="h-3 w-3" />{cargo.salario}
              </span>
            )}
            {cargo.carga_horaria && (
              <span className="inline-flex items-center gap-1 text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 rounded-lg px-2 py-1 border border-blue-100 dark:border-blue-900">
                <Clock className="h-3 w-3" />{cargo.carga_horaria}
              </span>
            )}
            {cargo.vagas_total != null && cargo.vagas_total > 0 && (
              <span className="inline-flex items-center gap-1 text-xs bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-400 rounded-lg px-2 py-1 border border-violet-100 dark:border-violet-900">
                <Users className="h-3 w-3" />{cargo.vagas_total} vagas
              </span>
            )}
          </div>
        )}

        {/* Cidades */}
        {cargo.cidades.length > 0 && (
          <div className="border-t border-slate-100 dark:border-zinc-800 pt-3 space-y-1.5">
            {visibleCidades.map((c, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="h-3 w-3 text-muted-foreground shrink-0" />
                  <span className="truncate text-foreground/80">
                    {c.cidade}{c.estado ? `/${c.estado}` : ''}
                  </span>
                  {c.vagas != null && c.vagas > 0 && (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 shrink-0">
                      {c.vagas}v
                    </Badge>
                  )}
                </span>
                {c.distancia_km !== undefined && (
                  <span className={cn(
                    'shrink-0 font-medium text-[11px]',
                    c.distancia_km < 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
                  )}>
                    {c.distancia_km === 0 ? '📍 Sua cidade' : `${c.distancia_km} km`}
                  </span>
                )}
              </div>
            ))}
            {cargo.cidades.length > 3 && (
              <button
                className="text-[11px] text-violet-600 hover:underline flex items-center gap-0.5 pt-0.5 font-medium"
                onClick={() => setExpanded(e => !e)}
              >
                {expanded ? 'Ver menos' : `+${cargo.cidades.length - 3} cidades`}
                <ChevronRight className={cn('h-3 w-3 transition-transform', expanded && 'rotate-90')} />
              </button>
            )}
          </div>
        )}

      </div>
    </div>
  );
}

/* ─── AiAvatar ────────────────────────────────────────────────────────────── */

function AiAvatar({ pulse = false }: { pulse?: boolean }) {
  return (
    <div className={cn(
      'w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shrink-0 shadow-sm',
      pulse && 'animate-pulse',
    )}>
      <Brain className="h-4 w-4 text-white" />
    </div>
  );
}

/* ─── MessageBubble ──────────────────────────────────────────────────────────── */

function MessageBubble({ message }: { message: Message }) {
  const { type } = message;

  if (type.kind === 'typing') {
    return (
      <div className="flex items-end gap-3">
        <AiAvatar pulse />
        <div className="rounded-2xl rounded-bl-sm bg-slate-100 dark:bg-zinc-800 px-4 py-3 flex items-center gap-1.5">
          {[0, 1, 2].map(i => (
            <div
              key={i}
              className="w-2 h-2 rounded-full bg-slate-400 dark:bg-zinc-500 animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (type.kind === 'cargo_cards') {
    return (
      <div className="flex items-start gap-3">
        <AiAvatar />
        <div className="flex-1 min-w-0 space-y-3">
          <p className="text-xs text-muted-foreground font-semibold pt-1.5 uppercase tracking-wide">
            {type.cargos.length} cargo{type.cargos.length !== 1 ? 's' : ''} compatíve{type.cargos.length !== 1 ? 'is' : 'l'} encontrado{type.cargos.length !== 1 ? 's' : ''}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {type.cargos.map((cargo, i) => (
              <CargoCard key={i} cargo={cargo} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (type.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-gradient-to-br from-violet-600 to-blue-600 text-white px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-sm">
          {type.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <AiAvatar />
      <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-slate-100 dark:bg-zinc-800 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
        {type.content}
      </div>
    </div>
  );
}

/* ─── Page ──────────────────────────────────────────────────────────────────── */

const ANALYZE_STEPS = [
  'Extraindo texto dos documentos',
  'Identificando cargos e requisitos',
  'Cruzando com seu perfil',
  'Calculando distâncias geográficas',
];

const SIDEBAR_FEATURES: { icon: React.ElementType; text: string }[] = [
  { icon: Brain,    text: 'Extração automática de cargos e requisitos' },
  { icon: MapPin,   text: 'Distância geográfica calculada por cidade' },
  { icon: Sparkles, text: 'Simulado personalizado para cada cargo' },
];


export default function EditaisPage() {
  useEffect(() => { document.title = 'NexusIA | Editais'; }, []);

  const [phase,     setPhase]     = useState<Phase>('initial');
  const [files,     setFiles]     = useState<File[]>([]);
  const [messages,  setMessages]  = useState<Message[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [meta,      setMeta]      = useState<{ orgao?: string; concurso?: string; cargos: CargoInfo[] }>({ cargos: [] });
  const [input,     setInput]     = useState('');
  const [sending,   setSending]   = useState(false);
  const [step,      setStep]      = useState(0);
  const [progress,  setProgress]  = useState(0);
  const progressRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const bottomRef   = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  useEffect(() => {
    if (phase !== 'analyzing') { setStep(0); return; }
    const iv = setInterval(() => setStep(s => (s + 1) % ANALYZE_STEPS.length), 1800);
    return () => clearInterval(iv);
  }, [phase]);

  const addMessage = useCallback((type: MessageType) =>
    setMessages(prev => [...prev, { id: uid(), type }]), []);

  const removeTyping = useCallback(() =>
    setMessages(prev => prev.filter(m => m.type.kind !== 'typing')), []);

  /* ── Analisar ──────────────────────────────────────────────────────────── */
  const handleAnalyze = () => {
    if (!files.length) { toast.error('Selecione ao menos um PDF.'); return; }
    setPhase('analyzing');
    setProgress(0);

    const form = new FormData();
    files.forEach(f => form.append('edital', f));

    const xhr = new XMLHttpRequest();

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 75));
    };

    xhr.onload = () => {
      if (progressRef.current) { clearInterval(progressRef.current); progressRef.current = null; }

      if (xhr.status < 200 || xhr.status >= 300) {
        let msg = 'Erro ao analisar.';
        try { msg = JSON.parse(xhr.responseText).detail ?? msg; } catch { /* ok */ }
        toast.error(msg);
        setPhase('initial');
        setProgress(0);
        return;
      }

      setProgress(100);
      const data = JSON.parse(xhr.responseText);
      setSessionId(data.session_id);
      setMeta({ orgao: data.orgao, concurso: data.concurso, cargos: data.cargos ?? [] });

      addMessage({ kind: 'text', role: 'assistant', content: data.initial_message });
      if (data.cargos?.length) {
        addMessage({ kind: 'cargo_cards', cargos: data.cargos });
        setTimeout(() => addMessage({
          kind: 'text', role: 'assistant',
          content: 'Clique em "Simulado" em qualquer cargo para gerar um treino personalizado. Você também pode me perguntar sobre disciplinas, cronograma, requisitos ou qualquer dúvida sobre o edital.',
        }), 600);
      }
      setPhase('chat');
    };

    xhr.onerror = () => {
      if (progressRef.current) { clearInterval(progressRef.current); progressRef.current = null; }
      toast.error('Erro de conexão.');
      setPhase('initial');
      setProgress(0);
    };

    xhr.open('POST', `${API}/simulados/ai/simulado/editais/analisar/`);
    xhr.withCredentials = true;
    xhr.send(form);

    xhr.upload.onloadend = () => {
      setProgress(p => Math.max(p, 75));
      progressRef.current = setInterval(() => {
        setProgress(p => (p < 95 ? p + 1 : p));
      }, 800);
    };
  };

  /* ── Chat ──────────────────────────────────────────────────────────────── */
  const handleSend = async () => {
    if (!input.trim() || sending || !sessionId) return;
    const userMsg = input.trim();
    setInput('');
    setSending(true);
    addMessage({ kind: 'text', role: 'user', content: userMsg });
    addMessage({ kind: 'typing' });

    try {
      const res = await fetch(`${API}/simulados/ai/simulado/editais/${sessionId}/chat/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg }),
      });
      removeTyping();
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? 'Erro.');
      addMessage({ kind: 'text', role: 'assistant', content: (await res.json()).reply });
    } catch (err: any) {
      removeTyping();
      toast.error(err.message ?? 'Erro na comunicação com o assistente.');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  /* ── Render ─────────────────────────────────────────────────────────────── */
  return (
    <>
      <Layout>
        <div className="h-full flex flex-col overflow-hidden bg-slate-50 dark:bg-zinc-950">

          {/* ── INITIAL ──────────────────────────────────────────────────── */}
          {phase === 'initial' && (
            <div className="flex-1 min-h-0 flex overflow-hidden">

              {/* ── Sidebar premium – desktop only ── */}
              <aside className="hidden lg:flex flex-col w-[420px] shrink-0 relative overflow-hidden bg-gradient-to-br from-violet-700 via-violet-800 to-indigo-900 text-white">
                {/* Decorative background elements */}
                <div className="absolute inset-0 pointer-events-none" aria-hidden>
                  <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-violet-500/20 blur-3xl" />
                  <div className="absolute -bottom-16 -right-16 w-64 h-64 rounded-full bg-blue-600/25 blur-3xl" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 rounded-full bg-indigo-700/10 blur-3xl" />
                </div>

                <div className="relative flex flex-col h-full p-10">
                  {/* Logo + product name */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={0}
                    className="flex items-center gap-3 mb-10"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center shadow-lg">
                      <FileText className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-[11px] text-violet-300 font-semibold uppercase tracking-widest">NexusIA</p>
                      <p className="text-sm font-bold text-white leading-tight">Análise de Editais</p>
                    </div>
                  </motion.div>

                  {/* Main heading + description */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={1}
                    className="space-y-4 mb-10"
                  >
                    <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
                      Análise Inteligente<br />de Editais
                    </h1>
                    <p className="text-violet-200 text-sm leading-relaxed">
                      Envie o edital em PDF e nossa IA identifica automaticamente cargos compatíveis, salários, requisitos, benefícios e localização.
                    </p>
                  </motion.div>

                  {/* Recursos principais */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={2}
                    className="space-y-3 flex-1"
                  >
                    <p className="text-[11px] font-bold text-violet-400 uppercase tracking-widest mb-4">
                      Recursos principais
                    </p>
                    {SIDEBAR_FEATURES.map((f, i) => (
                      <motion.div
                        key={i}
                        variants={fadeUp}
                        initial="hidden"
                        animate="visible"
                        custom={3 + i}
                        whileHover={{ x: 4, transition: { duration: 0.15 } }}
                        className="flex items-center gap-3.5 bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl px-4 py-3.5 transition-colors cursor-default"
                      >
                        <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                          <f.icon className="h-4 w-4 text-white" />
                        </div>
                        <p className="text-sm text-violet-100 leading-snug font-medium">{f.text}</p>
                      </motion.div>
                    ))}
                  </motion.div>

                  {/* Footer security card */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={6}
                    className="mt-10 bg-white/8 border border-white/12 rounded-2xl p-5 space-y-2"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Shield className="h-3.5 w-3.5 text-violet-300" />
                      <p className="text-[11px] font-bold text-violet-300 uppercase tracking-wider">Segurança</p>
                    </div>
                    <p className="text-xs text-violet-200/80 leading-relaxed">
                      Seus documentos são processados com segurança e não permanecem armazenados após o processamento.
                    </p>
                    <p className="text-[11px] text-violet-400 font-semibold pt-1">
                      Seguro • Privado • Confiável
                    </p>
                  </motion.div>
                </div>
              </aside>

              {/* ── Upload panel ── */}
              <main className="flex-1 min-h-0 overflow-y-auto p-6 lg:p-8">
                <div className="w-full max-w-2xl mx-auto space-y-8">

                  {/* Mobile logo */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={0}
                    className="lg:hidden flex flex-col items-center gap-3 text-center"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shadow-lg shadow-violet-500/25">
                      <Sparkles className="h-7 w-7 text-white" />
                    </div>
                    <p className="text-xs font-bold text-violet-600 dark:text-violet-400 uppercase tracking-widest">NexusIA</p>
                  </motion.div>

                  {/* Badge + Heading */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={1}
                    className="text-center space-y-4"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 shadow-sm">
                      <Sparkles className="h-3 w-3" />
                      IA aplicada à análise de editais
                    </span>
                    <h2 className="text-3xl lg:text-4xl font-extrabold leading-tight tracking-tight text-foreground">
                      Importe seu edital<br className="hidden sm:block" /> para análise inteligente
                    </h2>
                  </motion.div>

                  {/* Upload card premium */}
                  <motion.div
                    variants={fadeUp}
                    initial="hidden"
                    animate="visible"
                    custom={2}
                    className="bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200 dark:border-zinc-800 shadow-xl shadow-slate-200/60 dark:shadow-black/30 overflow-hidden"
                  >
                    <div className="p-8 space-y-6">
                      {/* Card header */}
                      <div className="text-center space-y-1">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 mx-auto flex items-center justify-center shadow-lg shadow-violet-500/25 mb-4">
                          <Upload className="h-6 w-6 text-white" />
                        </div>
                        <h3 className="font-bold text-lg text-foreground">Selecione os arquivos</h3>
                        <p className="text-sm text-muted-foreground">
                          PDF do edital + retificações • múltiplos arquivos
                        </p>
                      </div>

                      <UploadZone files={files} onChange={setFiles} />

                      {files.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3 }}
                        >
                          <Button
                            onClick={handleAnalyze}
                            className="w-full gap-2.5 bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 text-white h-12 text-sm font-bold rounded-2xl border-0 shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-all duration-200 hover:-translate-y-0.5"
                          >
                            <Sparkles className="h-4 w-4" />
                            Analisar com IA
                            <ArrowRight className="h-4 w-4 ml-auto" />
                          </Button>
                        </motion.div>
                      )}
                    </div>

                    {/* Bottom info strip */}
                    <div className="border-t border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-800/30 px-8 py-3.5">
                      <p className="text-xs text-muted-foreground/70 text-center">
                        Aceitamos apenas arquivos PDF • Edital principal + retificações • Máximo de 20 MB por arquivo
                      </p>
                    </div>
                  </motion.div>

                </div>
              </main>

            </div>
          )}

          {/* ── ANALYZING ────────────────────────────────────────────────── */}
          {phase === 'analyzing' && (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="flex flex-col items-center gap-8 w-full max-w-sm">

                {/* Animated icon */}
                <div className="relative">
                  <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shadow-xl">
                    <Brain className="h-10 w-10 text-white" />
                  </div>
                  <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-violet-600 to-blue-600 animate-ping opacity-20" />
                  <div className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 flex items-center justify-center shadow">
                    <Loader2 className="h-4 w-4 animate-spin text-violet-600" />
                  </div>
                </div>

                <div className="text-center">
                  <p className="font-bold text-lg">Analisando seu edital</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {progress < 75 ? 'Enviando arquivos…' : progress < 95 ? 'Processando conteúdo com IA…' : 'Finalizando…'}
                  </p>
                </div>

                {/* Progress bar */}
                <div className="w-full space-y-1.5">
                  <div className="h-2 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-600 to-blue-600 transition-all duration-500 ease-out"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{progress < 75 ? 'Upload' : progress < 95 ? 'IA analisando' : 'Finalizando'}</span>
                    <span className="font-mono font-semibold tabular-nums">{progress}%</span>
                  </div>
                </div>

                {/* Steps card */}
                <div className="w-full bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-sm p-5 space-y-3">
                  {ANALYZE_STEPS.map((s, i) => (
                    <div key={i} className={cn(
                      'flex items-center gap-3 text-sm transition-all duration-500',
                      i <= step ? 'opacity-100' : 'opacity-25',
                    )}>
                      <div className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all',
                        i < step    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                        : i === step ? 'bg-violet-100 dark:bg-violet-950 text-violet-600'
                        : 'bg-slate-100 dark:bg-zinc-800',
                      )}>
                        {i < step
                          ? <CheckCircle2 className="h-3.5 w-3.5" />
                          : i === step
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-zinc-600" />
                        }
                      </div>
                      <span className={i <= step ? 'text-foreground' : 'text-muted-foreground/50'}>{s}</span>
                    </div>
                  ))}
                </div>

              </div>
            </div>
          )}

          {/* ── CHAT ─────────────────────────────────────────────────────── */}
          {phase === 'chat' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">

              {/* Chat header */}
              <div className="shrink-0 border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4 lg:px-6 py-3">
                <div className="max-w-5xl mx-auto flex items-center gap-3 flex-wrap">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shrink-0 shadow-sm">
                    <Brain className="h-4 w-4 text-white" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-none truncate">
                      {meta.concurso || 'Análise de Edital'}
                    </p>
                    {meta.orgao && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">{meta.orgao}</p>
                    )}
                  </div>
                  {meta.cargos.length > 0 && (
                    <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-900">
                      <Building2 className="h-3 w-3" />
                      {meta.cargos.length} cargo{meta.cargos.length !== 1 ? 's' : ''} compatíve{meta.cargos.length !== 1 ? 'is' : 'l'}
                    </span>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 dark:bg-zinc-950">
                <div className="max-w-4xl mx-auto px-4 lg:px-6 py-6 space-y-6">
                  {messages.map(msg => (
                    <MessageBubble key={msg.id} message={msg} />
                  ))}
                  <div ref={bottomRef} />
                </div>
              </div>

              {/* Input bar */}
              <div className="shrink-0 border-t border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4 lg:px-6 py-3">
                <div className="max-w-4xl mx-auto flex items-end gap-3">
                  <Textarea
                    ref={textareaRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Pergunte sobre disciplinas, cronograma, requisitos, inscrições…"
                    className="flex-1 min-h-[44px] max-h-[140px] resize-none rounded-xl border-slate-200 dark:border-zinc-700 text-sm bg-background focus-visible:ring-1 focus-visible:ring-violet-500"
                    rows={1}
                    disabled={sending}
                    aria-label="Mensagem para o assistente"
                  />
                  <Button
                    onClick={handleSend}
                    disabled={!input.trim() || sending}
                    size="icon"
                    className="h-11 w-11 rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 border-0 shrink-0 shadow-sm disabled:opacity-40 transition-all duration-200 hover:shadow-violet-500/25 hover:shadow-md"
                    aria-label="Enviar mensagem"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground/40 mt-1.5 text-center max-w-4xl mx-auto select-none">
                  Enter para enviar · Shift+Enter para nova linha
                </p>
              </div>

            </div>
          )}

        </div>
      </Layout>

    </>
  );
}
