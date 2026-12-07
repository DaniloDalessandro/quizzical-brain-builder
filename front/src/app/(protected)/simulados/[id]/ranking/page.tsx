'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import Layout from '@/components/layout/Layout';
import { RankingSkeleton } from '@/components/loading';
import { API } from '@/lib/api';
import {
  Trophy, Users, CheckCircle2, BarChart3, Star, Briefcase,
  Bookmark, MessageSquare, Info, Mail, Search, Zap, Crown,
  Award, Clock,
} from 'lucide-react';

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface RankingEntry {
  position:         number | null;
  user_id:          string;
  user_name:        string;
  email:            string;
  avatar_url:       string | null;
  score:            number | null;
  total_points:     number;
  percentage:       number | null;
  correct_count:    number | null;
  wrong_count:      number | null;
  unanswered_count: number | null;
  time_seconds:     number | null;
  status:           'completed' | 'in_progress';
  is_me:            boolean;
  tiebreak_applied: string | null;
  completed_at:     string | null;
}

interface QuizSummary {
  id:                  string;
  title:               string;
  description:        string | null;
  nature_name:        string | null;
  banca_name:          string | null;
  banca_sigla:         string | null;
  question_count:      number;
  total_participants:  number;
  completed_count:     number;
  in_progress_count:   number;
  immediate_vacancies: number;
  reserve_vacancies:   number;
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

const REFRESH_SECS = 60;

function fmtTime(s: number | null): string {
  if (s == null) return '-';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); const sec = s % 60;
  if (m < 60) return `${m}m ${sec.toString().padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function scoreColor(pct: number | null): string {
  if (pct == null) return 'hsl(var(--text-muted))';
  if (pct >= 70) return 'hsl(152 60% 40%)';
  if (pct >= 50) return 'hsl(38 92% 42%)';
  return 'hsl(0 72% 52%)';
}

function medalColor(pct: number | null): string {
  if (pct == null) return 'hsl(30 60% 50%)';
  if (pct >= 90) return 'hsl(45 93% 50%)';
  if (pct >= 80) return 'hsl(215 16% 60%)';
  return 'hsl(30 60% 50%)';
}

type SortMode = 'score' | 'time' | 'recent';

const SORT_TABS: [SortMode, string][] = [
  ['score',  'Melhor Nota'],
  ['time',   'Mais Rápido'],
  ['recent', 'Mais Recente'],
];

function sortEntries(entries: RankingEntry[], mode: SortMode): RankingEntry[] {
  const clone = [...entries];
  if (mode === 'score')  return clone.sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1));
  if (mode === 'time')   return clone.sort((a, b) => {
    if (a.time_seconds == null) return 1;
    if (b.time_seconds == null) return -1;
    return a.time_seconds - b.time_seconds;
  });
  return clone.sort((a, b) => {
    if (!a.completed_at) return 1;
    if (!b.completed_at) return -1;
    return new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime();
  });
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

export default function QuizRankingPage() {
  const params = useParams();
  const router = useRouter();
  const quizId = params.id as string;

  useEffect(() => { document.title = 'NexusIA | Ranking'; }, []);

  const [quiz,       setQuiz]       = useState<QuizSummary | null>(null);
  const [ranking,    setRanking]    = useState<RankingEntry[]>([]);
  const [myPosition, setMyPosition] = useState<number | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [sortMode, setSortMode] = useState<SortMode>('score');
  const [search,   setSearch]   = useState('');
  const myRowRef = useRef<HTMLDivElement | null>(null);

  const scrollToMe = useCallback(() => {
    setSortMode('score');
    setSearch('');
    setTimeout(() => {
      if (myRowRef.current) myRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  }, []);

  const fetchRanking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API}/simulados/${quizId}/ranking/`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      setQuiz(data.quiz ?? null);
      setRanking(data.ranking ?? []);
      setMyPosition(data.my_position ?? null);
    } finally { if (!silent) setLoading(false); }
  }, [quizId]);

  useEffect(() => { fetchRanking(); }, [fetchRanking]);

  useEffect(() => {
    const tick = setInterval(() => fetchRanking(true), REFRESH_SECS * 1_000);
    return () => clearInterval(tick);
  }, [fetchRanking]);

  const completed = useMemo(() => ranking.filter(e => e.status === 'completed').length, [ranking]);
  const avgPct    = useMemo(() => {
    const done = ranking.filter(e => e.status === 'completed');
    return done.length ? Math.round(done.reduce((s, e) => s + (e.percentage ?? 0), 0) / done.length) : 0;
  }, [ranking]);
  const bestPct = useMemo(() => {
    const done = ranking.filter(e => e.status === 'completed');
    return done.length ? Math.max(...done.map(e => e.percentage ?? 0)) : 0;
  }, [ranking]);

  /* byScore ranking — used for the podium and the displayed position regardless of sort mode */
  const byScore = useMemo(
    () => sortEntries(ranking.filter(e => e.status === 'completed'), 'score'),
    [ranking],
  );
  const rankOf = useMemo(() => {
    const m = new Map<string, number>();
    byScore.forEach((e, i) => m.set(e.user_id, e.position ?? i + 1));
    return m;
  }, [byScore]);

  const sortedEntries = useMemo(
    () => sortEntries(ranking.filter(e => e.status === 'completed'), sortMode),
    [ranking, sortMode],
  );
  const inProgress = useMemo(() => ranking.filter(e => e.status === 'in_progress'), [ranking]);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return sortedEntries;
    return sortedEntries.filter(e => e.user_name.toLowerCase().includes(q) || e.email.toLowerCase().includes(q));
  }, [sortedEntries, q]);

  const top3     = useMemo(() => byScore.slice(0, 3), [byScore]);
  const showPodium = sortMode === 'score' && !q && byScore.length >= 3;
  const listSource = showPodium ? filtered.filter(e => !top3.includes(e)) : filtered;
  const showEmpty = !!q && filtered.length === 0;
  const showInProgress = !q && inProgress.length > 0;

  const me = useMemo(() => ranking.find(e => e.is_me), [ranking]);
  const myRank = myPosition ?? (me ? rankOf.get(me.user_id) ?? '-' : '-');
  const myPct = me?.percentage != null ? `${me.percentage}%` : '-';
  const myPoints = me?.score != null ? me.score : '-';

  const immediateVacancies = quiz?.immediate_vacancies ?? 0;
  const reserveVacancies   = quiz?.reserve_vacancies ?? 0;

  if (loading) {
    return (
      <Layout>
        <RankingSkeleton />
      </Layout>
    );
  }

  return (
    <Layout>
      <div style={{ background: 'hsl(var(--background))', fontFamily: 'var(--font-sans)', color: 'hsl(var(--text-body))' }}>
        <div className="w-full mx-auto flex flex-col" style={{ maxWidth: 1240, padding: 20, gap: 14 }}>

          {/* ══════════ HERO ══════════ */}
          <div style={heroStyle}>
            <div style={heroOrb(0)} />
            <div style={{ minWidth: 0, position: 'relative', zIndex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span style={pillStyle}>
                  <Trophy size={13} strokeWidth={2.4} /> Ranking
                </span>
                {quiz?.nature_name && (
                  <span style={pillSubStyle}>{quiz.nature_name}{quiz.banca_sigla ? ` · ${quiz.banca_sigla}` : ''}</span>
                )}
              </div>
              <h1 style={heroTitleStyle}>{quiz?.title ?? '...'}</h1>
              <div style={heroMetaRow}>
                <span style={heroMetaItem}>
                  <BarChart3 size={13} />{quiz?.question_count ?? '-'} questões
                </span>
                <span style={heroMetaItem}>
                  <Users size={13} />{quiz?.total_participants ?? ranking.length} participantes
                </span>
                <span style={heroMetaItem}>
                  <Briefcase size={13} />{immediateVacancies || '-'} vagas · {reserveVacancies || '-'} CR
                </span>
              </div>
            </div>

            {/* Minha posição */}
            <div style={myPosBox}>
              <div style={{ textAlign: 'center' }}>
                <p style={myPosLabel}>Sua posição</p>
                <p style={myPosRank}>{myRank}{typeof myRank === 'number' ? 'º' : ''}</p>
              </div>
              <div style={myPosDivider} />
              <div style={{ minWidth: 0 }}>
                <p style={myNameStyle}>{me?.user_name ?? '-'}</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 3 }}>
                  <span style={myPctStyle}>{myPct}</span>
                  <span style={myPointsStyle}>{myPoints} pts</span>
                </div>
              </div>
              <button onClick={scrollToMe} style={myPosBtn}>Ver no ranking</button>
            </div>
          </div>

          {/* ══════════ STATS STRIP ══════════ */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6" style={{ gap: 12, flexShrink: 0 }}>
            {[
              { label: 'Participantes', value: String(quiz?.total_participants ?? ranking.length), icon: Users,      color: 'hsl(217 91% 55%)', bg: 'hsl(217 91% 60% / 0.1)' },
              { label: 'Concluídos',    value: String(completed),                                   icon: CheckCircle2, color: 'hsl(152 60% 40%)', bg: 'hsl(152 60% 45% / 0.1)' },
              { label: 'Média Geral',   value: `${avgPct}%`,                                        icon: BarChart3,     color: 'hsl(340 75% 52%)', bg: 'hsl(340 75% 55% / 0.1)' },
              { label: 'Melhor Nota',   value: `${bestPct}%`,                                      icon: Star,          color: 'hsl(38 92% 48%)',  bg: 'hsl(38 92% 50% / 0.12)' },
              { label: 'Vagas',         value: String(immediateVacancies || '-'),                   icon: Briefcase,     color: 'hsl(190 80% 42%)', bg: 'hsl(190 80% 45% / 0.1)' },
              { label: 'Cad. Reserva',  value: String(reserveVacancies || '-'),                    icon: Bookmark,      color: 'hsl(25 90% 52%)',  bg: 'hsl(25 90% 55% / 0.1)' },
            ].map(s => {
              const Icon = s.icon;
              return (
                <div key={s.label} style={statCardStyle}>
                  <div style={{ ...statIconWrap, background: s.bg, color: s.color }}>
                    <Icon size={18} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p style={statValueStyle}>{s.value}</p>
                    <p style={statLabelStyle}>{s.label}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ══════════ TOOLBAR ══════════ */}
          <div style={toolbarStyle}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={sortTabsWrap}>
                {SORT_TABS.map(([mode, label]) => {
                  const active = sortMode === mode;
                  return (
                    <button
                      key={mode}
                      onClick={() => setSortMode(mode)}
                      style={{
                        padding: '8px 15px', borderRadius: 9, fontSize: 12, fontWeight: 700, border: 'none',
                        cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
                        background: active ? 'hsl(var(--card))' : 'transparent',
                        color: active ? 'hsl(260 100% 40%)' : 'hsl(var(--text-muted))',
                        boxShadow: active ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'hsl(var(--text-muted))' }} />
                <input
                  type="text"
                  placeholder="Buscar concorrente..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={searchInputStyle}
                />
              </div>
              {[
                { label: 'Feedback',    icon: MessageSquare, color: 'hsl(340 75% 55%)', path: `/simulados/${quizId}/feedback` },
                { label: 'Informações', icon: Info,          color: 'hsl(190 80% 45%)', path: `/simulados/${quizId}/informacoes` },
                { label: 'Convites',    icon: Mail,          color: 'hsl(38 92% 48%)',  path: `/simulados/${quizId}/convites` },
              ].map(n => {
                const Icon = n.icon;
                return (
                  <button
                    key={n.label}
                    title={n.label}
                    onClick={() => router.push(n.path)}
                    style={iconBtnStyle}
                  >
                    <Icon size={17} style={{ color: n.color }} />
                  </button>
                );
              })}
              <button onClick={() => router.push(`/simulados/${quizId}/participar`)} style={participarBtnStyle}>
                <Zap size={15} strokeWidth={2.5} /> Participar
              </button>
            </div>
          </div>

          {/* ══════════ SCROLL AREA ══════════ */}
          <div className="rk-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 6, display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* Empty ranking */}
            {filtered.length === 0 && !q ? (
              <div style={emptyState}>
                <div style={{ width: 56, height: 56, borderRadius: 16, background: 'hsl(var(--muted) / 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                  <Trophy size={28} style={{ color: 'hsl(var(--text-muted))' }} />
                </div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'hsl(var(--text-strong))' }}>Nenhum participante ainda</p>
                <p style={{ margin: '4px 0 16px', fontSize: 12, color: 'hsl(var(--text-muted))' }}>Seja o primeiro a realizar este simulado!</p>
                <button onClick={() => router.push(`/simulados/${quizId}/participar`)} style={participarBtnStyle}>
                  <Zap size={15} strokeWidth={2.5} /> Participar agora
                </button>
              </div>
            ) : (
              <>
                {/* Podium */}
                {showPodium && (
                  <div style={podiumCardStyle}>
                    <div style={podiumHeadStyle}>
                      <Crown size={16} style={{ color: 'hsl(45 93% 55%)', fill: 'hsl(45 93% 55%)' }} />
                      <p style={podiumHeadTitle}>Pódio · Top 3</p>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'end', gap: 18, maxWidth: 620, margin: '0 auto' }}>
                      {[top3[1], top3[0], top3[2]].map((entry, i) => {
                        const cfg = PODIUM_CFG[i];
                        if (!entry) return <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }} />;
                        return (
                          <div key={entry.user_id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            {cfg.crown && (
                              <Crown size={26} style={{ marginBottom: 4, color: 'hsl(45 93% 55%)', fill: 'hsl(45 93% 55%)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))' }} />
                            )}
                            <div style={{
                              width: cfg.avatarSize, height: cfg.avatarSize, borderRadius: '50%',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              fontWeight: 800, fontSize: cfg.avatarFont,
                              background: cfg.avatarBg, color: cfg.avatarColor,
                              boxShadow: '0 6px 16px rgba(0,0,0,0.16)',
                              border: '3px solid hsl(var(--card))',
                            }}>
                              {initials(entry.user_name)}
                            </div>
                            <p style={podiumNameStyle}>{firstName(entry.user_name)}</p>
                            <p style={{ ...podiumPctStyle, color: cfg.scoreColor }}>{entry.percentage != null ? `${entry.percentage}%` : '-'}</p>
                            <p style={podiumTimeStyle}>{fmtTime(entry.time_seconds)}</p>
                            <div className="rk-rise" style={{
                              width: '100%', height: cfg.pedestalH, borderRadius: '14px 14px 0 0',
                              background: cfg.pedestalBg, display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
                              paddingTop: 12, boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.3)',
                            }}>
                              <span style={{ fontSize: 32, fontWeight: 900, color: 'rgba(255,255,255,0.95)', fontVariantNumeric: 'tabular-nums', textShadow: '0 2px 4px rgba(0,0,0,0.15)' }}>{cfg.rankNum}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Leaderboard list */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                  {listSource.map((entry) => {
                    const pos = rankOf.get(entry.user_id) ?? entry.position ?? 0;
                    const isVaga = immediateVacancies > 0 && pos <= immediateVacancies;
                    const isReserva = immediateVacancies > 0 && pos > immediateVacancies && pos <= immediateVacancies + reserveVacancies;
                    const sc = scoreColor(entry.percentage);
                    return (
                      <div
                        key={`${entry.user_id}-${sortMode}`}
                        ref={entry.is_me ? (el) => { myRowRef.current = el; } : undefined}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                          padding: '12px 18px', borderRadius: 14,
                          border: `1px solid ${entry.is_me ? 'hsl(var(--violet) / 0.3)' : 'hsl(var(--border))'}`,
                          background: entry.is_me ? 'hsl(var(--violet) / 0.06)' : 'hsl(var(--card))',
                          transition: 'transform 0.15s, box-shadow 0.15s',
                        }}
                        onMouseEnter={hoverTranslate}
                        onMouseLeave={hoverReset}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                          <span style={{ width: 32, fontSize: 15, fontWeight: 800, color: isVaga ? 'hsl(152 60% 40%)' : isReserva ? 'hsl(217 70% 50%)' : 'hsl(var(--text-muted))', flexShrink: 0, fontVariantNumeric: 'tabular-nums', textAlign: 'center' }}>
                            {pos}º
                          </span>
                          <div style={{
                            width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 12, fontWeight: 700, flexShrink: 0,
                            background: entry.is_me ? 'var(--gradient-brand)' : 'hsl(var(--muted))',
                            color: entry.is_me ? '#fff' : 'hsl(var(--text-muted))',
                          }}>
                            {initials(entry.user_name)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <Award size={14} style={{ color: medalColor(entry.percentage), flexShrink: 0 }} />
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-strong))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.user_name}</span>
                              {entry.is_me && (
                                <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 6, background: 'hsl(var(--primary))', color: '#fff', fontWeight: 700, flexShrink: 0 }}>Você</span>
                              )}
                              {(isVaga || isReserva) && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, padding: '2px 8px 2px 6px', borderRadius: 9999, background: isVaga ? 'hsl(152 60% 45% / 0.14)' : 'hsl(217 91% 60% / 0.12)', color: isVaga ? 'hsl(152 60% 32%)' : 'hsl(217 70% 45%)', fontWeight: 700, flexShrink: 0 }}>
                                  {isVaga ? <Briefcase size={11} /> : <Bookmark size={11} />}{isVaga ? 'Vaga' : 'Reserva'}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3, fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                              <Clock size={12} />
                              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtTime(entry.time_seconds)}</span>
                              <span style={{ color: 'hsl(var(--border))' }}>·</span>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.email}</span>
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
                          <div style={{ width: 90, display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ height: 6, borderRadius: 6, background: 'hsl(var(--muted))', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${entry.percentage ?? 0}%`, borderRadius: 6, background: sc }} />
                            </div>
                            <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{entry.score ?? '-'} pts</span>
                          </div>
                          <p style={{ margin: 0, width: 52, textAlign: 'right', fontSize: 17, fontWeight: 800, lineHeight: 1, color: sc, fontVariantNumeric: 'tabular-nums' }}>
                            {entry.percentage != null ? `${entry.percentage}%` : '-'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Empty search */}
                {showEmpty && (
                  <div style={emptySearchStyle}>
                    <Search size={30} style={{ opacity: 0.5, marginBottom: 10, color: 'hsl(var(--text-muted))' }} />
                    <p style={{ margin: 0, fontSize: 13, color: 'hsl(var(--text-muted))' }}>Nenhum resultado para &ldquo;{search}&rdquo;</p>
                  </div>
                )}

                {/* In progress */}
                {showInProgress && (
                  <div style={{ flexShrink: 0 }}>
                    <p style={inProgressHeadStyle}>
                      <span className="rk-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: 'hsl(var(--warning))', display: 'inline-block' }} />
                      Em andamento ({inProgress.length})
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {inProgress.map(entry => (
                        <div key={entry.user_id} style={inProgressRowStyle}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                            <div style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0, background: 'hsl(var(--muted))', color: 'hsl(var(--text-muted))' }}>
                              {initials(entry.user_name)}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-strong))' }}>{entry.user_name}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3, fontSize: 11, color: 'hsl(38 92% 45%)', fontWeight: 600 }}>
                                <span className="rk-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: 'hsl(var(--warning))', display: 'inline-block' }} />
                                respondendo agora · {entry.email}
                              </div>
                            </div>
                          </div>
                          <span style={inProgressTag}>Em prova</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer */}
                {ranking.length > 0 && (
                  <div style={footerStyle}>
                    <span>{filtered.length} de {ranking.length} participantes</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{completed} concluídos · {ranking.length - completed} em andamento</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}

/* ─── style helpers ──────────────────────────────────────────────────────── */

const hoverTranslate = (e: React.MouseEvent<HTMLDivElement>) => { e.currentTarget.style.transform = 'translateX(2px)'; e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; };
const hoverReset     = (e: React.MouseEvent<HTMLDivElement>) => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = ''; };

const heroStyle: CSSProperties = {
  position: 'relative', overflow: 'hidden', borderRadius: 22, padding: '22px 26px',
  background: 'var(--gradient-brand)', boxShadow: '0 8px 28px hsl(var(--primary) / 0.28)',
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, flexShrink: 0,
};
const heroOrb = (i: number): CSSProperties => ({
  position: 'absolute', top: -60, right: 180, width: 200, height: 200, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', pointerEvents: 'none',
});
const pillStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 12px', borderRadius: 9999,
  background: 'rgba(255,255,255,0.16)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.06em', color: '#fff',
};
const pillSubStyle: CSSProperties = {
  fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'rgba(255,255,255,0.7)',
};
const heroTitleStyle: CSSProperties = {
  margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.015em', color: '#fff', lineHeight: 1.2,
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
};
const heroMetaRow: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 16, marginTop: 10, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.85)', flexWrap: 'wrap',
};
const heroMetaItem: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };

const myPosBox: CSSProperties = {
  position: 'relative', zIndex: 1, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 16,
  padding: '14px 18px', borderRadius: 18, background: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(6px)',
  border: '1px solid rgba(255,255,255,0.2)',
};
const myPosLabel: CSSProperties = { margin: 0, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.7)' };
const myPosRank: CSSProperties = { margin: '2px 0 0', fontSize: 30, fontWeight: 900, color: '#fff', lineHeight: 1, fontVariantNumeric: 'tabular-nums' };
const myPosDivider: CSSProperties = { width: 1, height: 42, background: 'rgba(255,255,255,0.25)' };
const myNameStyle: CSSProperties = { margin: 0, fontSize: 13, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 };
const myPctStyle: CSSProperties = { fontSize: 18, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' };
const myPointsStyle: CSSProperties = { fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.8)', fontVariantNumeric: 'tabular-nums' };
const myPosBtn: CSSProperties = {
  marginLeft: 4, padding: '8px 14px', borderRadius: 10, border: 'none', background: '#fff',
  color: 'hsl(260 100% 40%)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', transition: 'transform 0.15s',
};

const statCardStyle: CSSProperties = {
  background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 16,
  padding: '14px 16px', boxShadow: 'var(--shadow-sm)', display: 'flex', alignItems: 'center', gap: 12,
};
const statIconWrap: CSSProperties = { width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const statValueStyle: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1, color: 'hsl(var(--text-strong))', fontVariantNumeric: 'tabular-nums' };
const statLabelStyle: CSSProperties = { margin: '3px 0 0', fontSize: 10.5, fontWeight: 600, color: 'hsl(var(--text-muted))' };

const toolbarStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexShrink: 0, flexWrap: 'wrap',
};
const sortTabsWrap: CSSProperties = { display: 'flex', background: 'hsl(var(--muted))', borderRadius: 12, padding: 4, gap: 2 };
const searchInputStyle: CSSProperties = {
  width: 240, height: 40, padding: '0 14px 0 34px', fontSize: 13,
  background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 12,
  color: 'hsl(var(--text-strong))', outline: 'none', fontFamily: 'inherit',
};
const iconBtnStyle: CSSProperties = {
  width: 40, height: 40, borderRadius: 12, border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--card))', display: 'flex', alignItems: 'center', justifyContent: 'center',
  cursor: 'pointer', transition: 'all 0.15s',
};
const participarBtnStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 7, padding: '0 16px', height: 40, borderRadius: 12,
  border: 'none', fontWeight: 800, fontSize: 12.5, color: '#fff', background: 'var(--gradient-brand)',
  boxShadow: '0 4px 14px hsl(var(--primary) / 0.35)', cursor: 'pointer', fontFamily: 'inherit', transition: 'transform 0.15s',
};

const podiumCardStyle: CSSProperties = {
  background: 'radial-gradient(120% 100% at 50% 0%, hsl(var(--primary) / 0.06), hsl(var(--card)) 60%)',
  border: '1px solid hsl(var(--border))', borderRadius: 22, padding: '22px 24px 0',
  boxShadow: 'var(--shadow-sm)', flexShrink: 0, overflow: 'hidden',
};
const podiumHeadStyle: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20 };
const podiumHeadTitle: CSSProperties = { margin: 0, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.18em', color: 'hsl(var(--text-muted))' };
const podiumNameStyle: CSSProperties = { margin: '10px 0 0', fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-strong))', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' };
const podiumPctStyle: CSSProperties = { margin: '3px 0 0', fontSize: 20, fontWeight: 900, lineHeight: 1, fontVariantNumeric: 'tabular-nums' };
const podiumTimeStyle: CSSProperties = { margin: '4px 0 10px', fontSize: 10.5, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums' };

const emptyState: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '40px 20px', background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 20 };
const emptySearchStyle: CSSProperties = { textAlign: 'center', padding: '40px 20px', background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 20 };

const inProgressHeadStyle: CSSProperties = { margin: '0 0 8px', padding: '0 2px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.16em', color: 'hsl(38 92% 45%)', display: 'flex', alignItems: 'center', gap: 7 };
const inProgressRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 18px', borderRadius: 14, border: '1px dashed hsl(var(--warning) / 0.4)', background: 'hsl(38 92% 50% / 0.05)' };
const inProgressTag: CSSProperties = { fontSize: 12, color: 'hsl(38 92% 45%)', fontWeight: 700, background: 'hsl(38 92% 50% / 0.12)', padding: '5px 12px', borderRadius: 8 };

const footerStyle: CSSProperties = { padding: '12px 2px 4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'hsl(var(--text-muted))', borderTop: '1px solid hsl(var(--border))', flexShrink: 0 };

const PODIUM_CFG = [
  { pedestalH: '78px',  pedestalBg: 'linear-gradient(180deg, hsl(215 16% 72%), hsl(215 16% 58%))', avatarBg: 'linear-gradient(135deg, hsl(215 16% 78%), hsl(215 16% 62%))', avatarColor: 'hsl(215 25% 28%)', scoreColor: 'hsl(215 16% 45%)', avatarSize: 60, avatarFont: '18px', crown: false, rankNum: '2' },
  { pedestalH: '116px', pedestalBg: 'linear-gradient(180deg, hsl(45 93% 62%), hsl(38 92% 52%))',   avatarBg: 'linear-gradient(135deg, hsl(45 93% 66%), hsl(38 92% 54%))',   avatarColor: 'hsl(38 60% 25%)',   scoreColor: 'hsl(38 92% 46%)',  avatarSize: 78, avatarFont: '24px', crown: true,  rankNum: '1' },
  { pedestalH: '58px',  pedestalBg: 'linear-gradient(180deg, hsl(28 80% 60%), hsl(25 85% 48%))',   avatarBg: 'linear-gradient(135deg, hsl(28 80% 64%), hsl(25 85% 52%))',   avatarColor: '#fff',             scoreColor: 'hsl(25 85% 46%)',  avatarSize: 60, avatarFont: '18px', crown: false, rankNum: '3' },
] as const;

/* ─── unused placeholder silencer ────────────────────────────────────────── */
function _silence(_: ReactNode) { return _; }
void _silence;