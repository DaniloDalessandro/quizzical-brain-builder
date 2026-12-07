'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { LocationFields } from '@/components/common/LocationFields';
import { CourseAutocomplete, CursoOption } from '@/components/common/CourseAutocomplete';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, Award, Brain, CheckCircle,
  GraduationCap, Languages, Loader2, Lock, Mail, Phone,
  Plus, CreditCard, CalendarDays, User, ShieldCheck, Trash2, Pencil,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AvatarPicker } from '@/components/common/AvatarPicker';
import { DEFAULT_AVATAR_URL } from '@/lib/avatars';
import { API } from '@/lib/api';

/* ─── Constants ───────────────────────────────────────────────────────────── */

const NIVEIS_FORMACAO = [
  { value: 'TECNICO',        label: 'Técnico' },
  { value: 'SUPERIOR',       label: 'Superior' },
  { value: 'ESPECIALIZACAO', label: 'Especialização' },
  { value: 'MBA',            label: 'MBA' },
  { value: 'MESTRADO',       label: 'Mestrado' },
  { value: 'DOUTORADO',      label: 'Doutorado' },
  { value: 'POS_DOUTORADO',  label: 'Pós-Doutorado' },
];

const GRAUS_ACADEMICOS = [
  { value: 'BACHARELADO',  label: 'Bacharelado' },
  { value: 'LICENCIATURA', label: 'Licenciatura' },
  { value: 'TECNOLOGO',    label: 'Tecnólogo' },
];


const POPULAR_LANGUAGES = [
  'Inglês', 'Espanhol', 'Francês', 'Alemão', 'Italiano',
  'Mandarim', 'Japonês', 'Português', 'Russo', 'Árabe',
];

/* ─── Types ───────────────────────────────────────────────────────────────── */

type Step1 = {
  first_name: string; last_name: string; cpf: string;
  birth_date: string; email: string; phone: string;
  password: string; confirmPassword: string;
  state: string; city: string;
};

type FormacaoEntry = {
  _id: string;
  nivel_formacao: string;
  grau_academico: string;  // só relevante quando nivel_formacao === 'SUPERIOR'
  curso: CursoOption | null;
};

type FormacaoDraft = {
  nivel_formacao: string;
  grau_academico: string;
  curso: CursoOption | null;
};

type CertEntry = { _id: string; name: string; };

type LangEntry = { _id: string; language: string; };

type Step3 = { certifications: CertEntry[]; languages: LangEntry[] };

type Step4 = { is_mesario: boolean; is_jurado: boolean; is_military: boolean; };

/* ─── Small helpers ───────────────────────────────────────────────────────── */

function Field({ label, error, children, className }: {
  label: string; error?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label className="text-sm font-medium">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function IInput({ icon, ...props }: React.ComponentProps<typeof Input> & { icon: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Input className="h-9 rounded-lg pl-9 text-sm" {...props} />
    </div>
  );
}

function Sel({ value, onChange, placeholder, options }: {
  value: string; onChange: (v: string) => void;
  placeholder?: string; options: { value: string; label: string }[];
}) {
  return (
    <Select value={value || '_none'} onValueChange={v => onChange(v === '_none' ? '' : v)}>
      <SelectTrigger className="h-9 text-sm rounded-lg">
        <SelectValue placeholder={placeholder ?? 'Selecione...'} />
      </SelectTrigger>
      <SelectContent>
        {placeholder !== undefined && <SelectItem value="_none">{placeholder}</SelectItem>}
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function SectionHeader({ icon, label, sub }: {
  icon: React.ReactNode; label: string; sub?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 mb-4">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
        {icon}
      </span>
      <div>
        <p className="text-sm font-semibold leading-tight">{label}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

const emptyCert = (): CertEntry => ({
  _id: Math.random().toString(36).slice(2),
  name: '',
});

const emptyLang = (): LangEntry => ({
  _id: Math.random().toString(36).slice(2),
  language: '',
});

/* ─── Progress bar ────────────────────────────────────────────────────────── */

const STEP_LABELS = ['Identificação', 'Formação', 'Certificações', 'Perfil'];

function StepProgress({ current }: { current: number }) {
  const total = STEP_LABELS.length;
  const progress = (current - 1) / (total - 1); // 0..1

  return (
    <div className="px-6 py-4 border-b bg-gray-50/80 shrink-0">
      {/* Container relativo para a linha + círculos */}
      <div className="relative">
        {/* Trilha de fundo (cinza) — vai do centro do 1º ao centro do último círculo */}
        <div className="absolute top-3 left-3 right-3 h-0.5 bg-gray-200 rounded-full" />
        {/* Linha de progresso (colorida) */}
        {progress > 0 && (
          <div
            className="absolute top-3 left-3 h-0.5 bg-emerald-400 rounded-full transition-all duration-500 ease-in-out"
            style={{ width: `calc(${progress * 100}% - ${progress * 24}px)` }}
          />
        )}
        {/* Círculos + labels */}
        <div className="relative flex justify-between">
          {STEP_LABELS.map((label, i) => {
            const step   = i + 1;
            const done   = step < current;
            const active = step === current;
            return (
              <div key={label} className="flex flex-col items-center gap-1.5">
                <div className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all duration-300 z-10 relative',
                  done   && 'bg-emerald-500 text-white shadow-sm shadow-emerald-200',
                  active && 'bg-primary text-primary-foreground shadow-sm shadow-primary/30 ring-2 ring-primary/20',
                  !done && !active && 'bg-gray-200 text-gray-400',
                )}>
                  {done ? <CheckCircle className="h-3.5 w-3.5" /> : step}
                </div>
                <span className={cn(
                  'text-[10px] sm:text-xs font-medium transition-colors duration-200 text-center leading-tight',
                  active ? 'text-primary' : done ? 'text-emerald-600' : 'text-gray-400',
                )}>
                  {/* Abreviar em telas muito pequenas */}
                  <span className="hidden xs:inline sm:inline">{label}</span>
                  <span className="xs:hidden sm:hidden">{step}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─── Success screen ──────────────────────────────────────────────────────── */

function SuccessScreen({ onGo }: { onGo: () => void }) {
  const [count, setCount] = useState(4);
  useEffect(() => {
    const t = setInterval(() => setCount(p => {
      if (p <= 1) { clearInterval(t); onGo(); return 0; }
      return p - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [onGo]);

  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 text-center space-y-6">
      <div className="w-24 h-24 rounded-full bg-green-100 border-4 border-green-200 flex items-center justify-center mx-auto">
        <CheckCircle className="h-12 w-12 text-green-500" />
      </div>
      <div className="space-y-2">
        <h2 className="text-2xl font-bold">Cadastro realizado!</h2>
        <p className="text-muted-foreground">
          Redirecionando em <span className="font-semibold text-primary">{count}</span>s...
        </p>
      </div>
      <Button onClick={onGo} className="gap-2">
        Ir para o login agora <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

/* ─── Main component ──────────────────────────────────────────────────────── */

export function RegisterModal({ open, onClose, onSuccess, initialPlan }: {
  open: boolean;
  onClose: () => void;
  /** Plano pré-selecionado vindo do SelectPlanModal */
  initialPlan?: string;
  /** Quando fornecido, ativa modo admin: faz POST em /api/accounts/users/ sem trocar cookies */
  onSuccess?: () => void;
}) {
  const router   = useRouter();
  const { signUp } = useAuth();
  const today    = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [currentStep, setCurrentStep]   = useState(1);
  const [success, setSuccess]           = useState(false);
  const [submitting, setSubmitting]     = useState(false);
  const [errors, setErrors]             = useState<Record<string, string>>({});
  const [avatarUrl, setAvatarUrl]       = useState(DEFAULT_AVATAR_URL);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const [s1, setS1] = useState<Step1>({
    first_name: '', last_name: '', cpf: '', birth_date: '',
    email: '', phone: '', password: '', confirmPassword: '',
    state: '', city: '',
  });

  const emptyDraft = (): FormacaoDraft => ({ nivel_formacao: '', grau_academico: '', curso: null });
  const [draft, setDraft]       = useState<FormacaoDraft>(emptyDraft());
  const [formacoes, setFormacoes] = useState<FormacaoEntry[]>([]);

  const [s3, setS3] = useState<Step3>({
    certifications: [],
    languages: [],
  });

  const [s4, setS4] = useState<Step4>({
    is_mesario: false, is_jurado: false, is_military: false,
  });

  const u1 = <K extends keyof Step1>(k: K, v: Step1[K]) => setS1(p => ({ ...p, [k]: v }));
  const u4 = <K extends keyof Step4>(k: K, v: Step4[K]) => setS4(p => ({ ...p, [k]: v }));

  // Draft de formação
  const updateDraft = (patch: Partial<FormacaoDraft>) =>
    setDraft(p => {
      const next = { ...p, ...patch };
      if (patch.nivel_formacao !== undefined && patch.nivel_formacao !== p.nivel_formacao) {
        next.grau_academico = '';
        next.curso = null;
      }
      if (patch.grau_academico !== undefined && patch.grau_academico !== p.grau_academico) {
        next.curso = null;
      }
      return next;
    });

  const draftValid = !!draft.nivel_formacao && !!draft.curso &&
    (draft.nivel_formacao !== 'SUPERIOR' || !!draft.grau_academico);

  const commitDraft = () => {
    if (!draftValid) return;
    setFormacoes(p => [...p, { _id: Math.random().toString(36).slice(2), ...draft }]);
    setDraft(emptyDraft());
  };

  const removeFormacao = (id: string) => setFormacoes(p => p.filter(f => f._id !== id));

  // Certificações
  const addCert   = () => setS3(p => ({ ...p, certifications: [...p.certifications, emptyCert()] }));
  const removeCert = (id: string) => setS3(p => ({ ...p, certifications: p.certifications.filter(c => c._id !== id) }));
  const updateCert = (id: string, data: Partial<CertEntry>) =>
    setS3(p => ({ ...p, certifications: p.certifications.map(c => c._id === id ? { ...c, ...data } : c) }));

  // Idiomas
  const addLang    = () => setS3(p => ({ ...p, languages: [...p.languages, emptyLang()] }));
  const removeLang  = (id: string) => setS3(p => ({ ...p, languages: p.languages.filter(l => l._id !== id) }));
  const updateLang  = (id: string, data: Partial<LangEntry>) =>
    setS3(p => ({ ...p, languages: p.languages.map(l => l._id === id ? { ...l, ...data } : l) }));

  // Validação da etapa 1
  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!s1.first_name.trim() || s1.first_name.trim().length < 2) errs.first_name = 'Nome deve ter no mínimo 2 caracteres';
    if (!s1.last_name.trim() || s1.last_name.trim().length < 2) errs.last_name = 'Sobrenome deve ter no mínimo 2 caracteres';
    if (!/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(s1.cpf)) errs.cpf = 'CPF inválido';
    if (!s1.birth_date) errs.birth_date = 'Data de nascimento é obrigatória';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s1.email)) errs.email = 'E-mail inválido';
    if (!/^[\d\s()\-.+]{10,}$/.test(s1.phone)) errs.phone = 'Telefone inválido';
    if (s1.password.length < 6) errs.password = 'Senha deve ter no mínimo 6 caracteres';
    if (s1.password !== s1.confirmPassword) errs.confirmPassword = 'As senhas não coincidem';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    // Etapa de formação é opcional; lista vazia é permitida
    setErrors({});
    return true;
  };

  const handleNext = () => {
    if (currentStep === 1 && !validateStep1()) return;
    if (currentStep === 2 && !validateStep2()) return;
    setErrors({});
    setCurrentStep(p => p + 1);
  };

  const handleBack = () => {
    setErrors({});
    setCurrentStep(p => p - 1);
  };

  const handleSubmit = async () => {
    setSubmitting(true);

    const academic_formations = formacoes
      .filter(f => f.nivel_formacao && f.curso)
      .map((f, i) => ({
        nivel_formacao: f.nivel_formacao,
        curso_id: f.curso!.id,
        order: i,
      }));

    const certifications = s3.certifications
      .filter(c => c.name.trim())
      .map(({ _id, ...c }) => c);

    const languages = s3.languages
      .filter(l => l.language.trim())
      .map(({ _id, ...l }) => l);

    const payload = {
      first_name:         s1.first_name.trim(),
      last_name:          s1.last_name.trim(),
      cpf:                s1.cpf.trim(),
      phone:              s1.phone.trim(),
      birth_date:         s1.birth_date || null,
      state:              s1.state?.trim().toUpperCase() || '',
      city:               s1.city?.trim() || '',
      avatar_url:         avatarUrl,
      academic_formations,
      certifications,
      languages,
      is_mesario:  s4.is_mesario,
      is_jurado:   s4.is_jurado,
      is_military: s4.is_military,
      signup_plan: initialPlan || 'free',
    };

    if (onSuccess) {
      // Modo admin: cria usuário via endpoint protegido sem trocar cookies do admin
      try {
        const res = await fetch(`${API}/accounts/users/`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: s1.email.trim(), password: s1.password, ...payload }),
        });
        setSubmitting(false);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          const msg =
            err.email?.[0] || err.cpf?.[0] || err.password?.[0] ||
            err.detail || 'Erro ao criar usuário.';
          toast.error('Erro ao criar usuário', { description: msg });
          return;
        }
        toast.success('Usuário criado com sucesso!', {
          description: 'Um e-mail foi enviado com os dados de acesso.',
        });
        onClose();
        setTimeout(() => { setCurrentStep(1); setErrors({}); setDraft(emptyDraft()); setFormacoes([]); }, 300);
        onSuccess();
      } catch (e: any) {
        setSubmitting(false);
        toast.error('Erro de conexão', { description: e.message });
      }
      return;
    }

    const { error } = await signUp(s1.email.trim(), s1.password, payload);
    setSubmitting(false);

    if (error) {
      toast.error('Erro no cadastro', { description: error.message });
      return;
    }
    setSuccess(true);
  };

  const handleClose = (next: boolean) => {
    if (!next && !submitting) {
      onClose();
      setTimeout(() => {
        setCurrentStep(1);
        setSuccess(false);
        setErrors({});
        setDraft(emptyDraft());
        setFormacoes([]);
      }, 300);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-w-4xl flex flex-col p-0 gap-0 overflow-hidden max-h-[90dvh] sm:max-h-[calc(100vh-2rem)]">

        {success ? (
          <SuccessScreen onGo={() => { onClose(); router.push('/login'); }} />
        ) : (
          <>
            {/* Header */}
            <DialogHeader className="shrink-0 border-b px-6 py-4 bg-white">
              <div className="flex items-center gap-3 pr-8">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
                  <Brain className="h-5 w-5 text-primary-foreground" />
                </div>
                <div>
                  <DialogTitle className="text-lg">Criar conta</DialogTitle>
                  <p className="text-xs text-muted-foreground">
                    Etapa {currentStep} de 4: {STEP_LABELS[currentStep - 1]}
                  </p>
                </div>
              </div>
            </DialogHeader>

            {/* Progress */}
            <StepProgress current={currentStep} />

            {/* Content - div nativa com overflow-y-auto para melhor scroll mobile */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
              style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
            >
              <div className="px-6 py-5">

                {/* ─── STEP 1: Identificação ────────────────────────────── */}
                {currentStep === 1 && (
                  <div className="space-y-5">
                    {/* Avatar picker */}
                    <div className="flex flex-col items-center gap-2 pb-1">
                      <div className="relative">
                        <img
                          src={avatarUrl}
                          alt="Seu avatar"
                          className="w-20 h-20 rounded-2xl object-cover shadow-md ring-4 ring-background"
                        />
                        <button
                          type="button"
                          onClick={() => setAvatarPickerOpen(true)}
                          className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow hover:bg-primary/90 transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">Clique no lápis para escolher seu avatar</p>
                    </div>

                    <SectionHeader
                      icon={<User className="h-3.5 w-3.5" />}
                      label="Dados pessoais"
                      sub="Suas informações básicas de identificação"
                    />

                    {/* Todos os campos em um único grid 2-colunas */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Nome *" error={errors.first_name}>
                        <IInput icon={<User className="h-3.5 w-3.5" />} placeholder="João"
                          value={s1.first_name} onChange={e => u1('first_name', e.target.value)} />
                      </Field>
                      <Field label="Sobrenome *" error={errors.last_name}>
                        <IInput icon={<User className="h-3.5 w-3.5" />} placeholder="Silva"
                          value={s1.last_name} onChange={e => u1('last_name', e.target.value)} />
                      </Field>
                      <Field label="CPF *" error={errors.cpf}>
                        <IInput icon={<CreditCard className="h-3.5 w-3.5" />} placeholder="000.000.000-00"
                          value={s1.cpf} onChange={e => u1('cpf', e.target.value)} />
                      </Field>
                      <Field label="Data de nascimento *" error={errors.birth_date}>
                        <IInput type="date" icon={<CalendarDays className="h-3.5 w-3.5" />}
                          max={today} value={s1.birth_date} onChange={e => u1('birth_date', e.target.value)} />
                      </Field>
                      <Field label="E-mail *" error={errors.email}>
                        <IInput type="email" icon={<Mail className="h-3.5 w-3.5" />} placeholder="seu@email.com"
                          value={s1.email} onChange={e => u1('email', e.target.value)} />
                      </Field>
                      <Field label="Telefone/WhatsApp *" error={errors.phone}>
                        <IInput type="tel" icon={<Phone className="h-3.5 w-3.5" />} placeholder="(11) 99999-9999"
                          value={s1.phone} onChange={e => u1('phone', e.target.value)} />
                      </Field>
                      <Field label="Senha *" error={errors.password}>
                        <IInput type="password" icon={<Lock className="h-3.5 w-3.5" />} placeholder="Mínimo 6 caracteres"
                          value={s1.password} onChange={e => u1('password', e.target.value)} />
                      </Field>
                      <Field label="Confirmar senha *" error={errors.confirmPassword}>
                        <IInput type="password" icon={<Lock className="h-3.5 w-3.5" />} placeholder="Repita a senha"
                          value={s1.confirmPassword} onChange={e => u1('confirmPassword', e.target.value)} />
                      </Field>
                      <LocationFields
                        stateCode={s1.state}
                        city={s1.city}
                        errors={{ state: errors.state, city: errors.city }}
                        onStateChange={v => { u1('state', v); u1('city', ''); }}
                        onCityChange={v => u1('city', v)}
                      />
                    </div>
                  </div>
                )}

                {/* ─── STEP 2: Formações Acadêmicas ─────────────────────── */}
                {currentStep === 2 && (
                  <div className="space-y-5">
                    <SectionHeader
                      icon={<GraduationCap className="h-3.5 w-3.5" />}
                      label="Formação Acadêmica"
                      sub="Adicione suas formações. Você pode adicionar mais de uma."
                    />

                    {/* Formulário de draft (fixo no topo) */}
                    <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="Nível de formação *">
                          <Sel
                            value={draft.nivel_formacao}
                            onChange={v => updateDraft({ nivel_formacao: v })}
                            placeholder="Selecione o nível…"
                            options={NIVEIS_FORMACAO}
                          />
                        </Field>
                        {draft.nivel_formacao === 'SUPERIOR' && (
                          <Field label="Grau acadêmico *">
                            <Sel
                              value={draft.grau_academico}
                              onChange={v => updateDraft({ grau_academico: v })}
                              placeholder="Selecione o grau…"
                              options={GRAUS_ACADEMICOS}
                            />
                          </Field>
                        )}
                      </div>
                      <Field label="Curso *">
                        <CourseAutocomplete
                          nivel={draft.nivel_formacao}
                          grau={draft.nivel_formacao === 'SUPERIOR' ? draft.grau_academico : undefined}
                          value={draft.curso}
                          onChange={curso => updateDraft({ curso })}
                          placeholder={
                            !draft.nivel_formacao
                              ? 'Selecione o nível primeiro…'
                              : draft.nivel_formacao === 'SUPERIOR' && !draft.grau_academico
                              ? 'Selecione o grau primeiro…'
                              : 'Digite para buscar o curso…'
                          }
                          disabled={!draft.nivel_formacao || (draft.nivel_formacao === 'SUPERIOR' && !draft.grau_academico)}
                        />
                      </Field>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          onClick={commitDraft}
                          disabled={!draftValid}
                          className="gap-2"
                        >
                          <Plus className="h-3.5 w-3.5" /> Adicionar formação
                        </Button>
                      </div>
                    </div>

                    {/* Lista de formações adicionadas */}
                    {formacoes.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-5 text-center text-sm text-muted-foreground">
                        Nenhuma formação adicionada ainda.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Formações adicionadas
                        </p>
                        {formacoes.map(f => {
                          const nivelLabel = NIVEIS_FORMACAO.find(n => n.value === f.nivel_formacao)?.label ?? f.nivel_formacao;
                          const grauLabel  = GRAUS_ACADEMICOS.find(g => g.value === f.grau_academico)?.label;
                          const subtitle   = [nivelLabel, grauLabel].filter(Boolean).join(' · ');
                          return (
                            <div key={f._id} className="flex items-center gap-3 rounded-lg border border-gray-100 bg-background px-3 py-2.5">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <GraduationCap className="h-4 w-4" />
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold truncate">{f.curso?.nome ?? '—'}</p>
                                <p className="text-xs text-muted-foreground">{subtitle}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeFormacao(f._id)}
                                className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ─── STEP 3: Certificações & Idiomas ─────────────────── */}
                {currentStep === 3 && (
                  <div className="space-y-6">

                    {/* Certificações */}
                    <div>
                      <SectionHeader
                        icon={<Award className="h-3.5 w-3.5" />}
                        label="Certificações"
                        sub="AWS, Azure, Scrum, ITIL, PMP e outros"
                      />

                      <div className="space-y-3">
                        {s3.certifications.map(cert => (
                          <div key={cert._id} className="rounded-xl border border-gray-100 bg-gray-50/50 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-primary uppercase tracking-widest">
                                Certificação
                              </span>
                              <button type="button" onClick={() => removeCert(cert._id)}
                                className="p-1 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <Field label="Nome da certificação *">
                              <Input className="h-9 text-sm" placeholder="Ex.: AWS Solutions Architect, PMP..."
                                value={cert.name} onChange={e => updateCert(cert._id, { name: e.target.value })} />
                            </Field>
                          </div>
                        ))}

                        <Button type="button" variant="outline" size="sm" onClick={addCert}
                          className="w-full gap-2 border-dashed">
                          <Plus className="h-3.5 w-3.5" /> Adicionar certificação
                        </Button>
                      </div>
                    </div>

                    <div className="border-t" />

                    {/* Idiomas */}
                    <div>
                      <SectionHeader
                        icon={<Languages className="h-3.5 w-3.5" />}
                        label="Idiomas"
                        sub="Informe seus idiomas e níveis de proficiência"
                      />

                      <div className="space-y-3">
                        {s3.languages.map(lang => (
                          <div key={lang._id} className="rounded-xl border border-gray-100 bg-gray-50/50 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-primary uppercase tracking-widest">Idioma</span>
                              <button type="button" onClick={() => removeLang(lang._id)}
                                className="p-1 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <Field label="Idioma *">
                              <Sel value={lang.language}
                                onChange={v => updateLang(lang._id, { language: v })}
                                placeholder="Selecione..."
                                options={POPULAR_LANGUAGES.map(l => ({ value: l, label: l }))} />
                            </Field>
                          </div>
                        ))}

                        <Button type="button" variant="outline" size="sm" onClick={addLang}
                          className="w-full gap-2 border-dashed">
                          <Plus className="h-3.5 w-3.5" /> Adicionar idioma
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── STEP 4: Perfil profissional & Critérios ─────────── */}
                {currentStep === 4 && (
                  <div className="space-y-6">

                    {/* Critérios */}
                    <div>
                      <SectionHeader
                        icon={<ShieldCheck className="h-3.5 w-3.5" />}
                        label="Critérios de desempate"
                        sub="Informações utilizadas em desempate em concursos públicos"
                      />
                      <div className="space-y-2.5">
                        {[
                          { key: 'is_mesario',  label: 'Já atuou como mesário eleitoral?' },
                          { key: 'is_jurado',   label: 'Já atuou como jurado do Tribunal do Júri?' },
                          { key: 'is_military', label: 'Prestou serviço militar obrigatório?' },
                        ].map(item => (
                          <label key={item.key}
                            className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background/80 px-3 py-3 hover:bg-muted/50 transition-colors">
                            <Checkbox
                              checked={s4[item.key as keyof Step4] as boolean}
                              onCheckedChange={v => u4(item.key as keyof Step4, v === true as any)}
                              className="mt-0.5 shrink-0"
                            />
                            <span className="text-sm leading-snug">{item.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Resumo */}
                    <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4">
                      <p className="text-sm font-semibold text-emerald-700 mb-2">Pronto para criar sua conta</p>
                      <ul className="text-xs text-emerald-600 space-y-0.5">
                        <li>• Formações: {formacoes.filter(f => f.curso).length} adicionadas</li>
                        <li>• Certificações: {s3.certifications.filter(c => c.name).length}</li>
                        <li>• Idiomas: {s3.languages.filter(l => l.language).length}</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t bg-background px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                {currentStep === 1 ? (
                  <p className="text-sm text-muted-foreground">
                    Já tem conta?{' '}
                    <Link href="/login" className="text-primary font-medium hover:underline" onClick={onClose}>
                      Entrar
                    </Link>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Etapas 2, 3 e 4 são opcionais
                  </p>
                )}
              </div>

              <div className="flex gap-2 w-full sm:w-auto">
                {currentStep > 1 && (
                  <Button type="button" variant="outline" onClick={handleBack} className="gap-2 flex-1 sm:flex-none">
                    <ArrowLeft className="h-4 w-4" /> Anterior
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleClose(false)}
                  className="flex-1 sm:flex-none sm:hidden"
                >
                  Cancelar
                </Button>
                {currentStep < 4 ? (
                  <Button type="button" onClick={handleNext} className="gap-2 flex-1 sm:flex-none sm:min-w-32">
                    Próximo <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmit}
                    className="gap-2 flex-1 sm:flex-none sm:min-w-40 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0"
                  >
                    {submitting
                      ? <><Loader2 className="h-4 w-4 animate-spin" />Criando...</>
                      : <><CheckCircle className="h-4 w-4" />Criar conta</>}
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>

      <AvatarPicker
        open={avatarPickerOpen}
        current={avatarUrl}
        onSelect={url => setAvatarUrl(url)}
        onClose={() => setAvatarPickerOpen(false)}
      />
    </Dialog>
  );
}
