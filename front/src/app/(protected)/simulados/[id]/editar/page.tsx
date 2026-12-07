'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  ArrowLeft, Loader2, Save, Send, ChevronUp, ChevronDown,
  Plus, X, Lock, Globe, CalendarOff, Infinity, Clock, Minus,
  BookOpen, Building2, ShieldAlert,
} from 'lucide-react';

import { API } from '@/lib/api';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface QuizDetail {
  id: string;
  title: string;
  description: string | null;
  status: 'draft' | 'published';
  visibility: 'public' | 'private';
  is_active: boolean;
  time_limit_minutes: number | null;
  allowed_attempts: number | null;
  max_participants: number | null;
  cargo: string | null;
  orgao: string | null;
  edital: string | null;
  scoring_mode: 'standard' | 'negative';
  tiebreak_criteria: string[];
  start_date: string | null;
  end_date: string | null;
  is_indeterminate: boolean;
  nature_name: string | null;
  banca_name: string | null;
  banca_sigla: string | null;
  disciplines: { discipline_id: string; discipline_name: string; question_count: number }[];
}

/* ─── Tiebreak pool ─────────────────────────────────────────────────────── */

const TIEBREAK_POOL = [
  { key: 'maior_idade',     label: 'Maior Idade',               description: 'Candidato mais velho tem prioridade' },
  { key: 'mesario',         label: 'Mesário',                   description: 'Ser mesário eleitoral' },
  { key: 'jurado',          label: 'Jurado',                    description: 'Ser jurado do Tribunal do Júri' },
  { key: 'servico_militar', label: 'Serviço Militar',           description: 'Ter prestado serviço militar' },
  { key: 'maior_titulacao', label: 'Maior Titulação Acadêmica', description: 'Candidato com maior grau de instrução' },
] as const;
type TiebreakKey = typeof TIEBREAK_POOL[number]['key'];

/* ─── Section card wrapper ──────────────────────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-muted/40 p-5 space-y-4">
      <h2 className="text-sm font-semibold text-foreground/80 uppercase tracking-wide">{title}</h2>
      <Separator className="opacity-50" />
      {children}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════ */

export default function QuizEdit({ params }: { params: { id: string } }) {
  const quizId = params.id;
  const router  = useRouter();
  const { user, isCreator, isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Editar Simulado'; }, []);

  /* ── Loading state ── */
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [isSubmitting,  setIsSubmitting]  = useState(false);
  const [notFound,      setNotFound]      = useState(false);

  /* ── Read-only quiz metadata (not patchable) ── */
  const [natureName,   setNatureName]   = useState<string | null>(null);
  const [bancaName,    setBancaName]    = useState<string | null>(null);
  const [bancaSigla,   setBancaSigla]   = useState<string | null>(null);
  const [disciplines,  setDisciplines]  = useState<QuizDetail['disciplines']>([]);

  /* ── Patchable fields ── */
  const [title,              setTitle]              = useState('');
  const [description,        setDescription]        = useState('');
  const [status,             setStatus]             = useState<'draft' | 'published'>('draft');
  const [visibility,         setVisibility]         = useState<'public' | 'private'>('public');
  const [isActive,           setIsActive]           = useState(true);
  const [timeLimitMinutes,   setTimeLimitMinutes]   = useState('');
  const [isNoTimeLimit,      setIsNoTimeLimit]      = useState(true);
  const [allowedAttempts,    setAllowedAttempts]    = useState('1');
  const [isInfiniteAttempts, setIsInfiniteAttempts] = useState(false);
  const [scoringMode,        setScoringMode]        = useState<'standard' | 'negative'>('standard');
  const [maxParticipants,    setMaxParticipants]    = useState('');
  const [cargo,              setCargo]              = useState('');
  const [orgao,              setOrgao]              = useState('');
  const [edital,             setEdital]             = useState('');
  const [tiebreakCriteria,   setTiebreakCriteria]   = useState<TiebreakKey[]>([]);
  const [startDate,          setStartDate]          = useState('');
  const [endDate,            setEndDate]            = useState('');
  const [isIndeterminate,    setIsIndeterminate]    = useState(false);

  const showCargo = /concurso|processo\s*seletivo/i.test(natureName ?? '');

  /* ── Fetch quiz on mount ── */
  useEffect(() => {
    if (!quizId) return;
    setIsPageLoading(true);
    fetch(`${API}/simulados/${quizId}/`, { credentials: 'include' })
      .then(r => {
        if (r.status === 404 || r.status === 403) { setNotFound(true); return null; }
        return r.json();
      })
      .then((data: QuizDetail | null) => {
        if (!data) return;

        /* Read-only metadata */
        setNatureName(data.nature_name);
        setBancaName(data.banca_name);
        setBancaSigla(data.banca_sigla);
        setDisciplines(data.disciplines ?? []);

        /* Patchable fields */
        setTitle(data.title ?? '');
        setDescription(data.description ?? '');
        setStatus(data.status ?? 'draft');
        setVisibility(data.visibility ?? 'public');
        setIsActive(data.is_active ?? true);

        if (data.time_limit_minutes) {
          setIsNoTimeLimit(false);
          setTimeLimitMinutes(String(data.time_limit_minutes));
        } else {
          setIsNoTimeLimit(true);
          setTimeLimitMinutes('');
        }

        if (data.allowed_attempts) {
          setIsInfiniteAttempts(false);
          setAllowedAttempts(String(data.allowed_attempts));
        } else {
          setIsInfiniteAttempts(true);
          setAllowedAttempts('1');
        }

        setScoringMode(data.scoring_mode ?? 'standard');
        setMaxParticipants(data.max_participants ? String(data.max_participants) : '');
        setCargo(data.cargo ?? '');
        setOrgao(data.orgao ?? '');
        setEdital(data.edital ?? '');

        const validKeys = TIEBREAK_POOL.map(t => t.key) as string[];
        setTiebreakCriteria(
          (data.tiebreak_criteria ?? []).filter(k => validKeys.includes(k)) as TiebreakKey[]
        );

        /* Dates - strip time portion for <input type="datetime-local"> */
        setStartDate(data.start_date ? data.start_date.slice(0, 16) : '');
        setEndDate(data.end_date   ? data.end_date.slice(0, 16)   : '');
        setIsIndeterminate(data.is_indeterminate ?? false);
      })
      .catch(() => toast.error('Erro ao carregar simulado'))
      .finally(() => setIsPageLoading(false));
  }, [quizId]);

  /* ── Tiebreak helpers ── */
  const addTiebreak = (key: TiebreakKey) => {
    if (!tiebreakCriteria.includes(key)) {
      setTiebreakCriteria([...tiebreakCriteria, key]);
    }
  };
  const removeTiebreak = (key: TiebreakKey) => {
    setTiebreakCriteria(tiebreakCriteria.filter(k => k !== key));
  };
  const moveTiebreak = (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= tiebreakCriteria.length) return;
    const arr = [...tiebreakCriteria];
    [arr[index], arr[next]] = [arr[next], arr[index]];
    setTiebreakCriteria(arr);
  };

  /* ── Submit ── */
  const handleSubmit = async (publish?: boolean) => {
    if (!title.trim()) {
      toast.error('O título é obrigatório.');
      return;
    }
    if (!cargo.trim() || !orgao.trim()) {
      toast.error('Informe o cargo e o órgão do simulado.');
      return;
    }

    setIsSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        title:              title.trim(),
        description:        description.trim() || null,
        status:             publish ? 'published' : status,
        visibility,
        is_active:          isActive,
        time_limit_minutes: isNoTimeLimit ? null : (parseInt(timeLimitMinutes, 10) || null),
        allowed_attempts:   isInfiniteAttempts ? null : (parseInt(allowedAttempts, 10) || null),
        scoring_mode:       scoringMode,
        max_participants:   maxParticipants ? (parseInt(maxParticipants, 10) || null) : null,
        cargo:              cargo.trim(),
        orgao:              orgao.trim(),
        edital:             edital.trim() || null,
        tiebreak_criteria:  tiebreakCriteria,
        start_date:         startDate || null,
        end_date:           isIndeterminate ? null : (endDate || null),
        is_indeterminate:   isIndeterminate,
      };

      const res = await fetch(`${API}/simulados/${quizId}/`, {
        method:      'PATCH',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = Object.values(err).flat().join(' ') || 'Erro ao salvar simulado.';
        toast.error(msg);
        return;
      }

      toast.success(publish ? 'Simulado publicado!' : 'Alterações salvas.');
      router.push(`/simulados/${quizId}/informacoes`);
    } catch {
      toast.error('Não foi possível salvar o simulado.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ── Guards ── */
  if (!user) {
    return (
      <Layout>
        <div className="container py-12 flex justify-center">
          <p className="text-muted-foreground">Você precisa estar logado.</p>
        </div>
      </Layout>
    );
  }

  if (isPageLoading) {
    return (
      <Layout>
        <div className="container py-12 flex justify-center items-center min-h-[400px]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </Layout>
    );
  }

  if (notFound) {
    return (
      <Layout>
        <div className="container py-12 flex flex-col items-center gap-4">
          <ShieldAlert className="h-10 w-10 text-destructive" />
          <p className="text-lg font-semibold">Simulado não encontrado ou sem permissão.</p>
          <Button variant="outline" onClick={() => router.back()}>Voltar</Button>
        </div>
      </Layout>
    );
  }

  /* ─── Available tiebreak items (not yet selected) ─── */
  const availableTiebreaks = TIEBREAK_POOL.filter(t => !tiebreakCriteria.includes(t.key));

  return (
    <Layout>
      <div className="container py-8 max-w-3xl space-y-6">

        {/* Header */}
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold truncate">Editar Simulado</h1>
            <p className="text-sm text-muted-foreground">
              Apenas campos editáveis são exibidos. Tipo, banca e disciplinas não podem ser alterados.
            </p>
          </div>
        </div>

        {/* ── 1. Identificação ── */}
        <Section title="Identificação">
          <div className="space-y-2">
            <Label htmlFor="title">Título *</Label>
            <Input
              id="title"
              placeholder="Título do simulado"
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              placeholder="Descreva o simulado..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={1000}
              rows={3}
            />
            <p className="text-xs text-muted-foreground text-right">{description.length}/1000</p>
          </div>
        </Section>

        {/* ── 2. Status e visibilidade ── */}
        <Section title="Status e Visibilidade">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={v => setStatus(v as 'draft' | 'published')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Rascunho</SelectItem>
                  <SelectItem value="published">Publicado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Visibilidade</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={visibility === 'public' ? 'default' : 'outline'}
                  className="flex-1 gap-2"
                  onClick={() => setVisibility('public')}
                >
                  <Globe className="h-4 w-4" />
                  Público
                </Button>
                <Button
                  type="button"
                  variant={visibility === 'private' ? 'default' : 'outline'}
                  className="flex-1 gap-2"
                  onClick={() => setVisibility('private')}
                >
                  <Lock className="h-4 w-4" />
                  Privado
                </Button>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3 bg-background">
            <div>
              <p className="text-sm font-medium">Simulado ativo</p>
              <p className="text-xs text-muted-foreground">Desativar impede novos participantes de iniciar.</p>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </Section>

        {/* ── 3. Configurações ── */}
        <Section title="Configurações">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Tempo limite */}
            <div className="space-y-3 rounded-lg border p-3 bg-background">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <Label className="cursor-pointer">Tempo limite</Label>
                </div>
                <Switch
                  checked={!isNoTimeLimit}
                  onCheckedChange={v => setIsNoTimeLimit(!v)}
                />
              </div>
              {!isNoTimeLimit ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={480}
                    placeholder="60"
                    value={timeLimitMinutes}
                    onChange={e => setTimeLimitMinutes(e.target.value)}
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground">minutos</span>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Infinity className="h-3 w-3" /> Sem limite de tempo
                </p>
              )}
            </div>

            {/* Tentativas */}
            <div className="space-y-3 rounded-lg border p-3 bg-background">
              <div className="flex items-center justify-between">
                <Label>Tentativas ilimitadas</Label>
                <Switch
                  checked={isInfiniteAttempts}
                  onCheckedChange={setIsInfiniteAttempts}
                />
              </div>
              {!isInfiniteAttempts ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={allowedAttempts}
                    onChange={e => setAllowedAttempts(e.target.value)}
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground">tentativa(s)</span>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Infinity className="h-3 w-3" /> Sem limite de tentativas
                </p>
              )}
            </div>

            {/* Máx participantes */}
            <div className="space-y-2">
              <Label htmlFor="max-participants">Máx. participantes</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="max-participants"
                  type="number"
                  min={1}
                  placeholder="Ilimitado"
                  value={maxParticipants}
                  onChange={e => setMaxParticipants(e.target.value)}
                />
                {maxParticipants && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setMaxParticipants('')}
                    className="shrink-0"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            {/* Pontuação */}
            <div className="space-y-2">
              <Label>Modo de pontuação</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={scoringMode === 'standard' ? 'default' : 'outline'}
                  className="flex-1 text-sm"
                  onClick={() => setScoringMode('standard')}
                >
                  Padrão
                </Button>
                <Button
                  type="button"
                  variant={scoringMode === 'negative' ? 'default' : 'outline'}
                  className="flex-1 text-sm"
                  onClick={() => setScoringMode('negative')}
                >
                  Negativa (CESPE)
                </Button>
              </div>
            </div>
          </div>
        </Section>

        {/* ── 4. Tipo e Banca (read-only) ── */}
        <Section title="Tipo e Banca (somente leitura)">
          <p className="text-xs text-muted-foreground -mt-2">
            Estes dados foram definidos na criação e não podem ser alterados.
          </p>
          <div className="flex flex-wrap gap-3">
            {natureName && (
              <div className="flex items-center gap-2 rounded-lg border px-3 py-2 bg-background text-sm">
                <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="font-medium">{natureName}</span>
              </div>
            )}
            {bancaName && (
              <div className="flex items-center gap-2 rounded-lg border px-3 py-2 bg-background text-sm">
                <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="font-medium">{bancaName}</span>
                {bancaSigla && <Badge variant="secondary" className="text-xs">{bancaSigla}</Badge>}
              </div>
            )}
          </div>
          {disciplines.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {disciplines.map(d => (
                <Badge key={d.discipline_id} variant="outline" className="gap-1">
                  {d.discipline_name}
                  <span className="text-muted-foreground">· {d.question_count}q</span>
                </Badge>
              ))}
            </div>
          )}
        </Section>

        {/* ── 5. Cargo / Edital (concurso only) ── */}
        {showCargo && (
          <Section title="Cargo e Edital">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="cargo">Cargo <span className="text-destructive">*</span></Label>
                <Input
                  id="cargo"
                  placeholder="Ex: Analista Judiciário"
                  value={cargo}
                  onChange={e => setCargo(e.target.value)}
                  maxLength={200}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="orgao">Órgão <span className="text-destructive">*</span></Label>
                <Input
                  id="orgao"
                  placeholder="Ex: TRF 1ª Região"
                  value={orgao}
                  onChange={e => setOrgao(e.target.value)}
                  maxLength={200}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edital">Edital</Label>
              <Input
                id="edital"
                placeholder="Ex: Edital nº 1/2025"
                value={edital}
                onChange={e => setEdital(e.target.value)}
                maxLength={200}
              />
            </div>
          </Section>
        )}

        {/* ── 6. Critérios de Desempate ── */}
        <Section title="Critérios de Desempate">
          <p className="text-xs text-muted-foreground -mt-2">
            Ordem de prioridade para desempate ao final do simulado.
          </p>

          {/* Selected criteria - ordered */}
          {tiebreakCriteria.length > 0 && (
            <div className="space-y-2">
              {tiebreakCriteria.map((key, idx) => {
                const item = TIEBREAK_POOL.find(t => t.key === key);
                if (!item) return null;
                return (
                  <div
                    key={key}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 bg-background"
                  >
                    <span className="text-xs font-mono text-muted-foreground w-5 shrink-0">{idx + 1}.</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={idx === 0}
                        onClick={() => moveTiebreak(idx, -1)}
                      >
                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={idx === tiebreakCriteria.length - 1}
                        onClick={() => moveTiebreak(idx, 1)}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        onClick={() => removeTiebreak(key)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Available criteria */}
          {availableTiebreaks.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground font-medium">Adicionar critério:</p>
              <div className="flex flex-wrap gap-2">
                {availableTiebreaks.map(item => (
                  <Button
                    key={item.key}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1 h-7 text-xs"
                    onClick={() => addTiebreak(item.key)}
                  >
                    <Plus className="h-3 w-3" />
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {tiebreakCriteria.length === 0 && availableTiebreaks.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum critério disponível.</p>
          )}
        </Section>

        {/* ── 7. Período ── */}
        <Section title="Período de Realização">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="start-date">Data de início</Label>
              <Input
                id="start-date"
                type="datetime-local"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end-date" className={cn(isIndeterminate && 'text-muted-foreground')}>
                Data de encerramento
              </Label>
              <Input
                id="end-date"
                type="datetime-local"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                disabled={isIndeterminate}
              />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3 bg-background">
            <div className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-muted-foreground shrink-0" />
              <div>
                <p className="text-sm font-medium">Sem data de encerramento</p>
                <p className="text-xs text-muted-foreground">O simulado fica disponível por tempo indeterminado.</p>
              </div>
            </div>
            <Switch checked={isIndeterminate} onCheckedChange={setIsIndeterminate} />
          </div>
        </Section>

        {/* ── Actions ── */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pb-8">
          <Button
            variant="outline"
            onClick={() => router.back()}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button
            variant="outline"
            onClick={() => handleSubmit(false)}
            disabled={isSubmitting}
            className="gap-2"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar como rascunho
          </Button>
          <Button
            onClick={() => handleSubmit(status === 'published' ? undefined : true)}
            disabled={isSubmitting}
            className="gap-2"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {status === 'published' ? 'Salvar alterações' : 'Salvar e publicar'}
          </Button>
        </div>

      </div>
    </Layout>
  );
}
