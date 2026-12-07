'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  Gem,
  KeyRound,
  Loader2,
  Plus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';

import Link from 'next/link';
import { API } from '@/lib/api';
import { RegisterModal } from '@/components/landing/RegisterModal';
import { PremiumBadge, type PremiumInfo } from '@/components/common/PremiumBadge';

type AppRole = 'admin' | 'participant';

interface UserEducation {
  id: string;
  type: string;
  type_display: string;
  course_name: string;
}

interface UserProfile {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  cpf: string;
  phone: string;
  avatar_url: string | null;
  birth_date: string | null;
  is_mesario: boolean;
  is_jurado: boolean;
  is_military: boolean;
  educations: UserEducation[];
  created_at: string | null;
  updated_at: string | null;
}

interface UserAdmin {
  id: string;
  email: string;
  is_active: boolean;
  date_joined: string;
  last_login: string | null;
  profile: UserProfile | null;
  roles: AppRole[];
  premium: PremiumInfo | null;
}

const ROLES: AppRole[] = ['admin', 'participant'];

const EDUCATION_TYPES = [
  { value: 'ensino_medio', label: 'Ensino médio' },
  { value: 'tecnico', label: 'Curso técnico' },
  { value: 'graduacao', label: 'Graduação' },
  { value: 'especializacao', label: 'Especialização' },
  { value: 'mestrado', label: 'Mestrado' },
  { value: 'doutorado', label: 'Doutorado' },
  { value: 'certificacao', label: 'Certificações' },
];


const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  participant: 'Usuário comum',
};

const ROLE_COLORS: Record<AppRole, string> = {
  admin: 'bg-red-500/10 text-red-500 border-red-500/20',
  participant: 'bg-green-500/10 text-green-500 border-green-500/20',
};

const ROLE_ICONS: Record<AppRole, typeof Crown> = {
  admin: Crown,
  participant: Users,
};

async function readError(res: Response, fallback: string) {
  try {
    const body = await res.json();
    const firstFieldError = Object.values(body)
      .flat()
      .find((value): value is string => typeof value === 'string');
    return body.detail ?? firstFieldError ?? fallback;
  } catch {
    return fallback;
  }
}

function isRole(value: string): value is AppRole {
  return ROLES.includes(value as AppRole);
}

function normalizeUser(raw: any): UserAdmin {
  const p = raw.profile ?? null;
  return {
    id: raw.id,
    email: raw.email,
    is_active: Boolean(raw.is_active),
    date_joined: raw.date_joined,
    last_login: raw.last_login ?? null,
    roles: Array.isArray(raw.roles) ? raw.roles.filter(isRole) : [],
    premium: raw.premium ?? null,
    profile: p ? {
      id:          p.id ?? '',
      first_name:  p.first_name ?? '',
      last_name:   p.last_name ?? '',
      full_name:   p.full_name ?? '',
      cpf:         p.cpf ?? '',
      phone:       p.phone ?? '',
      avatar_url:  p.avatar_url ?? null,
      birth_date:  p.birth_date ?? null,
      is_mesario:  Boolean(p.is_mesario),
      is_jurado:   Boolean(p.is_jurado),
      is_military: Boolean(p.is_military),
      educations:  Array.isArray(p.educations) ? p.educations : [],
      created_at:  p.created_at ?? null,
      updated_at:  p.updated_at ?? null,
    } : null,
  };
}

function getUserName(user: UserAdmin) {
  const profileName = user.profile?.full_name?.trim();
  const composedName = [user.profile?.first_name, user.profile?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim();

  return profileName || composedName || user.email;
}


function formatDate(value: string) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('pt-BR');
}

function formatCpf(value?: string) {
  if (!value) return '-';
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 11) return value;
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

function formatPhone(value?: string) {
  if (!value) return '-';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 10) return digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  if (digits.length === 11) return digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  return value;
}

export function UsersManagement() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState<UserAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [resettingPasswordId, setResettingPasswordId] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [columnFilters,    setColumnFilters]    = useState<Record<string, string>>({});
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({
    phone:             false,
    cpf:               false,
    birth_date:        false,
    is_mesario:        false,
    is_jurado:         false,
    is_military:       false,
    education:         false,
    course_name:       false,
    // colunas de auditoria — desmarcadas por padrão
    date_joined:       false,
    last_login:        false,
    profile_updated_at: false,
    profile_created_at: false,
  });
  const [pageIndex,     setPageIndex]     = useState(0);
  const pageSize = 15;
  const [selectedUser, setSelectedUser] = useState<UserAdmin | null>(null);
  const [roleAction, setRoleAction] = useState<{ type: 'add' | 'remove'; role: AppRole } | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/accounts/users/`, { credentials: 'include' });
      if (!res.ok) throw new Error(await readError(res, 'Erro ao carregar usuários.'));

      const json = await res.json();
      setUsers(Array.isArray(json) ? json.map(normalizeUser) : []);
    } catch (err: any) {
      console.error('Erro ao carregar usuários:', err);
      toast.error('Erro ao carregar usuários', { description: err.message });
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);


  const filteredUsers = useMemo(() => {
    const term = (columnFilters.user ?? '').trim().toLowerCase();
    return users.filter(user => {
      const name  = getUserName(user).toLowerCase();
      const email = user.email.toLowerCase();
      const cpf   = user.profile?.cpf?.toLowerCase() ?? '';
      if (term && !name.includes(term) && !email.includes(term) && !cpf.includes(term)) return false;
      if (columnFilters.roles === 'premium') {
        if (!user.premium) return false;
      } else if (columnFilters.roles && !user.roles.includes(columnFilters.roles as AppRole)) return false;
      if (columnFilters.is_active  && String(user.is_active) !== columnFilters.is_active) return false;
      if (columnFilters.is_mesario && String(user.profile?.is_mesario) !== columnFilters.is_mesario) return false;
      if (columnFilters.is_jurado  && String(user.profile?.is_jurado)  !== columnFilters.is_jurado)  return false;
      if (columnFilters.is_military && String(user.profile?.is_military) !== columnFilters.is_military) return false;
      if (columnFilters.education  && (user.profile?.educations?.[0]?.type ?? '') !== columnFilters.education) return false;
      if (columnFilters.date_joined && !formatDate(user.date_joined).includes(columnFilters.date_joined)) return false;
      return true;
    });
  }, [columnFilters, users]);


  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter(user => user.is_active).length,
    admins: users.filter(user => user.roles.includes('admin')).length,
    participants: users.filter(user => user.roles.includes('participant') && !user.roles.includes('admin')).length,
    premium: users.filter(user => user.premium).length,
  }), [users]);

  const columns: ColumnDef<UserAdmin>[] = [
    {
      id: 'user',
      header: 'Usuário',
      accessorFn: (row) => getUserName(row),
      enableSorting: true,
      meta: {
        label: 'Usuário',
        filterable: true,
        filterType: 'text' as const,
        filterPlaceholder: 'Buscar por nome, e-mail ou CPF...',
      },
      cell: ({ row }) => {
        const user = row.original;
        return (
          <div className="flex items-center gap-3 min-w-[200px]">
            <UserAvatar avatarUrl={user.profile?.avatar_url} name={getUserName(user)} size="sm" premium={!!user.premium} />
            <div className="min-w-0">
              <p className="font-medium text-sm truncate">{getUserName(user)}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'phone',
      header: 'Telefone',
      meta: { label: 'Telefone' },
      cell: ({ row }) => <span className="text-sm font-mono">{formatPhone(row.original.profile?.phone) || '-'}</span>,
    },
    {
      accessorKey: 'cpf',
      header: 'CPF',
      meta: { label: 'CPF' },
      cell: ({ row }) => <span className="text-sm font-mono">{formatCpf(row.original.profile?.cpf) || '-'}</span>,
    },
    {
      accessorKey: 'birth_date',
      header: 'Nascimento',
      meta: { label: 'Nascimento' },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {row.original.profile?.birth_date ? formatDate(row.original.profile.birth_date) : '-'}
        </span>
      ),
    },
    {
      accessorKey: 'roles',
      // "Premium" nao e papel: e assinatura ativa, com validade, vinda do
      // pagamento. Ficava na mesma lista de papeis e passava a impressao de
      // ser um terceiro papel. O titulo agora diz que a coluna mistura os dois.
      header: 'Papel / plano',
      meta: {
        label: 'Papel / plano',
        filterable: true,
        filterType: 'select' as const,
        filterOptions: [
          { value: 'admin',       label: 'Papel: Administrador'      },
          { value: 'participant', label: 'Papel: Usuário comum'      },
          { value: 'premium',     label: 'Plano: Premium (assinatura ativa)' },
        ],
      },
      cell: ({ row }) => {
        const user = row.original;
        return (
          <div className="flex flex-wrap gap-1 min-w-[160px]">
            {user.roles.length === 0 ? (
              <span className="text-xs text-muted-foreground">Sem papéis</span>
            ) : user.roles.map(role => {
              const Icon = ROLE_ICONS[role];
              return (
                <Badge key={role} variant="outline" className={`gap-1 text-xs ${ROLE_COLORS[role]}`}>
                  <Icon className="h-3 w-3" />{ROLE_LABELS[role]}
                </Badge>
              );
            })}
            {user.premium && <PremiumBadge info={user.premium} />}
          </div>
        );
      },
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      meta: {
        label: 'Status',
        filterable: true,
        filterType: 'select' as const,
        filterOptions: [
          { value: 'true',  label: 'Ativo'    },
          { value: 'false', label: 'Inativo'  },
        ],
      },
      cell: ({ row }) => {
        const user = row.original;
        const isAdminUser = user.roles.includes('admin');
        return (
          <div className="flex items-center gap-2">
            <Switch
              checked={user.is_active}
              disabled={updatingStatusId === user.id || isAdminUser}
              onCheckedChange={checked => toggleUserStatus(user, checked)}
              aria-label={user.is_active ? 'Inativar' : 'Ativar'}
            />
            {user.is_active ? (
              <Badge variant="outline" className="gap-1 text-xs bg-green-500/10 text-green-600 border-green-500/20">
                <CheckCircle2 className="h-3 w-3" />Ativo
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-xs bg-muted text-muted-foreground">
                <XCircle className="h-3 w-3" />Inativo
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'is_mesario',
      header: 'Mesário',
      meta: {
        label: 'Mesário',
        filterable: true, filterType: 'select' as const,
        filterOptions: [{ value: 'true', label: 'Sim' }, { value: 'false', label: 'Não' }],
      },
      cell: ({ row }) => (
        <span className="text-sm">{row.original.profile?.is_mesario ? 'Sim' : 'Não'}</span>
      ),
    },
    {
      accessorKey: 'is_jurado',
      header: 'Jurado',
      meta: {
        label: 'Jurado',
        filterable: true, filterType: 'select' as const,
        filterOptions: [{ value: 'true', label: 'Sim' }, { value: 'false', label: 'Não' }],
      },
      cell: ({ row }) => (
        <span className="text-sm">{row.original.profile?.is_jurado ? 'Sim' : 'Não'}</span>
      ),
    },
    {
      accessorKey: 'is_military',
      header: 'Serv. Militar',
      meta: {
        label: 'Serv. Militar',
        filterable: true, filterType: 'select' as const,
        filterOptions: [{ value: 'true', label: 'Sim' }, { value: 'false', label: 'Não' }],
      },
      cell: ({ row }) => (
        <span className="text-sm">{row.original.profile?.is_military ? 'Sim' : 'Não'}</span>
      ),
    },
    {
      accessorKey: 'education',
      header: 'Formação',
      meta: {
        label: 'Formação',
        filterable: true, filterType: 'select' as const,
        filterOptions: [
          ...EDUCATION_TYPES.map(e => ({ value: e.value, label: e.label })),
        ],
      },
      cell: ({ row }) => {
        const edu = row.original.profile?.educations?.[0];
        return <span className="text-sm text-muted-foreground">{edu?.type_display || '-'}</span>;
      },
    },
    {
      accessorKey: 'course_name',
      header: 'Curso',
      meta: { label: 'Curso' },
      cell: ({ row }) => {
        const edu = row.original.profile?.educations?.[0];
        return <span className="text-sm text-muted-foreground truncate max-w-[160px] block">{edu?.course_name || '-'}</span>;
      },
    },
    {
      accessorKey: 'date_joined',
      header: 'Criado em',
      meta: {
        label: 'Criado em',
        filterable: true,
        filterType: 'text' as const,
        audit: true,
      },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">{formatDate(getValue() as string)}</span>
      ),
    },
    {
      accessorKey: 'last_login',
      header: 'Último acesso',
      meta: { label: 'Último acesso', audit: true },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {row.original.last_login ? formatDate(row.original.last_login) : '-'}
        </span>
      ),
    },
    {
      id: 'profile_updated_at',
      header: 'Atualizado em',
      meta: { label: 'Atualizado em', audit: true },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {row.original.profile?.updated_at ? formatDate(row.original.profile.updated_at) : '-'}
        </span>
      ),
    },
    {
      id: 'profile_created_at',
      header: 'Perfil criado em',
      meta: { label: 'Perfil criado em', audit: true },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {row.original.profile?.created_at ? formatDate(row.original.profile.created_at) : '-'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => {
        const user = row.original;
        const isAdminUser = user.roles.includes('admin');
        const nextRole: AppRole = isAdminUser ? 'participant' : 'admin';
        const isCurrentUser = user.id === currentUser?.id;
        return (
          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
            <Link href={`/admin/usuarios/${user.id}`} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-xs" title="Ver perfil completo em nova aba">
                <ExternalLink className="h-3 w-3" />Perfil
              </Button>
            </Link>
            <Select disabled={isCurrentUser} onValueChange={(v: AppRole) => openRoleDialog(user, 'add', v)}>
              <SelectTrigger className="h-7 w-[132px] text-xs">
                <SelectValue placeholder="Alterar papel" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={nextRole}>
                  <span className="flex items-center gap-1.5 text-xs"><UserPlus className="h-3 w-3" />{ROLE_LABELS[nextRole]}</span>
                </SelectItem>
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 px-2 text-xs"
              disabled={isAdminUser || resettingPasswordId === user.id}
              onClick={() => resetUserPassword(user)}
              title={isAdminUser ? 'Reset permitido apenas para usuário comum' : 'Enviar nova senha por e-mail'}
            >
              {resettingPasswordId === user.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <KeyRound className="h-3 w-3" />}
              Resetar
            </Button>
          </div>
        );
      },
    },
  ];

  const openRoleDialog = (targetUser: UserAdmin, type: 'add' | 'remove', role: AppRole) => {
    if (targetUser.id === currentUser?.id && type === 'remove' && role === 'admin') {
      toast.error('Ação bloqueada', { description: 'Você não pode remover seu próprio acesso de administrador.' });
      return;
    }

    setSelectedUser(targetUser);
    setRoleAction({ type, role });
  };

  const clearRoleDialog = () => {
    setSelectedUser(null);
    setRoleAction(null);
  };

  const confirmRoleChange = async () => {
    if (!selectedUser || !roleAction) return;

    setSaving(true);
    try {
      const res = await fetch(`${API}/accounts/users/${selectedUser.id}/roles/`, {
        method: roleAction.type === 'add' ? 'POST' : 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: roleAction.role }),
      });

      if (!res.ok && res.status !== 204) {
        throw new Error(await readError(res, 'Erro ao atualizar permissões.'));
      }

      const updated = normalizeUser(await res.json());
      setUsers(prev => prev.map(user => user.id === updated.id ? updated : user));
      toast.success('Papel atualizado', {
        description: `${getUserName(selectedUser)} agora e ${ROLE_LABELS[roleAction.role]}.`,
      });
      clearRoleDialog();
    } catch (err: any) {
      console.error('Erro ao atualizar permissões:', err);
      toast.error('Erro ao atualizar permissões', { description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const resetUserPassword = async (targetUser: UserAdmin) => {
    setResettingPasswordId(targetUser.id);
    try {
      const res = await fetch(`${API}/accounts/users/${targetUser.id}/reset-password/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) throw new Error(await readError(res, 'Erro ao resetar senha.'));

      toast.success('Senha resetada', {
        description: `Uma nova senha aleatoria foi enviada para ${targetUser.email}.`,
      });
    } catch (err: any) {
      console.error('Erro ao resetar senha:', err);
      toast.error('Erro ao resetar senha', { description: err.message });
    } finally {
      setResettingPasswordId(null);
    }
  };

  const toggleUserStatus = async (targetUser: UserAdmin, isActive: boolean) => {
    if (targetUser.id === currentUser?.id && !isActive) {
      toast.error('Ação bloqueada', { description: 'Você não pode inativar seu próprio usuário.' });
      return;
    }

    setUpdatingStatusId(targetUser.id);
    try {
      const res = await fetch(`${API}/accounts/users/${targetUser.id}/active/`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: isActive }),
      });

      if (!res.ok) throw new Error(await readError(res, 'Erro ao atualizar status.'));

      const updated = normalizeUser(await res.json());
      setUsers(prev => prev.map(user => user.id === updated.id ? updated : user));
      toast.success(isActive ? 'Usuário ativado' : 'Usuário inativado', { description: `${getUserName(targetUser)} foi atualizado.` });
    } catch (err: any) {
      console.error('Erro ao atualizar status do usuário:', err);
      toast.error('Erro ao atualizar status', { description: err.message });
    } finally {
      setUpdatingStatusId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-3xl font-bold">{stats.total}</span>
            <Users className="h-7 w-7 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ativos</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-3xl font-bold text-green-600">{stats.active}</span>
            <CheckCircle2 className="h-7 w-7 text-green-600" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Administradores</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-3xl font-bold text-red-500">{stats.admins}</span>
            <Crown className="h-7 w-7 text-red-500" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Participantes</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-3xl font-bold text-blue-500">{stats.participants}</span>
            <Users className="h-7 w-7 text-blue-500" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Premium</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-3xl font-bold text-amber-600">{stats.premium}</span>
            <Gem className="h-7 w-7 text-amber-500" />
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <Card><CardContent className="p-6 space-y-4">
          {[1,2,3,4,5].map(i => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="space-y-2 flex-1"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-1/4" /></div>
              <Skeleton className="h-8 w-28" />
            </div>
          ))}
        </CardContent></Card>
      ) : (
        <DataTable<UserAdmin>
          title="Usuários"
          subtitle={`${filteredUsers.length} registro${filteredUsers.length !== 1 ? 's' : ''}`}
          columns={columns}
          data={filteredUsers}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={filteredUsers.length}
          onPageChange={setPageIndex}
          initialFilters={[]}
          onFilterChange={(col, val) => { setColumnFilters(prev => ({ ...prev, [col]: val })); setPageIndex(0); }}
          columnVisibility={columnVisibility}
          onColumnVisibilityChange={setColumnVisibility}
          onAdd={() => setCreateDialogOpen(true)}
        />
      )}

      <RegisterModal
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onSuccess={() => fetchUsers()}
      />



      <AlertDialog open={!!roleAction} onOpenChange={open => !open && clearRoleDialog()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Alterar papel
            </AlertDialogTitle>
            <AlertDialogDescription>
              Confirme a alteracao do papel para{' '}
              <strong>{roleAction?.role ? ROLE_LABELS[roleAction.role] : ''}</strong>{' '}
              no usuario{' '}
              <strong>{selectedUser ? getUserName(selectedUser) : ''}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmRoleChange}
              disabled={saving}
              className={roleAction?.type === 'remove' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
