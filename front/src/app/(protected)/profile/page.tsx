'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ProfileSkeleton } from '@/components/loading';
import {
  Loader2, Save, User, Mail, CreditCard, Phone,
  ShieldCheck, CalendarDays, Gavel, Shield,
  Pencil, Accessibility, Lock, GraduationCap, Plus, Trash2,
  MapPin, ChevronsUpDown, Check, Award, Languages, MessageCircle,
  AlertTriangle,
} from 'lucide-react';
import { API } from '@/lib/api';
import { UserAvatar } from '@/components/common/UserAvatar';
import { AvatarPicker } from '@/components/common/AvatarPicker';
import { SecurityCard } from '@/components/profile/SecurityCard';
import { PremiumBadge } from '@/components/common/PremiumBadge';
import { DEFAULT_AVATAR_URL } from '@/lib/avatars';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel,
} from '@/components/ui/alert-dialog';

/* ── Constants ─────────────────────────────────────────────────────────────── */

const POPULAR_LANGUAGES = [
  'Inglês', 'Espanhol', 'Francês', 'Alemão', 'Italiano',
  'Mandarim', 'Japonês', 'Português', 'Russo', 'Árabe',
];

const RACA_COR_OPTIONS = [
  { value: 'nao_informado', label: 'Não Informado' },
  { value: 'branca',        label: 'Branca' },
  { value: 'preta',         label: 'Preta' },
  { value: 'parda',         label: 'Parda' },
  { value: 'amarela',       label: 'Amarela' },
  { value: 'indigena',      label: 'Indígena' },
];

const FORMATION_LEVEL_OPTIONS = [
  { value: 'fund_completo',     label: 'Ensino Fundamental Completo' },
  { value: 'medio_completo',    label: 'Ensino Médio Completo' },
  { value: 'medio_tecnico',     label: 'Ensino Médio Técnico' },
  { value: 'profissionalizante',label: 'Curso Profissionalizante' },
  { value: 'tecnologo',         label: 'Tecnólogo' },
  { value: 'graduacao_bach',    label: 'Graduação' },
  { value: 'mba',               label: 'MBA' },
  { value: 'especializacao',    label: 'Pós-Graduação (Especialização)' },
  { value: 'residencia',        label: 'Residência' },
  { value: 'mestrado',          label: 'Mestrado' },
  { value: 'doutorado',         label: 'Doutorado' },
  { value: 'pos_doutorado',     label: 'Pós-Doutorado' },
];


const ROLE_LABEL: Record<string, string> = {
  admin:       'Administrador',
  creator:     'Criador',
  participant: 'Participante',
};

const ROLE_COLOR: Record<string, string> = {
  admin:       'bg-red-500/10 text-red-600 border-red-500/20',
  creator:     'bg-primary/10 text-primary border-primary/20',
  participant: 'bg-muted text-muted-foreground border-border',
};

/* ── Sub-components ─────────────────────────────────────────────────────────── */

function SectionHeader({ icon: Icon, title, iconCn = 'text-primary bg-primary/10' }: {
  icon: React.ElementType; title: string; iconCn?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 mb-5">
      <div className={cn('p-1.5 rounded-lg', iconCn)}>
        <Icon className="h-3.5 w-3.5" />
      </div>
      <h3 className="text-sm font-semibold">{title}</h3>
    </div>
  );
}

function Field({ label, children, hint }: {
  label: string; children: React.ReactNode; hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        {label}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ReadOnlyRow({ icon: Icon, label, value }: {
  icon: React.ElementType; label: string; value: string;
}) {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-muted/40 border border-border/40">
      <div className="p-1.5 rounded-md bg-background border border-border/40 shrink-0">
        <Icon className="h-3 w-3 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold leading-none">{label}</p>
        <p className="text-sm font-medium truncate mt-1">{value || '-'}</p>
      </div>
      <Lock className="h-3 w-3 text-muted-foreground/30 shrink-0" />
    </div>
  );
}

function ToggleRow({ icon: Icon, title, description, checked, onCheckedChange, accent }: {
  icon: React.ElementType; title: string; description: string;
  checked: boolean; onCheckedChange: (v: boolean) => void; accent: string;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onCheckedChange(!checked)}
      onKeyDown={e => e.key === ' ' && onCheckedChange(!checked)}
      className={cn(
        'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all select-none',
        checked ? `${accent} shadow-sm` : 'bg-card border-border/50 hover:bg-muted/30',
      )}
    >
      <div className={cn('p-2 rounded-lg shrink-0 transition-colors', checked ? 'bg-white/20 dark:bg-black/20' : 'bg-muted')}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold leading-tight">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{description}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        onClick={e => e.stopPropagation()}
      />
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────────── */

const EMPTY_FORM = { level: '' };

interface IbgeState { id: number; sigla: string; nome: string; }
interface IbgeCity  { id: number; nome: string; }

export default function ProfilePage() {
  const { user, profile, roles, trial, refreshProfile, signOut } = useAuth();
  useEffect(() => { document.title = 'NexusIA | Perfil'; }, []);

  /* profile fields */
  const [saving,           setSaving]           = useState(false);
  const [firstName,        setFirstName]        = useState('');
  const [lastName,         setLastName]         = useState('');
  const [phone,            setPhone]            = useState('');
  const [avatarUrl,        setAvatarUrl]        = useState('');
  const [birthDate,        setBirthDate]        = useState('');
  const [isMesario,        setIsMesario]        = useState(false);
  const [isJurado,         setIsJurado]         = useState(false);
  const [isMilitary,       setIsMilitary]       = useState(false);
  const [isPcd,            setIsPcd]            = useState(false);
  const [racaCor,          setRacaCor]          = useState('nao_informado');
  const [uf,               setUf]               = useState('');
  const [city,             setCity]             = useState('');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  /* IBGE */
  const [stateOptions,   setStateOptions]   = useState<IbgeState[]>([]);
  const [cityOptions,    setCityOptions]    = useState<IbgeCity[]>([]);
  const [loadingCities,  setLoadingCities]  = useState(false);
  const [cityOpen,       setCityOpen]       = useState(false);

  /* formations */
  const [formations,  setFormations]  = useState<any[]>([]);
  const [showForm,    setShowForm]    = useState(false);
  const [editingId,   setEditingId]   = useState<string | null>(null);
  const [formData,    setFormData]    = useState(EMPTY_FORM);
  const [formSaving,  setFormSaving]  = useState(false);
  const [deletingId,  setDeletingId]  = useState<string | null>(null);

  /* certifications */
  const [certifications,   setCertifications]   = useState<{id: string; name: string}[]>([]);
  const [showCertForm,     setShowCertForm]     = useState(false);
  const [certName,         setCertName]         = useState('');
  const [certSaving,       setCertSaving]       = useState(false);
  const [certDeletingId,   setCertDeletingId]   = useState<string | null>(null);

  /* languages */
  const [languages,        setLanguages]        = useState<{id: string; language: string}[]>([]);
  const [showLangForm,     setShowLangForm]     = useState(false);
  const [langValue,        setLangValue]        = useState('');
  const [langSaving,       setLangSaving]       = useState(false);
  const [langDeletingId,   setLangDeletingId]   = useState<string | null>(null);

  /* delete account */
  const [showDeleteModal,  setShowDeleteModal]  = useState(false);
  const [deleteReason,     setDeleteReason]     = useState('');
  const [deleteDetail,     setDeleteDetail]     = useState('');
  const [deleteSaving,     setDeleteSaving]     = useState(false);

  /* Load IBGE states once */
  useEffect(() => {
    fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome')
      .then(r => r.json())
      .then(setStateOptions)
      .catch((err) => {
        console.error('Erro ao carregar dados do IBGE:', err);
      });
  }, []);

  /* Load cities whenever UF changes */
  useEffect(() => {
    if (!uf) { setCityOptions([]); return; }
    setLoadingCities(true);
    fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`)
      .then(r => r.json())
      .then(setCityOptions)
      .catch((err) => {
        console.error('Erro ao carregar cidades:', err);
        setCityOptions([]);
      })
      .finally(() => setLoadingCities(false));
  }, [uf]);

  /* Populate from profile */
  useEffect(() => {
    if (!profile) return;
    setFirstName(profile.first_name    ?? '');
    setLastName(profile.last_name      ?? '');
    setPhone(profile.phone             ?? '');
    setAvatarUrl(profile.avatar_url    ?? DEFAULT_AVATAR_URL);
    setBirthDate(profile.birth_date    ?? '');
    setIsMesario(profile.is_mesario    ?? false);
    setIsJurado(profile.is_jurado      ?? false);
    setIsMilitary(profile.is_military  ?? false);
    setIsPcd(profile.pcd               ?? false);
    setRacaCor(profile.raca_cor        ?? 'nao_informado');
    setUf(profile.state                ?? '');
    setCity(profile.city               ?? '');
    setFormations(profile.academic_formations ?? []);
    setCertifications(profile.certifications  ?? []);
    setLanguages(profile.languages            ?? []);
  }, [profile]);

  const isDirty = useMemo(() => {
    if (!profile) return false;
    return (
      firstName  !== (profile.first_name   ?? '') ||
      lastName   !== (profile.last_name    ?? '') ||
      phone      !== (profile.phone        ?? '') ||
      avatarUrl  !== (profile.avatar_url   ?? '') ||
      birthDate  !== (profile.birth_date   ?? '') ||
      isMesario  !== (profile.is_mesario   ?? false) ||
      isJurado   !== (profile.is_jurado    ?? false) ||
      isMilitary !== (profile.is_military  ?? false) ||
      isPcd      !== (profile.pcd          ?? false) ||
      racaCor    !== (profile.raca_cor     ?? 'nao_informado') ||
      uf         !== (profile.state        ?? '') ||
      city       !== (profile.city         ?? '')
    );
  }, [profile, firstName, lastName, phone, avatarUrl, birthDate,
      isMesario, isJurado, isMilitary, isPcd, racaCor, uf, city]);

  const handleSave = async () => {
    if (!isDirty) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/accounts/profile/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          first_name:  firstName,
          last_name:   lastName,
          phone,
          avatar_url:  avatarUrl || null,
          birth_date:  birthDate || null,
          is_mesario:  isMesario,
          is_jurado:   isJurado,
          is_military: isMilitary,
          pcd:         isPcd,
          raca_cor:    racaCor,
          state:       uf,
          city,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao salvar');
      }
      await refreshProfile();
      toast.success('Perfil atualizado com sucesso!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  /* ── Formation handlers ── */

  const openAdd = () => { setEditingId(null); setFormData(EMPTY_FORM); setShowForm(true); };

  const openEdit = (f: any) => {
    setEditingId(f.id);
    setFormData({ level: f.level });
    setShowForm(true);
  };

  const cancelForm = () => { setShowForm(false); setEditingId(null); setFormData(EMPTY_FORM); };

  const saveFormation = async () => {
    if (!formData.level) { toast.error('Selecione o nível de formação.'); return; }
    setFormSaving(true);
    try {
      const url    = editingId ? `${API}/accounts/me/academic/${editingId}/` : `${API}/accounts/me/academic/`;
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ level: formData.level }),
      });
      if (!res.ok) throw new Error('Erro ao salvar formação.');
      await refreshProfile();
      cancelForm();
      toast.success(editingId ? 'Formação atualizada!' : 'Formação adicionada!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setFormSaving(false);
    }
  };

  const deleteFormation = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`${API}/accounts/me/academic/${id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok) throw new Error('Erro ao excluir formação.');
      await refreshProfile();
      toast.success('Formação removida.');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  /* ── Certification handlers ── */
  const addCertification = async () => {
    if (!certName.trim()) { toast.error('Digite o nome da certificação.'); return; }
    setCertSaving(true);
    try {
      const res = await fetch(`${API}/accounts/me/certifications/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: certName.trim() }),
      });
      if (!res.ok) throw new Error('Erro ao salvar certificação.');
      await refreshProfile();
      setCertName('');
      setShowCertForm(false);
      toast.success('Certificação adicionada!');
    } catch (err: any) { toast.error(err.message); }
    finally { setCertSaving(false); }
  };

  const deleteCertification = async (id: string) => {
    setCertDeletingId(id);
    try {
      const res = await fetch(`${API}/accounts/me/certifications/${id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok) throw new Error('Erro ao excluir.');
      await refreshProfile();
      toast.success('Certificação removida.');
    } catch (err: any) { toast.error(err.message); }
    finally { setCertDeletingId(null); }
  };

  /* ── Language handlers ── */
  const addLanguage = async () => {
    if (!langValue) { toast.error('Selecione um idioma.'); return; }
    setLangSaving(true);
    try {
      const res = await fetch(`${API}/accounts/me/languages/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: langValue }),
      });
      if (!res.ok) throw new Error('Erro ao salvar idioma.');
      await refreshProfile();
      setLangValue('');
      setShowLangForm(false);
      toast.success('Idioma adicionado!');
    } catch (err: any) { toast.error(err.message); }
    finally { setLangSaving(false); }
  };

  const deleteLanguage = async (id: string) => {
    setLangDeletingId(id);
    try {
      const res = await fetch(`${API}/accounts/me/languages/${id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok) throw new Error('Erro ao excluir.');
      await refreshProfile();
      toast.success('Idioma removido.');
    } catch (err: any) { toast.error(err.message); }
    finally { setLangDeletingId(null); }
  };

  /* ── Delete account handler ── */
  const handleDeleteAccount = async () => {
    if (!deleteReason) { toast.error('Selecione um motivo.'); return; }
    setDeleteSaving(true);
    try {
      const res = await fetch(`${API}/accounts/me/delete/`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: deleteReason, reason_detail: deleteDetail }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? 'Erro ao excluir conta.');
      }
      toast.success('Conta excluída com sucesso.');
      await signOut();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleteSaving(false);
    }
  };

  if (!profile) {
    return (
      <Layout>
        <ProfileSkeleton />
      </Layout>
    );
  }

  const levelLabel = (l: string) => FORMATION_LEVEL_OPTIONS.find(o => o.value === l)?.label ?? l;

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] bg-muted/20">
        <div className="container max-w-6xl py-8 px-4 lg:px-8">
          <div className="flex flex-col lg:flex-row gap-6 items-start">

            {/* ══ SIDEBAR ═══════════════════════════════════════════════════════ */}
            <aside className="w-full lg:w-[17rem] xl:w-72 shrink-0 lg:sticky lg:top-6">
              <Card className="overflow-hidden border-border/60 shadow-sm">
                <div className="h-[72px] bg-gradient-to-br from-primary/40 via-accent/20 to-primary/10 relative overflow-hidden">
                  <div className="absolute -top-4 -right-4 w-24 h-24 rounded-full bg-white/10 blur-xl" />
                  <div className="absolute -bottom-2 -left-2 w-16 h-16 rounded-full bg-accent/20 blur-lg" />
                </div>

                <CardContent className="px-4 pb-5">
                  <div className="flex flex-col items-center -mt-9 mb-4 gap-2">
                    <UserAvatar avatarUrl={avatarUrl} name={`${firstName} ${lastName}`} size="xl" ring premium={trial.has_active_subscription} />
                    <Button type="button" variant="outline" size="sm" className="gap-1.5 h-7 text-xs px-3"
                      onClick={() => setAvatarPickerOpen(true)}>
                      <Pencil className="h-3 w-3" />Alterar avatar
                    </Button>
                  </div>

                  <div className="text-center mb-4">
                    <h2 className="font-bold text-base leading-tight">{firstName} {lastName}</h2>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate px-2">{user?.email}</p>
                    <div className="flex flex-wrap justify-center gap-1 mt-2.5">
                      {roles.map(role => (
                        <span key={role} className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                          ROLE_COLOR[role] ?? ROLE_COLOR.participant,
                        )}>
                          <ShieldCheck className="h-2.5 w-2.5" />
                          {ROLE_LABEL[role] ?? role}
                        </span>
                      ))}
                      {trial.has_active_subscription && <PremiumBadge size="xs" />}
                    </div>
                  </div>

                  <Separator className="mb-4" />

                  <div className="space-y-2 mb-4">
                    <ReadOnlyRow icon={Mail}       label="E-mail" value={user?.email ?? ''} />
                    <ReadOnlyRow icon={CreditCard} label="CPF"    value={profile.cpf ?? ''} />
                  </div>

                  <Separator className="mb-4" />

                  <div className="space-y-2">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Critérios de Desempate</p>
                    <ToggleRow icon={Shield} title="Mesário" description="Mesário eleitoral"
                      checked={isMesario} onCheckedChange={setIsMesario} accent="bg-blue-500/5 border-blue-400/30" />
                    <ToggleRow icon={Gavel} title="Jurado" description="Jurado no Tribunal do Júri"
                      checked={isJurado} onCheckedChange={setIsJurado} accent="bg-violet-500/5 border-violet-400/30" />
                    <ToggleRow icon={ShieldCheck} title="Serviço Militar" description="Serviço militar obrigatório"
                      checked={isMilitary} onCheckedChange={setIsMilitary} accent="bg-emerald-500/5 border-emerald-400/30" />
                  </div>
                </CardContent>
              </Card>
            </aside>

            {/* ══ MAIN CONTENT ══════════════════════════════════════════════════ */}
            <main className="flex-1 min-w-0 space-y-5">

              {/* ── Dados Pessoais ── */}
              <Card className="border-border/60 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={User} title="Dados Pessoais" />
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Nome *">
                        <Input placeholder="Seu nome" value={firstName} onChange={e => setFirstName(e.target.value)} />
                      </Field>
                      <Field label="Sobrenome">
                        <Input placeholder="Seu sobrenome" value={lastName} onChange={e => setLastName(e.target.value)} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Telefone">
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                          <Input className="pl-9" placeholder="(11) 99999-9999" value={phone} onChange={e => setPhone(e.target.value)} />
                        </div>
                      </Field>
                      <Field label="Data de Nascimento">
                        <div className="relative">
                          <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                          <Input className="pl-9" type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} />
                        </div>
                      </Field>
                    </div>

                    {/* Estado + Cidade via IBGE */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Estado">
                        <Select
                          value={uf}
                          onValueChange={v => { setUf(v); setCity(''); }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione o estado" />
                          </SelectTrigger>
                          <SelectContent>
                            {stateOptions.map(s => (
                              <SelectItem key={s.id} value={s.sigla}>
                                {s.nome} ({s.sigla})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>

                      <Field label="Cidade">
                        <Popover open={cityOpen} onOpenChange={setCityOpen}>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              role="combobox"
                              aria-expanded={cityOpen}
                              disabled={!uf || loadingCities}
                              className="w-full justify-between font-normal text-sm"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                <span className="truncate">
                                  {loadingCities
                                    ? 'Carregando...'
                                    : city || (!uf ? 'Selecione o estado primeiro' : 'Selecione a cidade')
                                  }
                                </span>
                              </span>
                              <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                            <Command>
                              <CommandInput placeholder="Buscar cidade..." className="h-9" />
                              <CommandList>
                                <CommandEmpty>Nenhuma cidade encontrada.</CommandEmpty>
                                <CommandGroup>
                                  {cityOptions.map(c => (
                                    <CommandItem
                                      key={c.id}
                                      value={c.nome}
                                      onSelect={v => { setCity(v); setCityOpen(false); }}
                                    >
                                      <Check className={cn('mr-2 h-3.5 w-3.5', city === c.nome ? 'opacity-100' : 'opacity-0')} />
                                      {c.nome}
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              </CommandList>
                            </Command>
                          </PopoverContent>
                        </Popover>
                      </Field>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ── Cotas e Diversidade ── */}
              <Card className="border-border/60 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={Accessibility} title="Cotas e Diversidade" iconCn="text-orange-500 bg-orange-500/10" />
                  <div className="space-y-4">
                    <ToggleRow
                      icon={Accessibility}
                      title="Pessoa com Deficiência (PCD)"
                      description="Declaro que sou PCD para fins de cotas em concursos públicos"
                      checked={isPcd} onCheckedChange={setIsPcd}
                      accent="bg-orange-500/5 border-orange-400/30"
                    />
                    <Field label="Raça / Cor" hint="Autodeclaração conforme critérios do IBGE. Usada para identificar cotas nos editais.">
                      <Select value={racaCor} onValueChange={setRacaCor}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {RACA_COR_OPTIONS.map(opt => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                </CardContent>
              </Card>

              {/* ── Formação ── */}
              <Card className="border-border/60 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={GraduationCap} title="Formação" iconCn="text-sky-600 bg-sky-500/10" />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Formações Acadêmicas
                      </p>
                      {!showForm && (
                        <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={openAdd}>
                          <Plus className="h-3 w-3" />Adicionar
                        </Button>
                      )}
                    </div>

                    {formations.length === 0 && !showForm && (
                      <p className="text-sm text-muted-foreground text-center py-4">
                        Nenhuma formação cadastrada ainda.
                      </p>
                    )}

                    {formations.map(f => (
                      <div key={f.id} className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-muted/20">
                        <div className="p-2 rounded-lg bg-sky-500/10 shrink-0 mt-0.5">
                          <GraduationCap className="h-3.5 w-3.5 text-sky-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold leading-tight">
                            {f.curso_nome || levelLabel(f.level) || '—'}
                          </p>
                          {(f.nivel_display || f.level_display) && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {f.nivel_display || f.level_display}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => openEdit(f)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            disabled={deletingId === f.id} onClick={() => deleteFormation(f.id)}>
                            {deletingId === f.id
                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              : <Trash2 className="h-3.5 w-3.5" />
                            }
                          </Button>
                        </div>
                      </div>
                    ))}

                    {showForm && (
                      <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                        <p className="text-xs font-semibold text-primary">
                          {editingId ? 'Editar formação' : 'Nova formação'}
                        </p>

                        <Field label="Grau de formação *">
                          <Select
                            value={formData.level}
                            onValueChange={v => setFormData(d => ({ ...d, level: v }))}
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="Selecione o grau" />
                            </SelectTrigger>
                            <SelectContent>
                              {FORMATION_LEVEL_OPTIONS.map(opt => (
                                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>

                        <div className="flex justify-end gap-2 pt-1">
                          <Button variant="ghost" size="sm" onClick={cancelForm} disabled={formSaving}>Cancelar</Button>
                          <Button size="sm" onClick={saveFormation} disabled={formSaving} className="gap-1.5">
                            {formSaving
                              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Salvando...</>
                              : <><Save className="h-3.5 w-3.5" />Salvar</>
                            }
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* ── Certificações ── */}
              <Card className="border-border/60 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={Award} title="Certificações" iconCn="text-amber-600 bg-amber-500/10" />
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Certificações profissionais
                      </p>
                      {!showCertForm && (
                        <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs"
                          onClick={() => { setCertName(''); setShowCertForm(true); }}>
                          <Plus className="h-3 w-3" />Adicionar
                        </Button>
                      )}
                    </div>

                    {certifications.length === 0 && !showCertForm && (
                      <p className="text-sm text-muted-foreground text-center py-4">
                        Nenhuma certificação cadastrada ainda.
                      </p>
                    )}

                    {certifications.map(c => (
                      <div key={c.id} className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-muted/20">
                        <div className="p-2 rounded-lg bg-amber-500/10 shrink-0">
                          <Award className="h-3.5 w-3.5 text-amber-600" />
                        </div>
                        <p className="text-sm font-medium flex-1 min-w-0 truncate">{c.name}</p>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                          disabled={certDeletingId === c.id} onClick={() => deleteCertification(c.id)}>
                          {certDeletingId === c.id
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <Trash2 className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                    ))}

                    {showCertForm && (
                      <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                        <p className="text-xs font-semibold text-primary">Nova certificação</p>
                        <Field label="Nome da certificação *">
                          <Input className="h-9" placeholder="Ex.: AWS Solutions Architect, PMP..."
                            value={certName} onChange={e => setCertName(e.target.value)} />
                        </Field>
                        <div className="flex justify-end gap-2 pt-1">
                          <Button variant="ghost" size="sm" onClick={() => setShowCertForm(false)} disabled={certSaving}>Cancelar</Button>
                          <Button size="sm" onClick={addCertification} disabled={certSaving} className="gap-1.5">
                            {certSaving
                              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Salvando...</>
                              : <><Save className="h-3.5 w-3.5" />Salvar</>}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* ── Idiomas ── */}
              <Card className="border-border/60 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={Languages} title="Idiomas" iconCn="text-indigo-600 bg-indigo-500/10" />
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Idiomas que você domina
                      </p>
                      {!showLangForm && (
                        <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs"
                          onClick={() => { setLangValue(''); setShowLangForm(true); }}>
                          <Plus className="h-3 w-3" />Adicionar
                        </Button>
                      )}
                    </div>

                    {languages.length === 0 && !showLangForm && (
                      <p className="text-sm text-muted-foreground text-center py-4">
                        Nenhum idioma cadastrado ainda.
                      </p>
                    )}

                    {languages.map(l => (
                      <div key={l.id} className="flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-muted/20">
                        <div className="p-2 rounded-lg bg-indigo-500/10 shrink-0">
                          <Languages className="h-3.5 w-3.5 text-indigo-600" />
                        </div>
                        <p className="text-sm font-medium flex-1 min-w-0">{l.language}</p>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                          disabled={langDeletingId === l.id} onClick={() => deleteLanguage(l.id)}>
                          {langDeletingId === l.id
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <Trash2 className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                    ))}

                    {showLangForm && (
                      <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                        <p className="text-xs font-semibold text-primary">Novo idioma</p>
                        <Field label="Idioma *">
                          <Select value={langValue} onValueChange={setLangValue}>
                            <SelectTrigger className="h-9"><SelectValue placeholder="Selecione..." /></SelectTrigger>
                            <SelectContent>
                              {POPULAR_LANGUAGES.map(lang => (
                                <SelectItem key={lang} value={lang}>{lang}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <div className="flex justify-end gap-2 pt-1">
                          <Button variant="ghost" size="sm" onClick={() => setShowLangForm(false)} disabled={langSaving}>Cancelar</Button>
                          <Button size="sm" onClick={addLanguage} disabled={langSaving} className="gap-1.5">
                            {langSaving
                              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Salvando...</>
                              : <><Save className="h-3.5 w-3.5" />Salvar</>}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* ── Save ── */}
              <div className="flex justify-end">
                <Button onClick={handleSave} disabled={!isDirty || saving} className="gap-2">
                  {saving
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Salvando...</>
                    : <><Save className="h-3.5 w-3.5" />Salvar alterações</>
                  }
                </Button>
              </div>

              {/* ── Segurança: trocar senha e encerrar sessões ── */}
              <SecurityCard />

              {/* ── Zona de Perigo ── */}
              <Card className="border-destructive/30 shadow-sm">
                <CardContent className="pt-6 pb-6 px-6">
                  <SectionHeader icon={AlertTriangle} title="Zona de Perigo" iconCn="text-destructive bg-destructive/10" />
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-destructive/20 bg-destructive/5">
                    <div>
                      <p className="text-sm font-semibold text-destructive">Excluir minha conta</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Esta ação é irreversível. Todos os seus dados serão permanentemente removidos.
                      </p>
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      onClick={() => { setDeleteReason(''); setDeleteDetail(''); setShowDeleteModal(true); }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir conta
                    </Button>
                  </div>
                </CardContent>
              </Card>

            </main>
          </div>
        </div>
      </div>

      <AvatarPicker
        open={avatarPickerOpen}
        current={avatarUrl}
        onSelect={url => setAvatarUrl(url)}
        onClose={() => setAvatarPickerOpen(false)}
      />

      <AlertDialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Excluir conta permanentemente
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-muted-foreground">
              Todos os seus dados, simulados e histórico serão excluídos. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3 py-2">
            <Field label="Motivo *">
              <Select value={deleteReason} onValueChange={setDeleteReason}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um motivo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NOT_USING">Não estou mais usando</SelectItem>
                  <SelectItem value="NOT_SATISFIED">Não estou satisfeito</SelectItem>
                  <SelectItem value="PROBLEMS">Estou tendo problemas</SelectItem>
                  <SelectItem value="DOES_NOT_MEET_NEEDS">Não atende minhas necessidades</SelectItem>
                  <SelectItem value="OTHER">Outro motivo</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Detalhes (opcional)">
              <Input
                placeholder="Conte mais sobre o motivo..."
                value={deleteDetail}
                onChange={e => setDeleteDetail(e.target.value)}
              />
            </Field>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSaving}>Cancelar</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={deleteSaving || !deleteReason}
              className="gap-1.5"
            >
              {deleteSaving
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Excluindo...</>
                : <><Trash2 className="h-3.5 w-3.5" />Confirmar exclusão</>
              }
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
