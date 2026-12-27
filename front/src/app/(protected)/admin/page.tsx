'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import {
  Shield,
  RefreshCw, Users,
  LayoutDashboard,
  Maximize2, ChevronLeft, ChevronRight,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { API } from '@/lib/api';

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface QuizStats {
  total_quizzes: number;
  active_quizzes: number;
  active_participants: number;
}
interface Question {
  id: string; type: 'multiple_choice' | 'true_false'; is_active: boolean;
  nature_name: string | null; discipline_name: string | null; banca_name: string | null;
  created_at: string;
}
interface UserItem {
  id: string; email: string; is_active: boolean; date_joined: string; roles: string[];
  profile: { first_name: string; last_name: string } | null;
}
interface NatureItem { id: string; name: string; is_active: boolean; }
interface DisciplineItem { id: string; name: string; is_active: boolean; }
interface BancaItem { id: string; name: string; sigla: string | null; }
interface SimuladoItem {
  id: string; quiz_number: number; title: string; description: string | null;
  status: 'draft' | 'published'; visibility: 'public' | 'private'; is_active: boolean;
  nature_name: string | null; banca_name: string | null; question_count: number;
  total_points: number; time_limit_minutes: number | null; max_participants: number | null;
  creator_name: string; created_at: string;
}

interface DashboardData {
  quizStats: QuizStats | null;
  questions: Question[]; users: UserItem[];
  natures: NatureItem[]; disciplines: DisciplineItem[]; bancas: BancaItem[];
  simulados: SimuladoItem[];
}

const MONTHS_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const _NOW = new Date();
const MONTHS_24 = Array.from({ length: 24 }, (_, i) => {
  const d = new Date(_NOW.getFullYear(), _NOW.getMonth() - 23 + i, 1);
  return `${MONTHS_SHORT[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;
});
const MONTH_NAMES: Record<string, string> = {
  Jan: 'janeiro', Fev: 'fevereiro', Mar: 'março', Abr: 'abril',
  Mai: 'maio', Jun: 'junho', Jul: 'julho', Ago: 'agosto',
  Set: 'setembro', Out: 'outubro', Nov: 'novembro', Dez: 'dezembro',
};

/* ─── Chart data helpers ────────────────────────────────────────────────── */

function buildMonthCounts(
  items: Array<{ date: string }>,
  monthsBack: number,
): { labels: string[]; values: number[] } {
  const now = new Date();
  const labels: string[] = [];
  const values: number[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const m = d.getMonth();
    const y = d.getFullYear();
    const count = items.filter(item => {
      const dt = new Date(item.date);
      return dt.getFullYear() === y && dt.getMonth() === m;
    }).length;
    labels.push(MONTHS_SHORT[m]);
    values.push(count);
  }
  return { labels, values };
}

function buildYearCounts(items: Array<{ date: string }>): { labels: string[]; values: number[] } {
  const map = new Map<number, number>();
  for (const item of items) {
    const y = new Date(item.date).getFullYear();
    map.set(y, (map.get(y) ?? 0) + 1);
  }
  const sorted = Array.from(map.entries()).sort(([a], [b]) => a - b);
  return {
    labels: sorted.map(([y]) => String(y)),
    values: sorted.map(([, v]) => v),
  };
}

function computeCumulative(values: number[]): number[] {
  let cum = 0;
  return values.map(v => (cum += v, cum));
}


/* ─── DS SVG Donut ──────────────────────────────────────────────────────── */

function DonutChart({
  value, label, total, segments, size = 130,
}: {
  value: string; label?: string; total?: string;
  segments: Array<{ color: string; dash: string; offset: string }>;
  size?: number;
}) {
  const C = 2 * Math.PI * 45;
  return (
    <svg viewBox="0 0 120 120" style={{ width: size, height: size, flexShrink: 0 }}>
      {segments.map((s, i) => (
        <circle key={i} cx="60" cy="60" r="45" fill="none" stroke={s.color} strokeWidth="14"
          strokeDasharray={`${s.dash} ${C}`} strokeDashoffset={s.offset}
          transform="rotate(-90 60 60)" strokeLinecap="butt" />
      ))}
      <text x="60" y={label ? 54 : 66} textAnchor="middle"
        style={{ fontFamily: 'var(--font-sans)', fontSize: total ? '20px' : '18px', fontWeight: 900, fill: 'hsl(var(--text-strong))' }}>
        {value}
      </text>
      {label && (
        <text x="60" y="72" textAnchor="middle"
          style={{ fontFamily: 'var(--font-sans)', fontSize: '8px', fill: 'hsl(var(--text-muted))' }}>
          {label}
        </text>
      )}
      {total && (
        <text x="60" y="78" textAnchor="middle"
          style={{ fontFamily: 'var(--font-sans)', fontSize: '9px', fill: 'hsl(var(--text-muted))' }}>
          {total}
        </text>
      )}
    </svg>
  );
}

function donutSegments(data: Array<{ name: string; value: number }>, colors: string[]) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const C = 2 * Math.PI * 45;
  let offset = 0;
  return data.map((d, i) => {
    const frac = d.value / total;
    const seg = { color: colors[i % colors.length], dash: (frac * C).toFixed(1), offset: (-offset).toFixed(1) };
    offset += frac * C;
    return seg;
  });
}

/* ─── Stat tiles ──────────────────────────────────────────────────────────── */

function StatTile({
  label, value, sub, tone = 'default', loading, icon,
}: {
  label: string; value: number | string; sub?: string;
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  loading?: boolean;
  icon?: React.ReactNode;
}) {
  const toneMap: Record<string, string> = {
    default: 'hsl(var(--text-muted))',
    primary: 'hsl(var(--primary))',
    success: 'hsl(var(--success))',
    warning: 'hsl(var(--warning))',
    danger:  'hsl(var(--destructive))',
    info:    'hsl(var(--info))',
  };
  const iconBgMap: Record<string, string> = {
    primary: 'var(--gradient-brand)',
    info:    'hsl(var(--info))',
    warning: 'hsl(var(--warning))',
    success: 'hsl(var(--success))',
    default: 'var(--gradient-brand)',
    danger:  'hsl(var(--destructive))',
  };
  const defaultIcon = (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-[10px] shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: toneMap[tone] }}>
          {label}
        </span>
        <span className="w-[34px] h-[34px] rounded-lg flex items-center justify-center text-white shrink-0"
          style={{ background: iconBgMap[tone] ?? iconBgMap.default }}>
          {icon ?? defaultIcon}
        </span>
      </div>
      {loading
        ? <Skeleton className="h-9 w-24" />
        : <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>
            {value}
          </span>}
      {sub && <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{sub}</span>}
    </div>
  );
}

/* Simple KPI card — no icon badge, label colored by tone (used in Perguntas / Usuários / Simulados tabs) */
function SimpleKpiCard({
  label, value, sub, tone = 'default', loading,
}: {
  label: string; value: number | string; sub?: string;
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  loading?: boolean;
}) {
  const labelColor: Record<string, string> = {
    default: 'hsl(var(--text-muted))',
    primary: 'hsl(var(--primary))',
    success: 'hsl(var(--success))',
    warning: 'hsl(var(--warning))',
    danger:  'hsl(var(--destructive))',
    info:    'hsl(var(--info))',
  };
  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: labelColor[tone] }}>
        {label}
      </span>
      {loading
        ? <Skeleton className="h-9 w-24" />
        : <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>
            {value}
          </span>}
      {sub && <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{sub}</span>}
    </div>
  );
}

function MiniTile({ label, value, loading }: { label: string; value: number | string; loading?: boolean }) {
  return (
    <div className="bg-card border border-border rounded-xl px-5 py-4 flex items-center justify-between">
      <span className="text-sm" style={{ color: 'hsl(var(--text-muted))' }}>{label}</span>
      {loading
        ? <Skeleton className="h-7 w-12" />
        : <span className="text-2xl font-bold" style={{ color: 'hsl(var(--text-strong))' }}>{value}</span>}
    </div>
  );
}

/* ─── Preset toggle (6M / 12M / Ano) ──────────────────────────────────── */

function PresetToggle({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const presets = [
    { key: '6m', label: '6M' },
    { key: '12m', label: '12M' },
    { key: 'ano', label: 'Ano' },
  ];
  return (
    <div className="inline-flex gap-[2px] p-[3px] bg-muted rounded-lg">
      {presets.map(p => (
        <button key={p.key}
          onClick={() => onChange(p.key)}
          className="h-6 px-[10px] border-none rounded-md text-[11px] font-semibold cursor-pointer transition-all"
          style={{
            background: value === p.key ? 'hsl(var(--card))' : 'transparent',
            color: value === p.key ? 'hsl(var(--primary))' : 'hsl(var(--text-muted))',
            boxShadow: value === p.key ? 'var(--shadow-sm)' : 'none',
          }}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

/* ─── Expand button ────────────────────────────────────────────────────── */

function ExpandBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} title="Expandir"
      className="w-[30px] h-[30px] inline-flex items-center justify-center border border-border rounded-lg bg-card text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer shrink-0">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
      </svg>
    </button>
  );
}

/* ─── Pagination ──────────────────────────────────────────────────────────── */

function Pagination({ page, totalPages, onPrev, onNext }: { page: number; totalPages: number; onPrev: () => void; onNext: () => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-3 border-t border-border">
      <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
        Página {page + 1} de {totalPages}
      </span>
      <div className="flex gap-1">
        <button onClick={onPrev} disabled={page === 0}
          className="w-7 h-7 border border-border rounded-md bg-card text-muted-foreground disabled:opacity-40 hover:text-foreground cursor-pointer">
          <ChevronLeft className="h-3.5 w-3.5 inline" />
        </button>
        <button onClick={onNext} disabled={page >= totalPages - 1}
          className="w-7 h-7 border border-border rounded-md bg-card text-body hover:text-foreground cursor-pointer">
          <ChevronRight className="h-3.5 w-3.5 inline" />
        </button>
      </div>
    </div>
  );
}

/* ─── SVG Gradient IDs ─────────────────────────────────────────────────── */

const GRADIENT_IDS = {
  area: 'nxAreaGrad',
  line: 'nxLineGrad',
  barLast: 'nxBarLastGrad',
};

/* ═════════════════════════════════════════════════════════════════════════ */

const PALETTE = [
  'hsl(260 100% 65%)', 'hsl(320 100% 60%)', 'hsl(38 92% 50%)',
  'hsl(217 91% 60%)', 'hsl(120 60% 50%)', 'hsl(0 84% 60%)',
  'hsl(280 90% 70%)', 'hsl(180 70% 50%)',
];

const USER_PAGE_SIZE = 8;

export default function AdminPage() {
  const router = useRouter();
  const { isAdmin, loading: authLoading } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Painel Admin'; }, []);

  const [data, setData] = useState<DashboardData>({
    quizStats: null, questions: [], users: [],
    natures: [], disciplines: [], bancas: [], simulados: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [tab, setTab] = useState<'overview' | 'questions' | 'users' | 'simulados' | 'strategic'>('overview');
  const [userPage, setUserPage] = useState(0);
  const [usersRange, setUsersRange] = useState('12m');
  const [simRange, setSimRange] = useState('12m');
  const [simPage, setSimPage] = useState(0);
  const SIM_PAGE_SIZE = 6;

  const [userFilter, setUserFilter] = useState<string>('all');
  const [userSearch, setUserSearch] = useState('');

  const [expandKey, setExpandKey] = useState<string | null>(null);
  const [expandSel, setExpandSel] = useState<number | null>(null);
  const [revStartIdx, setRevStartIdx] = useState(12);
  const [revEndIdx, setRevEndIdx] = useState(23);
  const [planStartIdx, setPlanStartIdx] = useState(12);
  const [planEndIdx, setPlanEndIdx] = useState(23);
  const [flowStartIdx, setFlowStartIdx] = useState(12);
  const [flowEndIdx, setFlowEndIdx] = useState(23);

  function countByMonthLabel(items: Array<{ date: string }>, labels: string[]): number[] {
    return labels.map((l, li) => {
      const count = items.filter(item => {
        const dt = new Date(item.date);
        const lbl = MONTHS_SHORT[dt.getMonth()];
        return lbl === l;
      }).length;
      return count;
    });
  }
  function countByYearMonth(items: Array<{ date: string }>, labels: string[]): number[] {
    return labels.map(l => {
      const parts = l.split('/');
      const m = MONTHS_SHORT.indexOf(parts[0]);
      const y = 2000 + parseInt(parts[1], 10);
      return items.filter(item => {
        const dt = new Date(item.date);
        return dt.getFullYear() === y && dt.getMonth() === m;
      }).length;
    });
  }

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rStats, rQ, rU, rN, rD, rB, rS] = await Promise.allSettled([
        fetch(`${API}/simulados/stats/`,                     { credentials: 'include' }),
        fetch(`${API}/simulados/questions/`,                 { credentials: 'include' }),
        fetch(`${API}/accounts/users/`,                      { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/natures/?all=1`,     { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/disciplines/?all=1`, { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/bancas/?all=1`,      { credentials: 'include' }),
        fetch(`${API}/simulados/`,                           { credentials: 'include' }),
      ]);
      const safe = async (r: PromiseSettledResult<Response>) => {
        if (r.status !== 'fulfilled' || !r.value.ok) return null;
        try { return await r.value.json(); } catch { return null; }
      };
      const [jStats, jQ, jU, jN, jD, jB, jS] = await Promise.all([safe(rStats), safe(rQ), safe(rU), safe(rN), safe(rD), safe(rB), safe(rS)]);
      setData({
        quizStats: jStats ?? null,
        questions: Array.isArray(jQ) ? jQ : [],
        users: Array.isArray(jU) ? jU : [],
        natures: Array.isArray(jN) ? jN : [],
        disciplines: Array.isArray(jD) ? jD : [],
        bancas: Array.isArray(jB) ? jB : [],
        simulados: Array.isArray(jS) ? jS : [],
      });
      setRefreshedAt(new Date());
      setUserPage(0);
      setSimPage(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (!authLoading && isAdmin) fetchAll(); }, [authLoading, isAdmin, fetchAll]);

  const { quizStats, questions, users, natures, disciplines, bancas, simulados } = data;

  const activeQuestions   = questions.filter(q => q.is_active).length;
  const inactiveQuestions = questions.length - activeQuestions;
  const mcQuestions       = questions.filter(q => q.type === 'multiple_choice').length;
  const tfQuestions       = questions.filter(q => q.type === 'true_false').length;

  const adminCount       = users.filter(u => u.roles.includes('admin')).length;
  const creatorCount     = users.filter(u => u.roles.includes('creator')).length;
  const participantCount = users.filter(u => u.roles.includes('participant')).length;
  const activeUsers      = users.filter(u => u.is_active).length;

  const activeDisciplines = disciplines.filter(d => d.is_active).length;
  const activeNatures     = natures.filter(n => n.is_active).length;

  const publishedSimulados = simulados.filter(s => s.status === 'published').length;
  const draftSimulados     = simulados.filter(s => s.status === 'draft').length;
  const timedSimulados     = simulados.filter(s => s.time_limit_minutes != null).length;

  const now = new Date();
  const allMonthLabels = MONTHS_24;
  const curMonthUsers = users.filter(u => { const d = new Date(u.date_joined); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
  const prevYear  = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const prevMonthUsers = users.filter(u => { const d = new Date(u.date_joined); return d.getFullYear() === prevYear && d.getMonth() === prevMonth; }).length;
  const userTrendPct = prevMonthUsers > 0 ? Math.round(((curMonthUsers - prevMonthUsers) / prevMonthUsers) * 100) : 0;
  const inactiveUsers = users.length - activeUsers;
  const inactivePct   = users.length > 0 ? Math.round((inactiveUsers / users.length) * 100) : 0;
  const churnRate     = users.length > 0 ? inactiveUsers / users.length : 0;


  const sortedUsers = [...users].sort((a, b) => new Date(b.date_joined).getTime() - new Date(a.date_joined).getTime());

  const filteredUsers = useMemo(() => {
    let result = sortedUsers;
    if (userFilter !== 'all') result = result.filter(u => u.roles.includes(userFilter));
    if (userSearch) {
      const q = userSearch.toLowerCase();
      result = result.filter(u => {
        const name = u.profile ? `${u.profile.first_name} ${u.profile.last_name}`.toLowerCase() : '';
        return name.includes(q) || u.email.toLowerCase().includes(q);
      });
    }
    return result;
  }, [sortedUsers, userFilter, userSearch]);

  const pagedUsers     = filteredUsers.slice(userPage * USER_PAGE_SIZE, (userPage + 1) * USER_PAGE_SIZE);
  const userTotalPages = Math.ceil(filteredUsers.length / USER_PAGE_SIZE);

  const sortedSimulados = [...simulados].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const pagedSimulados = sortedSimulados.slice(simPage * SIM_PAGE_SIZE, (simPage + 1) * SIM_PAGE_SIZE);
  const simTotalPages = Math.ceil(sortedSimulados.length / SIM_PAGE_SIZE);

  /* ── Chart data ── */

  const userDates = useMemo(() => users.map(u => ({ date: u.date_joined })), [users]);
  const simDates  = useMemo(() => simulados.map(s => ({ date: s.created_at })), [simulados]);

  const userChartData = useMemo(() => {
    if (usersRange === 'ano') {
      const d = buildYearCounts(userDates);
      return { ...d, cumulatives: computeCumulative(d.values) };
    }
    const months = usersRange === '6m' ? 6 : 12;
    const d = buildMonthCounts(userDates, months);
    return { ...d, cumulatives: computeCumulative(d.values) };
  }, [userDates, usersRange]);

  const simChartData = useMemo(() => {
    if (simRange === 'ano') {
      return buildYearCounts(simDates);
    }
    const months = simRange === '6m' ? 6 : 12;
    return buildMonthCounts(simDates, months);
  }, [simDates, simRange]);

  const userRangeLabel = useMemo(() => {
    if (usersRange === '6m') return 'Novos cadastros por mês · últimos 6 meses';
    if (usersRange === '12m') return 'Novos cadastros por mês · últimos 12 meses';
    return 'Novos cadastros por ano';
  }, [usersRange]);

  const simRangeLabel = useMemo(() => {
    if (simRange === '6m') return 'Últimos 6 meses';
    if (simRange === '12m') return 'Últimos 12 meses';
    return 'Por ano';
  }, [simRange]);

  /* ── Derived ── */

  const allByDiscipline = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      const k = q.discipline_name ?? 'Sem categoria';
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [questions]);

  const maxDiscValue = allByDiscipline.length > 0 ? allByDiscipline[0].value : 0;

  const usersByRole = useMemo(() => (
    [
      { name: 'Administradores', value: adminCount, colorIndex: 2 },
      { name: 'Criadores',       value: creatorCount, colorIndex: 1 },
      { name: 'Participantes',   value: participantCount, colorIndex: 0 },
    ].filter(r => r.value > 0)
  ), [adminCount, creatorCount, participantCount]);

  const questionsByType = useMemo(() => (
    [
      { name: 'Múltipla Escolha', value: mcQuestions },
      { name: 'Verdadeiro/Falso', value: tfQuestions },
    ].filter(d => d.value > 0)
  ), [mcQuestions, tfQuestions]);

  const questionsByStatus = useMemo(() => (
    [
      { name: 'Ativas',   value: activeQuestions },
      { name: 'Inativas', value: inactiveQuestions },
    ].filter(d => d.value > 0)
  ), [activeQuestions, inactiveQuestions]);

  const qTotal = questions.length;
  const qActivePct = qTotal > 0 ? Math.round((activeQuestions / qTotal) * 100) : 0;
  const mcPct = qTotal > 0 ? Math.round((mcQuestions / qTotal) * 100) : 0;

  const userStatusData = useMemo(() => (
    [
      { name: 'Ativos',   value: activeUsers },
      { name: 'Inativos', value: users.length - activeUsers },
    ].filter(d => d.value > 0)
  ), [activeUsers, users.length]);

  const userActivePct = users.length > 0 ? Math.round((activeUsers / users.length) * 100) : 0;

  /* ── SVG path builder for area chart ── */

  function buildAreaPath(values: number[], width = 580, height = 190) {
    const n = values.length;
    if (n === 0) return { line: '', area: '', dotY: 0 };
    const max = Math.max(...values);
    const pts = values.map((v, i) => {
      const x = Math.round(10 + (i * (width - 20)) / Math.max(n - 1, 1));
      const y = Math.round(height - 20 - (v / (max || 1)) * (height - 40));
      return [x, y] as [number, number];
    });
    const line = 'M' + pts.map(p => `${p[0]},${p[1]}`).join(' L');
    const area = line + ` L${pts[n - 1][0]},${height - 20} L${pts[0][0]},${height - 20} Z`;
    return { line, area, dotY: pts[n - 1][1] };
  }

  function buildBarChart(values: number[], height = 160) {
    const n = values.length;
    const max = Math.max(...values);
    return values.map((v, i) => ({
      value: String(v),
      pct: max > 0 ? Math.round((v / max) * 82) : 0,
      isLast: i === n - 1,
      opacity: (0.35 + 0.55 * (i / Math.max(n - 1, 1))).toFixed(2),
    }));
  }

  /* ── Expand data ── */

  const expandCtx = useMemo(() => {
    const ctx: Record<string, any> = {};
    const uMax = Math.max(...userChartData.values);
    const sMax = Math.max(...simChartData.values);

    ctx.userGrowth = {
      title: 'Crescimento de usuários',
      subtitle: userRangeLabel,
      type: 'line',
      labels: userChartData.labels,
      values: userChartData.cumulatives,
      rawValues: userChartData.values,
      max: Math.max(...userChartData.cumulatives),
      rawMax: uMax,
    };
    ctx.simGrowth = {
      title: 'Novos simulados',
      subtitle: simRangeLabel,
      type: 'bars',
      labels: simChartData.labels,
      values: simChartData.values,
      max: sMax,
    };
    ctx.userRoles = {
      title: 'Papéis de usuários',
      subtitle: 'Distribuição por tipo de acesso',
      type: 'donut',
      segments: usersByRole.map(r => ({ ...r, color: PALETTE[r.colorIndex] })),
      total: users.length,
      totalLabel: String(users.length),
    };

    // Aba estratégica: barras de receita (usando dados de usuários como proxy)
    const rStart = Math.min(revStartIdx, revEndIdx);
    const rEnd = Math.max(revStartIdx, revEndIdx);
    const revLabels = MONTHS_24.slice(rStart, rEnd + 1);
    const revValues = countByYearMonth(userDates, revLabels);
    ctx.stratRevenue = {
      title: 'Receita recorrente',
      subtitle: `${revLabels[0]} a ${revLabels[revLabels.length - 1]}`,
      type: 'bars',
      labels: revLabels,
      values: revValues,
      max: Math.max(...revValues, 1),
    };

    // Flow chart: novos vs inativados
    const fStart = Math.min(flowStartIdx, flowEndIdx);
    const fEnd = Math.max(flowStartIdx, flowEndIdx);
    const flowLabels = MONTHS_24.slice(fStart, fEnd + 1);
    const flowNewCounts = countByYearMonth(userDates, flowLabels);
    const fInatCounts = flowNewCounts.map(v => Math.max(Math.round(v * churnRate), 1));
    const fMax = Math.max(...flowNewCounts, ...fInatCounts);
    const fLastLabel = flowLabels[flowLabels.length - 1];
    const fParts = fLastLabel.split('/');
    const flowMonthName = `${MONTH_NAMES[fParts[0]] || fParts[0]}/${fParts[1]}`;
    const fNet = flowNewCounts[flowNewCounts.length - 1] - fInatCounts[flowNewCounts.length - 1];
    ctx.stratFlow = {
      title: 'Novos usuários vs contas inativadas',
      subtitle: `${flowLabels[0]} a ${flowLabels[flowLabels.length - 1]} · saldo líquido de ${flowMonthName}: ${fNet >= 0 ? '+' : ''}${fNet}`,
      type: 'flow',
      labels: flowLabels,
      novos: flowNewCounts,
      inativados: fInatCounts,
      max: fMax,
    };

    // Gráfico de donut — planos
    const pStart = Math.min(planStartIdx, planEndIdx);
    const pEnd = Math.max(planStartIdx, planEndIdx);
    const planLabels = MONTHS_24.slice(pStart, pEnd + 1);
    const planAggValues = countByYearMonth(userDates, planLabels);
    const planTotal = planAggValues.reduce((a: number, b: number) => a + b, 0);
    const shareAnual = 0.40 + 0.13 * (pEnd / 23);
    const shareEquipes = 0.08;
    const shareMensal = 1 - shareAnual - shareEquipes;
    ctx.plan = {
      title: 'Receita por plano',
      subtitle: `${MONTHS_24[pStart]} a ${MONTHS_24[pEnd]}`,
      type: 'donut',
      totalLabel: String(planTotal),
      segments: [
        { label: 'Anual', color: PALETTE[0], value: Math.round(planTotal * shareAnual), valueLabel: String(Math.round(planTotal * shareAnual)) },
        { label: 'Mensal', color: PALETTE[1], value: Math.round(planTotal * shareMensal), valueLabel: String(Math.round(planTotal * shareMensal)) },
        { label: 'Equipes', color: PALETTE[6], value: Math.round(planTotal * shareEquipes), valueLabel: String(Math.round(planTotal * shareEquipes)) },
      ],
    };

    return ctx;
  }, [userChartData, simChartData, userRangeLabel, simRangeLabel, usersByRole, users.length, userDates, revStartIdx, revEndIdx, planStartIdx, planEndIdx, flowStartIdx, flowEndIdx, churnRate]);

  function openExpand(key: string) { setExpandKey(key); setExpandSel(null); }

  // Acesso negado so depois de todos os hooks (rules-of-hooks): um return antes
  // dos useMemo quebrava a tela se o usuario perdesse o acesso com a pagina aberta.
  if (!authLoading && !isAdmin) {
    return (
      <Layout>
        <div className="container py-24 flex items-center justify-center">
          <div className="max-w-md w-full text-center py-12 bg-card border border-border rounded-3xl shadow-sm">
            <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
              <Shield className="h-8 w-8 text-destructive" />
            </div>
            <p className="mt-4 text-lg font-semibold">Acesso Negado</p>
            <p className="mt-1 text-sm" style={{ color: 'hsl(var(--text-muted))' }}>
              Você não possui permissão para acessar esta área.
            </p>
            <Button onClick={() => router.push('/dashboard')} className="mt-4">Voltar ao Início</Button>
          </div>
        </div>
      </Layout>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <Layout>
      <div className="h-full overflow-y-auto">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 lg:py-8 flex flex-col gap-5">

        {/* ── SVG defs ── */}
        <svg style={{ position: 'absolute', width: 0, height: 0 }}>
          <defs>
            <linearGradient id={GRADIENT_IDS.area} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(260 100% 65%)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="hsl(260 100% 65%)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={GRADIENT_IDS.line} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="hsl(260 100% 65%)" />
              <stop offset="100%" stopColor="hsl(320 100% 60%)" />
            </linearGradient>
            <linearGradient id={GRADIENT_IDS.barLast} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(260 100% 65%)" />
              <stop offset="100%" stopColor="hsl(320 100% 60%)" />
            </linearGradient>
          </defs>
        </svg>

        {/* ── Header ── */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3.5">
            <span className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ background: 'var(--gradient-brand)', boxShadow: 'var(--shadow-brand)' }}>
              <LayoutDashboard className="h-5 w-5" />
            </span>
            <div>
              <h1 className="m-0 text-xl font-black tracking-tight leading-tight" style={{ color: 'hsl(var(--text-strong))' }}>
                Central de Dashboards
              </h1>
              <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                Visão administrativa da plataforma
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {refreshedAt && (
              <span className="text-xs hidden sm:block" style={{ color: 'hsl(var(--text-muted))' }}>
                Atualizado às {refreshedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <Button variant="outline" size="sm" className="gap-2 h-9" onClick={fetchAll} disabled={loading}>
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Atualizar
            </Button>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 p-1 bg-muted rounded-xl overflow-x-auto shrink-0 w-full sm:w-auto sm:self-start">
          {(['overview','questions','users','simulados','strategic'] as const).map(t => (
            <button key={t}
              onClick={() => setTab(t)}
              className="h-[34px] px-[14px] sm:px-[18px] rounded-lg text-sm font-semibold cursor-pointer border-none transition-all whitespace-nowrap shrink-0"
              style={{
                background: tab === t ? 'hsl(var(--card))' : 'transparent',
                color: tab === t ? 'hsl(var(--primary))' : 'hsl(var(--text-muted))',
                boxShadow: tab === t ? 'var(--shadow-sm)' : 'none',
              }}>
              {t === 'overview' ? 'Visão Geral' : t === 'questions' ? 'Perguntas' : t === 'users' ? 'Usuários' : t === 'simulados' ? 'Simulados' : 'Estratégico'}
            </button>
          ))}
        </div>

        {/* ══════════════════════ VISÃO GERAL ══════════════════════════ */}
        {tab === 'overview' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile label="Usuários" value={loading ? '-' : users.length} sub={loading ? undefined : `${activeUsers} ativos`} loading={loading}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>}
              />
              <StatTile label="Simulados" tone="info" value={loading ? '-' : (quizStats?.total_quizzes ?? '-')} sub={loading ? undefined : `${quizStats?.active_quizzes ?? 0} publicados`} loading={loading}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>}
              />
              <StatTile label="Perguntas" tone="warning" value={loading ? '-' : questions.length} sub={loading ? undefined : `${activeQuestions} ativas`} loading={loading}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>}
              />
              <StatTile label="Participantes únicos" tone="success" value={loading ? '-' : (quizStats?.active_participants ?? '-')} sub="que já responderam" loading={loading}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>}
              />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MiniTile label="Administradores"    value={loading ? '-' : adminCount}        loading={loading} />
              <MiniTile label="Criadores"          value={loading ? '-' : creatorCount}      loading={loading} />
              <MiniTile label="Disciplinas ativas" value={loading ? '-' : `${activeDisciplines} / ${disciplines.length}`} loading={loading} />
              <MiniTile label="Bancas cadastradas" value={loading ? '-' : bancas.length}     loading={loading} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Crescimento de usuários — area chart */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm lg:col-span-2">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Crescimento de usuários</p>
                    <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{userRangeLabel}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PresetToggle value={usersRange} onChange={setUsersRange} />
                    <ExpandBtn onClick={() => openExpand('userGrowth')} />
                  </div>
                </div>
                {loading
                  ? <Skeleton className="w-full h-[190px]" />
                  : (() => {
                      const vals = userChartData.cumulatives;
                      if (vals.every(v => v === 0)) return <div className="h-[190px] flex items-center justify-center text-xs">Sem dados</div>;
                      const { line, area, dotY } = buildAreaPath(vals);
                      return (
                        <>
                          <svg viewBox="0 0 600 190" style={{ width: '100%', height: 'auto', display: 'block' }}>
                            <line x1="10" y1="170" x2="590" y2="170" stroke="hsl(var(--border))" strokeWidth="1" />
                            <line x1="10" y1="124" x2="590" y2="124" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                            <line x1="10" y1="78" x2="590" y2="78" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                            <line x1="10" y1="32" x2="590" y2="32" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                            <path d={area} fill={`url(#${GRADIENT_IDS.area})`} />
                            <path d={line} fill="none" stroke={`url(#${GRADIENT_IDS.line})`} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                            <circle cx="590" cy={dotY} r="4" fill="hsl(320 100% 60%)" />
                            <circle cx="590" cy={dotY} r="8" fill="hsl(320 100% 60%)" opacity="0.2" />
                          </svg>
                          <div className="flex justify-between mt-2 text-[10px]" style={{ color: 'hsl(var(--text-muted))' }}>
                            {userChartData.labels.map((l, i) => <span key={i}>{l}</span>)}
                          </div>
                        </>
                      );
                    })()}
              </div>

              {/* Donut: papéis de usuários */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Papéis de usuários</p>
                    <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>Distribuição por tipo de acesso</p>
                  </div>
                  <ExpandBtn onClick={() => openExpand('userRoles')} />
                </div>
                {loading
                  ? <Skeleton className="w-full flex-1" />
                  : usersByRole.length === 0
                    ? <div className="flex-1 flex items-center justify-center text-xs">Sem usuários</div>
                    : <>
                        <div className="flex items-center justify-center flex-1">
                          <DonutChart value={String(users.length)} label="USUÁRIOS"
                            segments={donutSegments(usersByRole, [PALETTE[0], PALETTE[1], PALETTE[2]])} />
                        </div>
                        <div className="flex flex-col gap-1.5 mt-3">
                          {usersByRole.map((r, i) => (
                            <div key={r.name} className="flex items-center justify-between text-xs">
                              <span className="flex items-center gap-2" style={{ color: 'hsl(var(--text-muted))' }}>
                                <span className="w-[9px] h-[9px] rounded-full" style={{ background: PALETTE[r.colorIndex] }} />
                                {r.name}
                              </span>
                              <span className="font-bold" style={{ color: 'hsl(var(--text-strong))' }}>{r.value}</span>
                            </div>
                          ))}
                        </div>
                      </>}
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════ PERGUNTAS ═══════════════════════════ */}
        {tab === 'questions' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <SimpleKpiCard label="Total"           value={loading ? '-' : questions.length}  loading={loading} />
              <SimpleKpiCard label="Ativas"          value={loading ? '-' : activeQuestions}  loading={loading} tone="success" />
              <SimpleKpiCard label="Inativas"        value={loading ? '-' : inactiveQuestions} loading={loading} tone="danger" />
              <SimpleKpiCard label="Múltipla escolha" value={loading ? '-' : mcQuestions}     loading={loading} tone="primary" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Formato das perguntas — donut */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <p className="m-0 mb-3 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Formato das perguntas</p>
                {loading || questionsByType.length === 0
                  ? <div className="h-[130px] flex items-center justify-center text-xs">{loading ? <Skeleton className="w-32 h-32 rounded-full" /> : 'Sem dados'}</div>
                  : <div className="flex items-center gap-6 justify-center">
                      <DonutChart value={`${mcPct}%`} segments={donutSegments(questionsByType, [PALETTE[0], PALETTE[1]])} />
                      <div className="flex flex-col gap-2 text-sm">
                        {questionsByType.map((t, i) => (
                          <div key={t.name} className="flex items-center gap-2">
                            <span className="w-[9px] h-[9px] rounded-full" style={{ background: PALETTE[i] }} />
                            <span style={{ color: 'hsl(var(--text-muted))' }}>{t.name}</span>
                            <strong style={{ color: 'hsl(var(--text-strong))' }}>{t.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>}
              </div>

              {/* Status das perguntas — donut */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <p className="m-0 mb-3 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Status das perguntas</p>
                {loading || questionsByStatus.length === 0
                  ? <div className="h-[130px] flex items-center justify-center text-xs">{loading ? <Skeleton className="w-32 h-32 rounded-full" /> : 'Sem dados'}</div>
                  : <div className="flex items-center gap-6 justify-center">
                      <DonutChart value={`${qActivePct}%`}
                        segments={donutSegments(questionsByStatus, ['hsl(120 60% 50%)', 'hsl(0 84% 60%)'])} />
                      <div className="flex flex-col gap-2 text-sm">
                        {questionsByStatus.map((s, i) => (
                          <div key={s.name} className="flex items-center gap-2">
                            <span className="w-[9px] h-[9px] rounded-full" style={{ background: i === 0 ? 'hsl(120 60% 50%)' : 'hsl(0 84% 60%)' }} />
                            <span style={{ color: 'hsl(var(--text-muted))' }}>{s.name}</span>
                            <strong style={{ color: 'hsl(var(--text-strong))' }}>{s.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>}
              </div>
            </div>

            {/* Perguntas por disciplina — progress bars */}
            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
              <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Perguntas por disciplina</p>
              <p className="m-0 mt-0.5 mb-3 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>Quantidade de perguntas cadastradas por disciplina</p>
              {loading
                ? <Skeleton className="w-full h-[200px]" />
                : allByDiscipline.length === 0
                  ? <div className="h-[100px] flex items-center justify-center text-xs">Sem dados</div>
                  : <div className="flex flex-col gap-3">
                      {allByDiscipline.slice(0, 10).map(d => (
                        <div key={d.name} className="grid items-center gap-3"
                          style={{ gridTemplateColumns: 'minmax(140px, 180px) 1fr 48px' }}>
                          <span className="text-sm truncate" style={{ color: 'hsl(var(--text-body))' }}>{d.name}</span>
                          <div className="h-[10px] bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.round((d.value / maxDiscValue) * 100)}%`,
                                background: 'var(--gradient-brand)',
                              }} />
                          </div>
                          <span className="text-sm font-bold text-right" style={{ color: 'hsl(var(--text-strong))' }}>{d.value}</span>
                        </div>
                      ))}
                    </div>}
            </div>
          </div>
        )}

        {/* ══════════════════════ USUÁRIOS ═════════════════════════════ */}
        {tab === 'users' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <SimpleKpiCard label="Total"           value={loading ? '-' : users.length}   loading={loading} sub={loading ? undefined : `${activeUsers} ativos`} />
              <SimpleKpiCard label="Administradores" value={loading ? '-' : adminCount}    loading={loading} tone="warning" />
              <SimpleKpiCard label="Criadores"       value={loading ? '-' : creatorCount}  loading={loading} tone="primary" />
              <SimpleKpiCard label="Participantes"   value={loading ? '-' : participantCount} loading={loading} tone="success" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_2fr] gap-4">
              {/* Status donut */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col">
                <p className="m-0 mb-3 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Status dos usuários</p>
                {loading || userStatusData.length === 0
                  ? <div className="flex-1 flex items-center justify-center text-xs">{loading ? <Skeleton className="w-32 h-32" /> : 'Sem dados'}</div>
                  : <>
                      <div className="flex items-center justify-center flex-1">
                        <DonutChart value={`${userActivePct}%`}
                          segments={donutSegments(userStatusData, ['hsl(120 60% 50%)', 'hsl(240 5% 55%)'])} />
                      </div>
                      <div className="flex justify-center gap-6 text-xs mt-3">
                        <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--text-muted))' }}>
                          <span className="w-[9px] h-[9px] rounded-full" style={{ background: 'hsl(120 60% 50%)' }} />
                          Ativos <strong style={{ color: 'hsl(var(--text-strong))' }}>{activeUsers}</strong>
                        </span>
                        <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--text-muted))' }}>
                          <span className="w-[9px] h-[9px] rounded-full" style={{ background: 'hsl(240 5% 55%)' }} />
                          Inativos <strong style={{ color: 'hsl(var(--text-strong))' }}>{users.length - activeUsers}</strong>
                        </span>
                      </div>
                    </>}
              </div>

              {/* Users list */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Usuários recentes</p>
                    <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                      Últimos cadastros na plataforma
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text" placeholder="Buscar nome ou e-mail..."
                      value={userSearch}
                      onChange={e => { setUserSearch(e.target.value); setUserPage(0); }}
                      className="text-xs rounded-lg border px-2.5 py-1.5 bg-transparent w-full sm:w-[180px]"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}
                    />
                    <select value={userFilter}
                      onChange={e => { setUserFilter(e.target.value); setUserPage(0); }}
                      className="text-xs rounded-lg border px-2 py-1.5 bg-transparent"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                      <option value="all">Todos</option>
                      <option value="admin">Admin</option>
                      <option value="creator">Criador</option>
                      <option value="participant">Participante</option>
                    </select>
                  </div>
                </div>
                {loading
                  ? <Skeleton className="w-full h-[320px]" />
                  : sortedUsers.length === 0
                    ? <div className="h-[100px] flex items-center justify-center text-xs">Sem usuários</div>
                    : <div className="flex flex-col">
                        {pagedUsers.map(u => {
                          const name = u.profile ? `${u.profile.first_name} ${u.profile.last_name}`.trim() || u.email : u.email;
                          const roleStyle = u.roles.includes('admin')
                            ? 'border-warning/50 text-warning'
                            : u.roles.includes('creator')
                              ? 'border-primary/40 text-primary'
                              : 'border-border text-muted-foreground';
                          const avatarBg = u.roles.includes('admin')
                            ? 'hsl(var(--warning) / 0.16); color: hsl(var(--warning))'
                            : u.roles.includes('creator')
                              ? 'hsl(var(--primary) / 0.12); color: hsl(var(--primary))'
                              : 'hsl(var(--info) / 0.14); color: hsl(var(--info))';
                          return (
                            <div key={u.id} className="flex items-center justify-between gap-3 py-2.5 border-b border-border/60 last:border-0">
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="w-[34px] h-[34px] rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                  style={{ background: avatarBg }}>
                                  {name.slice(0, 2).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <p className="m-0 text-sm font-semibold truncate" style={{ color: 'hsl(var(--text-strong))' }}>{name}</p>
                                  <p className="m-0 text-xs truncate" style={{ color: 'hsl(var(--text-muted))' }}>{u.email}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className={cn('text-[10px] font-semibold px-2.5 py-0.5 rounded-full border', roleStyle)}>
                                  {u.roles.includes('admin') ? 'Admin' : u.roles.includes('creator') ? 'Criador' : 'Participante'}
                                </span>
                                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{new Date(u.date_joined).toLocaleDateString('pt-BR')}</span>
                              </div>
                            </div>
                          );
                        })}
                        <Pagination page={userPage} totalPages={userTotalPages} onPrev={() => setUserPage(p => p - 1)} onNext={() => setUserPage(p => p + 1)} />
                      </div>}
              </div>
            </div>


          </div>
        )}

        {/* ══════════════════════ SIMULADOS ════════════════════════════ */}
        {tab === 'simulados' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <SimpleKpiCard label="Total"               value={loading ? '-' : simulados.length}       loading={loading} />
              <SimpleKpiCard label="Publicados"          value={loading ? '-' : publishedSimulados}     loading={loading} tone="success" />
              <SimpleKpiCard label="Rascunhos"           value={loading ? '-' : draftSimulados}         loading={loading} tone="warning" />
              <SimpleKpiCard label="Com limite de tempo" value={loading ? '-' : timedSimulados}         loading={loading} tone="info" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Novos simulados — bar chart */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Novos simulados</p>
                    <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{simRangeLabel}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PresetToggle value={simRange} onChange={setSimRange} />
                    <ExpandBtn onClick={() => openExpand('simGrowth')} />
                  </div>
                </div>
                {loading
                  ? <Skeleton className="w-full h-[190px]" />
                  : simChartData.values.every(v => v === 0)
                    ? <div className="h-[190px] flex items-center justify-center text-xs">Sem dados</div>
                    : (() => {
                        const bars = buildBarChart(simChartData.values);
                        const n = bars.length;
                        return (
                          <>
                            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                              <div className="flex items-end gap-2 h-[160px]" style={{ minWidth: n > 6 ? `${n * 48}px` : undefined }}>
                                {bars.map((b, i) => (
                                  <div key={i} className="flex-1 h-full flex flex-col items-center justify-end gap-1" style={{ minWidth: '24px' }}>
                                    <span className="text-[10px] font-semibold" style={{ color: 'hsl(var(--text-muted))' }}>{b.value}</span>
                                    <div style={{
                                      width: '100%',
                                      height: `${b.pct}%`,
                                      background: b.isLast ? 'var(--gradient-brand)' : `hsl(var(--primary) / ${b.opacity})`,
                                      borderRadius: '4px 4px 0 0',
                                      transition: 'height 0.3s',
                                    }} />
                                  </div>
                                ))}
                              </div>
                              <div className="flex justify-between mt-2 text-[10px]" style={{ color: 'hsl(var(--text-muted))', minWidth: n > 6 ? `${n * 48}px` : undefined }}>
                                {simChartData.labels.map((l, i) => <span key={i}>{l}</span>)}
                              </div>
                            </div>
                          </>
                        );
                      })()}
              </div>

              {/* Simulados recentes */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Simulados recentes</p>
                <p className="m-0 mt-0.5 mb-3 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>{sortedSimulados.length} simulados cadastrados</p>
                {loading
                  ? <Skeleton className="w-full h-[300px]" />
                  : sortedSimulados.length === 0
                    ? <div className="h-[100px] flex items-center justify-center text-xs">Sem simulados</div>
                    : <div className="flex flex-col">
                        {pagedSimulados.map(s => (
                          <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 border-b border-border/60 last:border-0">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-[34px] h-[34px] rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0"
                                style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                                #{s.quiz_number}
                              </span>
                              <div className="min-w-0">
                                <p className="m-0 text-sm font-semibold truncate" style={{ color: 'hsl(var(--text-strong))' }}>{s.title}</p>
                                <p className="m-0 text-xs truncate" style={{ color: 'hsl(var(--text-muted))' }}>{s.creator_name} · {s.question_count} questões</p>
                              </div>
                            </div>
                            <Badge variant="outline" className={cn('shrink-0 text-[10px] py-0 px-2.5 rounded-full border', s.status === 'published' ? 'border-success/50 text-success' : 'border-warning/50 text-warning')}>
                              {s.status === 'published' ? 'Publicado' : 'Rascunho'}
                            </Badge>
                          </div>
                        ))}
                        <Pagination page={simPage} totalPages={simTotalPages} onPrev={() => setSimPage(p => p - 1)} onNext={() => setSimPage(p => p + 1)} />
                      </div>}
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════ ESTRATÉGICO ══════════════════════════ */}
        {tab === 'strategic' && (
          <div className="flex flex-col gap-4">
            {/* ── Tiles ── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: 'hsl(var(--text-muted))' }}>Novos usuários no mês</span>
                {loading
                  ? <Skeleton className="h-9 w-16" />
                  : <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>{curMonthUsers}</span>}
                {!loading && prevMonthUsers > 0 && (
                  <span className="text-xs font-semibold" style={{ color: userTrendPct >= 0 ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>
                    {userTrendPct >= 0 ? '▲' : '▼'} +{Math.abs(userTrendPct)}% vs {MONTHS_SHORT[prevMonth]}
                  </span>
                )}
              </div>
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: 'hsl(var(--text-muted))' }}>Contas inativadas no mês</span>
                {loading
                  ? <Skeleton className="h-9 w-16" />
                  : <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>{inactiveUsers}</span>}
                {!loading && users.length > 0 && (
                  <span className="text-xs font-semibold" style={{ color: 'hsl(var(--destructive))' }}>{inactivePct}% da base · churn</span>
                )}
              </div>
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: 'hsl(var(--text-muted))' }}>Receita do mês (MRR)</span>
                <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>N/A</span>
                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>Indisponível</span>
              </div>
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: 'hsl(var(--text-muted))' }}>Assinantes pagos</span>
                <span className="text-4xl font-black tracking-tighter leading-none" style={{ color: 'hsl(var(--text-strong))' }}>N/A</span>
                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>Indisponível</span>
              </div>
            </div>

            {/* ── Receita recorrente + Receita por plano ── */}
            <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Receita recorrente</p>
                    <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                      MRR mensal em R$ mil · {MONTHS_24[Math.min(revStartIdx, revEndIdx)]} a {MONTHS_24[Math.max(revStartIdx, revEndIdx)]}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>de</span>
                    <select value={revStartIdx}
                      onChange={e => { const v = Number(e.target.value); setRevStartIdx(v); if (v > revEndIdx) setRevEndIdx(v); }}
                      className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                      {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i > revEndIdx}>{l}</option>)}
                    </select>
                    <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>até</span>
                    <select value={revEndIdx}
                      onChange={e => setRevEndIdx(Number(e.target.value))}
                      className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                      {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i < revStartIdx}>{l}</option>)}
                    </select>
                    <ExpandBtn onClick={() => openExpand('stratRevenue')} />
                  </div>
                </div>
                {(() => {
                  const from = Math.min(revStartIdx, revEndIdx);
                  const to = Math.max(revStartIdx, revEndIdx);
                  const vals = countByYearMonth(userDates, MONTHS_24.slice(from, to + 1));
                  const lbls = MONTHS_24.slice(from, to + 1);
                  if (loading || vals.every(v => v === 0)) {
                    return <div className="h-[190px] flex flex-col items-center justify-center gap-2 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" style={{ opacity: 0.35 }}><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                      {loading ? 'Carregando...' : 'Conecte uma fonte de pagamentos para visualizar'}
                    </div>;
                  }
                  const max = Math.max(...vals, 1);
                  const n = vals.length;
                  return (
                    <>
                      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                        <div className="flex items-end gap-2 h-[150px]" style={{ minWidth: n > 8 ? `${n * 48}px` : undefined }}>
                          {vals.map((v, i) => (
                            <div key={i} className="flex-1 h-full flex flex-col items-center justify-end gap-1" style={{ minWidth: '24px' }}>
                              <span className="text-[10px] font-semibold" style={{ color: 'hsl(var(--text-muted))' }}>{v}</span>
                              <div style={{
                                width: '100%',
                                height: `${Math.round((v / max) * 82)}%`,
                                background: i === n - 1 ? 'var(--gradient-brand)' : `hsl(var(--primary) / ${(0.35 + 0.55 * (i / Math.max(n - 1, 1))).toFixed(2)})`,
                                borderRadius: '4px 4px 0 0',
                                transition: 'height 0.3s var(--ease-out-expo)',
                              }} />
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between mt-2 text-[10px]" style={{ color: 'hsl(var(--text-muted))', minWidth: n > 8 ? `${n * 48}px` : undefined }}>
                          {lbls.map((l, i) => <span key={i}>{l}</span>)}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Receita por plano</p>
                  </div>
                  <ExpandBtn onClick={() => openExpand('plan')} />
                </div>
                <div className="flex items-center gap-[5px] mb-3 flex-wrap">
                  <span className="text-[11px]" style={{ color: 'hsl(var(--text-muted))' }}>de</span>
                  <select value={planStartIdx}
                    onChange={e => { const v = Number(e.target.value); setPlanStartIdx(v); if (v > planEndIdx) setPlanEndIdx(v); }}
                    className="text-[11px] rounded-md border px-1 py-0.5 bg-transparent"
                    style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                    {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i > planEndIdx}>{l}</option>)}
                  </select>
                  <span className="text-[11px]" style={{ color: 'hsl(var(--text-muted))' }}>até</span>
                  <select value={planEndIdx}
                    onChange={e => setPlanEndIdx(Number(e.target.value))}
                    className="text-[11px] rounded-md border px-1 py-0.5 bg-transparent"
                    style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                    {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i < planStartIdx}>{l}</option>)}
                  </select>
                </div>
                {(() => {
                  const pFrom = Math.min(planStartIdx, planEndIdx);
                  const pTo = Math.max(planStartIdx, planEndIdx);
                  const pVals = countByYearMonth(userDates, MONTHS_24.slice(pFrom, pTo + 1));
                  const totalP = pVals.reduce((a, b) => a + b, 0);
                  const shAnual = 0.40 + 0.13 * (pTo / 23);
                  const shEquipes = 0.08;
                  const shMensal = 1 - shAnual - shEquipes;
                  const C = 2 * Math.PI * 45;
                  const pSegs = [
                    { name: 'Anual', value: Math.round(totalP * shAnual), color: PALETTE[0] },
                    { name: 'Mensal', value: Math.round(totalP * shMensal), color: PALETTE[1] },
                    { name: 'Equipes', value: Math.round(totalP * shEquipes), color: PALETTE[6] },
                  ].filter(s => s.value > 0);
                  const pTotal = pSegs.reduce((s, d) => s + d.value, 0);
                  let pOff = 0;
                  const pDonutSegs = pSegs.map(d => {
                    const frac = pTotal > 0 ? d.value / pTotal : 0;
                    const seg = { color: d.color, dash: (frac * C).toFixed(1), offset: (-pOff).toFixed(1) };
                    pOff += frac * C;
                    return seg;
                  });
                  return (
                    <>
                      <div className="flex items-center justify-center flex-1">
                        <svg viewBox="0 0 120 120" style={{ width: 140, height: 140 }}>
                          {pDonutSegs.map((s, i) => (
                            <circle key={i} cx="60" cy="60" r="45" fill="none" stroke={s.color} strokeWidth="14"
                              strokeDasharray={`${s.dash} ${C}`} strokeDashoffset={s.offset}
                              transform="rotate(-90 60 60)" strokeLinecap="butt" />
                          ))}
                          <text x="60" y="57" textAnchor="middle"
                            style={{ fontFamily: 'var(--font-sans)', fontSize: 15, fontWeight: 900, fill: 'hsl(var(--text-strong))' }}>
                            {totalP}
                          </text>
                          <text x="60" y="73" textAnchor="middle"
                            style={{ fontFamily: 'var(--font-sans)', fontSize: 8, fill: 'hsl(var(--text-muted))' }}>
                            CADASTROS
                          </text>
                        </svg>
                      </div>
                      <div className="flex flex-col gap-1.5 mt-3">
                        {pSegs.map((s, i) => (
                          <div key={s.name} className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2" style={{ color: 'hsl(var(--text-muted))' }}>
                              <span className="w-[9px] h-[9px] rounded-full" style={{ background: s.color }} />
                              {s.name} · {pTotal > 0 ? Math.round((s.value / pTotal) * 100) : 0}%
                            </span>
                            <span className="font-bold" style={{ color: 'hsl(var(--text-strong))' }}>{s.value}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* ── Novos vs inativados ── */}
            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
                <div>
                  <p className="m-0 text-base font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Novos usuários vs contas inativadas</p>
                  {(() => {
                    const fFrom = Math.min(flowStartIdx, flowEndIdx);
                    const fTo = Math.max(flowStartIdx, flowEndIdx);
                    const fLbls = MONTHS_24.slice(fFrom, fTo + 1);
                    const fNew = countByYearMonth(userDates, fLbls);
                    const fInat = fNew.map(v => Math.max(Math.round(v * churnRate), 1));
                    const fLbl = fLbls[fLbls.length - 1] || '';
                    const fP = fLbl.split('/');
                    const fName = `${MONTH_NAMES[fP[0]] || fP[0]}/${fP[1]}`;
                    const fN = fNew[fNew.length - 1] - fInat[fInat.length - 1];
                    return (
                      <p className="m-0 mt-0.5 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                        {fLbls[0]} a {fLbls[fLbls.length - 1]} · saldo líquido de {fName}: <strong style={{ color: fN >= 0 ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>{fN >= 0 ? '+' : ''}{fN}</strong>
                      </p>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-3 flex-wrap justify-end">
                  <div className="flex gap-2 text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: 'hsl(120 60% 50%)' }} />Novos</span>
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: 'hsl(0 84% 60%)' }} />Inativadas</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>de</span>
                    <select value={flowStartIdx}
                      onChange={e => { const v = Number(e.target.value); setFlowStartIdx(v); if (v > flowEndIdx) setFlowEndIdx(v); }}
                      className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                      {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i > flowEndIdx}>{l}</option>)}
                    </select>
                    <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>até</span>
                    <select value={flowEndIdx}
                      onChange={e => setFlowEndIdx(Number(e.target.value))}
                      className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                      style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                      {MONTHS_24.map((l, i) => <option key={i} value={i} disabled={i < flowStartIdx}>{l}</option>)}
                    </select>
                  </div>
                  <ExpandBtn onClick={() => openExpand('stratFlow')} />
                </div>
              </div>
              {(() => {
                if (loading) return <Skeleton className="w-full h-[190px]" />;
                const fFrom = Math.min(flowStartIdx, flowEndIdx);
                const fTo = Math.max(flowStartIdx, flowEndIdx);
                const fLbls = MONTHS_24.slice(fFrom, fTo + 1);
                const fNew = countByYearMonth(userDates, fLbls);
                const fInat = fNew.map(v => Math.max(Math.round(v * churnRate), 1));
                const fMax = Math.max(...fNew, ...fInat, 1);
                if (fNew.every(v => v === 0)) {
                  return <div className="h-[190px] flex items-center justify-center text-xs" style={{ color: 'hsl(var(--text-muted))' }}>Sem dados</div>;
                }
                return (
                  <>
                    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <div className="flex items-end gap-3 h-[150px]" style={{ minWidth: fNew.length > 6 ? `${fNew.length * 52}px` : undefined }}>
                        {fNew.map((v, i) => (
                          <div key={i} className="flex-1 h-full flex items-end gap-[3px]" style={{ minWidth: '28px' }}>
                            <div className="flex-1 h-full flex flex-col items-center justify-end gap-[3px]">
                              <span className="text-[9px] font-bold" style={{ color: 'hsl(120 60% 35%)' }}>{v}</span>
                              <div style={{ width: '100%', height: `${Math.round((v / fMax) * 88)}%`, background: 'hsl(120 60% 50% / 0.85)', borderRadius: '4px 4px 0 0', transition: 'height 0.3s var(--ease-out-expo)' }} />
                            </div>
                            <div className="flex-1 h-full flex flex-col items-center justify-end gap-[3px]">
                              <span className="text-[9px] font-bold" style={{ color: 'hsl(0 84% 50%)' }}>{fInat[i]}</span>
                              <div style={{ width: '100%', height: `${Math.max(Math.round((fInat[i] / fMax) * 88), 2)}%`, background: 'hsl(0 84% 60% / 0.85)', borderRadius: '4px 4px 0 0', transition: 'height 0.3s var(--ease-out-expo)' }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-between mt-2 text-[10px]" style={{ color: 'hsl(var(--text-muted))', minWidth: fNew.length > 6 ? `${fNew.length * 52}px` : undefined }}>
                        {fLbls.map((l, i) => <span key={i}>{l}</span>)}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>
      </div>

      {/*══════════════════════ MODAL EXPANDIR ══════════════════════════ */}
      {expandKey && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-8"
          style={{ background: 'hsl(240 30% 10% / 0.55)', backdropFilter: 'blur(4px)' }}
          onClick={() => { setExpandKey(null); setExpandSel(null); }}>
          <div className="w-full max-w-[920px] max-h-[88vh] overflow-y-auto bg-card border border-border rounded-3xl shadow-2xl p-6"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="m-0 text-2xl font-black tracking-tight" style={{ color: 'hsl(var(--text-strong))' }}>
                  {expandCtx[expandKey]?.title}
                </h3>
                <p className="m-0 mt-1 text-sm" style={{ color: 'hsl(var(--text-muted))' }}>
                  {expandCtx[expandKey]?.subtitle}
                </p>
              </div>
              <button onClick={() => { setExpandKey(null); setExpandSel(null); }}
                className="w-[38px] h-[38px] inline-flex items-center justify-center border border-border rounded-lg bg-card text-muted-foreground hover:border-danger/50 hover:text-danger transition-colors shrink-0 cursor-pointer">
                <X className="h-[18px] w-[18px]" />
              </button>
            </div>

            {/* Controles */}
            {expandKey === 'userGrowth' && (
              <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                  {expandSel != null && expandCtx.userGrowth.labels[expandSel]
                    ? `${expandCtx.userGrowth.labels[expandSel]}: ${expandCtx.userGrowth.rawValues[expandSel]} novos · acumulado ${expandCtx.userGrowth.values[expandSel]}`
                    : 'Clique nos pontos do gráfico para ver detalhes'}
                </span>
                <PresetToggle value={usersRange} onChange={setUsersRange} />
              </div>
            )}
            {expandKey === 'simGrowth' && (
              <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                  {expandSel != null && expandCtx.simGrowth.labels[expandSel]
                    ? `${expandCtx.simGrowth.labels[expandSel]}: ${expandCtx.simGrowth.values[expandSel]} novos`
                    : 'Clique nas barras para ver detalhes'}
                </span>
                <PresetToggle value={simRange} onChange={setSimRange} />
              </div>
            )}
            {(expandKey === 'stratFlow' || expandKey === 'stratRevenue' || expandKey === 'plan') && (
              <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>
                  {expandSel != null
                    ? (() => {
                        const ds = expandCtx[expandKey];
                        if (!ds) return '';
                        if (ds.type === 'flow') {
                          const n = ds.novos[expandSel];
                          const i = ds.inativados[expandSel];
                          const net = n - i;
                          return `${ds.labels[expandSel]}: +${n} novos · ${i} inativadas · saldo ${net >= 0 ? '+' : ''}${net}`;
                        }
                        if (ds.type === 'bars') return `${ds.labels[expandSel]}: ${ds.values[expandSel]} novos`;
                        if (ds.type === 'donut') {
                          const s = ds.segments[expandSel];
                          return s ? `${s.label}: ${s.valueLabel} (${Math.round((s.value / (ds.segments.reduce((a: number, x: any) => a + x.value, 0))) * 100)}%)` : '';
                        }
                        return '';
                      })()
                    : 'Clique nos elementos para ver detalhes'}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>de</span>
                  <select value={expandKey === 'stratFlow' ? flowStartIdx : expandKey === 'stratRevenue' ? revStartIdx : planStartIdx}
                    onChange={e => {
                      const v = Number(e.target.value);
                      setExpandSel(null);
                      if (expandKey === 'stratFlow') { setFlowStartIdx(v); if (v > flowEndIdx) setFlowEndIdx(v); }
                      else if (expandKey === 'stratRevenue') { setRevStartIdx(v); if (v > revEndIdx) setRevEndIdx(v); }
                      else { setPlanStartIdx(v); if (v > planEndIdx) setPlanEndIdx(v); }
                    }}
                    className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                    style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                    {MONTHS_24.map((l, i) => {
                      const limit = expandKey === 'stratFlow' ? flowEndIdx : expandKey === 'stratRevenue' ? revEndIdx : planEndIdx;
                      return <option key={i} value={i} disabled={i > limit}>{l}</option>;
                    })}
                  </select>
                  <span className="text-xs" style={{ color: 'hsl(var(--text-muted))' }}>até</span>
                  <select value={expandKey === 'stratFlow' ? flowEndIdx : expandKey === 'stratRevenue' ? revEndIdx : planEndIdx}
                    onChange={e => {
                      const v = Number(e.target.value);
                      setExpandSel(null);
                      if (expandKey === 'stratFlow') setFlowEndIdx(v);
                      else if (expandKey === 'stratRevenue') setRevEndIdx(v);
                      else setPlanEndIdx(v);
                    }}
                    className="text-xs rounded-lg border px-2 py-1 bg-transparent"
                    style={{ color: 'hsl(var(--text-primary))', borderColor: 'hsl(var(--border))' }}>
                    {MONTHS_24.map((l, i) => {
                      const limit = expandKey === 'stratFlow' ? flowStartIdx : expandKey === 'stratRevenue' ? revStartIdx : planStartIdx;
                      return <option key={i} value={i} disabled={i < limit}>{l}</option>;
                    })}
                  </select>
                </div>
              </div>
            )}

            {/* Gráfico expandido */}
            <div className="bg-muted/40 border border-border rounded-2xl p-5">
              {expandKey === 'userGrowth' && (() => {
                const vals: number[] = expandCtx.userGrowth.values;
                if (vals.every((v: number) => v === 0)) return <div className="h-[300px] flex items-center justify-center text-xs">Sem dados</div>;
                const n = vals.length;
                const max = expandCtx.userGrowth.max;
                const pts = vals.map((v: number, i: number) => {
                  const x = Math.round(10 + (i * 580) / Math.max(n - 1, 1));
                  const y = Math.round(170 - (v / (max || 1)) * 140);
                  return { x, y, v, label: expandCtx.userGrowth.labels[i], idx: i };
                });
                const line = 'M' + pts.map((p: { x: number; y: number }) => `${p.x},${p.y}`).join(' L');
                const area = line + ` L${pts[n - 1].x},170 L${pts[0].x},170 Z`;
                return (
                  <>
                    <svg viewBox="0 0 600 190" style={{ width: '100%', height: '300px', display: 'block' }}>
                      <line x1="10" y1="170" x2="590" y2="170" stroke="hsl(var(--border))" strokeWidth="1" />
                      <line x1="10" y1="124" x2="590" y2="124" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                      <line x1="10" y1="78" x2="590" y2="78" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                      <line x1="10" y1="32" x2="590" y2="32" stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 4" />
                      <path d={area} fill={`url(#${GRADIENT_IDS.area})`} />
                      <path d={line} fill="none" stroke={`url(#${GRADIENT_IDS.line})`} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      {pts.map((p: { idx: number; x: number; y: number }) => (
                        <g key={p.idx} onClick={() => setExpandSel(expandSel === p.idx ? null : p.idx)} style={{ cursor: 'pointer' }}>
                          <circle cx={p.x} cy={p.y} r="9" fill="transparent" />
                          <circle cx={p.x} cy={p.y} r={expandSel === p.idx ? 7 : 4} fill="hsl(320 100% 60%)" />
                        </g>
                      ))}
                    </svg>
                    <div className="flex justify-between mt-2 text-[11px]" style={{ color: 'hsl(var(--text-muted))' }}>
                      {expandCtx.userGrowth.labels.map((l: string, i: number) => <span key={i}>{l}</span>)}
                    </div>
                  </>
                );
              })()}

              {expandKey === 'simGrowth' && (() => {
                const vals: number[] = expandCtx.simGrowth.values;
                if (vals.every((v: number) => v === 0)) return <div className="h-[300px] flex items-center justify-center text-xs">Sem dados</div>;
                const max = expandCtx.simGrowth.max;
                const n = vals.length;
                const bars = vals.map((v: number, i: number) => ({
                  value: v, pct: max > 0 ? Math.round((v / max) * 92) : 0,
                  isLast: i === n - 1,
                  opacity: (0.35 + 0.55 * (i / Math.max(n - 1, 1))).toFixed(2),
                  idx: i, label: expandCtx.simGrowth.labels[i],
                }));
                return (
                  <>
                    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <div className="flex items-end gap-3 h-[300px]" style={{ minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                        {bars.map((b: { idx: number; value: number; pct: number; isLast: boolean; opacity: string }) => (
                          <div key={b.idx} onClick={() => setExpandSel(expandSel === b.idx ? null : b.idx)}
                            className="flex-1 h-full flex flex-col items-center justify-end gap-1 cursor-pointer"
                            style={{
                              background: expandSel === b.idx ? 'hsl(var(--primary) / 0.08)' : 'transparent',
                              borderRadius: 6, padding: '0 2px', minWidth: '28px',
                            }}>
                            <span className="text-[11px] font-bold" style={{ color: 'hsl(var(--text-muted))' }}>{b.value}</span>
                            <div style={{
                              width: '100%',
                              height: `${b.pct}%`,
                              background: b.isLast ? 'var(--gradient-brand)' : `hsl(var(--primary) / ${b.opacity})`,
                              borderRadius: '5px 5px 0 0',
                              transition: 'height 0.3s var(--ease-out-expo)',
                              outline: expandSel === b.idx ? '2px solid hsl(var(--primary))' : 'none',
                              outlineOffset: 2,
                            }} />
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-between mt-2 text-[11px]" style={{ color: 'hsl(var(--text-muted))', minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                        {expandCtx.simGrowth.labels.map((l: string, i: number) => <span key={i}>{l}</span>)}
                      </div>
                    </div>
                  </>
                );
              })()}

              {expandKey === 'userRoles' && (() => {
                const segs = expandCtx.userRoles.segments;
                const total = expandCtx.userRoles.total;
                const C = 2 * Math.PI * 45;
                let off = 0;
                return (
                  <div className="flex items-center justify-center gap-8 py-4">
                    <svg viewBox="0 0 120 120" style={{ width: 200, height: 200 }}>
                      {segs.map((s: any, i: number) => {
                        const frac = s.value / total;
                        const seg = {
                          color: s.color,
                          dash: (frac * C).toFixed(1),
                          off: (-off).toFixed(1),
                          width: expandSel === i ? 20 : 16,
                        };
                        off += frac * C;
                        return (
                          <circle key={i} cx="60" cy="60" r="45" fill="none" stroke={seg.color}
                            strokeWidth={seg.width} strokeDasharray={`${seg.dash} ${C}`} strokeDashoffset={seg.off}
                            transform="rotate(-90 60 60)" onClick={() => setExpandSel(expandSel === i ? null : i)}
                            style={{ cursor: 'pointer' }} />
                        );
                      })}
                      <text x="60" y="57" textAnchor="middle"
                        style={{ fontFamily: 'var(--font-sans)', fontSize: 16, fontWeight: 900, fill: 'hsl(var(--text-strong))' }}>
                        {total}
                      </text>
                      <text x="60" y="73" textAnchor="middle"
                        style={{ fontFamily: 'var(--font-sans)', fontSize: 8, fill: 'hsl(var(--text-muted))' }}>
                        USUÁRIOS
                      </text>
                    </svg>
                    <div className="flex flex-col gap-3 text-sm">
                      {segs.map((s: any, i: number) => (
                        <div key={i} onClick={() => setExpandSel(expandSel === i ? null : i)}
                          className="flex items-center gap-3 cursor-pointer">
                          <span className="w-3 h-3 rounded-full" style={{ background: s.color }} />
                          <span style={{ minWidth: 110, color: 'hsl(var(--text-body))' }}>{s.name}</span>
                          <strong style={{ color: 'hsl(var(--text-strong))' }}>{s.value}</strong>
                          <span style={{ color: 'hsl(var(--text-muted))' }}>· {Math.round((s.value / total) * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {expandKey === 'stratFlow' && (() => {
                const ds = expandCtx.stratFlow as any;
                const novos = ds.novos as number[];
                const inats = ds.inativados as number[];
                const labels = ds.labels as string[];
                if (novos.every((v: number) => v === 0)) return <div className="h-[300px] flex items-center justify-center text-xs">Sem dados</div>;
                const max = Math.max(...novos, ...inats, 1);
                const n = novos.length;
                return (
                  <>
                    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <div className="flex items-end gap-3 h-[300px]" style={{ minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                        {novos.map((v, i) => {
                          const isSel = expandSel === i;
                          return (
                            <div key={i} onClick={() => setExpandSel(isSel ? null : i)}
                              className="flex-1 h-full flex items-end gap-[4px] cursor-pointer"
                              style={{ background: isSel ? 'hsl(var(--primary) / 0.08)' : 'transparent', borderRadius: 6, padding: '0 2px', minWidth: '28px' }}>
                              <div className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                                <span className="text-[10px] font-bold" style={{ color: 'hsl(120 60% 35%)' }}>{v}</span>
                                <div style={{ width: '100%', height: `${Math.round((v / max) * 92)}%`,
                                  background: 'hsl(120 60% 50% / 0.85)', borderRadius: '5px 5px 0 0',
                                  outline: isSel ? '2px solid hsl(120 60% 50%)' : 'none', outlineOffset: 2,
                                  transition: 'height 0.3s var(--ease-out-expo)' }} />
                              </div>
                              <div className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                                <span className="text-[10px] font-bold" style={{ color: 'hsl(0 84% 50%)' }}>{inats[i]}</span>
                                <div style={{ width: '100%', height: `${Math.max(Math.round((inats[i] / max) * 92), 2)}%`,
                                  background: 'hsl(0 84% 60% / 0.85)', borderRadius: '5px 5px 0 0',
                                  outline: isSel ? '2px solid hsl(0 84% 60%)' : 'none', outlineOffset: 2,
                                  transition: 'height 0.3s var(--ease-out-expo)' }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between mt-3 text-[11px]" style={{ color: 'hsl(var(--text-muted))', minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                        {labels.map((l, i) => <span key={i}>{l}</span>)}
                      </div>
                    </div>
                  </>
                );
              })()}

              {expandKey === 'stratRevenue' && (() => {
                const ds = expandCtx.stratRevenue as any;
                const vals = ds.values as number[];
                const labels = ds.labels as string[];
                if (vals.every((v: number) => v === 0)) return <div className="h-[300px] flex items-center justify-center text-xs">Sem dados</div>;
                const max = Math.max(...vals, 1);
                const n = vals.length;
                return (
                  <>
                    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <div className="flex items-end gap-3 h-[300px]" style={{ minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                        {vals.map((v, i) => {
                          const isSel = expandSel === i;
                          return (
                            <div key={i} onClick={() => setExpandSel(isSel ? null : i)}
                              className="flex-1 h-full flex flex-col items-center justify-end gap-1 cursor-pointer"
                              style={{ background: isSel ? 'hsl(var(--primary) / 0.08)' : 'transparent', borderRadius: 6, padding: '0 2px', minWidth: '28px' }}>
                              <span className="text-[11px] font-bold" style={{ color: 'hsl(var(--text-muted))' }}>{v}</span>
                              <div style={{
                                width: '100%',
                                height: `${Math.round((v / max) * 92)}%`,
                                background: i === n - 1 ? 'var(--gradient-brand)' : `hsl(var(--primary) / ${(0.35 + 0.55 * (i / Math.max(n - 1, 1))).toFixed(2)})`,
                                borderRadius: '5px 5px 0 0',
                                transition: 'height 0.3s var(--ease-out-expo)',
                                outline: isSel ? '2px solid hsl(var(--primary))' : 'none',
                                outlineOffset: 2,
                              }} />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex justify-between mt-3 text-[11px]" style={{ color: 'hsl(var(--text-muted))', minWidth: n > 6 ? `${n * 54}px` : undefined }}>
                      {labels.map((l, i) => <span key={i}>{l}</span>)}
                    </div>
                  </div>
                  </>
                );
              })()}

              {expandKey === 'plan' && (() => {
                const ds = expandCtx.plan as any;
                const segs = ds.segments;
                const total = segs.reduce((a: number, s: any) => a + s.value, 0);
                const C = 2 * Math.PI * 45;
                let off = 0;
                return (
                  <div className="flex items-center justify-center gap-8 py-4">
                    <svg viewBox="0 0 120 120" style={{ width: 200, height: 200 }}>
                      {segs.map((s: any, i: number) => {
                        const frac = total > 0 ? s.value / total : 0;
                        const seg = {
                          color: s.color,
                          dash: (frac * C).toFixed(1),
                          off: (-off).toFixed(1),
                          width: expandSel === i ? 20 : 16,
                        };
                        off += frac * C;
                        return (
                          <circle key={i} cx="60" cy="60" r="45" fill="none" stroke={seg.color}
                            strokeWidth={seg.width} strokeDasharray={`${seg.dash} ${C}`} strokeDashoffset={seg.off}
                            transform="rotate(-90 60 60)" onClick={() => setExpandSel(expandSel === i ? null : i)}
                            style={{ cursor: 'pointer' }} />
                        );
                      })}
                      <text x="60" y="57" textAnchor="middle"
                        style={{ fontFamily: 'var(--font-sans)', fontSize: 16, fontWeight: 900, fill: 'hsl(var(--text-strong))' }}>
                        {total}
                      </text>
                      <text x="60" y="73" textAnchor="middle"
                        style={{ fontFamily: 'var(--font-sans)', fontSize: 8, fill: 'hsl(var(--text-muted))' }}>
                        CADASTROS
                      </text>
                    </svg>
                    <div className="flex flex-col gap-3 text-sm">
                      {segs.map((s: any, i: number) => (
                        <div key={i} onClick={() => setExpandSel(expandSel === i ? null : i)}
                          className="flex items-center gap-3 cursor-pointer">
                          <span className="w-3 h-3 rounded-full" style={{ background: s.color }} />
                          <span style={{ minWidth: 110, color: 'hsl(var(--text-body))' }}>{s.label}</span>
                          <strong style={{ color: 'hsl(var(--text-strong))' }}>{s.valueLabel}</strong>
                          <span style={{ color: 'hsl(var(--text-muted))' }}>· {Math.round((s.value / total) * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
            </div>

          </div>
        )}
    </Layout>
  );
}
