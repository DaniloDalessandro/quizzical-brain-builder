'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  BrainCircuit, CheckCircle2, AlertTriangle, BookOpen, Zap,
  ChevronLeft, ChevronRight, Sparkles, FileDown, RotateCcw,
  TrendingUp, TrendingDown, Lightbulb, Loader2, Target, Trophy,
} from 'lucide-react';


/* ─── Types ──────────────────────────────────────────────────────────────── */

interface QuizInfo {
  id: string; title: string; question_count: number;
  nature_name: string | null; banca_name: string | null;
  disciplines: { name: string; question_count: number }[];
}
interface Attempt {
  id: string; attempt_number: number; score: number; total_points: number;
  percentage: number; correct_count: number; wrong_count: number;
  unanswered_count: number; time_seconds: number | null; completed_at: string;
  answers: { question_id: string; question_text: string; discipline_name: string | null; is_correct: boolean }[];
}
interface PerformanceData {
  quiz: QuizInfo; has_completed: boolean; completed_count: number; participations: Attempt[];
}
interface DiscStat { name: string; correct: number; total: number; pct: number; }

/* ─── Slides ─────────────────────────────────────────────────────────────── */

const SLIDES = [
  {
    key: 'diagnostico', label: 'Diagnóstico', icon: BrainCircuit,
    accent: 'hsl(260 90% 58%)', soft: 'hsl(260 90% 58% / 0.1)',
    keywords: ['diagnós', 'geral', 'anális'] as const,
    narration: 'Analisei todos os seus dados. Veja o panorama completo do seu desempenho.',
  },
  {
    key: 'fortes', label: 'Pontos Fortes', icon: CheckCircle2,
    accent: 'hsl(152 60% 38%)', soft: 'hsl(152 60% 45% / 0.12)',
    keywords: ['forte', 'posit', 'evolu'] as const,
    narration: 'Essas são as áreas onde você se destacou. Reconheça seus pontos positivos.',
  },
  {
    key: 'criticos', label: 'Pontos Críticos', icon: AlertTriangle,
    accent: 'hsl(0 72% 50%)', soft: 'hsl(0 72% 55% / 0.12)',
    keywords: ['crít', 'fraco', 'fraqueza', 'erro'] as const,
    narration: 'Atenção redobrada aqui. Esses pontos mais impactam sua nota.',
  },
  {
    key: 'estudar', label: 'O que Estudar', icon: BookOpen,
    accent: 'hsl(38 92% 44%)', soft: 'hsl(38 92% 50% / 0.14)',
    keywords: ['estudar', 'priorit', 'foco', 'agora'] as const,
    narration: 'Guia de estudos personalizado com base nos seus erros específicos.',
  },
  {
    key: 'plano', label: 'Plano de Ação', icon: Zap,
    accent: 'hsl(217 91% 52%)', soft: 'hsl(217 91% 60% / 0.12)',
    keywords: ['plano', 'ação', 'acao', 'próxim', 'passos'] as const,
    narration: 'Seu roteiro personalizado para maximizar a aprovação.',
  },
] as const;

const TIMELINE_STEPS = ['Coletando respostas', 'Avaliando desempenho', 'Identificando pontos críticos', 'Gerando recomendações', 'Finalizando análise'];

/* ─── Helpers ────────────────────────────────────────────────────────────── */

function fmtTime(s: number) {
  const m = Math.floor(s / 60); const sec = s % 60;
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return m > 0 ? `${m}m ${sec.toString().padStart(2, '0')}s` : `${sec}s`;
}
function calcDiscStats(participations: Attempt[]): DiscStat[] {
  const map: Record<string, { correct: number; total: number }> = {};
  for (const p of participations) for (const a of p.answers) {
    const disc = a.discipline_name ?? 'Sem disciplina';
    if (!map[disc]) map[disc] = { correct: 0, total: 0 };
    map[disc].total++; if (a.is_correct) map[disc].correct++;
  }
  return Object.entries(map)
    .map(([name, s]) => ({ name, ...s, pct: s.total ? Math.round((s.correct / s.total) * 100) : 0 }))
    .sort((a, b) => a.pct - b.pct);
}
function parseReportSections(text: string): Record<string, string> {
  const map: Record<string, string> = {}; const lines = text.split('\n');
  let title = ''; const acc: string[] = [];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (title) map[title] = acc.join('\n').trim();
      title = line.slice(3).trim(); acc.length = 0;
    } else if (title) { acc.push(line); }
  }
  if (title) map[title] = acc.join('\n').trim();
  return map;
}
function findSection(sections: Record<string, string>, keywords: readonly string[]): string {
  for (const [title, content] of Object.entries(sections)) {
    const t = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (keywords.some(k => t.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) return content;
  }
  return '';
}
function pctColor(p: number): string {
  return p >= 70 ? 'hsl(152 60% 40%)' : p >= 50 ? 'hsl(38 92% 42%)' : 'hsl(0 72% 52%)';
}
function barColor(p: number): string {
  return p >= 70 ? 'hsl(152 60% 45%)' : p >= 50 ? 'hsl(38 92% 50%)' : 'hsl(0 72% 55%)';
}
function deriveTakeaway(text: string, fallback: string): string {
  if (!text) return fallback;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const s = t.replace(/^###\s/, '').replace(/^[-*]\s/, '').replace(/^\d+\.\s/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
    if (s.length > 12 && s.length < 180) return s;
  }
  return fallback;
}

/* ─── Markdown renderer ──────────────────────────────────────────────────── */

function inlineFormat(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**'))
      return <strong key={i} style={{ fontWeight: 700, color: 'hsl(var(--text-strong))' }}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`'))
      return <code key={i} style={{ background: 'hsl(var(--muted))', padding: '1px 5px', borderRadius: 4, fontFamily: 'var(--font-mono)', fontSize: 12 }}>{p.slice(1, -1)}</code>;
    return p;
  });
}

function SectionBody({ text, accent }: { text: string; accent: string }) {
  const lines = text.split('\n'); let key = 0; const nodes: ReactNode[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (line.startsWith('### '))
      nodes.push(<p key={key++} style={{ margin: '20px 0 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'hsl(var(--text-muted))' }}>{line.slice(4).trim()}</p>);
    else if (line.startsWith('- ') || line.startsWith('* '))
      nodes.push(
        <div key={key++} style={{ display: 'flex', alignItems: 'flex-start', gap: 13, padding: '7px 0' }}>
          <span style={{ marginTop: 8, width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: accent }} />
          <span style={{ fontSize: 14, lineHeight: 1.65, color: 'hsl(var(--text-body))' }}>{inlineFormat(line.slice(2))}</span>
        </div>
      );
    else if (/^\d+\.\s/.test(line)) {
      const m = line.match(/^(\d+)\.\s(.+)/);
      if (m) nodes.push(
        <div key={key++} style={{ display: 'flex', alignItems: 'flex-start', gap: 13, padding: '7px 0' }}>
          <span style={{ marginTop: 1, width: 22, height: 22, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900, color: '#fff', background: accent }}>{m[1]}</span>
          <span style={{ fontSize: 14, lineHeight: 1.65, color: 'hsl(var(--text-body))', paddingTop: 1 }}>{inlineFormat(m[2])}</span>
        </div>
      );
    } else if (t)
      nodes.push(<p key={key++} style={{ margin: '4px 0', fontSize: 14, lineHeight: 1.65, color: 'hsl(var(--text-body))' }}>{inlineFormat(t)}</p>);
  }
  return <>{nodes}</>;
}

/* ─── PDF generator ──────────────────────────────────────────────────────── */

function sectionToHtml(text: string): string {
  const lines = text.split('\n').filter(l => l.trim()); let html = ''; let inList = false;
  for (const line of lines) {
    const isBullet = line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line);
    const content = line.replace(/^[-*]\s|^\d+\.\s/, '').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    if (isBullet) { if (!inList) { html += '<ul style="margin:8px 0;padding-left:20px">'; inList = true; } html += `<li style="margin-bottom:5px;font-size:13px;line-height:1.6">${content}</li>`; }
    else { if (inList) { html += '</ul>'; inList = false; } html += `<p style="margin:5px 0;font-size:13px;line-height:1.6">${content}</p>`; }
  }
  if (inList) html += '</ul>'; return html;
}
function buildPdfHtml(perf: PerformanceData, report: string, discStats: DiscStat[], avgPct: number, bestPct: number): string {
  const sections = parseReportSections(report);
  const date = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const colors: Record<string, string> = { diagnostico: '#7c3aed', fortes: '#059669', criticos: '#dc2626', estudar: '#d97706', plano: '#2563eb' };
  const slidesHtml = SLIDES.map(s => {
    const c = findSection(sections, s.keywords);
    if (!c) return '';
    return `<div style="margin-bottom:28px;page-break-inside:avoid"><h2 style="font-size:15px;font-weight:700;color:${colors[s.key]};margin:0 0 10px;padding-bottom:8px;border-bottom:2px solid #e5e7eb">${s.label}</h2><div>${sectionToHtml(c)}</div></div>`;
  }).join('');
  const discRows = discStats.map(d => {
    const cls = d.pct >= 70 ? 'color:#059669;font-weight:600' : d.pct >= 50 ? 'color:#d97706;font-weight:600' : 'color:#dc2626;font-weight:600';
    return `<tr><td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px">${d.name}</td><td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;text-align:center">${d.correct}/${d.total}</td><td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;text-align:center;${cls}">${d.pct}%</td></tr>`;
  }).join('');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Análise - ${perf.quiz.title}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827;background:#fff}.page{max-width:800px;margin:0 auto;padding:48px 40px}.header{border-bottom:3px solid #7c3aed;padding-bottom:20px;margin-bottom:32px}.brand{font-size:11px;font-weight:700;color:#7c3aed;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px}h1{font-size:26px;font-weight:800;color:#1e1b4b;margin-bottom:4px}.sub{font-size:14px;color:#6b7280}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:36px}.stat{background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;text-align:center}.sv{font-size:22px;font-weight:800;color:#1e1b4b}.sl{font-size:11px;color:#9ca3af;margin-top:2px}table{width:100%;border-collapse:collapse}th{background:#f3f4f6;padding:8px 12px;text-align:left;font-size:11px;color:#6b7280;font-weight:600;text-transform:uppercase}td{padding:8px 12px;border-bottom:1px solid #f3f4f6}.footer{margin-top:40px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:11px;color:#9ca3af;text-align:center}@media print{.page{padding:20px}}</style></head><body><div class="page"><div class="header"><div class="brand">NexusIA - Relatório de Desempenho</div><h1>${perf.quiz.title}</h1><div class="sub">Gerado em ${date} · ${perf.completed_count} tentativa${perf.completed_count !== 1 ? 's' : ''}</div></div><div class="stats"><div class="stat"><div class="sv">${avgPct}%</div><div class="sl">Média</div></div><div class="stat"><div class="sv">${bestPct}%</div><div class="sl">Melhor</div></div><div class="stat"><div class="sv">${perf.completed_count}</div><div class="sl">Tentativas</div></div><div class="stat"><div class="sv">${perf.quiz.question_count}</div><div class="sl">Questões</div></div></div><div>${slidesHtml}</div>${discStats.length > 0 ? `<div style="page-break-inside:avoid;margin-top:36px"><h2 style="font-size:15px;font-weight:700;color:#111827;margin:0 0 12px">Por disciplina</h2><table><thead><tr><th>Disciplina</th><th style="text-align:center">Acertos</th><th style="text-align:center">%</th></tr></thead><tbody>${discRows}</tbody></table></div>` : ''}<div class="footer">Gerado por Prof. Nexus · Inteligência Artificial</div></div></body></html>`;
}

/* ─── Sparkline ──────────────────────────────────────────────────────────── */

function Sparkline({ vals }: { vals: number[] }) {
  if (vals.length < 2) return null;
  const w = 250, h = 50, pad = 8, min = Math.min(40, Math.min(...vals) - 5), max = Math.max(100, Math.max(...vals) + 5);
  const xs = vals.map((_, i) => pad + i * ((w - 2 * pad) / (vals.length - 1)));
  const ys = vals.map(v => h - pad - ((v - min) / (max - min)) * (h - 2 * pad));
  const pts = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const area = `M${xs[0].toFixed(1)},${h - pad} L${pts.split(' ').join(' L')} L${xs[xs.length - 1].toFixed(1)},${h - pad} Z`;
  const circles = xs.map((x, i) => `<circle cx="${x.toFixed(1)}" cy="${ys[i].toFixed(1)}" r="3.5" fill="hsl(152 60% 42%)" stroke="#fff" stroke-width="1.5"/>`).join('');
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block', width: '100%' }}>
      <path d={area} fill="hsl(152 60% 45% / 0.12)" />
      <polyline points={pts} fill="none" stroke="hsl(152 60% 45%)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <g dangerouslySetInnerHTML={{ __html: circles }} />
    </svg>
  );
}

/* ─── Slide icon ──────────────────────────────────────────────────────────── */

function SlideIcon({ icon: Icon, color }: { icon: typeof BrainCircuit; color: string }) {
  return <Icon size={17} style={{ color }} />;
}

/* ─── Loading ────────────────────────────────────────────────────────────── */

function LoadingScreen() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= TIMELINE_STEPS.length - 1) return;
    const id = setTimeout(() => setStep(s => s + 1), 6000);
    return () => clearTimeout(id);
  }, [step]);

  return (
    <div className="flex-1 flex items-center justify-center p-6" style={{ background: 'hsl(var(--background))' }}>
      <div className="w-full max-w-sm bg-white rounded-2xl border p-8 space-y-6" style={{ borderColor: 'hsl(var(--border))' }}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'hsl(var(--primary) / 0.1)' }}>
            <BrainCircuit className="h-5 w-5" style={{ color: 'hsl(var(--primary))' }} />
          </div>
          <div>
            <p className="text-sm font-bold" style={{ color: 'hsl(var(--text-strong))' }}>Prof. Nexus</p>
            <p className="text-xs flex items-center gap-1" style={{ color: 'hsl(var(--text-muted))' }}>
              <Loader2 className="h-3 w-3 animate-spin" />Gerando sua análise...
            </p>
          </div>
        </div>
        <div className="space-y-0">
          {TIMELINE_STEPS.map((label, i) => {
            const done = i < step; const active = i === step;
            return (
              <div key={i} className="flex items-start gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <div className={cn('w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all',
                    done ? 'bg-emerald-500 border-emerald-500' : active ? 'border-violet-400 bg-violet-50' : 'bg-slate-100 border-slate-200')}>
                    {done ? <CheckCircle2 className="h-3 w-3 text-white" /> : active ? <Loader2 className="h-3 w-3 text-violet-500 animate-spin" /> : <span className="h-2 w-2 rounded-full bg-slate-300" />}
                  </div>
                  {i < TIMELINE_STEPS.length - 1 && <div className={cn('w-px h-6 mt-0.5', i < step ? 'bg-emerald-300' : 'bg-slate-200')} />}
                </div>
                <p className={cn('pt-0.5 pb-5 text-sm transition-all', i === TIMELINE_STEPS.length - 1 && 'pb-0', done ? 'text-slate-400 line-through' : active ? 'text-slate-900 font-semibold' : 'text-slate-400')}>{label}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

export default function FeedbackPage() {
  const params  = useParams();
  const router  = useRouter();
  const quizId  = params.id as string;

  useEffect(() => { document.title = 'NexusIA | Análise de Desempenho'; }, []);

  const [perf,        setPerf]        = useState<PerformanceData | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [report,      setReport]      = useState<string | null>(null);
  const [generating,  setGenerating]  = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const hasGeneratedRef               = useRef<number | null>(null);

  const loadPerf = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/simulados/${quizId}/meu-desempenho/`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      setPerf(await res.json());
    } catch { toast.error('Erro ao carregar dados.'); }
    finally  { setLoading(false); }
  }, [quizId]);

  useEffect(() => { loadPerf(); }, [loadPerf]);

  const cacheKey = perf ? `nexusia_feedback_${quizId}_${perf.completed_count}` : null;

  const generateReport = useCallback(async () => {
    setGenerating(true); setReport(null);
    try {
      const res = await fetch(`${API}/simulados/${quizId}/feedback/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Gere um diagnóstico completo e estruturado do meu desempenho. Seja motivador e construtivo, aponte os pontos fortes, os pontos críticos com dados reais, e prescreva exatamente o que devo estudar e como organizar minha revisão.', history: [] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? 'Erro.');
      setReport(data.response);
      if (cacheKey) { try { localStorage.setItem(cacheKey, data.response); } catch { /* ignore */ } }
    } catch (err: unknown) {
      toast.error('Erro ao gerar análise', { description: err instanceof Error ? err.message : 'Erro desconhecido' });
    } finally { setGenerating(false); }
  }, [quizId, cacheKey]);

  useEffect(() => {
    if (!perf || !perf.has_completed) return;
    if (hasGeneratedRef.current === perf.completed_count) return;
    hasGeneratedRef.current = perf.completed_count;
    if (cacheKey) {
      try { const cached = localStorage.getItem(cacheKey); if (cached) { setReport(cached); return; } } catch { /* ignore */ }
    }
    generateReport();
  }, [perf, generateReport, cacheKey]);

  const discStats      = useMemo(() => perf ? calcDiscStats(perf.participations) : [], [perf]);
  const avgPct         = useMemo(() => perf?.participations.length ? Math.round(perf.participations.reduce((s, p) => s + p.percentage, 0) / perf.participations.length) : 0, [perf]);
  const bestPct        = useMemo(() => perf?.participations.length ? Math.max(...perf.participations.map(p => p.percentage)) : 0, [perf]);
  const evolution      = useMemo(() => perf && perf.participations.length >= 2 ? perf.participations[perf.participations.length - 1].percentage - perf.participations[0].percentage : null, [perf]);
  const criticalDiscs  = useMemo(() => discStats.filter(d => d.pct < 60).length, [discStats]);
  const parsedSections = useMemo<Record<string, string>>(() => report ? parseReportSections(report) : {}, [report]);
  const totalTime      = useMemo(() => {
    if (!perf?.participations.length) return null;
    const secs = perf.participations.reduce((s, p) => s + (p.time_seconds ?? 0), 0);
    const m = Math.floor(secs / 60); return m > 0 ? `${m}m` : `${secs}s`;
  }, [perf]);
  const sparkVals = useMemo(() => perf ? perf.participations.map(p => p.percentage) : [], [perf]);
  const lastPartId = perf?.participations[perf.participations.length - 1]?.id;

  const handlePDF = () => {
    if (!perf || !report) return;
    const w = window.open('', '_blank');
    if (w) { w.document.write(buildPdfHtml(perf, report, discStats, avgPct, bestPct)); w.document.close(); setTimeout(() => w.print(), 600); }
  };

  const goSlide = (i: number) => setActiveSlide(Math.max(0, Math.min(SLIDES.length - 1, i)));
  const slide   = SLIDES[activeSlide];
  const content = findSection(parsedSections, slide.keywords);
  const takeaway = deriveTakeaway(content, slide.narration);

  const avgColor  = pctColor(avgPct);
  const avgDeg    = `${Math.round(avgPct * 3.6)}deg`;
  const bestColor = pctColor(bestPct);
  const metaTarget = Math.min(100, bestPct + Math.max(6, Math.round((100 - bestPct) * 0.3)));

  function ctxCard(bg: string, border: string, width: number): React.CSSProperties {
    return { flex: '0 0 auto', width, background: bg, border: `1px solid ${border}`, borderRadius: 14, padding: 14 };
  }
  function discCard(d: DiscStat, rank?: number): ReactNode {
    const color = pctColor(d.pct); const bc = barColor(d.pct);
    return (
      <div key={d.name + (rank ?? '')} style={ctxCard('hsl(var(--muted) / 0.4)', 'hsl(var(--border))', 168)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
          {rank != null && (
            <span style={{ width: 18, height: 18, borderRadius: 6, background: color.replace(')', ' / 0.14)').replace('hsl(', 'hsl('), color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 900, flexShrink: 0 } as React.CSSProperties}>{rank}</span>
          )}
          <span style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-strong))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 20, fontWeight: 900, color, fontVariantNumeric: 'tabular-nums' }}>{d.pct}%</span>
          <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))' }}>{d.correct}/{d.total} acertos</span>
        </div>
        <div style={{ height: 6, background: 'hsl(var(--muted))', borderRadius: 6, overflow: 'hidden' }}>
          <div style={{ height: '100%', borderRadius: 6, width: `${d.pct}%`, background: bc }} />
        </div>
      </div>
    );
  }

  /* ── context cards ── */
  const contextCards = useMemo<ReactNode[]>(() => {
    if (slide.key === 'diagnostico') {
      return perf ? perf.participations.slice().reverse().map(a => (
        <div key={a.id} style={ctxCard('hsl(var(--muted) / 0.4)', 'hsl(var(--border))', 190)}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>Tentativa #{a.attempt_number}</span>
            <span style={{ fontSize: 18, fontWeight: 900, color: pctColor(a.percentage), fontVariantNumeric: 'tabular-nums' }}>{a.percentage}%</span>
          </div>
          <div style={{ height: 6, background: 'hsl(var(--muted))', borderRadius: 6, overflow: 'hidden', marginBottom: 8 }}>
            <div style={{ height: '100%', borderRadius: 6, width: `${a.percentage}%`, background: barColor(a.percentage) }} />
          </div>
          <p style={{ margin: 0, fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>{a.correct_count} certas · {a.wrong_count} erradas{a.time_seconds ? ` · ${fmtTime(a.time_seconds)}` : ''}</p>
        </div>
      )) : [];
    }
    if (slide.key === 'fortes') {
      return discStats.slice().reverse().slice(0, 4).map(d => discCard(d));
    }
    if (slide.key === 'criticos') {
      return discStats.map(d => discCard(d));
    }
    if (slide.key === 'estudar') {
      return discStats.map((d, i) => discCard(d, i + 1));
    }
    // plano
    const cards = perf ? perf.participations.slice().reverse().map(a => (
      <div key={a.id} style={ctxCard('hsl(var(--muted) / 0.4)', 'hsl(var(--border))', 190)}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>Tentativa #{a.attempt_number}</span>
          <span style={{ fontSize: 18, fontWeight: 900, color: pctColor(a.percentage), fontVariantNumeric: 'tabular-nums' }}>{a.percentage}%</span>
        </div>
        <div style={{ height: 6, background: 'hsl(var(--muted))', borderRadius: 6, overflow: 'hidden', marginBottom: 8 }}>
          <div style={{ height: '100%', borderRadius: 6, width: `${a.percentage}%`, background: barColor(a.percentage) }} />
        </div>
        <p style={{ margin: 0, fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>{a.correct_count} certas · {a.wrong_count} erradas{a.time_seconds ? ` · ${fmtTime(a.time_seconds)}` : ''}</p>
      </div>
    )) : [];
    cards.push(
      <div key="meta" style={ctxCard('hsl(217 91% 60% / 0.06)', 'hsl(217 91% 60% / 0.2)', 190)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
          <Target className="h-3.5 w-3.5" style={{ color: 'hsl(217 91% 55%)' }} />
          <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-strong))' }}>Próxima meta</span>
        </div>
        <p style={{ margin: 0, fontSize: 26, fontWeight: 900, color: 'hsl(217 91% 50%)', lineHeight: 1 }}>{metaTarget}%</p>
        <p style={{ margin: '5px 0 0', fontSize: 10.5, color: 'hsl(var(--text-muted))', lineHeight: 1.4 }}>
          {criticalDiscs > 0 ? `Fechando as ${criticalDiscs} áreas críticas nos próximos 14 dias.` : 'Consolidando as áreas fortes para estabilizar a nota.'}
        </p>
      </div>
    );
    return cards;
  }, [slide.key, perf, discStats, criticalDiscs, metaTarget]);

  /* ── No attempt — empty state elegante (não bloqueia a página) ── */
  if (!loading && perf && !perf.has_completed) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[60vh] px-4" style={{ background: 'hsl(var(--background))' }}>
          <div className="w-full max-w-md bg-white rounded-2xl border shadow-sm p-8 text-center space-y-5" style={{ borderColor: 'hsl(var(--border))' }}>
            <div className="mx-auto w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center">
              <BrainCircuit className="h-7 w-7 text-slate-400" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">Nenhum dado disponível para análise</h2>
              <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                Ainda não há informações suficientes para gerar análises. Assim que houver dados, seus indicadores serão exibidos aqui.
              </p>
            </div>
            <Button className="w-full rounded-xl font-bold" onClick={() => router.push(`/simulados/${quizId}/participar`)}>
              <Zap className="h-4 w-4 mr-2" />Participar agora
            </Button>
            <Button variant="ghost" className="w-full rounded-xl text-slate-500" onClick={() => router.back()}>Voltar</Button>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="h-full flex flex-col overflow-hidden" style={{ background: 'hsl(var(--background))', fontFamily: 'var(--font-sans)' }}>

        {(loading || generating) && <LoadingScreen />}

        {!loading && !generating && report && perf && (
          <div className="h-full max-w-[1240px] mx-auto flex flex-col" style={{ padding: '16px 20px', gap: 12 }}>

            {/* ══════════ TOPBAR ══════════ */}
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--gradient-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 5px 14px hsl(var(--primary) / 0.35)' }}>
                  <BrainCircuit className="h-5 w-5 text-white" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 900, color: 'hsl(var(--text-strong))', whiteSpace: 'nowrap' }}>Análise do Prof. Nexus</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'hsl(var(--primary) / 0.1)', color: 'hsl(260 100% 40%)', fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 9999, flexShrink: 0 }}>
                      <Sparkles className="h-2.5 w-2.5" />IA
                    </span>
                  </div>
                  <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'hsl(var(--text-muted))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{perf.quiz.title}</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button onClick={handlePDF} style={topBtn(false)}>
                  <FileDown className="h-3.5 w-3.5" />PDF
                </button>
                <button
                  onClick={() => { if (cacheKey) { try { localStorage.removeItem(cacheKey); } catch { /* ignore */ } } setReport(null); hasGeneratedRef.current = null; generateReport(); }}
                  disabled={generating || loading}
                  style={topBtn(true)}>
                  <RotateCcw className={cn('h-3.5 w-3.5', generating && 'animate-spin')} />Regenerar
                </button>
              </div>
            </div>

            {/* ══════════ BODY ══════════ */}
            <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 312px) minmax(0, 1fr)', gap: 14 }} className="!grid-cols-1 lg:!grid-cols-[minmax(0,312px)_minmax(0,1fr)]">

              {/* ═══ LEFT: profile column ═══ */}
              <aside className="fb-scroll hidden lg:flex" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 20, boxShadow: 'var(--shadow-sm)', padding: '20px 18px', overflowY: 'auto', flexDirection: 'column', gap: 18 }}>

                {/* Score ring */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 128, height: 128, borderRadius: '50%', background: `conic-gradient(${avgColor} ${avgDeg}, hsl(var(--muted)) 0)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <div style={{ width: 104, height: 104, borderRadius: '50%', background: 'hsl(var(--card))', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: avgColor, fontVariantNumeric: 'tabular-nums' }}>{avgPct}%</span>
                      <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 3, textTransform: 'uppercase', letterSpacing: '0.1em' }}>média geral</span>
                    </div>
                  </div>
                  {evolution !== null && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 9999, background: evolution >= 0 ? 'hsl(152 60% 45% / 0.1)' : 'hsl(0 72% 55% / 0.1)', border: `1px solid ${evolution >= 0 ? 'hsl(152 60% 45% / 0.24)' : 'hsl(0 72% 55% / 0.24)'}`, fontSize: 12, fontWeight: 800, color: evolution >= 0 ? 'hsl(152 60% 36%)' : 'hsl(0 72% 50%)' }}>
                      {evolution >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {evolution > 0 ? '+' : ''}{evolution.toFixed(0)}% de evolução
                    </div>
                  )}
                </div>

                {/* Sparkline */}
                {sparkVals.length >= 2 && (
                  <div style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))', borderRadius: 14, padding: '12px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'hsl(var(--text-muted))' }}>Evolução</span>
                      <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))' }}>{perf.completed_count} tentativas</span>
                    </div>
                    <Sparkline vals={sparkVals} />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, fontSize: 10, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums' }}>
                      {sparkVals.map((v, i) => (
                        <span key={i} style={i === sparkVals.length - 1 ? { fontWeight: 800, color: pctColor(v) } : undefined}>{v}%</span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stat tiles */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div style={statTile()}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 900, lineHeight: 1, color: bestColor }}>{bestPct}%</p>
                    <p style={{ margin: '4px 0 0', fontSize: 9, color: 'hsl(var(--text-muted))' }}>Melhor</p>
                  </div>
                  <div style={statTile()}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 900, lineHeight: 1, color: 'hsl(260 100% 40%)' }}>{perf.completed_count}</p>
                    <p style={{ margin: '4px 0 0', fontSize: 9, color: 'hsl(var(--text-muted))' }}>Tentativas</p>
                  </div>
                  <div style={statTile()}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 900, lineHeight: 1, color: 'hsl(var(--text-strong))' }}>{totalTime ?? '-'}</p>
                    <p style={{ margin: '4px 0 0', fontSize: 9, color: 'hsl(var(--text-muted))' }}>Tempo</p>
                  </div>
                </div>

                {/* Section nav */}
                <div style={{ borderTop: '1px solid hsl(var(--border))', paddingTop: 14, flex: 1 }}>
                  <p style={{ margin: '0 0 8px', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'hsl(var(--text-muted))' }}>Seções da análise</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {SLIDES.map((s, i) => {
                      const active = i === activeSlide, done = i < activeSlide;
                      return (
                        <button key={s.key} onClick={() => setActiveSlide(i)} style={navBtn(active, s.accent, s.soft)}>
                          <span style={navNum(active, done, s.accent)}>{i + 1}</span>
                          <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</span>
                          {active && <ChevronRight className="h-3 w-3 shrink-0" style={{ color: s.accent, marginLeft: 'auto' }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>

              {/* ═══ RIGHT: content ═══ */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, minWidth: 0 }}>

                {/* Mobile section tabs */}
                <div className="lg:hidden flex gap-1.5 overflow-x-auto pb-1 shrink-0">
                  {SLIDES.map((s, i) => {
                    const Icon = s.icon; const active = i === activeSlide;
                    return (
                      <button key={s.key} onClick={() => setActiveSlide(i)} className={cn('shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap', active ? 'text-white' : 'bg-white')} style={active ? { background: s.accent } : { background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--text-body))' }}>
                        <Icon className="h-3 w-3" />{s.label}
                      </button>
                    );
                  })}
                </div>

                {/* Reading card */}
                <div className="fb-scroll" style={{ flex: 1, overflowY: 'auto', background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 20, boxShadow: 'var(--shadow-sm)', minHeight: 0, padding: 0 }}>
                  <div style={{ height: 4, background: slide.accent, borderRadius: '20px 20px 0 0' }} />
                  <div style={{ padding: '22px 26px' }}>

                    {/* Section header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
                      <div style={{ width: 38, height: 38, borderRadius: 11, background: slide.soft, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <SlideIcon icon={slide.icon} color={slide.accent} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 17, fontWeight: 900, color: slide.accent, letterSpacing: '-0.01em' }}>{slide.label}</span>
                          <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontVariantNumeric: 'tabular-nums', background: 'hsl(var(--muted))', padding: '2px 8px', borderRadius: 9999 }}>{activeSlide + 1} / {SLIDES.length}</span>
                        </div>
                        <p style={{ margin: '3px 0 0', fontSize: 12.5, fontStyle: 'italic', color: 'hsl(var(--text-muted))', lineHeight: 1.45 }}>&ldquo;{slide.narration}&rdquo;</p>
                      </div>
                    </div>

                    {/* Insight */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 16px', borderRadius: 13, background: slide.soft, borderLeft: `3px solid ${slide.accent}`, marginBottom: 20 }}>
                      <Lightbulb className="h-5 w-5 shrink-0" style={{ color: slide.accent }} />
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 9, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.14em', color: slide.accent }}>Principal insight</p>
                        <p style={{ margin: '3px 0 0', fontSize: 13, fontWeight: 600, color: 'hsl(var(--text-strong))', lineHeight: 1.45 }}>{takeaway}</p>
                      </div>
                    </div>

                    {/* Blocks */}
                    {content
                      ? <SectionBody text={content} accent={slide.accent} />
                      : <p style={{ fontSize: 14, color: 'hsl(var(--text-muted))', fontStyle: 'italic' }}>Seção não encontrada na análise.</p>
                    }

                    {/* Context cards */}
                    {contextCards.length > 0 && (
                      <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid hsl(var(--border) / 0.6)' }}>
                        <p style={{ margin: '0 0 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'hsl(var(--text-muted))' }}>{contextTitle(slide.key)}</p>
                        <div className="fb-scroll" style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 6 }}>
                          {contextCards}
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 20, paddingTop: 14, borderTop: '1px solid hsl(var(--border) / 0.6)', fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>
                      <Sparkles className="h-3 w-3" style={{ color: 'hsl(var(--primary))' }} />
                      Gerado por Prof. Nexus · Inteligência Artificial
                    </div>
                  </div>
                </div>

                {/* Prev/Next */}
                <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <button onClick={() => goSlide(activeSlide - 1)} disabled={activeSlide === 0} style={navFooterBtn(activeSlide !== 0)}>
                    <ChevronLeft className="h-3.5 w-3.5" />Anterior
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {SLIDES.map((s, i) => (
                      <button key={s.key} onClick={() => setActiveSlide(i)} style={{ height: 6, width: i === activeSlide ? 18 : 6, borderRadius: 9999, border: 'none', padding: 0, cursor: 'pointer', background: i === activeSlide ? slide.accent : 'hsl(240 20% 82%)', transition: 'all 0.2s' }} />
                    ))}
                  </div>
                  <button onClick={() => goSlide(activeSlide + 1)} disabled={activeSlide === SLIDES.length - 1} style={navFooterBtn(activeSlide !== SLIDES.length - 1)}>
                    Próximo<ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Quick actions (mobile-friendly) */}
                <div className="flex gap-2 lg:hidden shrink-0">
                  <Button variant="outline" size="sm" className="flex-1 gap-2 rounded-xl" onClick={() => router.push(`/simulados/${quizId}/ranking`)}>
                    <Trophy className="h-4 w-4 text-violet-500" />Ranking
                  </Button>
                  {lastPartId && (
                    <Button variant="outline" size="sm" className="flex-1 gap-2 rounded-xl" onClick={() => router.push(`/simulados/${quizId}/gabarito/${lastPartId}`)}>
                      <Target className="h-4 w-4 text-indigo-500" />Gabarito
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Error ── */}
        {!loading && !generating && !report && perf?.has_completed && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
              <BrainCircuit className="h-6 w-6 text-slate-400" />
            </div>
            <div>
              <p className="text-sm font-semibold">Análise não disponível</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">Não foi possível gerar a análise. Tente novamente.</p>
            </div>
            <Button variant="outline" size="sm" className="gap-2 rounded-xl" onClick={() => { hasGeneratedRef.current = null; generateReport(); }}>
              <RotateCcw className="h-3.5 w-3.5" />Tentar novamente
            </Button>
          </div>
        )}
      </div>
    </Layout>
  );
}

/* ─── style helpers ──────────────────────────────────────────────────────── */

function topBtn(brand: boolean): React.CSSProperties {
  return brand
    ? { display: 'flex', alignItems: 'center', gap: 6, height: 34, padding: '0 13px', borderRadius: 10, border: 'none', background: 'var(--gradient-brand)', fontSize: 12, fontWeight: 700, color: '#fff', cursor: 'pointer', boxShadow: '0 4px 12px hsl(var(--primary) / 0.3)', transition: 'transform 0.15s' }
    : { display: 'flex', alignItems: 'center', gap: 6, height: 34, padding: '0 13px', borderRadius: 10, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12, fontWeight: 600, color: 'hsl(var(--text-body))', cursor: 'pointer', transition: 'all 0.15s' };
}
function statTile(): React.CSSProperties {
  return { borderRadius: 12, background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', padding: '10px 8px', textAlign: 'center' };
}
function navBtn(active: boolean, accent: string, soft: string): React.CSSProperties {
  return {
    width: '100%', display: 'flex', alignItems: 'center', gap: 11, padding: '10px 11px', borderRadius: 11,
    border: `1px solid ${active ? soft : 'transparent'}`, background: active ? soft : 'transparent',
    color: active ? accent : 'hsl(var(--text-body))', fontSize: 12.5, fontWeight: active ? 800 : 600,
    textAlign: 'left', cursor: 'pointer', transition: 'all 0.12s',
  };
}
function navNum(active: boolean, done: boolean, accent: string): React.CSSProperties {
  return {
    width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 11, fontWeight: 800,
    background: active ? accent : done ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--muted))',
    color: active ? '#fff' : done ? 'hsl(260 100% 40%)' : 'hsl(var(--text-muted))',
  };
}
function navFooterBtn(enabled: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: 5, height: 36, padding: '0 14px', borderRadius: 10,
    border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12.5, fontWeight: 600,
    color: enabled ? 'hsl(var(--text-body))' : 'hsl(240 20% 80%)', cursor: enabled ? 'pointer' : 'default',
  };
}
function contextTitle(key: string): string {
  switch (key) {
    case 'diagnostico': return 'Histórico de tentativas';
    case 'fortes': return 'Melhores disciplinas';
    case 'criticos': return 'Desempenho por disciplina';
    case 'estudar': return 'Prioridades de estudo';
    default: return 'Resumo e meta';
  }
}