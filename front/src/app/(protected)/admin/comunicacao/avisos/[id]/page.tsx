'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import Layout from '@/components/layout/Layout';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  ArrowLeft, Megaphone, RefreshCw, Loader2,
  CheckCircle, XCircle, Trash, Users, Calendar,
  Clock, User,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/* ─── Types ──────────────────────────────────────────────────────────────────── */

interface NoticeUser {
  user_id: string;
  user_name: string;
  user_email: string;
  status: 'dismissed' | 'received';
  dismissed_at: string | null;
  dismissal_id: string | null;
}

interface Notice {
  id: string;
  title: string;
  message: string;
  notice_type: 'single' | 'period';
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

/* ─── Helpers ─────────────────────────────────────────────────────────────────── */

function fmt(d: string | null) {
  if (!d) return '-';
  return format(new Date(d), 'dd/MM/yyyy HH:mm', { locale: ptBR });
}

/* ─── Page ────────────────────────────────────────────────────────────────────── */

export default function NoticeUsersPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [notice,    setNotice]    = useState<Notice | null>(null);
  const [users,     setUsers]     = useState<NoticeUser[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [removing,  setRemoving]  = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 20;

  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [noticeRes, usersRes] = await Promise.all([
        fetch(`${API}/simulados/notices/${id}/`,       { credentials: 'include' }),
        fetch(`${API}/simulados/notices/${id}/users/`, { credentials: 'include' }),
      ]);
      if (!noticeRes.ok || !usersRes.ok) throw new Error('Erro ao carregar dados');
      const [noticeData, usersData] = await Promise.all([noticeRes.json(), usersRes.json()]);
      setNotice(noticeData);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch {
      toast.error('Erro ao carregar dados do aviso');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRemoveDismissal = async (u: NoticeUser) => {
    if (!u.dismissal_id) return;
    setRemoving(u.user_id);
    try {
      const res = await fetch(`${API}/simulados/notices/${id}/dismissals/${u.dismissal_id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao remover');
      setUsers(prev => prev.map(x =>
        x.user_id === u.user_id
          ? { ...x, status: 'received', dismissed_at: null, dismissal_id: null }
          : x,
      ));
      toast('Registro removido. O usuário verá o aviso novamente.');
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setRemoving(null);
    }
  };

  const filteredUsers = useMemo(() => users.filter(u => {
    if (columnFilters.user_name) {
      const q = columnFilters.user_name.toLowerCase();
      if (!u.user_name.toLowerCase().includes(q) && !u.user_email.toLowerCase().includes(q)) return false;
    }
    if (columnFilters.status && u.status !== columnFilters.status) return false;
    return true;
  }), [users, columnFilters]);

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  const columns = useMemo<ColumnDef<NoticeUser>[]>(() => [
    {
      accessorKey: 'user_name',
      header: 'Usuário',
      meta: { label: 'Usuário', filterable: true, filterType: 'text' },
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-sm">{row.original.user_name}</p>
          <p className="text-xs text-muted-foreground">{row.original.user_email}</p>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'received',  label: 'Recebido'   },
          { value: 'dismissed', label: 'Dispensado' },
        ],
      },
      cell: ({ getValue }) => (
        getValue() === 'dismissed'
          ? <Badge className="bg-orange-500/10 text-orange-600 border-0 text-xs gap-1"><XCircle className="h-3 w-3" />Dispensado</Badge>
          : <Badge className="bg-green-500/10 text-green-600 border-0 text-xs gap-1"><CheckCircle className="h-3 w-3" />Recebido</Badge>
      ),
    },
    {
      accessorKey: 'dismissed_at',
      header: 'Dispensado em',
      meta: { label: 'Dispensado em' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground">{fmt(getValue() as string | null)}</span>
      ),
    },
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => (
        row.original.status === 'dismissed' ? (
          <Button
            variant="ghost" size="sm"
            className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
            disabled={removing === row.original.user_id}
            onClick={() => handleRemoveDismissal(row.original)}
            title="Remover dispensa: o usuário verá o aviso novamente"
          >
            {removing === row.original.user_id
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Trash className="h-3.5 w-3.5" />
            }
            Remover dispensa
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )
      ),
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [removing]);

  const dismissed = users.filter(u => u.status === 'dismissed').length;
  const received  = users.filter(u => u.status === 'received').length;

  return (
    <AdminGuard>
      <Layout>
        <div className="min-h-[calc(100vh-4rem)] flex flex-col overflow-auto">
          <div className="container pt-6 pb-4 shrink-0">

            {/* Header */}
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <Button variant="ghost" size="icon" className="shrink-0" onClick={() => router.back()}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                <Megaphone className="h-6 w-6 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-xl font-bold tracking-tight leading-tight truncate">
                  {notice ? notice.title : <span className="inline-block w-48 h-5 rounded bg-muted animate-pulse" />}
                </h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">Usuários que receberam este aviso</p>
              </div>
              <Button variant="outline" size="icon" onClick={fetchData} disabled={loading} className="shrink-0">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
            </div>

            {/* Notice detail card */}
            {notice ? (
              <div className="rounded-xl border bg-card mb-6">
                {/* Badges + stats row */}
                <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3 border-b">
                  {notice.notice_type === 'single'
                    ? <Badge variant="secondary" className="gap-1 text-xs"><CheckCircle className="h-3 w-3" />Único</Badge>
                    : <Badge variant="outline"   className="gap-1 text-xs"><Calendar    className="h-3 w-3" />Período</Badge>
                  }
                  {notice.is_active
                    ? <Badge className="bg-green-500/10 text-green-600 border-0 text-xs">Ativo</Badge>
                    : <Badge variant="secondary" className="text-xs">Inativo</Badge>
                  }
                  <Separator orientation="vertical" className="h-4 mx-1" />
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    <span className="font-medium text-foreground">{users.length}</span> usuários
                  </span>
                  <span className="text-xs">
                    <span className="text-green-600 font-medium">{received}</span>
                    <span className="text-muted-foreground"> recebidos · </span>
                    <span className="text-orange-600 font-medium">{dismissed}</span>
                    <span className="text-muted-foreground"> dispensados</span>
                  </span>
                </div>

                {/* Message */}
                <div className="px-5 py-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Mensagem</p>
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{notice.message}</p>
                </div>

                {/* Meta grid */}
                <div className="border-t divide-y text-sm">
                  {[
                    { icon: User,     label: 'Criado por',     value: notice.created_by_name || '-' },
                    { icon: Clock,    label: 'Criado em',      value: fmt(notice.created_at) },
                    { icon: User,     label: 'Atualizado por', value: notice.updated_by_name || '-' },
                    { icon: Clock,    label: 'Atualizado em',  value: fmt(notice.updated_at) },
                    ...(notice.notice_type === 'period' ? [
                      { icon: Calendar, label: 'Início',  value: fmt(notice.starts_at) },
                      { icon: Calendar, label: 'Término', value: fmt(notice.ends_at)   },
                    ] : []),
                  ].map(({ icon: Icon, label, value }) => (
                    <div key={label} className="flex items-center gap-3 px-5 py-2.5">
                      <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-muted-foreground w-32 shrink-0">{label}</span>
                      <span className="font-medium">{value}</span>
                    </div>
                  ))}
                </div>

                {notice.notice_type === 'period' && (
                  <div className="px-5 py-3 border-t bg-muted/30 rounded-b-xl text-xs text-muted-foreground">
                    Avisos do tipo <strong>Período</strong> são exibidos para todos no intervalo ativo. Dispensas individuais são registradas quando o usuário fecha o aviso.
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border bg-muted/20 h-40 mb-6 animate-pulse" />
            )}

            {/* DataTable */}
            <DataTable<NoticeUser>
              title=""
              columns={columns}
              data={filteredUsers}
              pageIndex={pageIndex}
              pageSize={pageSize}
              totalCount={filteredUsers.length}
              onPageChange={setPageIndex}
              onFilterChange={(col, val) => {
                setColumnFilters(prev => ({ ...prev, [col]: val }));
                setPageIndex(0);
              }}
            />

          </div>
        </div>
      </Layout>
    </AdminGuard>
  );
}
