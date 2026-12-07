'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Dialog, DialogContent, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  ArrowLeft, ArrowRight, Brain, Check, CheckCircle2, AlertCircle,
  Copy, Mail, FileText, BookOpen, ClipboardCheck,
  Share2, Loader2, X, Plus, Building2, Tag, HelpCircle,
  ChevronUp, ChevronDown, Trophy, GripVertical,
  MapPin, Globe, Map, ChevronsUpDown, Trash2,
  Lock, Globe2, CalendarOff, Infinity, Calendar, Clock, Minus,
} from 'lucide-react';

import { API } from '@/lib/api';
const IBGE_URL = 'https://servicodados.ibge.gov.br/api/v1/localidades';

/* ── Types ── */
interface CatalogItem   { id: string; name: string; sigla?: string | null }
interface DisciplineRow { id: string; name: string; question_count: number }
interface IBGEState     { id: number; sigla: string; nome: string }
interface InviteRow     { id: string; email: string; status: string }

interface LocalityRow {
  _id:                 string;
  state_code:          string;
  state_name:          string;
  city_name:           string;
  immediate_vacancies: number;
  reserve_vacancies:   number;
}

/* ── Tiebreak criteria pool ── */
const TIEBREAK_POOL = [
  { key: 'maior_idade',     label: 'Maior Idade',               description: 'Candidato mais velho tem prioridade' },
  { key: 'mesario',         label: 'Mesário',                   description: 'Ser mesário eleitoral' },
  { key: 'jurado',          label: 'Jurado',                    description: 'Ser jurado do Tribunal do Júri' },
  { key: 'servico_militar', label: 'Serviço Militar',           description: 'Ter prestado serviço militar' },
  { key: 'maior_titulacao', label: 'Maior Titulação Acadêmica', description: 'Candidato com maior grau de instrução' },
] as const;
type TiebreakKey = typeof TIEBREAK_POOL[number]['key'];

/* ── Steps ── */
const STEPS = [
  { id: 1, label: 'Informações',  icon: FileText       },
  { id: 2, label: 'Tipo e Banca', icon: Building2      },
  { id: 3, label: 'Disciplinas',  icon: BookOpen       },
  { id: 4, label: 'Desempate',    icon: Trophy         },
  { id: 5, label: 'Localidades',  icon: MapPin         },
  { id: 6, label: 'Revisão',      icon: ClipboardCheck },
  { id: 7, label: 'Concluído',    icon: CheckCircle2   },
] as const;

/* ── Helpers ── */
function scopeLabel(loc: LocalityRow) {
  if (!loc.state_code) return 'Nacional';
  if (!loc.city_name)  return 'Estadual';
  return 'Municipal';
}
function scopeIcon(loc: LocalityRow) {
  if (!loc.state_code) return Globe;
  if (!loc.city_name)  return Map;
  return MapPin;
}
function scopeColor(loc: LocalityRow) {
  if (!loc.state_code) return 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400';
  if (!loc.city_name)  return 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400';
  return 'bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400';
}

/* ── SummaryRow ── */
function SummaryRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <span className="text-[11px] text-muted-foreground uppercase tracking-wide font-medium shrink-0">{label}</span>
      <span className={cn('text-sm text-right truncate', mono && 'font-mono font-bold text-primary')}>{value}</span>
    </div>
  );
}

/* ── CityCombobox ── */
function CityCombobox({ cities, value, onChange, disabled, loading }: {
  cities:   string[];
  value:    string;
  onChange: (v: string) => void;
  disabled: boolean;
  loading:  boolean;
}) {
  const [open,   setOpen]   = useState(false);
  const [search, setSearch] = useState('');

  const filtered = useMemo(
    () => cities.filter(c => !search || c.toLowerCase().includes(search.toLowerCase())),
    [cities, search],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline" role="combobox"
          disabled={disabled || loading}
          className="w-full justify-between font-normal h-9 text-sm"
        >
          <span className={cn('truncate', !value && 'text-muted-foreground')}>
            {loading ? 'Carregando cidades...' : value || 'Selecionar cidade (opcional)...'}
          </span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 ml-2 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="p-0 w-[min(320px,calc(100vw-32px))]"
        align="start"
        sideOffset={4}
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Buscar cidade..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="max-h-[200px]">
            <CommandEmpty>Nenhuma cidade encontrada.</CommandEmpty>
            <CommandGroup>
              {value && (
                <CommandItem
                  value=""
                  onSelect={() => { onChange(''); setOpen(false); setSearch(''); }}
                >
                  <X className="h-4 w-4 mr-2 text-muted-foreground" />
                  <span className="text-muted-foreground">Limpar seleção</span>
                </CommandItem>
              )}
              {filtered.map(city => (
                <CommandItem
                  key={city}
                  value={city}
                  onSelect={() => { onChange(city); setOpen(false); setSearch(''); }}
                >
                  <Check className={cn('h-4 w-4 mr-2 shrink-0', value === city ? 'opacity-100' : 'opacity-0')} />
                  {city}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ── Stepper (labels always visible) ── */
function Stepper({ current, maxVisited, onStepClick }: {
  current:     number;
  maxVisited:  number;
  onStepClick: (id: number) => void;
}) {
  return (
    <div className="w-full">
      <div className="flex items-start">
        {STEPS.map((step, idx) => {
          const done      = current > step.id;
          const active    = current === step.id;
          const visited   = step.id <= maxVisited;
          const clickable = visited && step.id !== current;
          const Icon      = step.icon;
          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                onClick={() => clickable && onStepClick(step.id)}
                disabled={!clickable}
                className={cn(
                  'flex flex-col items-center gap-1 flex-1 min-w-0 group',
                  clickable ? 'cursor-pointer' : 'cursor-default',
                )}
              >
                {/* Circle */}
                <div className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center border-2 shrink-0 transition-all duration-200',
                  done    ? 'bg-primary border-primary text-primary-foreground shadow-sm'
                  : active ? 'border-primary bg-primary/10 text-primary shadow-sm ring-2 ring-primary/20'
                  :          'border-border bg-muted text-muted-foreground',
                  clickable && 'group-hover:scale-110 group-hover:border-primary/60 group-hover:shadow-md',
                )}>
                  {done
                    ? <Check className="h-3 w-3" />
                    : <Icon className="h-3 w-3" />
                  }
                </div>
                {/* Label */}
                <span className={cn(
                  'text-[9px] leading-none text-center w-full px-0.5 truncate transition-colors',
                  active  ? 'text-primary font-semibold'
                  : done  ? 'text-muted-foreground font-medium'
                  : visited ? 'text-muted-foreground/70'
                  :         'text-muted-foreground/40',
                )}>
                  {step.label}
                </span>
              </button>
              {idx < STEPS.length - 1 && (
                <div
                  className={cn(
                    'h-0.5 shrink-0 w-3 sm:w-5 mt-3.5 mx-0.5 transition-colors duration-300',
                    done ? 'bg-primary' : 'bg-border',
                  )}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════ */
export default function QuizCreate() {
  const router   = useRouter();
  const { user } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Criar Simulado'; }, []);

  const [step,       setStep]       = useState(1);
  const [maxVisited, setMaxVisited] = useState(1);

  /* ── Catalogs ── */
  const [natures,     setNatures]     = useState<CatalogItem[]>([]);
  const [bancas,      setBancas]      = useState<CatalogItem[]>([]);
  const [disciplines, setDisciplines] = useState<CatalogItem[]>([]);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/simulados/catalog/natures/`,     { credentials: 'include' }).then(r => r.json()),
      fetch(`${API}/simulados/catalog/bancas/`,      { credentials: 'include' }).then(r => r.json()),
      fetch(`${API}/simulados/catalog/disciplines/`, { credentials: 'include' }).then(r => r.json()),
    ]).then(([n, b, d]) => {
      setNatures(Array.isArray(n) ? n : []);
      setBancas(Array.isArray(b) ? b : []);
      setDisciplines(Array.isArray(d) ? d : []);
    }).catch(() => {});
  }, []);

  /* ── Step 1: Informações ── */
  const [title,           setTitle]           = useState('');
  const [startDate,        setStartDate]        = useState('');
  const [endDate,          setEndDate]          = useState('');
  const [isIndeterminate,  setIsIndeterminate]  = useState(false);
  const [allowedAttempts,  setAllowedAttempts]  = useState('1');
  const [isInfiniteAttempts, setIsInfiniteAttempts] = useState(true);
  const [cargo,           setCargo]           = useState('');
  const [orgao,           setOrgao]           = useState('');
  const [edital,          setEdital]          = useState('');
  const [visibility,      setVisibility]      = useState<'public' | 'private'>('public');
  const [description,      setDescription]     = useState('');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState('');
  const [isNoTimeLimit,    setIsNoTimeLimit]    = useState(true);
  const [scoringMode,      setScoringMode]      = useState<'standard' | 'negative'>('standard');
  const [maxParticipants,  setMaxParticipants]  = useState('');

  /* ── Invites (step 7) ── */
  const [invites,       setInvites]       = useState<InviteRow[]>([]);
  const [inviteEmail,   setInviteEmail]   = useState('');
  const [inviteSending, setInviteSending] = useState(false);

  /* ── Step 2: Tipo + Banca ── */
  const [natureId, setNatureId] = useState('');
  const [bancaId,  setBancaId]  = useState('');

  /* ── Step 3: Disciplinas ── */
  const [selectedDiscs, setSelectedDiscs] = useState<DisciplineRow[]>([]);

  const availableDiscs = disciplines.filter(d => !selectedDiscs.some(s => s.id === d.id));

  const [discSearch,        setDiscSearch]        = useState('');
  const [discAvailability,  setDiscAvailability]  = useState<Record<string, number>>({});
  const [loadingDiscCounts, setLoadingDiscCounts] = useState(false);

  const filteredAvailableDiscs = useMemo(
    () => availableDiscs.filter(d => !discSearch || d.name.toLowerCase().includes(discSearch.toLowerCase())),
    [availableDiscs, discSearch],
  );

  const toggleDisc = (item: CatalogItem) => {
    const isSelected = selectedDiscs.some(s => s.id === item.id);
    if (isSelected) {
      setSelectedDiscs(prev => prev.filter(d => d.id !== item.id));
    } else {
      setSelectedDiscs(prev => [...prev, { id: item.id, name: item.name, question_count: 1 }]);
    }
  };
  const updateDiscCount = (id: string, count: number) =>
    setSelectedDiscs(prev => prev.map(d => d.id === id ? { ...d, question_count: Math.max(1, count) } : d));
  const removeDisc = (id: string) =>
    setSelectedDiscs(prev => prev.filter(d => d.id !== id));
  const totalQuestions = selectedDiscs.reduce((s, d) => s + d.question_count, 0);

  /* ── Step 4: Tiebreak ── */
  const [tiebreakCriteria, setTiebreakCriteria] = useState<TiebreakKey[]>([]);
  const availableCriteria = TIEBREAK_POOL.filter(c => !tiebreakCriteria.includes(c.key));
  const addCriterion    = (key: TiebreakKey) => setTiebreakCriteria(prev => [...prev, key]);
  const removeCriterion = (key: TiebreakKey) => setTiebreakCriteria(prev => prev.filter(k => k !== key));
  const moveCriterion   = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= tiebreakCriteria.length) return;
    setTiebreakCriteria(prev => {
      const arr = [...prev];
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      return arr;
    });
  };

  /* ── Step 5: Localidades ── */
  const [localities,    setLocalities]    = useState<LocalityRow[]>([]);
  const [ibgeStates,    setIbgeStates]    = useState<IBGEState[]>([]);
  const [ibgeLoading,   setIbgeLoading]   = useState(false);
  const [citiesMap,     setCitiesMap]     = useState<Record<string, string[]>>({});
  const [citiesLoading, setCitiesLoading] = useState(false);

  const [locStateCode, setLocStateCode] = useState('');
  const [locStateName, setLocStateName] = useState('');
  const [locCity,      setLocCity]      = useState('');
  const [locImmediate, setLocImmediate] = useState('');
  const [locReserve,   setLocReserve]   = useState('');
  const [locError,     setLocError]     = useState('');

  useEffect(() => {
    if (step !== 3 || !natureId || !bancaId || disciplines.length === 0) return;
    setLoadingDiscCounts(true);
    fetch(`${API}/simulados/validate/`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nature:      natureId,
        banca:       bancaId,
        disciplines: disciplines.map(d => ({ discipline_id: d.id, question_count: 1 })),
      }),
    })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        const map: Record<string, number> = {};
        if (Array.isArray(data.disciplines)) {
          data.disciplines.forEach((d: { discipline_id: string; available: number }) => {
            map[d.discipline_id] = d.available;
          });
        }
        setDiscAvailability(map);
      })
      .catch(() => {})
      .finally(() => setLoadingDiscCounts(false));
  }, [step, natureId, bancaId, disciplines]);

  useEffect(() => {
    setIbgeLoading(true);
    fetch(`${IBGE_URL}/estados?orderBy=nome`)
      .then(r => r.json())
      .then((data: IBGEState[]) => setIbgeStates(data))
      .catch(() => {})
      .finally(() => setIbgeLoading(false));
  }, []);

  const loadCities = useCallback(async (sigla: string) => {
    if (!sigla || citiesMap[sigla]) return;
    setCitiesLoading(true);
    try {
      const res  = await fetch(`${IBGE_URL}/estados/${sigla}/municipios?orderBy=nome`);
      const data = await res.json();
      const names: string[] = data.map((m: { nome: string }) => m.nome);
      setCitiesMap(prev => ({ ...prev, [sigla]: names }));
    } catch {}
    finally { setCitiesLoading(false); }
  }, [citiesMap]);

  const handleStateChange = (sigla: string) => {
    const realSigla = sigla === '__none__' ? '' : sigla;
    const state = ibgeStates.find(s => s.sigla === realSigla);
    setLocStateCode(realSigla);
    setLocStateName(state?.nome ?? '');
    setLocCity('');
    setLocError('');
    if (realSigla) loadCities(realSigla);
  };

  const currentCities = locStateCode ? (citiesMap[locStateCode] ?? []) : [];

  const addLocality = () => {
    setLocError('');
    const imm = parseInt(locImmediate, 10);
    const res = locReserve === '' ? 0 : parseInt(locReserve, 10);
    if (isNaN(imm) || imm < 0) { setLocError('Vagas imediatas deve ser um número ≥ 0.'); return; }
    if (locReserve !== '' && (isNaN(res) || res < 0)) { setLocError('Cadastro reserva deve ser um número ≥ 0.'); return; }

    const dup = localities.some(l =>
      l.state_code === locStateCode &&
      l.city_name  === locCity,
    );
    if (dup) { setLocError('Esta localidade já foi adicionada.'); return; }

    const newLoc: LocalityRow = {
      _id:                 Math.random().toString(36).slice(2),
      state_code:          locStateCode,
      state_name:          locStateName,
      city_name:           locCity,
      immediate_vacancies: imm,
      reserve_vacancies:   res,
    };
    setLocalities(prev => {
      const next = [...prev, newLoc];
      return next.sort((a, b) => {
        if (a.state_name < b.state_name) return -1;
        if (a.state_name > b.state_name) return 1;
        if (a.city_name  < b.city_name)  return -1;
        if (a.city_name  > b.city_name)  return 1;
        return 0;
      });
    });
    setLocStateCode(''); setLocStateName(''); setLocCity('');
    setLocImmediate(''); setLocReserve('');
  };

  const removeLocality = (id: string) =>
    setLocalities(prev => prev.filter(l => l._id !== id));

  const totalImmediate = localities.reduce((s, l) => s + l.immediate_vacancies, 0);
  const totalReserve   = localities.reduce((s, l) => s + l.reserve_vacancies,   0);
  const totalVacancies = totalImmediate + totalReserve;

  /* ── Step 6: Validate ── */
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<{
    valid: boolean;
    disciplines: { discipline: string; available: number; required: number; ok: boolean }[];
  } | null>(null);

  const runValidation = useCallback(async () => {
    setValidating(true);
    setValidation(null);
    try {
      const res = await fetch(`${API}/simulados/validate/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nature:      natureId,
          banca:       bancaId,
          disciplines: selectedDiscs.map(d => ({ discipline_id: d.id, question_count: d.question_count })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error('Erro ao validar', { description: err.detail ?? 'Verifique os dados do simulado.' });
        return;
      }
      setValidation(await res.json());
    } catch {
      toast.error('Erro ao validar disponibilidade de perguntas');
    } finally {
      setValidating(false);
    }
  }, [natureId, bancaId, selectedDiscs]);

  /* ── Step 7: Created quiz ── */
  const [createdQuiz, setCreatedQuiz] = useState<{ id: string; share_url: string | null; quiz_number: number | null } | null>(null);
  const [submitting,  setSubmitting]  = useState(false);
  const [linkCopied,  setLinkCopied]  = useState(false);
  const [selectedCota, setSelectedCota] = useState<'immediate' | 'reserve' | null>(null);

  /* ── Errors ── */
  const [errors, setErrors] = useState<Record<string, string>>({});

  /* ── Per-step validation ── */
  const validateStep = (s: number): boolean => {
    const errs: Record<string, string> = {};
    if (s === 1) {
      if (!title.trim() || title.trim().length < 3) errs.title = 'Mínimo 3 caracteres.';
      if (!startDate) errs.startDate = 'Hora de início é obrigatória.';
      if (!isIndeterminate && !endDate) errs.endDate = 'Hora de término é obrigatória.';
      if (!isIndeterminate && startDate && endDate && endDate <= startDate) errs.endDate = 'Término deve ser após o início.';
      if (!isInfiniteAttempts) {
        const att = parseInt(allowedAttempts, 10);
        if (isNaN(att) || att < 1) errs.allowedAttempts = 'Informe ao menos 1 tentativa.';
      }
    }
    if (s === 2) {
      if (!natureId) errs.nature = 'Selecione o tipo do simulado.';
      if (!bancaId)  errs.banca  = 'Selecione a banca.';
      if (!cargo.trim()) errs.cargo = 'Informe o cargo.';
      if (!orgao.trim()) errs.orgao = 'Informe o órgão.';
    }
    if (s === 3) {
      if (selectedDiscs.length === 0) {
        errs.disciplines = 'Adicione ao menos uma disciplina.';
      } else if (Object.keys(discAvailability).length > 0) {
        for (const d of selectedDiscs) {
          const avail = discAvailability[d.id];
          if (avail !== undefined && d.question_count > avail) {
            errs.disciplines = `"${d.name}" possui apenas ${avail} questão(ões) disponível(eis). Reduza a quantidade.`;
            break;
          }
        }
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  /* ── Navigation ── */
  const goNext = async () => {
    if (!validateStep(step)) return;
    const next = Math.min(step + 1, STEPS.length);
    setMaxVisited(v => Math.max(v, next));
    if (step === 5) {
      setStep(6);
      await runValidation();
      return;
    }
    setStep(next);
  };

  const goBack = () => {
    setErrors({});
    setStep(s => Math.max(s - 1, 1));
  };

  const goToStep = (target: number) => {
    if (target === step || target > maxVisited) return;
    setErrors({});
    setStep(target);
    if (target === 6 && !validation) runValidation();
  };

  /* ── Submit ── */
  const handleSubmit = async () => {
    if (!validation?.valid) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/simulados/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          status:            'published',
          nature:            natureId,
          banca:             bancaId,
          start_date:        startDate,
          end_date:          isIndeterminate ? null : endDate,
          is_indeterminate:  isIndeterminate,
          allowed_attempts:  isInfiniteAttempts ? null : parseInt(allowedAttempts, 10),
          cargo:              cargo.trim(),
          orgao:              orgao.trim(),
          edital:             edital.trim() || null,
          description:        description.trim(),
          time_limit_minutes: isNoTimeLimit ? null : (parseInt(timeLimitMinutes, 10) || null),
          scoring_mode:       scoringMode,
          max_participants:   maxParticipants ? (parseInt(maxParticipants, 10) || null) : null,
          visibility,
          tiebreak_criteria: tiebreakCriteria,
          disciplines:       selectedDiscs.map(d => ({ discipline_id: d.id, question_count: d.question_count })),
          localities:        localities.map(l => ({
            state_code:          l.state_code,
            state_name:          l.state_name,
            city_name:           l.city_name,
            immediate_vacancies: l.immediate_vacancies,
            reserve_vacancies:   l.reserve_vacancies,
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = err.detail
          ?? err.non_field_errors?.[0]
          ?? Object.values(err).flat().filter(Boolean)[0]
          ?? 'Erro ao criar o simulado.';
        throw new Error(String(msg));
      }
      const quiz = await res.json();
      setCreatedQuiz({ id: quiz.id, share_url: quiz.share_url, quiz_number: quiz.quiz_number ?? null });
      const fin = STEPS.length;
      setMaxVisited(fin);
      setStep(fin);
    } catch (err: unknown) {
      toast.error('Erro ao criar simulado', { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Share ── */
  const shareUrl = createdQuiz?.share_url
    ?? `${typeof window !== 'undefined' ? window.location.origin : ''}/simulados/${createdQuiz?.id}`;

  const copyLink = () => navigator.clipboard.writeText(shareUrl).then(() => {
    setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000);
  });
  const shareEmail = () => {
    const sub  = encodeURIComponent(`Simulado: ${title}`);
    const body = encodeURIComponent(`Participe do simulado "${title}"!\n\nAcesse: ${shareUrl}`);
    window.open(`mailto:?subject=${sub}&body=${body}`);
  };
  const shareWhatsApp = () =>
    window.open(`https://wa.me/?text=${encodeURIComponent(`Participe do simulado *${title}*!\nAcesse: ${shareUrl}`)}`, '_blank');

  const sendInvite = async () => {
    if (!createdQuiz || !inviteEmail.trim()) return;
    setInviteSending(true);
    try {
      const res = await fetch(`${API}/simulados/${createdQuiz.id}/invites/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim().toLowerCase() }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.detail ?? 'Erro ao enviar convite.');
        return;
      }
      const inv = await res.json();
      setInvites(prev => [inv, ...prev.filter(i => i.id !== inv.id)]);
      setInviteEmail('');
      toast.success('Convite enviado!', { description: `E-mail enviado para ${inv.email}` });
    } catch {
      toast.error('Erro ao enviar convite.');
    } finally {
      setInviteSending(false);
    }
  };

  const revokeInvite = async (inviteId: string) => {
    if (!createdQuiz) return;
    try {
      await fetch(`${API}/simulados/${createdQuiz.id}/invites/${inviteId}/`, {
        method: 'DELETE', credentials: 'include',
      });
      setInvites(prev => prev.filter(i => i.id !== inviteId));
    } catch {
      toast.error('Erro ao revogar convite.');
    }
  };

  const handleClose = (open: boolean) => { if (!open) router.back(); };

  /* ── Catalog helpers ── */
  const natureName = natures.find(n => n.id === natureId)?.name ?? '';
  const bancaObj   = bancas.find(b => b.id === bancaId);
  const bancaLabel = bancaObj ? (bancaObj.sigla ? `${bancaObj.sigla} - ${bancaObj.name}` : bancaObj.name) : '';

  /* ── Unused var suppression ── */
  void user;

  /* ── Panel label helper ── */
  const panelLabel = (text: string, count?: number) => (
    <div className="flex items-center justify-between mb-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{text}</p>
      {count !== undefined && (
        <Badge variant="secondary" className="font-mono text-xs h-5 px-1.5">{count}</Badge>
      )}
    </div>
  );

  /* ════════════════════ RENDER ════════════════════ */
  return (
    <Layout>
      <Dialog open onOpenChange={handleClose}>
        <DialogContent className={cn(
          'w-full flex flex-col gap-0 p-0 overflow-hidden',
          'h-[100dvh] rounded-none',
          'sm:rounded-xl sm:h-auto sm:max-h-[92vh]',
          'sm:max-w-2xl md:max-w-4xl lg:max-w-5xl',
          '[&>button:last-child]:top-4 [&>button:last-child]:right-4',
        )}>

          {/* ── Header ── */}
          <div className="shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-4 border-b border-border/60 bg-muted/10">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shrink-0 mt-0.5">
                <Brain className="w-4 h-4 text-primary-foreground" />
              </div>
              <div className="flex-1 min-w-0 pr-8">
                <DialogTitle className="text-lg font-bold leading-tight">Criar Novo Simulado</DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Preencha as informações abaixo para criar e publicar um quiz.
                </p>
              </div>
            </div>
            <Stepper current={step} maxVisited={maxVisited} onStepClick={goToStep} />
          </div>

          {/* ── Body ── */}
          <div className="flex-1 overflow-y-auto min-h-0">
            <div className="px-4 sm:px-6 py-5">

              {/* ══ STEP 1: Informações ══ */}
              {step === 1 && (
                <div className="space-y-3">

                  {/* ── Bloco: Nome ── */}
                  <div className="bg-muted/40 rounded-xl border border-border/50 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                        <FileText className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <span className="text-sm font-semibold">Identificação</span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Input
                          id="title"
                          placeholder="Ex: Simulado CESPE 2024"
                          value={title}
                          maxLength={200}
                          onChange={e => { setTitle(e.target.value); setErrors(er => ({ ...er, title: '' })); }}
                          className={cn(
                            'h-11 text-base pr-16 bg-background',
                            errors.title && 'border-destructive focus-visible:ring-destructive',
                          )}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums pointer-events-none select-none">
                          {title.length}/200
                        </span>
                      </div>
                      {errors.title && (
                        <p className="text-xs text-destructive flex items-center gap-1">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.title}
                        </p>
                      )}
                    </div>

                    {/* Descrição */}
                    <div className="space-y-1.5">
                      <Label htmlFor="description" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Descrição <span className="font-normal text-muted-foreground/60">(opcional)</span>
                      </Label>
                      <Textarea
                        id="description"
                        placeholder="Breve descrição do simulado..."
                        value={description}
                        maxLength={200}
                        rows={2}
                        onChange={e => setDescription(e.target.value)}
                        className="resize-none bg-background text-sm"
                      />
                      <div className="flex justify-end">
                        <span className="text-xs text-muted-foreground tabular-nums">{description.length}/200</span>
                      </div>
                    </div>
                  </div>

                  {/* ── Bloco: Período ── */}
                  <div className="bg-muted/40 rounded-xl border border-border/50 p-4 space-y-3">
                    {/* Card header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                          <Calendar className="h-3.5 w-3.5 text-primary" />
                        </div>
                        <span className="text-sm font-semibold">Período</span>
                      </div>
                      <Label
                        htmlFor="isIndeterminate"
                        className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground select-none"
                      >
                        <Switch
                          id="isIndeterminate"
                          checked={isIndeterminate}
                          onCheckedChange={v => { setIsIndeterminate(v); if (v) setErrors(er => ({ ...er, endDate: '' })); }}
                        />
                        <Infinity className="h-3 w-3" />
                        Indeterminado
                      </Label>
                    </div>

                    {/* Campos em grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Início */}
                      <div className="space-y-1.5">
                        <Label htmlFor="startDate" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          Início <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="startDate"
                          type="datetime-local"
                          value={startDate}
                          onChange={e => { setStartDate(e.target.value); setErrors(er => ({ ...er, startDate: '', endDate: '' })); }}
                          className={cn('h-9 bg-background', errors.startDate && 'border-destructive focus-visible:ring-destructive')}
                        />
                        {errors.startDate && (
                          <p className="text-xs text-destructive flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.startDate}
                          </p>
                        )}
                      </div>

                      {/* Término */}
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="endDate"
                          className={cn(
                            'text-xs font-medium uppercase tracking-wide',
                            isIndeterminate ? 'text-muted-foreground/50' : 'text-muted-foreground',
                          )}
                        >
                          Término {!isIndeterminate && <span className="text-destructive">*</span>}
                        </Label>
                        {isIndeterminate ? (
                          <div className="h-9 flex items-center px-3 rounded-md border border-dashed border-primary/30 bg-primary/5 text-xs text-primary gap-1.5">
                            <Infinity className="h-3.5 w-3.5 shrink-0" />
                            Sem data de término definida
                          </div>
                        ) : (
                          <>
                            <Input
                              id="endDate"
                              type="datetime-local"
                              value={endDate}
                              onChange={e => { setEndDate(e.target.value); setErrors(er => ({ ...er, endDate: '' })); }}
                              className={cn('h-9 bg-background', errors.endDate && 'border-destructive focus-visible:ring-destructive')}
                            />
                            {errors.endDate && (
                              <p className="text-xs text-destructive flex items-center gap-1">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.endDate}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ── Bloco: Configurações ── */}
                  <div className="bg-muted/40 rounded-xl border border-border/50 p-4 space-y-3">
                    {/* Card header */}
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                        <Clock className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <span className="text-sm font-semibold">Configurações</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Tentativas */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor="allowedAttempts"
                            className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                          >
                            Tentativas {!isInfiniteAttempts && <span className="text-destructive">*</span>}
                          </Label>
                          <Label
                            htmlFor="isInfiniteAttempts"
                            className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground select-none"
                          >
                            <Switch
                              id="isInfiniteAttempts"
                              checked={isInfiniteAttempts}
                              onCheckedChange={v => { setIsInfiniteAttempts(v); setErrors(er => ({ ...er, allowedAttempts: '' })); }}
                            />
                            <Infinity className="h-3 w-3" />
                            Ilimitado
                          </Label>
                        </div>
                        {isInfiniteAttempts ? (
                          <div className="h-9 flex items-center px-3 rounded-md border border-dashed border-primary/30 bg-primary/5 text-xs text-primary gap-1.5">
                            <Infinity className="h-3.5 w-3.5 shrink-0" />Tentativas ilimitadas
                          </div>
                        ) : (
                          <>
                            <Input
                              id="allowedAttempts"
                              type="number"
                              min={1}
                              value={allowedAttempts}
                              onChange={e => { setAllowedAttempts(e.target.value); setErrors(er => ({ ...er, allowedAttempts: '' })); }}
                              className={cn('h-9 bg-background', errors.allowedAttempts && 'border-destructive focus-visible:ring-destructive')}
                            />
                            {errors.allowedAttempts
                              ? <p className="text-xs text-destructive flex items-center gap-1"><AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.allowedAttempts}</p>
                              : <p className="text-xs text-muted-foreground">Quantas vezes o candidato pode tentar.</p>
                            }
                          </>
                        )}
                      </div>

                      {/* Visibilidade */}
                      <div className="space-y-2">
                        <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          Visibilidade
                        </Label>
                        <div className="flex rounded-lg border border-border overflow-hidden text-sm h-9">
                          <button
                            type="button"
                            onClick={() => setVisibility('public')}
                            className={cn(
                              'flex flex-1 items-center justify-center gap-1.5 px-3 transition-colors',
                              visibility === 'public'
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-background text-muted-foreground hover:bg-muted',
                            )}
                          >
                            <Globe2 className="h-3.5 w-3.5 shrink-0" />
                            Público
                          </button>
                          <button
                            type="button"
                            onClick={() => setVisibility('private')}
                            className={cn(
                              'flex flex-1 items-center justify-center gap-1.5 px-3 border-l border-border transition-colors',
                              visibility === 'private'
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-background text-muted-foreground hover:bg-muted',
                            )}
                          >
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            Privado
                          </button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {visibility === 'private' ? 'Apenas convidados podem participar.' : 'Qualquer pessoa pode participar.'}
                        </p>
                      </div>
                    </div>

                    {/* ── Tempo limite + Máx. participantes ── */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Tempo Limite */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="timeLimitMinutes" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Tempo Limite
                          </Label>
                          <Label htmlFor="isNoTimeLimit" className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground select-none">
                            <Switch id="isNoTimeLimit" checked={isNoTimeLimit} onCheckedChange={setIsNoTimeLimit} />
                            <Infinity className="h-3 w-3" />
                            Sem limite
                          </Label>
                        </div>
                        {isNoTimeLimit ? (
                          <div className="h-9 flex items-center px-3 rounded-md border border-dashed border-primary/30 bg-primary/5 text-xs text-primary gap-1.5">
                            <Infinity className="h-3.5 w-3.5 shrink-0" />Sem tempo limite
                          </div>
                        ) : (
                          <>
                            <Input
                              id="timeLimitMinutes"
                              type="number"
                              min={1}
                              placeholder="Ex: 180"
                              value={timeLimitMinutes}
                              onChange={e => setTimeLimitMinutes(e.target.value)}
                              className="h-9 bg-background"
                            />
                            <p className="text-xs text-muted-foreground">Minutos disponíveis por tentativa.</p>
                          </>
                        )}
                      </div>

                      {/* Máx. Participantes */}
                      <div className="space-y-2">
                        <Label htmlFor="maxParticipants" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          Máx. Participantes
                        </Label>
                        <Input
                          id="maxParticipants"
                          type="number"
                          min={1}
                          placeholder="Sem limite"
                          value={maxParticipants}
                          onChange={e => setMaxParticipants(e.target.value)}
                          className="h-9 bg-background"
                        />
                        <p className="text-xs text-muted-foreground">Deixe em branco para sem limite.</p>
                      </div>
                    </div>

                    {/* ── Pontuação ── */}
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Pontuação
                      </Label>
                      <div className="flex rounded-lg border border-border overflow-hidden text-sm h-9">
                        <button
                          type="button"
                          onClick={() => setScoringMode('standard')}
                          className={cn(
                            'flex flex-1 items-center justify-center gap-1.5 px-3 transition-colors',
                            scoringMode === 'standard'
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-background text-muted-foreground hover:bg-muted',
                          )}
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          Padrão
                        </button>
                        <button
                          type="button"
                          onClick={() => setScoringMode('negative')}
                          className={cn(
                            'flex flex-1 items-center justify-center gap-1.5 px-3 border-l border-border transition-colors',
                            scoringMode === 'negative'
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-background text-muted-foreground hover:bg-muted',
                          )}
                        >
                          <Minus className="h-3.5 w-3.5 shrink-0" />
                          Negativa (CESPE)
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {scoringMode === 'negative' ? 'Erros subtraem pontos (gabarito CESPE).' : 'Apenas acertos somam pontos.'}
                      </p>
                    </div>
                  </div>

                </div>
              )}

              {/* ══ STEP 2: Tipo + Banca ══ */}
              {step === 2 && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                      Tipo do Quiz <span className="text-destructive">*</span>
                    </Label>
                    <Select value={natureId} onValueChange={v => { setNatureId(v); setErrors(er => ({ ...er, nature: '' })); }}>
                      <SelectTrigger className={cn('h-10', errors.nature && 'border-destructive focus:ring-destructive')}>
                        <SelectValue placeholder="Selecione o tipo..." />
                      </SelectTrigger>
                      <SelectContent>
                        {natures.length === 0
                          ? <SelectItem value="__none__" disabled>Nenhum tipo cadastrado</SelectItem>
                          : natures.map(n => <SelectItem key={n.id} value={n.id}>{n.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {errors.nature && (
                      <p className="text-xs text-destructive flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.nature}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-medium flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                      Banca <span className="text-destructive">*</span>
                    </Label>
                    <Select value={bancaId} onValueChange={v => { setBancaId(v); setErrors(er => ({ ...er, banca: '' })); }}>
                      <SelectTrigger className={cn('h-10', errors.banca && 'border-destructive focus:ring-destructive')}>
                        <SelectValue placeholder="Selecione a banca..." />
                      </SelectTrigger>
                      <SelectContent>
                        {bancas.length === 0
                          ? <SelectItem value="__none__" disabled>Nenhuma banca cadastrada</SelectItem>
                          : bancas.map(b => (
                              <SelectItem key={b.id} value={b.id}>
                                {b.sigla ? `${b.sigla} - ${b.name}` : b.name}
                              </SelectItem>
                            ))}
                      </SelectContent>
                    </Select>
                    {errors.banca && (
                      <p className="text-xs text-destructive flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.banca}
                      </p>
                    )}
                    {bancaId && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                        As perguntas serão sorteadas apenas a partir desta banca.
                      </p>
                    )}
                  </div>

                  {(
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="cargo" className="text-sm font-medium">
                          Cargo <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="cargo"
                          placeholder="Ex: Analista Judiciário"
                          value={cargo}
                          maxLength={255}
                          onChange={e => { setCargo(e.target.value); setErrors(er => ({ ...er, cargo: '' })); }}
                          className={cn('h-10', errors.cargo && 'border-destructive focus-visible:ring-destructive')}
                        />
                        <div className="flex justify-between gap-2">
                          <span className="text-xs text-destructive">{errors.cargo}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">{cargo.length}/255</span>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="orgao" className="text-sm font-medium">
                          Órgão <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="orgao"
                          placeholder="Ex: TRT 1ª Região"
                          value={orgao}
                          maxLength={255}
                          onChange={e => { setOrgao(e.target.value); setErrors(er => ({ ...er, orgao: '' })); }}
                          className={cn('h-10', errors.orgao && 'border-destructive focus-visible:ring-destructive')}
                        />
                        <div className="flex justify-between gap-2">
                          <span className="text-xs text-destructive">{errors.orgao}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">{orgao.length}/255</span>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="edital" className="text-sm font-medium">
                      Número do Edital <span className="text-muted-foreground font-normal text-xs">(opcional)</span>
                    </Label>
                    <Input
                      id="edital"
                      placeholder="Ex: 001/2026"
                      value={edital}
                      maxLength={50}
                      onChange={e => setEdital(e.target.value)}
                      className="h-10"
                    />
                  </div>
                </div>
              )}

              {/* ══ STEP 3: Disciplinas - two-column ══ */}
              {step === 3 && (
                <div className="flex flex-col gap-4">
                  {/* Total banner */}
                  {selectedDiscs.length > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-primary/5 border border-primary/20">
                      <span className="text-sm font-medium text-primary">Total de perguntas selecionadas</span>
                      <Badge className="font-mono text-sm px-3 py-0.5">{totalQuestions}</Badge>
                    </div>
                  )}

                  {errors.disciplines && (
                    <p className="text-xs text-destructive flex items-center gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />{errors.disciplines}
                    </p>
                  )}

                  {/* Two-column layout */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* LEFT: disponíveis */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20 space-y-2">
                        {panelLabel('Disponíveis', availableDiscs.length)}
                        <Input
                          placeholder="Buscar disciplina..."
                          value={discSearch}
                          onChange={e => setDiscSearch(e.target.value)}
                          className="h-7 text-xs"
                        />
                      </div>
                      <div className="overflow-y-auto max-h-[280px] md:max-h-[320px] p-2 space-y-1">
                        {loadingDiscCounts && (
                          <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                            Carregando disponibilidade...
                          </div>
                        )}
                        {filteredAvailableDiscs.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <BookOpen className="h-7 w-7 mx-auto mb-2 opacity-20" />
                            <p className="text-xs">
                              {discSearch ? 'Nenhuma disciplina encontrada' : 'Todas as disciplinas foram selecionadas'}
                            </p>
                          </div>
                        ) : (
                          filteredAvailableDiscs.map(d => {
                            const avail = discAvailability[d.id];
                            const hasData = avail !== undefined;
                            const hasQuestions = !hasData || avail > 0;
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => hasQuestions && toggleDisc(d)}
                                disabled={!hasQuestions}
                                className={cn(
                                  'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left transition-all duration-150',
                                  hasQuestions
                                    ? 'border-border/50 bg-background hover:bg-primary/5 hover:border-primary/40 hover:text-primary group cursor-pointer'
                                    : 'border-border/30 bg-muted/30 text-muted-foreground/50 cursor-not-allowed',
                                )}
                              >
                                <Plus className={cn(
                                  'h-3.5 w-3.5 shrink-0 transition-colors',
                                  hasQuestions ? 'text-muted-foreground group-hover:text-primary' : 'text-muted-foreground/30',
                                )} />
                                <span className="text-sm font-medium flex-1 truncate">{d.name}</span>
                                {hasData && (
                                  <span className={cn(
                                    'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0',
                                    avail > 0
                                      ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                                      : 'text-destructive bg-destructive/10',
                                  )}>
                                    {avail}q
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* RIGHT: selecionadas */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20">
                        {panelLabel('Selecionadas', selectedDiscs.length)}
                      </div>
                      <div className="overflow-y-auto max-h-[280px] md:max-h-[320px] p-2 space-y-1">
                        {selectedDiscs.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <BookOpen className="h-7 w-7 mx-auto mb-2 opacity-20" />
                            <p className="text-xs">Clique em uma disciplina para selecioná-la</p>
                          </div>
                        ) : (
                          selectedDiscs.map(disc => {
                            const avail = discAvailability[disc.id];
                            const isOver = avail !== undefined && disc.question_count > avail;
                            return (
                              <div
                                key={disc.id}
                                className={cn(
                                  'flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors',
                                  isOver
                                    ? 'border-destructive/40 bg-destructive/5'
                                    : 'border-primary/25 bg-primary/5',
                                )}
                              >
                                {isOver
                                  ? <AlertCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
                                  : <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                                }
                                <div className="flex-1 min-w-0">
                                  <span className="text-sm font-medium truncate block">{disc.name}</span>
                                  {avail !== undefined && (
                                    <span className={cn(
                                      'text-[10px]',
                                      isOver ? 'text-destructive font-semibold' : 'text-muted-foreground',
                                    )}>
                                      {isOver ? `Máx: ${avail} disponíveis` : `${avail} disponíveis`}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => updateDiscCount(disc.id, disc.question_count - 1)}
                                    disabled={disc.question_count <= 1}
                                    className="w-6 h-6 rounded border border-border/60 bg-background text-xs font-bold flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-40"
                                  >−</button>
                                  <Input
                                    type="number" min={1} value={disc.question_count}
                                    onChange={e => updateDiscCount(disc.id, parseInt(e.target.value) || 1)}
                                    className={cn(
                                      'w-12 h-6 text-center text-xs px-1',
                                      isOver && 'border-destructive focus-visible:ring-destructive',
                                    )}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateDiscCount(disc.id, disc.question_count + 1)}
                                    disabled={avail !== undefined && disc.question_count >= avail}
                                    className="w-6 h-6 rounded border border-border/60 bg-background text-xs font-bold flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-40"
                                  >+</button>
                                  <button
                                    type="button" onClick={() => removeDisc(disc.id)}
                                    className="p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-colors ml-0.5"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ══ STEP 4: Desempate - two-column ══ */}
              {step === 4 && (
                <div className="flex flex-col gap-4">
                  <div className="rounded-lg border border-border/60 bg-muted/10 px-4 py-2.5">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Defina a ordem dos critérios de desempate. Os critérios são aplicados na ordem listada - o 1º tem maior prioridade.{' '}
                      <span className="font-medium">Esta etapa é opcional.</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* LEFT: disponíveis */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20">
                        {panelLabel('Critérios disponíveis', availableCriteria.length)}
                      </div>
                      <div className="overflow-y-auto max-h-[280px] md:max-h-[320px] p-2 space-y-1">
                        {availableCriteria.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <Trophy className="h-7 w-7 mx-auto mb-2 opacity-20" />
                            <p className="text-xs">Todos os critérios foram adicionados</p>
                          </div>
                        ) : (
                          availableCriteria.map(c => (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => addCriterion(c.key)}
                              className={cn(
                                'w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg border text-left transition-all duration-150',
                                'border-border/50 bg-background hover:bg-primary/5 hover:border-primary/40',
                                'group',
                              )}
                            >
                              <Plus className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary shrink-0 mt-0.5 transition-colors" />
                              <div className="min-w-0">
                                <p className="text-sm font-medium group-hover:text-primary transition-colors">{c.label}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{c.description}</p>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* RIGHT: selecionados (ordenados) */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20">
                        {panelLabel('Ordem de desempate', tiebreakCriteria.length)}
                      </div>
                      <div className="overflow-y-auto max-h-[280px] md:max-h-[320px] p-2 space-y-1">
                        {tiebreakCriteria.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <Trophy className="h-7 w-7 mx-auto mb-2 opacity-20" />
                            <p className="text-xs">Nenhum critério selecionado</p>
                            <p className="text-xs mt-1 opacity-60">Em empate, a ordem de chegada é usada.</p>
                          </div>
                        ) : (
                          tiebreakCriteria.map((key, idx) => {
                            const criterion = TIEBREAK_POOL.find(c => c.key === key)!;
                            return (
                              <div
                                key={key}
                                className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-primary/25 bg-primary/5"
                              >
                                <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <GripVertical className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium leading-tight">{criterion.label}</p>
                                  <p className="text-xs text-muted-foreground leading-tight mt-0.5 hidden sm:block">{criterion.description}</p>
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button" onClick={() => moveCriterion(idx, -1)} disabled={idx === 0}
                                    className="p-1 rounded hover:bg-primary/10 transition-colors disabled:opacity-30"
                                    title="Mover para cima"
                                  ><ChevronUp className="h-3.5 w-3.5" /></button>
                                  <button
                                    type="button" onClick={() => moveCriterion(idx, 1)} disabled={idx === tiebreakCriteria.length - 1}
                                    className="p-1 rounded hover:bg-primary/10 transition-colors disabled:opacity-30"
                                    title="Mover para baixo"
                                  ><ChevronDown className="h-3.5 w-3.5" /></button>
                                  <button
                                    type="button" onClick={() => removeCriterion(key)}
                                    className="p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-colors ml-0.5"
                                    title="Remover"
                                  ><X className="h-3.5 w-3.5" /></button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ══ STEP 5: Localidades e Vagas - two-column ══ */}
              {step === 5 && (
                <div className="flex flex-col gap-4">
                  {/* Totals */}
                  {localities.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { label: 'Localidades',  value: localities.length, color: 'text-primary' },
                        { label: 'Imediatas',    value: totalImmediate,    color: 'text-green-600' },
                        { label: 'Reserva',      value: totalReserve,      color: 'text-orange-600' },
                        { label: 'Total',        value: totalVacancies,    color: 'text-foreground' },
                      ].map(item => (
                        <div key={item.label} className="rounded-lg border border-border/60 bg-muted/20 p-2.5 text-center">
                          <p className={cn('text-xl font-mono font-bold leading-none', item.color)}>{item.value}</p>
                          <p className="text-[10px] text-muted-foreground mt-1">{item.label}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* LEFT: form to add */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5" />Adicionar localidade
                        </p>
                      </div>
                      <div className="p-3 space-y-3">
                        {/* State */}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Estado</Label>
                          <Select
                            value={locStateCode || '__none__'}
                            onValueChange={handleStateChange}
                            disabled={ibgeLoading}
                          >
                            <SelectTrigger className="h-9 text-sm">
                              <SelectValue placeholder={ibgeLoading ? 'Carregando estados...' : 'Selecione o estado...'} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">
                                <span className="flex items-center gap-1.5 text-muted-foreground">
                                  <Globe className="h-3.5 w-3.5" />Geral Brasil (sem estado)
                                </span>
                              </SelectItem>
                              {ibgeStates.map(s => (
                                <SelectItem key={s.sigla} value={s.sigla}>
                                  {s.nome} ({s.sigla})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* City */}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">
                            Cidade <span className="text-muted-foreground font-normal">(opcional)</span>
                          </Label>
                          <CityCombobox
                            cities={currentCities}
                            value={locCity}
                            onChange={setLocCity}
                            disabled={!locStateCode || locStateCode === '__none__'}
                            loading={citiesLoading}
                          />
                        </div>

                        {/* Vacancies */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">
                              Vagas <span className="text-destructive">*</span>
                            </Label>
                            <Input
                              type="number" min={0} placeholder="0"
                              value={locImmediate}
                              onChange={e => { setLocImmediate(e.target.value); setLocError(''); }}
                              className="h-9 text-sm"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">
                              Cadastro Reserva{' '}
                              <span className="font-normal text-muted-foreground">(Opcional)</span>
                            </Label>
                            <Input
                              type="number" min={0} placeholder="0"
                              value={locReserve}
                              onChange={e => { setLocReserve(e.target.value); setLocError(''); }}
                              className="h-9 text-sm"
                            />
                          </div>
                        </div>

                        {locError && (
                          <p className="text-xs text-destructive flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />{locError}
                          </p>
                        )}

                        <Button
                          type="button"
                          className="w-full gap-1.5 h-9"
                          onClick={addLocality}
                          disabled={locImmediate === ''}
                        >
                          <Plus className="h-4 w-4" />Adicionar Localidade
                        </Button>
                      </div>
                    </div>

                    {/* RIGHT: list */}
                    <div className="rounded-xl border border-border/60 bg-muted/10 overflow-hidden">
                      <div className="px-3 py-2.5 border-b border-border/40 bg-muted/20">
                        {panelLabel('Localidades cadastradas', localities.length)}
                      </div>
                      <div className="overflow-y-auto max-h-[360px] p-2 space-y-1">
                        {localities.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <MapPin className="h-7 w-7 mx-auto mb-2 opacity-20" />
                            <p className="text-xs">Nenhuma localidade adicionada</p>
                            <p className="text-xs mt-1 opacity-60">Esta etapa é opcional.</p>
                          </div>
                        ) : (
                          localities.map(loc => {
                            const ScopeIcon = scopeIcon(loc);
                            return (
                              <div key={loc._id} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-border/60 bg-card">
                                <div className={cn('shrink-0 w-7 h-7 rounded-full flex items-center justify-center', scopeColor(loc))}>
                                  <ScopeIcon className="h-3.5 w-3.5" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate leading-tight">
                                    {!loc.state_code
                                      ? 'Geral Brasil'
                                      : loc.city_name
                                        ? `${loc.state_name} / ${loc.city_name}`
                                        : loc.state_name}
                                  </p>
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                                    <span className="font-mono font-semibold text-green-600">{loc.immediate_vacancies}v</span>
                                    <span>·</span>
                                    <span className="font-mono text-orange-600">{loc.reserve_vacancies}CR</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeLocality(loc._id)}
                                  className="p-1.5 rounded-full hover:bg-destructive/10 hover:text-destructive transition-colors shrink-0"
                                  title="Remover"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ══ STEP 6: Revisão ══ */}
              {step === 6 && (
                <div className="space-y-3">

                  {/* ── Hero strip: métricas rápidas ── */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {/* Total de questões */}
                    <div className="bg-primary/8 border border-primary/20 rounded-xl p-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-primary/70 uppercase tracking-wide">Questões</span>
                      <span className="text-2xl font-mono font-bold text-primary leading-none">{totalQuestions}</span>
                      <span className="text-[10px] text-muted-foreground">{selectedDiscs.length} disciplina{selectedDiscs.length !== 1 ? 's' : ''}</span>
                    </div>

                    {/* Tentativas */}
                    <div className="bg-muted/40 border border-border/50 rounded-xl p-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                        <Infinity className="h-3 w-3" />Tentativas
                      </span>
                      <span className="text-2xl font-mono font-bold text-foreground leading-none">
                        {isInfiniteAttempts ? '∞' : (allowedAttempts || '1')}
                      </span>
                      <span className="text-[10px] text-muted-foreground">{isInfiniteAttempts ? 'ilimitadas' : 'por candidato'}</span>
                    </div>

                    {/* Período */}
                    <div className="bg-muted/40 border border-border/50 rounded-xl p-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                        <Calendar className="h-3 w-3" />Período
                      </span>
                      <span className="text-sm font-semibold text-foreground leading-tight mt-0.5 truncate">
                        {startDate ? new Date(startDate).toLocaleDateString('pt-BR') : '-'}
                      </span>
                      <span className="text-[10px] text-muted-foreground truncate">
                        {isIndeterminate ? 'sem data de término' : endDate ? `até ${new Date(endDate).toLocaleDateString('pt-BR')}` : '-'}
                      </span>
                    </div>

                    {/* Visibilidade */}
                    <div className={cn(
                      'rounded-xl p-3 flex flex-col gap-0.5 border',
                      visibility === 'public'
                        ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/25 dark:border-emerald-800/50'
                        : 'bg-amber-50 border-amber-200 dark:bg-amber-950/25 dark:border-amber-800/50',
                    )}>
                      <span className={cn(
                        'text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1',
                        visibility === 'public' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400',
                      )}>
                        {visibility === 'public' ? <Globe2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        Visibilidade
                      </span>
                      <span className={cn(
                        'text-lg font-bold leading-none mt-0.5',
                        visibility === 'public' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300',
                      )}>
                        {visibility === 'public' ? 'Público' : 'Privado'}
                      </span>
                      <span className={cn(
                        'text-[10px]',
                        visibility === 'public' ? 'text-emerald-600/70 dark:text-emerald-500/70' : 'text-amber-600/70 dark:text-amber-500/70',
                      )}>
                        {visibility === 'public' ? 'acesso livre' : 'apenas convidados'}
                      </span>
                    </div>
                  </div>

                  {/* ── Grade principal 2 colunas ── */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                    {/* PAINEL ESQUERDO - identidade do quiz */}
                    <div className="bg-muted/40 rounded-xl border border-border/50 p-4 flex flex-col gap-3">

                      {/* Título destaque */}
                      <div>
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">Nome do Simulado</p>
                        <p className="text-base font-semibold text-foreground leading-snug line-clamp-2">{title}</p>
                        {description.trim() && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{description.trim()}</p>
                        )}
                      </div>

                      <Separator className="opacity-50" />

                      {/* Tipo + Banca em badges */}
                      <div className="flex flex-wrap gap-2">
                        {natureName && (
                          <div className="flex items-center gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5">
                            <Tag className="h-3 w-3 text-primary shrink-0" />
                            <span className="text-xs font-medium text-foreground">{natureName}</span>
                          </div>
                        )}
                        {bancaLabel && (
                          <div className="flex items-center gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5">
                            <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="text-xs font-medium text-foreground truncate max-w-[160px]">{bancaLabel}</span>
                          </div>
                        )}
                      </div>

                      {(cargo.trim() || orgao.trim()) && (
                        <div className="flex flex-wrap gap-2">
                          {cargo.trim() && (
                            <div className="flex items-start gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5 flex-1 min-w-0">
                              <FileText className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">Cargo</p>
                                <p className="text-xs font-medium text-foreground truncate">{cargo.trim()}</p>
                              </div>
                            </div>
                          )}
                          {orgao.trim() && (
                            <div className="flex items-start gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5 flex-1 min-w-0">
                              <Building2 className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">Órgão</p>
                                <p className="text-xs font-medium text-foreground truncate">{orgao.trim()}</p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Config badges: tempo limite + pontuação */}
                      <div className="flex flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5">
                          <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="text-xs text-muted-foreground">Tempo:</span>
                          <span className="text-xs font-medium text-foreground">
                            {isNoTimeLimit ? 'Sem limite' : `${timeLimitMinutes} min`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5">
                          {scoringMode === 'negative'
                            ? <Minus className="h-3 w-3 text-amber-600 shrink-0" />
                            : <Check className="h-3 w-3 text-emerald-600 shrink-0" />}
                          <span className="text-xs font-medium text-foreground">
                            {scoringMode === 'negative' ? 'Negativa (CESPE)' : 'Padrão'}
                          </span>
                        </div>
                        {maxParticipants && (
                          <div className="flex items-center gap-1.5 bg-background rounded-lg border border-border/60 px-2.5 py-1.5">
                            <span className="text-xs text-muted-foreground">Máx.:</span>
                            <span className="text-xs font-medium text-foreground">{maxParticipants} participantes</span>
                          </div>
                        )}
                      </div>

                      <Separator className="opacity-50" />

                      {/* Datas inline */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs">
                          <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="text-muted-foreground font-medium w-12 shrink-0">Início</span>
                          <span className="text-foreground font-medium truncate">
                            {startDate ? new Date(startDate).toLocaleString('pt-BR') : '-'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          {isIndeterminate
                            ? <Infinity className="h-3.5 w-3.5 text-primary shrink-0" />
                            : <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                          <span className="text-muted-foreground font-medium w-12 shrink-0">Término</span>
                          <span className={cn(
                            'font-medium truncate',
                            isIndeterminate ? 'text-primary italic' : 'text-foreground',
                          )}>
                            {isIndeterminate ? 'Indeterminado' : endDate ? new Date(endDate).toLocaleString('pt-BR') : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* PAINEL DIREITO - disciplinas + desempate + localidades */}
                    <div className="flex flex-col gap-2.5">

                      {/* Disciplinas */}
                      <div className="bg-muted/40 rounded-xl border border-border/50 p-3">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-primary" />
                            <span className="text-xs font-semibold text-foreground">Disciplinas</span>
                          </div>
                          <Badge className="font-mono text-[10px] h-5 px-2 bg-primary/10 text-primary hover:bg-primary/15 border-0">
                            {totalQuestions} questões
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {selectedDiscs.map(d => (
                            <span
                              key={d.id}
                              className="inline-flex items-center gap-1 text-[11px] bg-background border border-border/60 rounded-md px-2 py-0.5"
                            >
                              <span className="text-foreground font-medium truncate max-w-[110px]">{d.name}</span>
                              <span className="font-mono font-bold text-primary bg-primary/10 rounded px-1 ml-0.5 text-[10px]">{d.question_count}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Desempate */}
                      <div className="bg-muted/40 rounded-xl border border-border/50 p-3">
                        <div className="flex items-center gap-1.5 mb-2">
                          <Trophy className="h-3.5 w-3.5 text-amber-500" />
                          <span className="text-xs font-semibold text-foreground">Desempate</span>
                        </div>
                        {tiebreakCriteria.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground italic">Nenhum critério - ordem de chegada será usada.</p>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {tiebreakCriteria.map((key, idx) => {
                              const c = TIEBREAK_POOL.find(p => p.key === key)!;
                              return (
                                <span
                                  key={key}
                                  className="inline-flex items-center gap-1 text-[11px] bg-background border border-border/60 rounded-md px-2 py-0.5"
                                >
                                  <span className="font-mono font-bold text-primary text-[10px] bg-primary/10 rounded px-1">{idx + 1}</span>
                                  <span className="text-foreground font-medium">{c.label}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Localidades */}
                      <div className="bg-muted/40 rounded-xl border border-border/50 p-3 flex-1">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-xs font-semibold text-foreground">Localidades</span>
                          </div>
                          {localities.length > 0 && (
                            <span className="text-[10px] font-mono font-semibold text-muted-foreground bg-muted rounded px-1.5 py-0.5">
                              {totalVacancies} vagas · {totalImmediate}v + {totalReserve}CR
                            </span>
                          )}
                        </div>
                        {localities.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground italic">Sem restrição geográfica - nacional.</p>
                        ) : (
                          <div className="space-y-1">
                            {localities.map(l => {
                              const ScopeIcon = scopeIcon(l);
                              return (
                                <div key={l._id} className="flex items-center gap-2 text-[11px]">
                                  <ScopeIcon className={cn(
                                    'h-3 w-3 shrink-0',
                                    !l.state_code ? 'text-blue-500' : l.city_name ? 'text-orange-500' : 'text-emerald-500',
                                  )} />
                                  <span className="text-foreground font-medium truncate flex-1">
                                    {!l.state_code ? 'Geral Brasil' : l.city_name ? `${l.state_name} / ${l.city_name}` : l.state_name}
                                  </span>
                                  <span className="font-mono text-muted-foreground shrink-0 text-[10px]">
                                    {l.immediate_vacancies}v+{l.reserve_vacancies}CR
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ── Bloco de Validação ── */}

                  {/* Estado: carregando */}
                  {validating && (
                    <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-foreground">Verificando disponibilidade...</p>
                          <p className="text-xs text-muted-foreground">Consultando o banco de perguntas para cada disciplina</p>
                        </div>
                      </div>
                      {/* Barra animada */}
                      <div className="h-1.5 rounded-full bg-border/50 overflow-hidden">
                        <div className="h-full w-2/3 rounded-full bg-primary/50 animate-pulse" />
                      </div>
                    </div>
                  )}

                  {/* Estado: resultado da validação */}
                  {!validating && validation && (
                    <div className={cn(
                      'rounded-xl border overflow-hidden',
                      validation.valid
                        ? 'border-emerald-200 dark:border-emerald-800/50'
                        : 'border-destructive/30',
                    )}>
                      {/* Header do bloco */}
                      <div className={cn(
                        'flex items-center gap-3 px-4 py-3',
                        validation.valid
                          ? 'bg-emerald-50 dark:bg-emerald-950/30'
                          : 'bg-destructive/8',
                      )}>
                        <div className={cn(
                          'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
                          validation.valid
                            ? 'bg-emerald-100 dark:bg-emerald-900/50'
                            : 'bg-destructive/15',
                        )}>
                          {validation.valid
                            ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            : <AlertCircle  className="h-4 w-4 text-destructive" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={cn(
                            'text-sm font-bold leading-tight',
                            validation.valid ? 'text-emerald-800 dark:text-emerald-300' : 'text-destructive',
                          )}>
                            {validation.valid ? 'Pronto para criar!' : 'Perguntas insuficientes'}
                          </p>
                          <p className={cn(
                            'text-xs mt-0.5',
                            validation.valid ? 'text-emerald-700/70 dark:text-emerald-400/60' : 'text-destructive/70',
                          )}>
                            {validation.valid
                              ? 'Todas as disciplinas têm perguntas suficientes disponíveis.'
                              : 'Ajuste a quantidade de perguntas ou adicione mais questões ao banco.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={runValidation}
                          className="text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2 shrink-0 transition-colors"
                          aria-label="Verificar novamente"
                        >
                          reverificar
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Estado: ainda não validou */}
                  {!validating && !validation && (
                    <button
                      type="button"
                      onClick={runValidation}
                      className={cn(
                        'w-full flex items-center justify-center gap-2.5 rounded-xl border border-dashed border-border py-3 px-4',
                        'text-sm text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-muted/30',
                        'transition-colors group',
                      )}
                    >
                      <CheckCircle2 className="h-4 w-4 group-hover:text-primary transition-colors" />
                      Verificar disponibilidade de perguntas
                    </button>
                  )}
                </div>
              )}

              {/* ══ STEP 7: Sucesso ══ */}
              {step === 7 && createdQuiz && (
                <div className="space-y-4">
                  {/* Banner compacto */}
                  <div className="flex items-center gap-4 rounded-xl bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 px-4 py-3">
                    <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900/50 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="h-5 w-5 text-green-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-green-800 dark:text-green-300 leading-tight">
                          Simulado criado com sucesso!
                          {createdQuiz?.quiz_number && (
                            <span className="ml-2 text-sm font-normal opacity-70">#{createdQuiz.quiz_number}</span>
                          )}
                        </p>
                      <p className="text-xs text-green-700/70 dark:text-green-400/60 mt-0.5 truncate">
                        {totalQuestions} perguntas · {localities.length > 0 ? `${localities.length} localidade${localities.length !== 1 ? 's' : ''}` : 'sem localidades'} · {visibility === 'private' ? '🔒 Privado' : '🌐 Público'}
                      </p>
                    </div>
                  </div>

                  {/* Layout 2 colunas */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* LEFT - link + compartilhar */}
                    <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Link do Simulado</p>
                      <div className="flex gap-2">
                        <Input readOnly value={shareUrl} className="font-mono text-xs h-9 flex-1 min-w-0" />
                        <Button variant="outline" size="icon" onClick={copyLink} title="Copiar" className="shrink-0 h-9 w-9">
                          {linkCopied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={copyLink}>
                          <Copy className="h-3.5 w-3.5" />{linkCopied ? 'Copiado!' : 'Copiar'}
                        </Button>
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={shareEmail}>
                          <Mail className="h-3.5 w-3.5" />E-mail
                        </Button>
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs border-green-300 text-green-700 hover:bg-green-50 dark:hover:bg-green-950/20" onClick={shareWhatsApp}>
                          <Share2 className="h-3.5 w-3.5" />WhatsApp
                        </Button>
                      </div>
                    </div>

                    {/* RIGHT - vagas por cota (se houver localidades) ou resumo */}
                    {localities.length > 0 ? (
                      <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Vagas por cota{cargo.trim() ? `: ${cargo.trim()}` : ''}
                        </p>

                        {/* Botões de cota (AC e CR) */}
                        <div className={cn('grid gap-2', totalReserve > 0 ? 'grid-cols-2' : 'grid-cols-1')}>
                          <button
                            type="button"
                            onClick={() => setSelectedCota(v => v === 'immediate' ? null : 'immediate')}
                            className={cn(
                              'rounded-lg border px-3 py-2.5 text-left transition-all',
                              selectedCota === 'immediate'
                                ? 'border-primary bg-primary/5 ring-2 ring-primary shadow-sm'
                                : 'border-border/60 bg-background hover:bg-muted/40',
                            )}
                          >
                            <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium truncate">Ampla Concorrência</p>
                            <p className={cn('text-xl font-bold tabular-nums mt-0.5', selectedCota === 'immediate' ? 'text-primary' : 'text-foreground')}>{totalImmediate}</p>
                            <p className="text-[10px] text-muted-foreground">vagas imediatas</p>
                          </button>
                          {totalReserve > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedCota(v => v === 'reserve' ? null : 'reserve')}
                              className={cn(
                                'rounded-lg border px-3 py-2.5 text-left transition-all',
                                selectedCota === 'reserve'
                                  ? 'border-primary bg-primary/5 ring-2 ring-primary shadow-sm'
                                  : 'border-border/60 bg-background hover:bg-muted/40',
                              )}
                            >
                              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium truncate">Cadastro Reserva</p>
                              <p className={cn('text-xl font-bold tabular-nums mt-0.5', selectedCota === 'reserve' ? 'text-primary' : 'text-foreground')}>{totalReserve}</p>
                              <p className="text-[10px] text-muted-foreground">vagas CR</p>
                            </button>
                          )}
                        </div>

                        {/* Cards por localidade */}
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                          {localities.map(loc => {
                            const count = selectedCota === 'reserve' ? loc.reserve_vacancies : loc.immediate_vacancies;
                            const locLabel = loc.city_name
                              ? `${loc.city_name}/${loc.state_code}`
                              : loc.state_name || 'Nacional';
                            return (
                              <div
                                key={loc._id}
                                className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5 min-w-[80px]"
                              >
                                <p className="text-[10px] text-muted-foreground truncate max-w-[120px]">{locLabel}</p>
                                <p className="text-sm font-bold tabular-nums text-foreground">{count}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Resumo</p>
                        <div className="divide-y divide-border/40">
                          <SummaryRow label="Tipo"         value={natureName} />
                          <SummaryRow label="Banca"        value={bancaLabel} />
                          <SummaryRow label="Perguntas"    value={String(totalQuestions)} mono />
                          <SummaryRow label="Disciplinas"  value={String(selectedDiscs.length)} mono />
                          <SummaryRow label="Tentativas"   value={isInfiniteAttempts ? 'Ilimitado' : allowedAttempts} mono />
                          {cargo.trim() && <SummaryRow label="Cargo" value={cargo.trim()} />}
                          <SummaryRow label="Visibilidade" value={visibility === 'private' ? 'Privado' : 'Público'} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Resumo compacto (só quando vagas ocupam o painel direito) */}
                  {localities.length > 0 && (
                    <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {natureName    && <span className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{natureName}</span></span>}
                        {bancaLabel    && <span className="text-xs text-muted-foreground">Banca: <span className="font-medium text-foreground">{bancaLabel}</span></span>}
                        <span className="text-xs text-muted-foreground">Perguntas: <span className="font-medium text-foreground">{totalQuestions}</span></span>
                        <span className="text-xs text-muted-foreground">Disciplinas: <span className="font-medium text-foreground">{selectedDiscs.length}</span></span>
                        <span className="text-xs text-muted-foreground">Tentativas: <span className="font-medium text-foreground">{isInfiniteAttempts ? 'Ilimitado' : allowedAttempts}</span></span>
                        <span className="text-xs text-muted-foreground">{visibility === 'private' ? '🔒 Privado' : '🌐 Público'}</span>
                      </div>
                    </div>
                  )}

                  {/* Convites - somente para quiz privado */}
                  {visibility === 'private' && (
                    <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Convidar Participantes</p>
                      </div>
                      <div className="flex gap-2">
                        <Input
                          type="email"
                          placeholder="email@exemplo.com"
                          value={inviteEmail}
                          onChange={e => setInviteEmail(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); sendInvite(); } }}
                          className="h-9 text-sm"
                        />
                        <Button size="sm" onClick={sendInvite} disabled={inviteSending || !inviteEmail.trim()} className="gap-1.5 shrink-0">
                          {inviteSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                          Convidar
                        </Button>
                      </div>
                      {invites.length > 0 && (
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {invites.map(inv => (
                            <div key={inv.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-1.5">
                              <span className="text-sm truncate">{inv.email}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge variant={inv.status === 'accepted' ? 'default' : 'secondary'} className="text-xs">
                                  {inv.status === 'accepted' ? 'Aceito' : 'Pendente'}
                                </Badge>
                                <button type="button" onClick={() => revokeInvite(inv.id)} className="text-muted-foreground hover:text-destructive transition-colors" title="Revogar">
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>
          </div>

          {/* ── Footer ── */}
          <div className="shrink-0 border-t border-border/60 bg-muted/10">
            <div className="px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
              {step < 7 ? (
                <>
                  <Button
                    variant="ghost" size="sm"
                    onClick={() => router.back()}
                    className="text-muted-foreground hidden sm:flex"
                  >
                    Cancelar
                  </Button>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                    <Button
                      variant="outline"
                      onClick={goBack}
                      disabled={step === 1}
                      className="gap-1"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">Voltar</span>
                    </Button>

                    {step < 6 && (
                      <Button onClick={goNext} className="gap-1 flex-1 sm:flex-none">
                        Próximo
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    )}

                    {step === 6 && (
                      <Button
                        onClick={handleSubmit}
                        disabled={submitting || validating || !validation?.valid}
                        className="gap-1.5 flex-1 sm:flex-none min-w-[120px]"
                      >
                        {submitting
                          ? <><Loader2 className="h-4 w-4 animate-spin" />Criando...</>
                          : 'Criar Simulado'}
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex gap-2 ml-auto w-full sm:w-auto">
                  <Button
                    variant="outline"
                    onClick={() => router.push('/simulados')}
                    className="flex-1 sm:flex-none"
                  >
                    Ver quizzes
                  </Button>
                  <Button
                    onClick={() => router.push('/dashboard')}
                    className="flex-1 sm:flex-none"
                  >
                    Início
                  </Button>
                </div>
              )}
            </div>
          </div>

        </DialogContent>
      </Dialog>
    </Layout>
  );
}
