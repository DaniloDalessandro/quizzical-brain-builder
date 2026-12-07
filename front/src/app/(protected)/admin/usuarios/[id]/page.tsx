'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ArrowLeft, Mail, Phone, CreditCard, CalendarDays,
  MapPin, Shield, Gavel, Crown, Users, GraduationCap,
  Accessibility, CheckCircle2, XCircle, User, Briefcase,
} from 'lucide-react';
import { API } from '@/lib/api';
import { PremiumBadge, premiumTooltip, type PremiumInfo } from '@/components/common/PremiumBadge';

interface UserProfile {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  cpf: string;
  phone: string;
  avatar_url: string | null;
  birth_date: string | null;
  city: string;
  state: string;
  is_mesario: boolean;
  is_jurado: boolean;
  is_military: boolean;
  pcd: boolean;
  raca_cor: string;
  raca_cor_display: string;
  education_level: string;
  education_level_display: string;
  academic_formations: {
    id: string;
    level: string;
    level_display: string;
    course_name: string;
    institution: string;
    status: string;
    status_display: string;
  }[];
  certifications: { id: string; name: string; issuer: string; year: number | null }[];
  languages: { id: string; language: string; level: string; level_display: string }[];
}

interface UserAdmin {
  id: string;
  email: string;
  is_active: boolean;
  date_joined: string;
  profile: UserProfile | null;
  roles: string[];
  premium?: PremiumInfo | null;
}

function fmt(d: string | null) {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('pt-BR');
}

function fmtCpf(v?: string) {
  if (!v) return '-';
  const d = v.replace(/\D/g, '');
  if (d.length !== 11) return v;
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

function fmtPhone(v?: string) {
  if (!v) return '-';
  const d = v.replace(/\D/g, '');
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return v;
}

function InfoRow({ icon: Icon, label, value }: { icon?: React.ElementType; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border/40 last:border-0">
      {Icon && <Icon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />}
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
        <div className="text-sm font-medium">{value ?? '-'}</div>
      </div>
    </div>
  );
}

function BoolCard({ value, label, icon: Icon }: { value: boolean; label: string; icon: React.ElementType }) {
  return (
    <div className={`flex items-center gap-2.5 rounded-lg border p-3 ${
      value
        ? 'bg-green-500/8 border-green-500/20'
        : 'bg-muted/40 border-border/40'
    }`}>
      <div className={`rounded-full p-1.5 ${value ? 'bg-green-500/15' : 'bg-muted'}`}>
        <Icon className={`h-3.5 w-3.5 ${value ? 'text-green-600' : 'text-muted-foreground'}`} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground leading-tight">{label}</p>
        <p className={`text-xs font-semibold ${value ? 'text-green-600' : 'text-muted-foreground'}`}>
          {value ? 'Sim' : 'Não'}
        </p>
      </div>
    </div>
  );
}

const roleColors: Record<string, string> = {
  admin:       'bg-red-500/10 text-red-500 border-red-500/20',
  participant: 'bg-green-500/10 text-green-600 border-green-500/20',
  creator:     'bg-blue-500/10 text-blue-600 border-blue-500/20',
};
const roleLabels: Record<string, string> = {
  admin:       'Administrador',
  participant: 'Participante',
  creator:     'Criador',
};
const RoleIcon: Record<string, typeof Crown> = {
  admin:       Crown,
  participant: Users,
  creator:     Shield,
};

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<UserAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    fetch(`${API}/accounts/users/${id}/`, { credentials: 'include' })
      .then(r => {
        if (r.status === 404) { setNotFound(true); return null; }
        return r.json();
      })
      .then(data => { if (data) setUser(data); })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id]);

  const displayName =
    user?.profile?.full_name?.trim() ||
    [user?.profile?.first_name, user?.profile?.last_name].filter(Boolean).join(' ') ||
    user?.email || '';

  return (
    <AdminGuard>
      <Layout>
        <div className="container py-8 max-w-6xl space-y-6">

          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => router.back()} className="h-8 w-8">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Perfil do Usuário</h1>
                <p className="text-sm text-muted-foreground">Visualização completa dos dados cadastrais</p>
              </div>
            </div>
            <Link href="/admin/usuarios">
              <Button variant="outline" size="sm" className="gap-2">
                <Users className="h-4 w-4" />Voltar para Usuários
              </Button>
            </Link>
          </div>

          {/* Loading */}
          {loading && (
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6 items-start">
              <div className="flex flex-col gap-6">
                <Card><CardContent className="p-6 flex flex-col items-center gap-4">
                  <Skeleton className="h-20 w-20 rounded-full" />
                  <div className="space-y-2 w-full">
                    <Skeleton className="h-5 w-3/4 mx-auto" />
                    <Skeleton className="h-4 w-1/2 mx-auto" />
                    <Skeleton className="h-5 w-1/3 mx-auto" />
                  </div>
                </CardContent></Card>
                <Card><CardContent className="p-6 space-y-3">
                  {[1,2,3,4].map(i => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
                </CardContent></Card>
              </div>
              <div className="flex flex-col gap-6">
                {[1,2].map(i => (
                  <Card key={i}><CardContent className="p-6 space-y-3">
                    {[1,2,3,4].map(j => <Skeleton key={j} className="h-4 w-full" />)}
                  </CardContent></Card>
                ))}
              </div>
            </div>
          )}

          {/* Not found */}
          {!loading && notFound && (
            <Card><CardContent className="py-16 text-center">
              <User className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
              <p className="font-medium">Usuário não encontrado</p>
            </CardContent></Card>
          )}

          {/* Two-column layout */}
          {!loading && !notFound && user && (
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6 items-start">

              {/* ── LEFT SIDEBAR ── */}
              <div className="flex flex-col gap-6 lg:sticky lg:top-20">

                {/* Identity */}
                <Card>
                  <CardContent className="p-6 flex flex-col items-center text-center gap-4">
                    <UserAvatar avatarUrl={user.profile?.avatar_url} name={displayName} size="xl" premium={!!user.premium} />
                    <div className="w-full space-y-2.5">
                      <div>
                        <h2 className="text-lg font-bold leading-tight">{displayName || '-'}</h2>
                        <p className="text-sm text-muted-foreground mt-0.5 break-all">{user.email}</p>
                      </div>

                      {/* Status */}
                      <div className="flex justify-center">
                        {user.is_active ? (
                          <Badge variant="outline" className="gap-1 text-xs bg-green-500/10 text-green-600 border-green-500/20">
                            <CheckCircle2 className="h-3 w-3" />Ativo
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="gap-1 text-xs text-muted-foreground">
                            <XCircle className="h-3 w-3" />Inativo
                          </Badge>
                        )}
                      </div>

                      {/* Roles + Premium */}
                      {(user.roles.length > 0 || user.premium) && (
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {user.roles.map(role => {
                            const Icon = RoleIcon[role] ?? Users;
                            return (
                              <Badge key={role} variant="outline" className={`gap-1 text-xs ${roleColors[role] ?? ''}`}>
                                <Icon className="h-3 w-3" />{roleLabels[role] ?? role}
                              </Badge>
                            );
                          })}
                          {user.premium && <PremiumBadge info={user.premium} />}
                        </div>
                      )}
                      {user.premium && (
                        <p className="text-[11px] text-muted-foreground text-center">
                          {premiumTooltip(user.premium)}
                        </p>
                      )}

                      {/* Joined */}
                      <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5 pt-1">
                        <CalendarDays className="h-3.5 w-3.5" />
                        Cadastrado em {fmt(user.date_joined)}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Situação Especial */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Shield className="h-4 w-4 text-primary" />Situação Especial
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-6 pb-5 grid grid-cols-2 gap-2">
                    <BoolCard value={!!user.profile?.is_mesario}  label="Mesário"    icon={Users} />
                    <BoolCard value={!!user.profile?.is_jurado}   label="Jurado"     icon={Gavel} />
                    <BoolCard value={!!user.profile?.is_military} label="Militar"    icon={Shield} />
                    <BoolCard value={!!user.profile?.pcd}         label="PcD"        icon={Accessibility} />
                  </CardContent>
                </Card>
              </div>

              {/* ── RIGHT MAIN ── */}
              <div className="flex flex-col gap-6">

                {/* Dados Pessoais */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <User className="h-4 w-4 text-primary" />Dados Pessoais
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-6 pb-4">
                    <InfoRow icon={User}        label="Nome completo"      value={user.profile?.full_name || '-'} />
                    <InfoRow icon={CreditCard}  label="CPF"                value={<span className="font-mono">{fmtCpf(user.profile?.cpf)}</span>} />
                    <InfoRow icon={Phone}       label="Telefone"           value={<span className="font-mono">{fmtPhone(user.profile?.phone)}</span>} />
                    <InfoRow icon={CalendarDays} label="Data de nascimento" value={fmt(user.profile?.birth_date ?? null)} />
                    <InfoRow icon={MapPin}      label="Cidade / Estado"    value={
                      [user.profile?.city, user.profile?.state].filter(Boolean).join(' - ') || '-'
                    } />
                    <InfoRow icon={Users}       label="Raça / Cor"         value={user.profile?.raca_cor_display || '-'} />
                    <InfoRow icon={GraduationCap} label="Escolaridade"     value={user.profile?.education_level_display || '-'} />
                  </CardContent>
                </Card>

                {/* Formações Acadêmicas */}
                {(user.profile?.academic_formations?.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <GraduationCap className="h-4 w-4 text-primary" />Formações Acadêmicas
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-6 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {user.profile!.academic_formations.map(f => (
                        <div key={f.id} className="flex flex-col gap-1 p-3 rounded-lg bg-muted/40 border border-border/40">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm">{f.course_name || f.level_display}</span>
                          </div>
                          <div className="flex gap-1.5 flex-wrap">
                            <Badge variant="secondary" className="text-xs">{f.level_display}</Badge>
                            <Badge variant="outline" className="text-xs">{f.status_display}</Badge>
                          </div>
                          {f.institution && (
                            <span className="text-xs text-muted-foreground">{f.institution}</span>
                          )}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                {/* Certificações */}
                {(user.profile?.certifications?.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Briefcase className="h-4 w-4 text-primary" />Certificações
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-6 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {user.profile!.certifications.map((c: any) => (
                        <div key={c.id} className="flex items-start justify-between gap-2 p-3 rounded-lg bg-muted/40 border border-border/40">
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{c.name}</p>
                            {c.issuer && <p className="text-xs text-muted-foreground">{c.issuer}</p>}
                          </div>
                          {c.year && <Badge variant="outline" className="text-xs shrink-0">{c.year}</Badge>}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                {/* Idiomas */}
                {(user.profile?.languages?.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Gavel className="h-4 w-4 text-primary" />Idiomas
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-6 pb-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {user.profile!.languages.map((l: any) => (
                        <div key={l.id} className="flex flex-col gap-1 p-3 rounded-lg bg-muted/40 border border-border/40">
                          <span className="text-sm font-medium">{l.language}</span>
                          <Badge variant="secondary" className="text-xs w-fit">{l.level_display}</Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

              </div>
            </div>
          )}

        </div>
      </Layout>
    </AdminGuard>
  );
}
