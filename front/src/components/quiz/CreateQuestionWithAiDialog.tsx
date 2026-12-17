'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Remove marcadores [IMAGEM_N] do texto para exibição */
function stripImageMarkers(text: string): string {
  return text.replace(/\[IMAGEM_\d+\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/* ══════════════════════════════════════════════════════════════════════════════
   Types
══════════════════════════════════════════════════════════════════════════════ */

interface OptionData {
  text: string;
  is_correct: boolean;
  letter?: string;
}

export interface ExtractedQuestion {
  id: string;
  number: number;
  text: string;
  type: 'multiple_choice' | 'true_false';
  options: OptionData[];
  correct_answer: string;
  discipline: string;
  banca: string;
  /** Concurso de origem (ex.: "TJ-MA"); vem do órgão da prova */
  concurso?: string;
  /** Ano da prova */
  ano?: number | null;
  nature: string;
  format: string;
  tags: string[];
  difficulty: 'easy' | 'medium' | 'hard' | null;
  confidence: number;
  /** Qualidade da extração (definido pela IA) */
  status: 'ok' | 'review';
  /** Decisão do usuário na tela de validação */
  userStatus: 'pending' | 'accepted' | 'removed';
  notes: string;
  justification: string;
  /** Chave da imagem associada (ex: "IMAGEM_1"), vinda do backend */
  image_ref?: string | null;
  /** Base64 data-URL da imagem para preview na revisão */
  image_data?: string | null;
  /** Questão já existe no banco de questões */
  is_duplicate?: boolean;
}

interface JobStatus {
  status: 'pending' | 'processing' | 'done' | 'error';
  progress: number;
  message: string;
  result?: {
    exam_info: {
      banca: string | null;
      year: string | null;
      cargo: string | null;
      orgao: string | null;
    };
    questions: Omit<ExtractedQuestion, 'userStatus'>[];
    shared_texts?: Record<string, string>;
  };
  error?: string;
}

type Step = 'upload' | 'processing' | 'review' | 'error';

/* ══════════════════════════════════════════════════════════════════════════════
   Processing stages config
══════════════════════════════════════════════════════════════════════════════ */

const STAGES = [
  { id: 1, label: 'Leitura do PDF',            range: [0,  22] as const },
  { id: 2, label: 'Extração estruturada',       range: [22, 44] as const },
  { id: 3, label: 'Identificação de respostas', range: [44, 70] as const },
  { id: 4, label: 'Validação e mapeamento',     range: [70, 85] as const },
  { id: 5, label: 'Organização para revisão',   range: [85, 100] as const },
];

/* ══════════════════════════════════════════════════════════════════════════════
   Nexus AI branding
══════════════════════════════════════════════════════════════════════════════ */

function NexusLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box  = { sm: 'h-8 w-8 rounded-lg',  md: 'h-10 w-10 rounded-xl', lg: 'h-16 w-16 rounded-2xl' };
  const icon = { sm: 'h-4 w-4',             md: 'h-5 w-5',              lg: 'h-8 w-8' };
  const dot  = { sm: 'h-2 w-2',             md: 'h-2.5 w-2.5',          lg: 'h-3 w-3' };
  return (
    <div className="relative shrink-0">
      <div className={cn(
        'bg-gradient-to-br from-cyan-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/20',
        box[size],
      )}>
        <Brain className={cn('text-white', icon[size])} />
      </div>
      <span className={cn(
        'absolute -top-0.5 -right-0.5 rounded-full bg-emerald-400 border-2 border-background',
        dot[size],
      )} />
    </div>
  );
}

function NexusHeading({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <NexusLogo />
      <div>
        <div className="flex items-baseline gap-0.5 leading-none">
          <span className="font-bold text-lg">Nexus</span>
          <span className="font-bold text-lg bg-gradient-to-r from-cyan-500 to-violet-600 bg-clip-text text-transparent">
            AI
          </span>
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   AI Avatar animado (SVG ring + partículas - igual ao CreateQuizWithAiDialog)
══════════════════════════════════════════════════════════════════════════════ */

function AiAvatar({ progress }: { progress: number }) {
  const done = progress >= 100;
  return (
    <div className="relative flex items-center justify-center w-20 h-20 mx-auto">
      {/* Anel externo pulsante */}
      <div className={cn(
        'absolute inset-0 rounded-full border-2 border-cyan-200 dark:border-cyan-900 transition-all duration-1000',
        !done && 'animate-ping opacity-20',
      )} />
      {/* Anel de progresso SVG */}
      <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="36" fill="none" stroke="#e4e4e7" strokeWidth="3" />
        <circle
          cx="40" cy="40" r="36"
          fill="none"
          stroke={done ? '#10b981' : '#7c3aed'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 36}`}
          strokeDashoffset={`${2 * Math.PI * 36 * (1 - progress / 100)}`}
          className="transition-all duration-700"
        />
      </svg>
      {/* Ícone central */}
      <div className={cn(
        'relative z-10 w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-500',
        done ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-violet-50 dark:bg-violet-950/30',
      )}>
        {done
          ? <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          : <BookOpen className="h-6 w-6 text-violet-600 dark:text-violet-400 animate-pulse" />
        }
      </div>
      {/* Partículas orbitais */}
      {!done && [0, 60, 120, 180, 240, 300].map((deg, i) => (
        <div
          key={i}
          className="absolute w-1.5 h-1.5 rounded-full bg-violet-400 opacity-60"
          style={{
            top:       `${50 + 46 * Math.sin((deg * Math.PI) / 180)}%`,
            left:      `${50 + 46 * Math.cos((deg * Math.PI) / 180)}%`,
            transform: 'translate(-50%, -50%)',
            animation: `pulse ${1 + i * 0.15}s ease-in-out infinite alternate`,
          }}
        />
      ))}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   File drop zone
══════════════════════════════════════════════════════════════════════════════ */

function FileDropZone({
  id, label, accept, required, hint, file, onChange, disabled,
}: {
  id: string;
  label: string;
  accept: string;
  required?: boolean;
  hint?: string;
  file: File | null;
  onChange: (f: File | null) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const f = e.dataTransfer.files[0];
    if (f) onChange(f);
  }, [disabled, onChange]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
          {required && <span className="text-destructive ml-0.5">*</span>}
        </Label>
        {!required && (
          <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-muted-foreground">
            opcional
          </Badge>
        )}
      </div>

      <div
        onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !disabled && inputRef.current?.click()}
        className={cn(
          'relative rounded-xl border-2 border-dashed p-5 transition-all duration-200 cursor-pointer group',
          dragging
            ? 'border-cyan-400 bg-cyan-50/50 dark:bg-cyan-950/20 scale-[1.01]'
            : file
              ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/20'
              : 'border-border bg-muted/20 hover:border-cyan-400/60 hover:bg-muted/40',
          disabled && 'opacity-50 cursor-not-allowed',
        )}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={e => onChange(e.target.files?.[0] ?? null)}
          disabled={disabled}
        />

        {file ? (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/30">
              <FileText className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate text-emerald-700 dark:text-emerald-400">
                {file.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {(file.size / 1024).toFixed(0)} KB
              </p>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onChange(null);
                  if (inputRef.current) inputRef.current.value = '';
                }}
                className="shrink-0 p-1.5 rounded-lg hover:bg-destructive/10 hover:text-destructive transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 text-center py-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted group-hover:bg-cyan-100 dark:group-hover:bg-cyan-950/30 transition-colors">
              <Upload className="h-5 w-5 text-muted-foreground group-hover:text-cyan-600 transition-colors" />
            </div>
            <div>
              <p className="text-sm font-medium">
                Arraste ou{' '}
                <span className="text-cyan-600 underline underline-offset-2">
                  clique para selecionar
                </span>
              </p>
              {hint && (
                <p className="text-xs text-muted-foreground/70 mt-0.5">{hint}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Processing panel
══════════════════════════════════════════════════════════════════════════════ */

function ProcessingPanel({ progress, message }: { progress: number; message: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 gap-6">
      {/* Avatar animado */}
      <div className="flex flex-col items-center text-center">
        <AiAvatar progress={progress} />
        <h3 className="text-base font-semibold mt-4">Nexus AI está analisando</h3>
        <p className="text-sm text-muted-foreground mt-1">Isso pode levar alguns minutos…</p>
      </div>

      {/* Barra de progresso */}
      <div className="w-full">
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-muted-foreground truncate pr-2">{message}</span>
          <span className="font-bold text-violet-600 shrink-0">{progress}%</span>
        </div>
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 to-violet-600 rounded-full transition-all duration-700"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Checklist de fases */}
      <div className="w-full space-y-2">
        {STAGES.map((stage, idx) => {
          const done   = progress > stage.range[1];
          const prev   = idx === 0 ? 0 : STAGES[idx - 1].range[1];
          const active = !done && progress >= prev;
          return (
            <div key={stage.id} className="flex items-center gap-2.5">
              {done
                ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                : active
                  ? <Loader2 className="h-4 w-4 text-violet-500 animate-spin shrink-0" />
                  : <Circle className="h-4 w-4 text-muted-foreground/20 shrink-0" />}
              <span className={cn(
                'text-sm transition-colors',
                done   && 'text-muted-foreground line-through',
                active && 'text-violet-700 dark:text-violet-400 font-medium',
                !done && !active && 'text-muted-foreground/30',
              )}>
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Confidence pill
══════════════════════════════════════════════════════════════════════════════ */

function ConfidencePill({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const color =
    pct >= 80
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
      : pct >= 60
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
        : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
  return (
    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full', color)}>
      {pct}% confiança
    </span>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Question card
══════════════════════════════════════════════════════════════════════════════ */

function QuestionCard({
  q,
  sharedTexts,
  onAccept,
  onUpdate,
  onRemove,
}: {
  q: ExtractedQuestion;
  sharedTexts?: Record<string, string>;
  onAccept: (id: string) => void;
  onUpdate: (id: string, patch: Partial<ExtractedQuestion>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing]   = useState(false);

  const [eText,       setEText]       = useState(q.text);
  const [eType,       setEType]       = useState(q.type);
  const [eOptions,    setEOptions]    = useState(q.options);
  const [eDiscipline, setEDiscipline] = useState(q.discipline);
  const [eBanca,      setEBanca]      = useState(q.banca);
  const [eConcurso,   setEConcurso]   = useState(q.concurso ?? '');
  const [eAno,        setEAno]        = useState(q.ano ? String(q.ano) : '');
  const [eNature,     setENature]     = useState(q.nature);
  const [eTags,       setETags]       = useState(q.tags.join(', '));
  const [eDifficulty, setEDifficulty] = useState<string>(q.difficulty ?? 'null');
  const [eNotes,      setENotes]      = useState(q.notes);

  const applyEdit = () => {
    onUpdate(q.id, {
      text:       eText,
      type:       eType as ExtractedQuestion['type'],
      options:    eOptions,
      discipline: eDiscipline,
      banca:      eBanca,
      concurso:   eConcurso.trim(),
      ano:        eAno ? Number(eAno) : null,
      nature:     eNature,
      tags:       eTags.split(',').map(t => t.trim()).filter(Boolean),
      difficulty: eDifficulty === 'null' ? null : (eDifficulty as ExtractedQuestion['difficulty']),
      notes:      eNotes,
    });
    setEditing(false);
  };

  const cancelEdit = () => {
    setEText(q.text); setEType(q.type); setEOptions(q.options);
    setEDiscipline(q.discipline); setEBanca(q.banca); setENature(q.nature);
    setEConcurso(q.concurso ?? ''); setEAno(q.ano ? String(q.ano) : '');
    setETags(q.tags.join(', ')); setEDifficulty(q.difficulty ?? 'null'); setENotes(q.notes);
    setEditing(false);
  };

  const setCorrectOption = (idx: number) =>
    setEOptions(prev => prev.map((o, i) => ({ ...o, is_correct: i === idx })));

  const isAccepted  = q.userStatus === 'accepted';
  const isRemoved   = q.userStatus === 'removed';
  const needsReview = q.status === 'review';

  // Textos compartilhados referenciados nesta questão (ex: "CG2A1BBB")
  const referencedTexts = sharedTexts
    ? Object.entries(sharedTexts).filter(([code]) => q.text.includes(code))
    : [];

  return (
    <div className={cn(
      'rounded-xl border transition-all duration-200 overflow-hidden',
      isRemoved
        ? 'opacity-40 border-border bg-muted/10'
        : isAccepted
          ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/10 shadow-sm'
          : needsReview
            ? 'border-amber-300 dark:border-amber-700 bg-amber-50/30 dark:bg-amber-950/10'
            : 'border-border bg-card',
    )}>
      {/* ── Header ── */}
      <div
        className="flex items-start gap-3 px-4 py-3 cursor-pointer select-none"
        onClick={() => !editing && setExpanded(v => !v)}
      >
        {/* Number bubble */}
        <div className={cn(
          'shrink-0 h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold mt-0.5',
          isAccepted
            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400'
            : isRemoved
              ? 'bg-muted text-muted-foreground'
              : 'bg-primary/10 text-primary',
        )}>
          {q.number}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <p className={cn(
            'text-sm leading-snug',
            isRemoved ? 'line-through text-muted-foreground' : 'font-medium',
          )}>
            {stripImageMarkers(q.text).length > 115 ? stripImageMarkers(q.text).slice(0, 115) + '…' : stripImageMarkers(q.text)}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {/* User status */}
            {isAccepted && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" /> Aceita
              </span>
            )}
            {isRemoved && q.is_duplicate && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400">
                <AlertTriangle className="h-3 w-3" /> Duplicada
              </span>
            )}
            {isRemoved && !q.is_duplicate && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                <X className="h-3 w-3" /> Removida
              </span>
            )}
            {!isAccepted && !isRemoved && needsReview && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" /> Revisar
              </span>
            )}

            {/* Metadata */}
            {q.discipline && q.discipline !== 'Não identificado' && (
              <Badge variant="secondary" className="text-[10px] h-5">{q.discipline}</Badge>
            )}
            {q.banca && q.banca !== 'Não identificado' && (
              <Badge variant="outline" className="text-[10px] h-5 font-mono">{q.banca}</Badge>
            )}
            {(q.concurso || q.ano) && (
              <Badge variant="outline" className="text-[10px] h-5">{[q.concurso, q.ano].filter(Boolean).join(' · ')}</Badge>
            )}
            <Badge variant="outline" className={cn(
              'text-[10px] h-5',
              q.type === 'multiple_choice'
                ? 'text-blue-600 border-blue-200 bg-blue-50 dark:bg-blue-950/20'
                : 'text-purple-600 border-purple-200 bg-purple-50 dark:bg-purple-950/20',
            )}>
              {q.type === 'multiple_choice' ? 'Múltipla Escolha' : 'V / F'}
            </Badge>

            {q.image_ref && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                Imagem
              </span>
            )}
            <ConfidencePill confidence={q.confidence} />
          </div>
        </div>

        {/* Actions */}
        <div
          className="shrink-0 flex items-center gap-0.5"
          onClick={e => e.stopPropagation()}
        >
          {/* Accept / undo accept */}
          {!isRemoved && (
            <Button
              size="icon" variant="ghost"
              title={isAccepted ? 'Desfazer aceite' : 'Aceitar questão'}
              className={cn(
                'h-7 w-7 transition-colors',
                isAccepted
                  ? 'text-emerald-600 hover:bg-muted hover:text-muted-foreground'
                  : 'hover:bg-emerald-100 hover:text-emerald-600 dark:hover:bg-emerald-900/30',
              )}
              onClick={() => onAccept(q.id)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
            </Button>
          )}

          {/* Edit */}
          {!isRemoved && (
            <Button
              size="icon" variant="ghost"
              title="Editar campos"
              className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
              onClick={() => { setEditing(true); setExpanded(true); }}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </Button>
          )}

          {/* Remove / restore */}
          <Button
            size="icon" variant="ghost"
            title={isRemoved ? 'Restaurar' : 'Remover'}
            className={cn(
              'h-7 w-7',
              isRemoved
                ? 'hover:bg-emerald-100 hover:text-emerald-600'
                : 'hover:bg-destructive/10 hover:text-destructive',
            )}
            onClick={() => onRemove(q.id)}
          >
            {isRemoved
              ? <Plus className="h-3.5 w-3.5" />
              : <Trash2 className="h-3.5 w-3.5" />}
          </Button>

          <button
            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
            onClick={() => setExpanded(v => !v)}
          >
            {expanded
              ? <ChevronUp className="h-4 w-4" />
              : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* ── Expanded body ── */}
      {expanded && (
        <div className="px-4 pb-4 pt-0 border-t border-border/40 space-y-3">
          {editing ? (
            /* Edit form */
            <div className="space-y-3 pt-3">
              <div className="space-y-1">
                <Label className="text-xs">Enunciado</Label>
                <Textarea
                  value={eText}
                  onChange={e => setEText(e.target.value)}
                  rows={3}
                  className="text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Formato</Label>
                  <Select value={eType} onValueChange={v => setEType(v as ExtractedQuestion['type'])}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="multiple_choice">Múltipla Escolha</SelectItem>
                      <SelectItem value="true_false">Verdadeiro / Falso</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Dificuldade</Label>
                  <Select value={eDifficulty} onValueChange={setEDifficulty}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="null">Não identificado</SelectItem>
                      <SelectItem value="easy">Fácil</SelectItem>
                      <SelectItem value="medium">Médio</SelectItem>
                      <SelectItem value="hard">Difícil</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Disciplina</Label>
                  <Input value={eDiscipline} onChange={e => setEDiscipline(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Banca</Label>
                  <Input value={eBanca} onChange={e => setEBanca(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Natureza</Label>
                  <Input value={eNature} onChange={e => setENature(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_6rem] gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Concurso</Label>
                  <Input value={eConcurso} maxLength={200} onChange={e => setEConcurso(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Ano</Label>
                  <Input
                    value={eAno}
                    inputMode="numeric"
                    maxLength={4}
                    onChange={e => setEAno(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  Tags{' '}
                  <span className="text-muted-foreground text-[10px]">(separadas por vírgula)</span>
                </Label>
                <Input
                  value={eTags}
                  onChange={e => setETags(e.target.value)}
                  className="h-8 text-xs"
                  placeholder="ex.: gramática, concordância"
                />
              </div>

              {/* Options editor */}
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Alternativas{' '}
                  <span className="text-muted-foreground text-[10px]">
                    (clique no círculo para marcar correta)
                  </span>
                </Label>
                <div className="space-y-1.5">
                  {eOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrectOption(idx)}
                        className={cn(
                          'shrink-0 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-colors',
                          opt.is_correct
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border hover:border-primary/60',
                        )}
                      >
                        {opt.is_correct && <CheckCircle2 className="h-3 w-3" />}
                      </button>
                      <Input
                        value={opt.text}
                        onChange={e =>
                          setEOptions(prev =>
                            prev.map((o, i) => i === idx ? { ...o, text: e.target.value } : o),
                          )
                        }
                        className="h-8 text-xs flex-1"
                        placeholder={`Opção ${idx + 1}`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Observações</Label>
                <Input
                  value={eNotes}
                  onChange={e => setENotes(e.target.value)}
                  className="h-8 text-xs"
                  placeholder="Observações opcionais..."
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button size="sm" className="h-8 text-xs gap-1.5" onClick={applyEdit}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Aplicar
                </Button>
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={cancelEdit}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            /* Read-only details */
            <div className="space-y-3 pt-3">
              {/* Aviso de duplicata */}
              {q.is_duplicate && (
                <div className="flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50/60 dark:bg-orange-950/20 dark:border-orange-900 px-3 py-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-orange-500" />
                  <p className="text-xs text-orange-700 dark:text-orange-400">
                    Esta questão já existe no banco de questões e não será salva.
                  </p>
                </div>
              )}
              {/* Textos base compartilhados referenciados nesta questão */}
              {referencedTexts.length > 0 && (
                <div className="space-y-2">
                  {referencedTexts.map(([code, content]) => (
                    <div key={code} className="rounded-lg border border-sky-200 bg-sky-50/60 dark:bg-sky-950/20 dark:border-sky-900 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400 mb-1.5">
                        Texto {code}
                      </p>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">{content}</p>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-sm leading-relaxed">{stripImageMarkers(q.text)}</p>

              {q.image_data && (
                <div className="rounded-lg border border-border overflow-hidden bg-muted/20">
                  <img
                    src={q.image_data}
                    alt="Imagem da questão"
                    className="max-h-64 w-auto mx-auto object-contain p-2"
                  />
                </div>
              )}

              {q.options.length > 0 && (
                <div className="space-y-1.5">
                  {q.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        'flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm',
                        opt.is_correct
                          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 font-medium'
                          : 'border-border/60 bg-muted/30 text-muted-foreground',
                      )}
                    >
                      {opt.letter && (
                        <span className="shrink-0 font-bold text-xs w-4">{opt.letter})</span>
                      )}
                      <span className="flex-1">{opt.text}</span>
                      {opt.is_correct && (
                        <CheckCircle2 className="shrink-0 h-4 w-4 text-emerald-600" />
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {[
                  { label: 'Disciplina',  val: q.discipline },
                  { label: 'Banca',       val: q.banca },
                  { label: 'Concurso',    val: q.concurso || '-' },
                  { label: 'Ano',         val: q.ano ? String(q.ano) : '-' },
                  { label: 'Natureza',    val: q.nature },
                  {
                    label: 'Dificuldade',
                    val: q.difficulty === 'easy'
                      ? 'Fácil'
                      : q.difficulty === 'medium'
                        ? 'Médio'
                        : q.difficulty === 'hard'
                          ? 'Difícil'
                          : '-',
                  },
                ].map(({ label, val }) => (
                  <div key={label} className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wide">
                      {label}
                    </span>
                    <p className="font-medium text-foreground truncate">{val || '-'}</p>
                  </div>
                ))}
              </div>

              {q.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {q.tags.map(t => (
                    <span
                      key={t}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {q.notes && (
                <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  {q.notes}
                </div>
              )}

              {/* Inline accept button */}
              {!isRemoved && (
                <Button
                  size="sm"
                  className={cn(
                    'w-full h-8 text-xs gap-1.5 mt-1',
                    isAccepted
                      ? 'bg-muted text-muted-foreground hover:bg-muted border border-border shadow-none'
                      : 'bg-gradient-to-r from-emerald-500 to-cyan-600 text-white hover:opacity-90 border-0 shadow-sm',
                  )}
                  onClick={() => onAccept(q.id)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isAccepted
                    ? 'Aceita - clique para desfazer'
                    : 'Aceitar esta questão'}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Review screen
══════════════════════════════════════════════════════════════════════════════ */

function ReviewScreen({
  open,
  questions,
  examInfo,
  sharedTexts,
  saving,
  onAccept,
  onAcceptAll,
  onUpdate,
  onRemove,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  questions: ExtractedQuestion[];
  examInfo: { banca: string | null; year: string | null; cargo: string | null; orgao: string | null };
  sharedTexts: Record<string, string>;
  saving: boolean;
  onAccept: (id: string) => void;
  onAcceptAll: () => void;
  onUpdate: (id: string, patch: Partial<ExtractedQuestion>) => void;
  onRemove: (id: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const accepted = questions.filter(q => q.userStatus === 'accepted');
  const pending  = questions.filter(q => q.userStatus === 'pending');
  const removed  = questions.filter(q => q.userStatus === 'removed');

  return (
    <Dialog open={open} onOpenChange={v => !v && onCancel()}>
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-4xl max-h-[min(90vh,860px)] h-[min(90vh,860px)] flex flex-col p-0 gap-0 overflow-hidden"
        onInteractOutside={e => e.preventDefault()}
      >
        <DialogTitle className="sr-only">Revisão das questões extraídas</DialogTitle>
        {/* ── Header ── */}
        <div className="px-6 py-4 border-b border-border/60 shrink-0">
          <NexusHeading subtitle="Validação das questões extraídas" />

          {/* Exam metadata */}
          {(examInfo.banca || examInfo.cargo || examInfo.year || examInfo.orgao) && (
            <div className="flex flex-wrap gap-2 mt-3">
              {examInfo.banca  && <Badge variant="outline"    className="font-mono text-xs">{examInfo.banca}</Badge>}
              {examInfo.year   && <Badge variant="secondary"  className="text-xs">{examInfo.year}</Badge>}
              {examInfo.cargo  && <Badge variant="secondary"  className="text-xs">{examInfo.cargo}</Badge>}
              {examInfo.orgao  && <Badge variant="secondary"  className="text-xs">{examInfo.orgao}</Badge>}
            </div>
          )}
        </div>

        {/* ── Stats + batch actions ── */}
        <div className="px-6 py-3 border-b border-border/40 bg-muted/20 shrink-0 flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-4 text-xs text-muted-foreground flex-1 min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
              <span className="font-semibold text-foreground">{accepted.length}</span>
              <span>aceitas</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
              <span className="font-semibold text-foreground">{pending.length}</span>
              <span>pendentes</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-muted-foreground/40 inline-block" />
              <span className="font-semibold text-foreground">{removed.length}</span>
              <span>removidas</span>
            </span>
          </div>

          {pending.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5 shrink-0 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/20"
              onClick={onAcceptAll}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Aceitar todas ({pending.length})
            </Button>
          )}
        </div>

        {/* ── Questions list ── */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="px-6 py-4 space-y-3">
            {questions.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <Zap className="h-10 w-10 mx-auto mb-3 opacity-20" />
                <p className="text-sm">Nenhuma questão foi extraída.</p>
              </div>
            ) : (
              questions.map(q => (
                <QuestionCard
                  key={q.id}
                  q={q}
                  sharedTexts={sharedTexts}
                  onAccept={onAccept}
                  onUpdate={onUpdate}
                  onRemove={onRemove}
                />
              ))
            )}
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="px-6 py-4 border-t border-border/60 bg-muted/10 shrink-0 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-muted-foreground">
            {accepted.length > 0
              ? `${accepted.length} questão(ões) prontas para salvar no banco`
              : 'Aceite as questões que deseja salvar'}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onCancel} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={onConfirm}
              disabled={saving || accepted.length === 0}
              className="gap-2 bg-gradient-to-r from-cyan-500 to-violet-600 text-white hover:opacity-90 border-0 shadow-md shadow-cyan-500/20"
            >
              {saving
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <BookOpen className="h-4 w-4" />}
              {saving ? 'Salvando…' : `Salvar aceitas (${accepted.length})`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Error panel
══════════════════════════════════════════════════════════════════════════════ */

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="py-8 flex flex-col items-center gap-5 text-center">
      <div className="h-14 w-14 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <AlertCircle className="h-7 w-7 text-destructive" />
      </div>
      <div className="space-y-1 max-w-xs">
        <p className="font-semibold text-sm">Erro no processamento</p>
        <p className="text-xs text-muted-foreground leading-relaxed">{message}</p>
      </div>
      <Button size="sm" variant="outline" onClick={onRetry} className="gap-2">
        <RotateCcw className="h-3.5 w-3.5" />
        Tentar novamente
      </Button>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Main dialog - orchestrator
══════════════════════════════════════════════════════════════════════════════ */

export function CreateQuestionWithAiDialog({ onSuccess }: { onSuccess?: () => void } = {}) {
  const [open,          setOpen]          = useState(false);
  const [step,          setStep]          = useState<Step>('upload');
  const [examFile,      setExamFile]      = useState<File | null>(null);
  const [gabaritoFile,  setGabaritoFile]  = useState<File | null>(null);
  const [jobId,         setJobId]         = useState<string | null>(null);
  const [progress,      setProgress]      = useState(0);
  const [message,       setMessage]       = useState('');
  const [errorMessage,  setErrorMessage]  = useState('');
  const [questions,     setQuestions]     = useState<ExtractedQuestion[]>([]);
  const [examInfo,      setExamInfo]      = useState<{
    banca: string | null; year: string | null; cargo: string | null; orgao: string | null;
  }>({ banca: null, year: null, cargo: null, orgao: null });
  const [sharedTexts,   setSharedTexts]   = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = () => {
    setStep('upload');
    setExamFile(null);
    setGabaritoFile(null);
    setJobId(null);
    setProgress(0);
    setMessage('');
    setErrorMessage('');
    setQuestions([]);
    setSharedTexts({});
    setSaving(false);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  /* Poll job status */
  useEffect(() => {
    if (!jobId || step !== 'processing') return;

    pollRef.current = setInterval(async () => {
      try {
        const res  = await fetch(
          `${API}/simulados/questions/ai/import/${jobId}/status/`,
          { credentials: 'include' },
        );
        const data: JobStatus = await res.json();

        setProgress(data.progress);
        setMessage(data.message);

        if (data.status === 'done' && data.result) {
          clearInterval(pollRef.current!);
          pollRef.current = null;
          setQuestions(
            data.result.questions.map(q => ({
              ...q,
              status: q.status as 'ok' | 'review',
              userStatus: (q.is_duplicate ? 'removed' : 'pending') as 'pending' | 'removed',
            })),
          );
          setExamInfo(data.result.exam_info);
          setSharedTexts(data.result.shared_texts ?? {});
          setStep('review');
        } else if (data.status === 'error') {
          clearInterval(pollRef.current!);
          pollRef.current = null;
          setErrorMessage(data.error ?? data.message ?? 'Erro desconhecido.');
          setStep('error');
        }
      } catch {
        /* keep polling silently */
      }
    }, 1500);

    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [jobId, step, toast]);

  /* Start extraction */
  const handleGenerate = async () => {
    if (!examFile) {
      toast.error('Selecione o arquivo da prova.');
      return;
    }

    const form = new FormData();
    form.append('exam', examFile);
    if (gabaritoFile) form.append('gabarito', gabaritoFile);

    try {
      setStep('processing');
      setProgress(0);
      setMessage('Enviando arquivos para o Nexus AI...');

      const res = await fetch(`${API}/simulados/questions/ai/import/`, {
        method: 'POST',
        credentials: 'include',
        body: form,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao iniciar processamento.');
      }

      const { job_id } = await res.json();
      setJobId(job_id);
    } catch (err: any) {
      setErrorMessage(err.message ?? 'Erro ao conectar com o servidor.');
      setStep('error');
    }
  };

  /* Question handlers */
  const handleAccept = (id: string) =>
    setQuestions(prev =>
      prev.map(q =>
        q.id === id
          ? { ...q, userStatus: q.userStatus === 'accepted' ? 'pending' : 'accepted' }
          : q,
      ),
    );

  const handleAcceptAll = () =>
    setQuestions(prev =>
      prev.map(q => q.userStatus === 'pending' ? { ...q, userStatus: 'accepted' as const } : q),
    );

  const handleUpdate = (id: string, patch: Partial<ExtractedQuestion>) =>
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, ...patch } : q));

  const handleRemove = (id: string) =>
    setQuestions(prev =>
      prev.map(q =>
        q.id === id
          ? { ...q, userStatus: q.userStatus === 'removed' ? 'pending' : 'removed' }
          : q,
      ),
    );

  /* Save accepted questions */
  const handleConfirm = async () => {
    const toSave = questions.filter(q => q.userStatus === 'accepted');
    if (toSave.length === 0) {
      toast.error('Aceite pelo menos uma questão antes de salvar.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API}/simulados/questions/ai/confirm/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: toSave, job_id: jobId }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao salvar perguntas.');
      }

      const data = await res.json();

      // Classifica erros: duplicatas vs. outros
      const allErrors: { number: number; error: string }[] = data.errors ?? [];
      const duplicates = allErrors.filter((e) =>
        e.error?.toLowerCase().includes('duplicad') || e.error?.toLowerCase().includes('já existe'),
      );
      const otherErrors = allErrors.filter((e) =>
        !e.error?.toLowerCase().includes('duplicad') && !e.error?.toLowerCase().includes('já existe'),
      );

      if (data.saved_count > 0) {
        toast.success(
          `${data.saved_count} pergunta(s) salva(s) com sucesso!`,
          duplicates.length > 0
            ? { description: `${duplicates.length} questão(ões) já existiam no banco e foram ignoradas.` }
            : undefined,
        );
      } else if (duplicates.length > 0 && data.saved_count === 0) {
        toast.warning('Nenhuma questão nova', {
          description: `Todas as ${duplicates.length} questão(ões) já existem no banco.`,
        });
      }

      if (otherErrors.length > 0) {
        toast.error(`${otherErrors.length} erro(s) inesperado(s)`, {
          description: otherErrors.map((e) => `Q${e.number}: ${e.error}`).join(' · '),
        });
      }

      setOpen(false);
      reset();
      onSuccess?.();
    } catch (err: any) {
      toast.error('Erro ao salvar', { description: err.message });
    } finally {
      setSaving(false);
    }
  };

  /* ── Render ── */
  return (
    <>
      {/* Trigger */}
      <Button
        className="gap-2 bg-gradient-to-r from-primary to-accent hover:opacity-90 text-white border-0 shadow-md hover:shadow-lg transition-all"
        onClick={() => setOpen(true)}
      >
        <Brain className="h-4 w-4" />
        Criar Pergunta com IA
      </Button>

      {/* Upload / Processing dialog */}
      <Dialog open={open && step !== 'review'} onOpenChange={handleOpenChange}>
        <DialogContent
          className="w-[calc(100vw-2rem)] max-w-[780px] p-0 gap-0 flex flex-col max-h-[min(calc(100vh-2rem),820px)] overflow-hidden"
          onInteractOutside={e => e.preventDefault()}
        >
          {/* Título acessível (oculto visualmente) */}
          <DialogTitle className="sr-only">
            {step === 'upload' ? 'Criar Pergunta com IA' : step === 'processing' ? 'Processando…' : 'Erro no processamento'}
          </DialogTitle>

          {/* Header - só no step de upload */}
          {step === 'upload' && (
            <div className="px-6 pt-6 pb-4 border-b border-border/60 shrink-0">
              <NexusHeading subtitle="Extração inteligente de questões" />
              <p className="text-sm text-muted-foreground mt-2">
                Envie a prova e, opcionalmente, o gabarito. O Nexus AI extrai e
                estrutura todas as questões automaticamente.
              </p>
            </div>
          )}

          {/* Content */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            {step === 'upload' ? (
              <div className="p-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* Left: highlights */}
                  <div className="space-y-4">
                    <div className="rounded-xl border border-cyan-100 dark:border-cyan-900/40 bg-cyan-50/50 dark:bg-cyan-950/10 p-4">
                      <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300 uppercase tracking-wide mb-3">
                        Como funciona
                      </p>
                      <ol className="space-y-2.5 text-sm text-muted-foreground">
                        {[
                          'Envie a prova em PDF, DOCX ou imagem',
                          'Nexus AI extrai e estrutura as questões',
                          'Revise e aceite as questões extraídas',
                          'Salve no banco com um clique',
                        ].map((txt, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <span className="shrink-0 h-5 w-5 rounded-full bg-cyan-100 dark:bg-cyan-900/40 text-cyan-700 dark:text-cyan-400 text-[10px] font-bold flex items-center justify-center mt-px">
                              {i + 1}
                            </span>
                            {txt}
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/20 p-4">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                        Formatos suportados
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {['pdf', 'docx', 'png', 'jpg', 'xlsx', 'csv'].map(fmt => (
                          <span
                            key={fmt}
                            className="text-xs px-2 py-0.5 rounded bg-background border border-border font-mono text-muted-foreground"
                          >
                            .{fmt}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right: file zones */}
                  <div className="space-y-4">
                    <FileDropZone
                      id="nexus-exam"
                      label="Prova"
                      accept=".pdf,.docx,.doc,.png,.jpg,.jpeg,.webp"
                      required
                      hint="PDF, DOCX ou imagem"
                      file={examFile}
                      onChange={setExamFile}
                    />
                    <FileDropZone
                      id="nexus-gabarito"
                      label="Gabarito"
                      accept=".pdf,.docx,.doc,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv"
                      hint="Sem gabarito: o Nexus AI identifica as respostas automaticamente"
                      file={gabaritoFile}
                      onChange={setGabaritoFile}
                    />
                  </div>
                </div>
              </div>
            ) : step === 'error' ? (
              <ErrorPanel
                message={errorMessage}
                onRetry={() => { setStep('upload'); setErrorMessage(''); }}
              />
            ) : (
              <ProcessingPanel progress={progress} message={message} />
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-border/60 shrink-0 flex items-center justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              Cancelar
            </Button>
            {step === 'upload' && (
              <Button
                onClick={handleGenerate}
                disabled={!examFile}
                className="gap-2 bg-gradient-to-r from-primary to-accent text-white hover:opacity-90 border-0 shadow-md"
              >
                <Sparkles className="h-4 w-4" />
                Iniciar Extração
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Review screen */}
      {step === 'review' && (
        <ReviewScreen
          open
          questions={questions}
          examInfo={examInfo}
          sharedTexts={sharedTexts}
          saving={saving}
          onAccept={handleAccept}
          onAcceptAll={handleAcceptAll}
          onUpdate={handleUpdate}
          onRemove={handleRemove}
          onConfirm={handleConfirm}
          onCancel={() => handleOpenChange(false)}
        />
      )}
    </>
  );
}
