'use client';

import { useState, useEffect, useCallback } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/layout/Layout';
import { PROFESSOR_NOME } from '@/components/quiz/ProfessorTito';
import { API } from '@/lib/api';
import {
  BookOpen, Trophy, RotateCcw, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, AlertTriangle, Clock, Layers,
  PartyPopper, Bot, X,
} from 'lucide-react';

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface QuestionOption {
  id:         string;
  text:       string;
  image?:     string | null;
  is_correct: boolean;
}

interface AnswerDetail {
  question_id:          string;
  question_text:        string;
  question_image:       string | null;
  question_order:       number;
  discipline_name?:     string | null;
  selected_option_id:   string | null;
  selected_option_text: string | null;
  correct_option_id:    string | null;
  correct_option_text:  string | null;
  is_correct:           boolean;
  answered:             boolean;
  all_options:          QuestionOption[];
}

interface Gabarito {
  participation_id:  string;
  quiz_id:           string;
  quiz_title:        string;
  attempt_number:    number;
  score:             number;
  total_points:      number;
  correct_count:     number;
  wrong_count:       number;
  unanswered_count:  number;
  total_questions:   number;
  percentage:        number;
  time_used_seconds: number;
  answers:           AnswerDetail[];
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function fmtTime(s: number): string {
  if (!s) return '-';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return sec > 0 ? `${m}m ${sec}s` : `${m}m`;
  return `${sec}s`;
}

function fmtTimeShort(s: number): string {
  if (!s) return '-';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h${m.toString().padStart(2, '0')}`;
  return `${m}m`;
}

function pctHsl(p: number): string {
  return p >= 70 ? 'hsl(152 60% 40%)' : p >= 50 ? 'hsl(38 92% 44%)' : 'hsl(0 72% 52%)';
}

function letterOf(options: QuestionOption[], id: string | null): string {
  if (!id || !options.length) return '-';
  const idx = options.findIndex(o => o.id === id);
  return idx >= 0 ? (LETTERS[idx] ?? '?') : '-';
}

/* ─── AI Comment ─────────────────────────────────────────────────────────── */

function AiFeedback({
  isCorrect, answered, correctLetter, selectedLetter, discipline,
}: {
  isCorrect:     boolean;
  answered:      boolean;
  correctLetter: string;
  selectedLetter:string;
  discipline:    string | null;
}) {
  const disc = discipline ?? 'este conteúdo';
  const [explanation, setExplanation] = useState<string | null>(null);
  const [loadingExpl, setLoadingExpl] = useState(false);

  useEffect(() => {
    if (isCorrect || !answered) return;
    setExplanation(null);
    setLoadingExpl(true);
    const ctrl = new AbortController();
    fetch(`${API}/simulados/questions/ai/explain/`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected_letter: selectedLetter, correct_letter: correctLetter, discipline: discipline ?? '' }),
      signal: ctrl.signal,
    })
      .then(r => r.json())
      .then(d => setExplanation(d.explanation ?? null))
      .catch(() => setExplanation(null))
      .finally(() => setLoadingExpl(false));
    return () => ctrl.abort();
  }, [isCorrect, answered, selectedLetter, correctLetter, discipline]);

  let fb: {
    title: string; headBg: string; headColor: string; bodyBg: string; border: string;
    HeadIcon: typeof PartyPopper; body: ReactNode;
  };

  if (isCorrect) {
    fb = {
      title: 'Parabéns! Você acertou',
      headBg: 'hsl(152 60% 45% / 0.14)', headColor: 'hsl(152 60% 32%)',
      bodyBg: 'hsl(152 60% 45% / 0.05)', border: 'hsl(152 60% 45% / 0.24)',
      HeadIcon: PartyPopper,
      body: <>A alternativa <strong>{correctLetter}</strong> está correta. Você domina bem este ponto de {disc}.</>,
    };
  } else if (!answered) {
    fb = {
      title: 'Questão em branco',
      headBg: 'hsl(38 92% 50% / 0.16)', headColor: 'hsl(38 92% 38%)',
      bodyBg: 'hsl(38 92% 50% / 0.05)', border: 'hsl(38 92% 50% / 0.26)',
      HeadIcon: AlertTriangle,
      body: <>Você não respondeu esta questão. A alternativa correta era a letra <strong>{correctLetter}</strong>. Evite deixar questões sem marcar: elimine as erradas e escolha com consciência.</>,
    };
  } else {
    fb = {
      title: `Comentário da IA · ${PROFESSOR_NOME}`,
      headBg: 'hsl(217 91% 60% / 0.14)', headColor: 'hsl(217 91% 46%)',
      bodyBg: 'hsl(217 91% 60% / 0.05)', border: 'hsl(217 91% 60% / 0.24)',
      HeadIcon: Bot,
      body: loadingExpl
        ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><span className="gb-spin" style={{ width: 12, height: 12, borderRadius: '50%', border: '2px solid hsl(var(--text-muted))', borderTopColor: 'transparent', display: 'inline-block' }} />Analisando questão…</span>
        : explanation
          ? <>{explanation}</>
          : <>Você marcou a alternativa <strong>{selectedLetter}</strong>, mas a correta é a <strong>{correctLetter}</strong>. Essa questão de {disc} cobra um detalhe que costuma gerar confusão. Vale reforçar a teoria antes de praticar.</>,
    };
  }

  const HeadIcon = fb.HeadIcon;
  const validTip = isCorrect ? 'Continue revisando para consolidar o aprendizado e manter seu nível de desempenho.' : !answered ? 'Não deixe questões em branco. Tente eliminar as alternativas e chute com consciência.' : `Revise os conceitos de ${disc} e pratique questões semelhantes para melhorar seu desempenho.`;

  return (
    <div style={{ marginTop: 18, flexShrink: 0, borderRadius: 16, overflow: 'hidden', border: `1px solid ${fb.border}` }}>
      <div style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 8, background: fb.headBg }}>
        <HeadIcon size={15} style={{ color: fb.headColor }} />
        <span style={{ fontSize: 12.5, fontWeight: 800, color: fb.headColor }}>{fb.title}</span>
      </div>
      <div style={{ padding: '14px 16px', background: fb.bodyBg, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: 'hsl(var(--text-body))' }}>{fb.body}</p>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, paddingTop: 8, borderTop: `1px solid ${fb.border}` }}>
          <BookOpen size={14} style={{ color: fb.headColor, flexShrink: 0, marginTop: 2 }} />
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'hsl(var(--text-muted))' }}>
            <strong style={{ color: fb.headColor, fontWeight: 700 }}>Dica de estudo:</strong> {validTip}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

export default function GabaritoPage({
  params,
}: {
  params: { id: string; participationId: string };
}) {
  const { id, participationId } = params;
  const router = useRouter();
  const { user } = useAuth();

  const [gabarito, setGabarito] = useState<Gabarito | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');
  const [curIdx,   setCurIdx]   = useState(0);

  useEffect(() => { document.title = 'Gabarito | NexusIA'; }, []);

  useEffect(() => {
    if (!user) return;
    fetch(`${API}/simulados/${id}/participate/${participationId}/gabarito/`, { credentials: 'include' })
      .then(async r => {
        const data = await r.json();
        if (!r.ok) { setError(data.detail || 'Erro ao carregar.'); return; }
        setGabarito(data);
      })
      .catch(() => setError('Erro ao carregar gabarito.'))
      .finally(() => setLoading(false));
  }, [id, participationId, user]);

  const goPrev = useCallback(() => setCurIdx(i => Math.max(0, i - 1)), []);
  const goNext = useCallback(() => {
    setCurIdx(i => Math.min((gabarito?.total_questions ?? 1) - 1, i + 1));
  }, [gabarito]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft')  goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);

  if (loading) return <GabaritoSkeleton />;

  if (error || !gabarito) return (
    <Layout>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16, padding: 16 }}>
        <div style={errIcon}>
          <X size={28} style={{ color: 'hsl(0 72% 52%)' }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Gabarito indisponível</h2>
          <p style={{ fontSize: 13, color: 'hsl(var(--text-muted))' }}>{error || 'Não foi possível carregar o gabarito.'}</p>
        </div>
        <button onClick={() => router.back()} style={ghostBtn}>
          <ChevronLeft size={16} />Voltar
        </button>
      </div>
    </Layout>
  );

  const answer = gabarito.answers[curIdx];
  const pct = gabarito.percentage;
  const pctColor = pctHsl(pct);
  const pctDeg = `${Math.round(pct * 3.6)}deg`;
  const total = gabarito.total_questions;
  const isFirst = curIdx === 0;
  const isLast = curIdx === total - 1;

  const selectedLetter = letterOf(answer.all_options, answer.selected_option_id);
  const correctLetter  = letterOf(answer.all_options, answer.correct_option_id);

  const status: 'correct' | 'wrong' | 'blank' = answer.is_correct ? 'correct' : answer.answered ? 'wrong' : 'blank';

  const stats = [
    { label: 'Certas',    value: gabarito.correct_count,    Icon: CheckCircle2, color: 'hsl(152 60% 40%)', bg: 'hsl(152 60% 45% / 0.12)' },
    { label: 'Erradas',   value: gabarito.wrong_count,      Icon: XCircle,      color: 'hsl(0 72% 52%)',    bg: 'hsl(0 72% 55% / 0.1)'   },
    { label: 'Em branco', value: gabarito.unanswered_count, Icon: AlertTriangle,color: 'hsl(38 92% 44%)',  bg: 'hsl(38 92% 50% / 0.12)' },
    { label: 'Tentativa', value: `${gabarito.attempt_number}ª`, Icon: Layers,   color: 'hsl(260 100% 40%)',bg: 'hsl(var(--primary) / 0.1)' },
    { label: 'Tempo',     value: fmtTimeShort(gabarito.time_used_seconds), Icon: Clock, color: 'hsl(217 91% 55%)', bg: 'hsl(217 91% 60% / 0.1)' },
  ];

  const badge = status === 'correct'
    ? { bg: 'hsl(152 60% 45% / 0.12)', color: 'hsl(152 60% 34%)', border: 'hsl(152 60% 45% / 0.3)',  label: 'CORRETA',   Icon: CheckCircle2 }
    : status === 'wrong'
    ? { bg: 'hsl(0 72% 55% / 0.1)',    color: 'hsl(0 72% 46%)',   border: 'hsl(0 72% 55% / 0.28)',   label: 'INCORRETA', Icon: XCircle }
    : { bg: 'hsl(38 92% 50% / 0.12)',  color: 'hsl(38 92% 40%)',  border: 'hsl(38 92% 50% / 0.3)',   label: 'EM BRANCO', Icon: AlertTriangle };

  const legend = [
    { dot: 'hsl(152 60% 42%)', label: 'Corretas',   count: gabarito.correct_count },
    { dot: 'hsl(0 72% 52%)',   label: 'Incorretas', count: gabarito.wrong_count },
    { dot: 'hsl(38 92% 48%)',  label: 'Em branco', count: gabarito.unanswered_count },
    { dot: 'hsl(var(--primary))', label: 'Atual',   count: String(curIdx + 1).padStart(2, '0') },
  ];

  return (
    <Layout>
      <div style={{ height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'hsl(var(--background))', fontFamily: 'var(--font-sans)', color: 'hsl(var(--text-body))' }}>

        {/* ══════════ HEADER ══════════ */}
        <header style={headerStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0 }}>
            <div style={headerIconTile}>
              <BookOpen size={21} color="#fff" />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1 style={headerTitle}>Gabarito Comentado</h1>
              <p style={headerSub}>{gabarito.quiz_title}</p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button onClick={() => router.push(`/simulados/${id}/participar`)} style={refazerBtn}>
              <RotateCcw size={14} />Refazer
            </button>
            <button onClick={() => router.push(`/simulados/${id}/ranking`)} style={rankingBtn}>
              <Trophy size={14} />Ranking
            </button>
          </div>
        </header>

        {/* ══════════ STATS STRIP ══════════ */}
        <section style={statsStripStyle}>
          {/* Score ring */}
          <div style={scoreRingBox}>
            <div style={{ ...scoreRingConic, background: `conic-gradient(${pctColor} ${pctDeg}, hsl(var(--muted)) 0)` }}>
              <div style={scoreRingInner}>
                <span style={{ fontSize: 16, fontWeight: 900, color: pctColor, fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
              </div>
            </div>
            <div>
              <p style={scoreLabel}>Nota final</p>
              <p style={scoreValue}>
                {gabarito.correct_count}<span style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-muted))' }}> / {gabarito.total_points} pts</span>
              </p>
            </div>
          </div>

          {/* Stat cards */}
          <div style={statGrid}>
            {stats.map(s => {
              const Icon = s.Icon;
              return (
                <div key={s.label} style={statCard}>
                  <div style={{ ...statIconTile, background: s.bg, color: s.color }}>
                    <Icon size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ ...statValue, color: s.color }}>{s.value}</p>
                    <p style={statLabel}>{s.label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ══════════ BODY ══════════ */}
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 16, padding: '16px 22px' }} className="!grid-cols-1 lg:!grid-cols-[minmax(0,1fr)_300px]">

          {/* ── MAIN ── */}
          <main className="gb-scroll" style={mainCard}>
            {/* Question head */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexShrink: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={qNumStyle}>Questão {String(curIdx + 1).padStart(2, '0')}</span>
                  <span style={disciplinePill}>{answer.discipline_name ?? 'Geral'}</span>
                </div>
                <p style={qIndexLine}>{curIdx + 1} de {total} questões</p>
              </div>
              <span style={{ ...statusBadge, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
                <badge.Icon size={13} style={{ color: badge.color }} />
                {badge.label}
              </span>
            </div>

            {/* Statement */}
            <p style={statementStyle}>{answer.question_text}</p>

            {/* Image */}
            {answer.question_image && (
              <div style={{ marginTop: 16, flexShrink: 0, borderRadius: 13, overflow: 'hidden', border: '1px solid hsl(var(--border))', background: 'hsl(var(--muted) / 0.4)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={answer.question_image} alt="Imagem da questão" style={{ maxWidth: '100%', maxHeight: 320, margin: '0 auto', display: 'block', objectFit: 'contain', padding: 12 }} />
              </div>
            )}

            {/* Options */}
            <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 9, flexShrink: 0 }}>
              {answer.all_options.map((opt, i) => {
                const letter = LETTERS[i] ?? String(i + 1);
                const isCorrect = opt.is_correct;
                const isSelected = opt.id === answer.selected_option_id;
                let border: string = 'hsl(var(--border))', bg = 'hsl(var(--card))',
                    letterBg = 'hsl(var(--muted))', letterColor = 'hsl(var(--text-muted))',
                    textColor = 'hsl(var(--text-body))', weight: 400 | 500 | 600 | 700 = 500;
                let icon: ReactNode = null;
                if (isCorrect) {
                  border = 'hsl(152 60% 55%)'; bg = 'hsl(152 60% 45% / 0.1)';
                  letterBg = 'hsl(152 60% 42%)'; letterColor = '#fff';
                  textColor = 'hsl(var(--text-strong))'; weight = 600;
                  icon = <CheckCircle2 size={17} style={{ color: 'hsl(152 60% 40%)', flexShrink: 0 }} />;
                } else if (isSelected) {
                  border = 'hsl(0 72% 62%)'; bg = 'hsl(0 72% 55% / 0.08)';
                  letterBg = 'hsl(0 72% 52%)'; letterColor = '#fff';
                  textColor = 'hsl(var(--text-strong))'; weight = 600;
                  icon = <XCircle size={17} style={{ color: 'hsl(0 72% 52%)', flexShrink: 0 }} />;
                }
                return (
                  <div key={opt.id} style={{ ...optionRow, border: `2px solid ${border}`, background: bg }}>
                    <span style={{ ...optionLetter, background: letterBg, color: letterColor }}>{letter}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {opt.text && <p style={{ ...optionText, color: textColor, fontWeight: weight }}>{opt.text}</p>}
                      {opt.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={opt.image}
                          alt={`Imagem da alternativa ${letter}`}
                          style={{ display: 'block', maxWidth: '100%', maxHeight: 200, marginTop: opt.text ? 8 : 0, objectFit: 'contain', background: '#fff', borderRadius: 6 }}
                        />
                      )}
                    </div>
                    {icon}
                  </div>
                );
              })}
            </div>

            {/* AI feedback */}
            <AiFeedback
              isCorrect={answer.is_correct}
              answered={answer.answered}
              correctLetter={correctLetter}
              selectedLetter={selectedLetter}
              discipline={answer.discipline_name ?? null}
            />

            {/* Nav */}
            <div style={navRow}>
              <button onClick={goPrev} disabled={isFirst} style={{ ...navGhost, color: isFirst ? 'hsl(240 20% 80%)' : 'hsl(var(--text-body))', cursor: isFirst ? 'default' : 'pointer' }}>
                <ChevronLeft size={15} />Anterior
              </button>
              <span style={navCounter}>{curIdx + 1} / {total}</span>
              <button
                onClick={goNext}
                disabled={isLast}
                style={{
                  ...navPrimary,
                  background: isLast ? 'hsl(var(--muted))' : 'var(--gradient-brand)',
                  color: isLast ? 'hsl(var(--text-muted))' : '#fff',
                  cursor: isLast ? 'default' : 'pointer',
                  boxShadow: isLast ? 'none' : '0 4px 14px hsl(var(--primary) / 0.3)',
                }}
              >
                Próxima<ChevronRight size={15} />
              </button>
            </div>
          </main>

          {/* ── SIDEBAR ── */}
          <aside className="gb-scroll" style={sidebarCard}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={sidebarTitle}>Mapa de questões</h3>
              <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums' }}>{total}</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
              {gabarito.answers.map((a, i) => {
                const s: 'correct' | 'wrong' | 'blank' = a.is_correct ? 'correct' : a.answered ? 'wrong' : 'blank';
                const isCur = i === curIdx;
                let border: string, bg: string, color: string;
                if (isCur) { border = 'hsl(var(--primary))'; bg = 'hsl(var(--primary))'; color = '#fff'; }
                else if (s === 'correct') { border = 'hsl(152 60% 45% / 0.35)'; bg = 'hsl(152 60% 45% / 0.14)'; color = 'hsl(152 60% 32%)'; }
                else if (s === 'wrong')   { border = 'hsl(0 72% 55% / 0.3)';    bg = 'hsl(0 72% 55% / 0.12)';    color = 'hsl(0 72% 46%)'; }
                else                       { border = 'hsl(38 92% 50% / 0.32)';   bg = 'hsl(38 92% 50% / 0.14)';   color = 'hsl(38 92% 38%)'; }
                const title = `Questão ${i + 1}: ${s === 'correct' ? 'Correta' : s === 'wrong' ? 'Incorreta' : 'Em branco'}`;
                return (
                  <button
                    key={a.question_id}
                    onClick={() => setCurIdx(i)}
                    title={title}
                    style={{ height: 40, borderRadius: 11, border: `2px solid ${border}`, background: bg, color, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums', transition: 'transform 0.12s' }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.08)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = ''; }}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid hsl(var(--border))', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {legend.map(l => (
                <div key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 14, height: 14, borderRadius: 5, flexShrink: 0, background: l.dot }} />
                  <span style={{ flex: 1, fontSize: 12.5, color: 'hsl(var(--text-body))' }}>{l.label}</span>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: l.dot, fontVariantNumeric: 'tabular-nums' }}>{l.count}</span>
                </div>
              ))}
            </div>

            <div style={aproveCard}>
              <p style={aproveLabel}>Aproveitamento</p>
              <div style={{ height: 8, marginTop: 8, background: 'hsl(var(--muted))', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 8, width: `${pct}%`, background: pctColor }} />
              </div>
              <p style={aproveFoot}>{gabarito.correct_count} de {total} corretas · tempo {fmtTime(gabarito.time_used_seconds)}</p>
            </div>
          </aside>
        </div>
      </div>
    </Layout>
  );
}

/* ─── Loading skeleton (in-file) ────────────────────────────────────────── */

function GabaritoSkeleton() {
  const Sk = ({ style }: { style?: CSSProperties }) => (
    <div style={{ background: 'hsl(var(--muted))', borderRadius: 12, animation: 'gbp 1.4s ease-in-out infinite', ...style }} />
  );
  return (
    <Layout>
      <div style={{ height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'hsl(var(--background))', fontFamily: 'var(--font-sans)' }}>
        <header style={{ flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))', padding: '12px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0 }}>
            <Sk style={{ width: 44, height: 44, borderRadius: 14 } as CSSProperties} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Sk style={{ width: 160, height: 16 } as CSSProperties} />
              <Sk style={{ width: 220, height: 12 } as CSSProperties} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Sk style={{ width: 96, height: 38, borderRadius: 11 } as CSSProperties} />
            <Sk style={{ width: 96, height: 38, borderRadius: 11 } as CSSProperties} />
          </div>
        </header>
        <section style={{ flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))', padding: '12px 22px', display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13, paddingRight: 18, borderRight: '1px solid hsl(var(--border))' }}>
            <Sk style={{ width: 62, height: 62, borderRadius: '50%' } as CSSProperties} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Sk style={{ width: 60, height: 10 } as CSSProperties} />
              <Sk style={{ width: 100, height: 20 } as CSSProperties} />
            </div>
          </div>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '10px 14px', borderRadius: 14, border: '1px solid hsl(var(--border))', background: 'hsl(var(--muted) / 0.4)' }}>
                <Sk style={{ width: 32, height: 32, borderRadius: 9 } as CSSProperties} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Sk style={{ width: 30, height: 18 } as CSSProperties} />
                  <Sk style={{ width: 48, height: 10 } as CSSProperties} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 16, padding: '16px 22px' }}>
          <div style={{ borderRadius: 20, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <Sk style={{ width: 180, height: 24 } as CSSProperties} />
              <Sk style={{ width: 110, height: 28, borderRadius: 9999 } as CSSProperties} />
            </div>
            <Sk style={{ width: '90%', height: 14 } as CSSProperties} />
            <Sk style={{ width: '70%', height: 14 } as CSSProperties} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 8 }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <Sk key={i} style={{ width: '100%', height: 48, borderRadius: 13 } as CSSProperties} />
              ))}
            </div>
            <Sk style={{ width: '100%', height: 96, borderRadius: 16, marginTop: 8 } as CSSProperties} />
          </div>
          <div style={{ borderRadius: 20, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', padding: '18px' }}>
            <Sk style={{ width: 140, height: 16, marginBottom: 14 } as CSSProperties} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
              {Array.from({ length: 15 }).map((_, i) => (
                <Sk key={i} style={{ height: 40, borderRadius: 11 } as CSSProperties} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

/* ─── styles ─────────────────────────────────────────────────────────────── */

const headerStyle: CSSProperties = {
  flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))',
  padding: '12px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
};
const headerIconTile: CSSProperties = {
  width: 44, height: 44, borderRadius: 14, background: 'var(--gradient-brand)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  boxShadow: '0 6px 16px hsl(var(--primary) / 0.32)',
};
const headerTitle: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 800, color: 'hsl(var(--text-strong))', lineHeight: 1.2, letterSpacing: '-0.01em' };
const headerSub: CSSProperties = { margin: '2px 0 0', fontSize: 12.5, color: 'hsl(var(--text-muted))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

const refazerBtn: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, height: 38, padding: '0 15px', borderRadius: 11,
  border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12.5, fontWeight: 700,
  color: 'hsl(var(--text-body))', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
};
const rankingBtn: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, height: 38, padding: '0 15px', borderRadius: 11,
  border: 'none', background: 'var(--gradient-brand)', color: '#fff', fontSize: 12.5, fontWeight: 800,
  cursor: 'pointer', fontFamily: 'inherit', boxShadow: '0 4px 14px hsl(var(--primary) / 0.35)', transition: 'transform 0.15s',
};

const statsStripStyle: CSSProperties = {
  flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))',
  padding: '12px 22px', display: 'flex', alignItems: 'center', gap: 18,
};
const scoreRingBox: CSSProperties = { display: 'flex', alignItems: 'center', gap: 13, flexShrink: 0, paddingRight: 18, borderRight: '1px solid hsl(var(--border))' };
const scoreRingConic: CSSProperties = { width: 62, height: 62, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
const scoreRingInner: CSSProperties = { width: 48, height: 48, borderRadius: '50%', background: 'hsl(var(--card))', display: 'flex', alignItems: 'center', justifyContent: 'center' };
const scoreLabel: CSSProperties = { margin: 0, fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'hsl(var(--text-muted))' };
const scoreValue: CSSProperties = { margin: '3px 0 0', fontSize: 18, fontWeight: 900, color: 'hsl(var(--text-strong))', lineHeight: 1, fontVariantNumeric: 'tabular-nums' };

const statGrid: CSSProperties = { flex: 1, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 };
const statCard: CSSProperties = { background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))', borderRadius: 14, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 11 };
const statIconTile: CSSProperties = { width: 32, height: 32, borderRadius: 9, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const statValue: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1, fontVariantNumeric: 'tabular-nums' };
const statLabel: CSSProperties = { margin: '3px 0 0', fontSize: 10, fontWeight: 600, color: 'hsl(var(--text-muted))' };

const mainCard: CSSProperties = {
  minHeight: 0, overflowY: 'auto', background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))',
  borderRadius: 20, boxShadow: 'var(--shadow-sm)', padding: '22px 26px', display: 'flex', flexDirection: 'column',
};
const qNumStyle: CSSProperties = { fontSize: 21, fontWeight: 900, color: 'hsl(var(--text-strong))', letterSpacing: '-0.01em' };
const disciplinePill: CSSProperties = { fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 9999, background: 'hsl(var(--primary) / 0.1)', color: 'hsl(260 100% 40%)' };
const qIndexLine: CSSProperties = { margin: '4px 0 0', fontSize: 11.5, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums' };
const statusBadge: CSSProperties = { flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 9999, fontSize: 11, fontWeight: 800, letterSpacing: '0.04em' };
const statementStyle: CSSProperties = { margin: '16px 0 0', fontSize: 14.5, lineHeight: 1.7, color: 'hsl(var(--text-body))', flexShrink: 0 };

const optionRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 13, padding: '12px 15px', borderRadius: 13, transition: 'transform 0.15s' };
const optionLetter: CSSProperties = { width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900 };
const optionText: CSSProperties = { flex: 1, margin: 0, fontSize: 13.5, lineHeight: 1.5 };

const navRow: CSSProperties = { marginTop: 'auto', paddingTop: 18, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 };
const navGhost: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, height: 38, padding: '0 15px', borderRadius: 11, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' };
const navPrimary: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, height: 38, padding: '0 15px', borderRadius: 11, border: 'none', fontSize: 12.5, fontWeight: 800, fontFamily: 'inherit' };
const navCounter: CSSProperties = { fontSize: 12, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums' };

const sidebarCard: CSSProperties = {
  minHeight: 0, overflowY: 'auto', background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))',
  borderRadius: 20, boxShadow: 'var(--shadow-sm)', padding: '18px 18px', display: 'flex', flexDirection: 'column',
};
const sidebarTitle: CSSProperties = { margin: 0, fontSize: 14, fontWeight: 800, color: 'hsl(var(--text-strong))' };

const aproveCard: CSSProperties = {
  marginTop: 16, padding: 14, borderRadius: 14,
  background: 'hsl(var(--primary) / 0.05)', border: '1px solid hsl(var(--primary) / 0.18)',
};
const aproveLabel: CSSProperties = { margin: 0, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'hsl(260 100% 40%)' };
const aproveFoot: CSSProperties = { margin: '8px 0 0', fontSize: 11.5, color: 'hsl(var(--text-muted))', lineHeight: 1.4 };

const errIcon: CSSProperties = { width: 56, height: 56, borderRadius: 16, background: 'hsl(0 72% 55% / 0.1)', border: '1px solid hsl(0 72% 55% / 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' };
const ghostBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, height: 38, padding: '0 15px', borderRadius: 11, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12.5, fontWeight: 700, color: 'hsl(var(--text-body))', cursor: 'pointer', fontFamily: 'inherit' };