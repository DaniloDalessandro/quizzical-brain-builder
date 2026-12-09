'use client';

import type { ReactNode } from 'react';
import {
  Document, Page, Text, View, StyleSheet, pdf, Font, Svg, Polyline,
} from '@react-pdf/renderer';

/** Semanas para cumprir `total` horas a `weekly` h/semana. Arredonda antes do
 *  ceil para que erro de ponto flutuante (84 / 5.6 = 15.000000000000002)
 *  não vire uma semana a mais. */
function weeksFor(total: number, weekly: number): number {
  if (!(weekly > 0)) return 0;
  return Math.ceil(Math.round((total / weekly) * 100) / 100);
}

/* Plano de Estudos em PDF (versao 2)
 * Pagina 1: capa com resumo (carga horaria, progresso, estrategia e
 * distribuicao de horas por disciplina). Depois, uma secao por disciplina
 * com horas, progresso, dica da IA e checklist de topicos.
 * Paginas seguintes tem cabecalho compacto de uma linha.
 */

Font.registerHyphenationCallback(w => [w]);

/* ─── Tokens (mesma marca do app: violeta + neutros slate) ─────────────── */

const BRAND        = '#4400cc';
const BRAND_SOFT   = '#ede9fe';
const BRAND_TINT   = '#f6f3ff';
const INK          = '#1e1e26';
const BODY         = '#3f3f4a';
const MUTED        = '#7a7a86';
const LINE         = '#e3e3ec';
const SURFACE      = '#f7f7fa';
const TRACK        = '#ececf3';
const GREEN        = '#15803d';
const GREEN_SOFT   = '#dcfce7';

const PRIORITY: Record<number, { label: string; fg: string; bg: string; bar: string }> = {
  1: { label: 'Prioridade alta',  fg: '#b91c1c', bg: '#fee2e2', bar: '#dc2626' },
  2: { label: 'Prioridade média', fg: '#a16207', bg: '#fef3c7', bar: '#d97706' },
  3: { label: 'Prioridade baixa', fg: '#1d4ed8', bg: '#dbeafe', bar: '#2563eb' },
};

const num = (v: number | string) => {
  const n = Number(v) || 0;
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
};

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Caixa alta vinda do banco (PR 24) fica pesada em titulos longos. */
function titleCase(s: string) {
  if (!s || s !== s.toUpperCase()) return s;
  const minusc = new Set(['a', 'o', 'e', 'da', 'de', 'do', 'das', 'dos', 'em', 'na', 'no', 'para', 'por', 'com']);
  return s.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    if (/^[ivxlcdm]+$/.test(w) && w.length <= 4) return w.toUpperCase();
    if (!/[aeiouáéíóúâêôãõà]/.test(w)) return w.toUpperCase(); // siglas: TRT, STJ
    if (i > 0 && minusc.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('');
}

/* ─── Tipos ─────────────────────────────────────────────────────────────── */

interface Topic {
  id: string; name: string; from_edital: boolean; is_done: boolean;
}
interface Discipline {
  id: string; name: string; priority: number; total_hours: number;
  weekly_hours: number; from_edital: boolean; recommendation: string;
  topics: Topic[]; progress_pct: number;
}
interface StudyPlan {
  title: string; concurso: string; orgao: string; cargo: string;
  strategy: string; total_hours: number; daily_hours: number;
  weekly_hours: number; generated_at: string; progress_pct: number;
  disciplines: Discipline[]; topic_count: number; done_count: number;
}

/* ─── Estilos ────────────────────────────────────────────────────────────── */

const s = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica', fontSize: 9.5, color: BODY,
    paddingTop: 36, paddingBottom: 52, paddingHorizontal: 40,
  },

  /* faixa de marca no topo da capa */
  brandBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: BRAND },

  /* cabecalho compacto das paginas 2+ */
  runHead: { position: 'absolute', top: 16, left: 40, right: 40 },
  runHeadInner: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: LINE,
  },
  runHeadText: { fontSize: 8, color: MUTED },
  runHeadBrand: { fontSize: 8, color: BRAND, fontFamily: 'Helvetica-Bold', letterSpacing: 0.6 },

  /* capa */
  eyebrow: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: BRAND, letterSpacing: 1.2, marginTop: 6 },
  title: { fontSize: 22, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 8, lineHeight: 1.2 },
  subtitle: { fontSize: 10.5, color: MUTED, marginTop: 5, lineHeight: 1.35 },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 10 },
  metaText: { fontSize: 8.5, color: MUTED },

  /* indicadores */
  kpis: { flexDirection: 'row', gap: 10, marginTop: 20 },
  kpi: {
    flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 8,
    paddingVertical: 10, paddingHorizontal: 12,
  },
  kpiLabel: { fontSize: 7.5, color: MUTED, letterSpacing: 0.6, fontFamily: 'Helvetica-Bold' },
  kpiValue: { fontSize: 18, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 4 },
  kpiUnit: { fontSize: 9, color: MUTED, fontFamily: 'Helvetica' },
  kpiHint: { fontSize: 8, color: MUTED, marginTop: 2 },

  track: { height: 5, borderRadius: 3, backgroundColor: TRACK, marginTop: 6, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },

  /* estrategia */
  strategy: {
    marginTop: 16, backgroundColor: BRAND_TINT, borderRadius: 8,
    borderLeftWidth: 3, borderLeftColor: BRAND, paddingVertical: 10, paddingHorizontal: 14,
  },
  blockLabel: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: BRAND, letterSpacing: 0.8, marginBottom: 4 },
  strategyText: { fontSize: 9.5, color: BODY, lineHeight: 1.5 },

  practice: {
    marginTop: 18, flexDirection: 'row', alignItems: 'center', gap: 14,
    borderWidth: 1, borderColor: BRAND_SOFT, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14,
  },
  practiceUrl: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: BRAND },

  /* distribuicao de horas */
  h2: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 22, marginBottom: 8 },
  distRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 5,
    borderBottomWidth: 1, borderBottomColor: LINE,
  },
  distHead: { borderBottomColor: INK },
  distTh: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: MUTED, letterSpacing: 0.5 },
  colName: { flex: 1, paddingRight: 8 },
  colPrio: { width: 70 },
  colNumW: { width: 70, textAlign: 'right' },
  colNum: { width: 46, textAlign: 'right' },
  distName: { fontSize: 9, color: INK },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  prioInline: { flexDirection: 'row', alignItems: 'center' },
  prioSmall: { fontSize: 8, color: BODY },
  tdNum: { fontSize: 9, color: INK, fontFamily: 'Helvetica-Bold' },
  tdMuted: { fontSize: 9, color: MUTED },

  legend: { flexDirection: 'row', gap: 14, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: { fontSize: 7.5, color: MUTED },

  /* secao de disciplina */
  disc: { marginTop: 18 },
  discHead: {
    flexDirection: 'row', alignItems: 'center', paddingBottom: 8,
    borderBottomWidth: 1.5, borderBottomColor: INK,
  },
  discIndex: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: BRAND_SOFT,
    color: BRAND, fontSize: 9, fontFamily: 'Helvetica-Bold', textAlign: 'center', paddingTop: 6.5, marginRight: 9,
  },
  discName: { flex: 1, fontSize: 12, fontFamily: 'Helvetica-Bold', color: INK },
  badge: { borderRadius: 9999, paddingHorizontal: 8, paddingVertical: 3, fontSize: 7.5, fontFamily: 'Helvetica-Bold' },

  discStats: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  stat: { fontSize: 8.5, color: MUTED },
  statStrong: { color: INK, fontFamily: 'Helvetica-Bold' },

  tip: {
    flexDirection: 'row', marginTop: 9, backgroundColor: SURFACE, borderRadius: 6,
    paddingVertical: 7, paddingHorizontal: 10,
  },
  tipLabel: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: BRAND, marginRight: 6 },
  tipText: { flex: 1, fontSize: 8.5, color: BODY, lineHeight: 1.45 },

  topics: { marginTop: 8 },
  topic: {
    flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 4.5,
    borderBottomWidth: 0.75, borderBottomColor: LINE,
  },
  check: {
    width: 10, height: 10, borderRadius: 2, borderWidth: 1.2, borderColor: '#b9bfca',
    marginTop: 0.5, marginRight: 8, alignItems: 'center', justifyContent: 'center',
  },
  checkDone: { backgroundColor: GREEN, borderColor: GREEN },
  checkMark: { color: '#ffffff', fontSize: 7, fontFamily: 'Helvetica-Bold', marginTop: -1 },
  topicNum: { width: 22, fontSize: 8.5, color: MUTED },
  topicHead: { flexDirection: 'row', alignItems: 'center', paddingTop: 2, paddingBottom: 4, borderBottomWidth: 0.75, borderBottomColor: LINE },
  topicHeadText: { fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: MUTED, letterSpacing: 0.5 },
  markCol: { width: 46, alignItems: 'center', textAlign: 'center' },
  topicText: { flex: 1, fontSize: 9.5, color: INK, lineHeight: 1.35 },
  topicDone: { color: MUTED, textDecoration: 'line-through' },
  extra: {
    fontSize: 7, color: '#6d28d9', backgroundColor: BRAND_SOFT, borderRadius: 3,
    paddingHorizontal: 4, paddingVertical: 1.5, marginLeft: 6,
  },
  doneTag: {
    fontSize: 7, color: GREEN, backgroundColor: GREEN_SOFT, borderRadius: 3,
    paddingHorizontal: 4, paddingVertical: 1.5, marginLeft: 6,
  },

  /* rodape */
  footer: {
    position: 'absolute', bottom: 20, left: 40, right: 40,
    flexDirection: 'row', justifyContent: 'space-between',
    borderTopWidth: 1, borderTopColor: LINE, paddingTop: 7,
  },
  footerText: { fontSize: 7.5, color: MUTED },
});

function Tick() {
  return (
    <Svg width={7} height={7} viewBox="0 0 10 10">
      <Polyline points="1.5,5.2 4,7.6 8.6,2.4" stroke="#ffffff" strokeWidth={1.8} fill="none" />
    </Svg>
  );
}

/* ─── Pecas ─────────────────────────────────────────────────────────────── */


function Kpi({ label, value, unit, hint, children }: {
  label: string; value: string; unit?: string; hint?: string; children?: ReactNode;
}) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiLabel}>{label.toUpperCase()}</Text>
      <Text style={s.kpiValue}>{value}{unit ? <Text style={s.kpiUnit}> {unit}</Text> : null}</Text>
      {hint ? <Text style={s.kpiHint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function RunningHeader({ plan }: { plan: StudyPlan }) {
  return (
    <View
      style={s.runHead}
      fixed
      render={({ pageNumber }) => (pageNumber === 1 ? null : (
        <View style={s.runHeadInner}>
          <Text style={s.runHeadBrand}>NEXUSIA · PLANO DE ESTUDOS</Text>
          <Text style={s.runHeadText}>{titleCase(plan.cargo)}</Text>
        </View>
      ))}
    />
  );
}

function Footer({ plan }: { plan: StudyPlan }) {
  return (
    <View style={s.footer} fixed>
      <Text style={s.footerText}>Gerado com IA pela NexusIA em {fmtDate(plan.generated_at)}</Text>
      <Text style={s.footerText} render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

function Cover({ plan }: { plan: StudyPlan }) {
  // Concurso costuma repetir o órgão ("Concurso Público Prefeitura de X"): mostra só o mais completo.
  const norm = (t: string) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const orgaoRepetido = plan.orgao && plan.concurso && norm(plan.concurso).includes(norm(plan.orgao));
  const sub = (orgaoRepetido ? [plan.concurso] : [plan.orgao, plan.concurso]).filter(Boolean).map(titleCase).join(' · ');
  // Soma das disciplinas: assim a capa bate com a tabela (o total salvo no plano pode divergir).
  const sumHours = plan.disciplines.reduce((acc, d) => acc + (Number(d.total_hours) || 0), 0) || Number(plan.total_hours) || 0;
  const totalWeeks = Number(plan.weekly_hours) > 0 ? weeksFor(sumHours, Number(plan.weekly_hours)) : 0;

  return (
    <View>
      <Text style={s.eyebrow}>NEXUSIA · PLANO DE ESTUDOS COM IA</Text>
      <Text style={s.title}>{titleCase(plan.cargo)}</Text>
      {sub ? <Text style={s.subtitle}>{sub}</Text> : null}

      <View style={s.kpis}>
        <Kpi label="Carga total" value={num(sumHours)} unit="h"
             hint={totalWeeks ? `cerca de ${totalWeeks} semanas` : undefined} />
        <Kpi label="Por semana" value={num(plan.weekly_hours)} unit="h"
             hint={`média de ${num(plan.daily_hours)} h por dia`} />
        <Kpi label="Conteúdo" value={String(plan.disciplines.length)} unit="disciplinas"
             hint={`${plan.topic_count} tópicos`} />
      </View>

      {plan.strategy ? (
        <View style={s.strategy}>
          <Text style={s.blockLabel}>ESTRATÉGIA RECOMENDADA</Text>
          <Text style={s.strategyText}>{plan.strategy}</Text>
        </View>
      ) : null}

      <Text style={s.h2}>Distribuição de horas</Text>
      <View style={[s.distRow, s.distHead]}>
        <Text style={[s.distTh, s.colName]}>DISCIPLINA</Text>
        <Text style={[s.distTh, s.colPrio]}>PRIORIDADE</Text>
        <Text style={[s.distTh, s.colNum]}>TOTAL</Text>
        <Text style={[s.distTh, s.colNumW]}>POR SEMANA</Text>
        <Text style={[s.distTh, s.colNumW]}>SEMANAS</Text>
      </View>
      {plan.disciplines.map(d => {
        const p = PRIORITY[d.priority] ?? PRIORITY[2];
        const wk = weeksFor(Number(d.total_hours), Number(d.weekly_hours));
        const late = totalWeeks > 0 && wk > totalWeeks; // disciplina nao termina dentro do plano
        return (
          <View key={d.id} style={s.distRow} wrap={false}>
            <Text style={[s.distName, s.colName]}>{titleCase(d.name)}</Text>
            <View style={[s.colPrio, s.prioInline]}>
              <View style={[s.dot, { backgroundColor: p.bar }]} />
              <Text style={s.prioSmall}>{p.label.replace('Prioridade ', '')}</Text>
            </View>
            <Text style={[s.tdNum, s.colNum]}>{num(d.total_hours)} h</Text>
            <Text style={[s.tdMuted, s.colNumW]}>{num(d.weekly_hours)} h</Text>
            <Text style={[s.tdMuted, s.colNumW, late ? { color: '#b45309', fontFamily: 'Helvetica-Bold' } : {}]}>{wk || '—'}</Text>
          </View>
        );
      })}
      <View style={s.legend}>
        <View style={s.legendItem}><Text style={s.extra}>extra</Text><Text style={s.legendText}>tópico sugerido pela IA, fora do edital</Text></View>
        <View style={s.legendItem}><View style={[s.check, s.checkDone, { marginRight: 0 }]}><Tick /></View><Text style={s.legendText}>cada tópico tem 3 marcas: Estudo, Revisão e Fixação (veja a página 3)</Text></View>
      </View>
      <View style={s.practice} wrap={false}>
        <View style={{ flex: 1 }}>
          <Text style={s.blockLabel}>ONDE RESOLVER AS QUESTÕES</Text>
          <Text style={s.strategyText}>
            Todas as questões deste plano são feitas em simulados no NexusIA: crie um simulado com IA escolhendo a
            disciplina e a banca, resolva e confira o gabarito comentado e o seu desempenho por disciplina.
          </Text>
        </View>
        <Text style={s.practiceUrl}>nexusimulator.com</Text>
      </View>
    </View>
  );
}

function DisciplineSection({ disc, index }: { disc: Discipline; index: number }) {
  const p = PRIORITY[disc.priority] ?? PRIORITY[2];
  return (
    <View style={s.disc}>
      {/* cabecalho + estatisticas nunca ficam sozinhos no fim da pagina */}
      <View wrap={false}>
        <View style={s.discHead}>
          <Text style={s.discIndex}>{index + 1}</Text>
          <Text style={s.discName}>{titleCase(disc.name)}</Text>
          <Text style={[s.badge, { color: p.fg, backgroundColor: p.bg }]}>{p.label}</Text>
        </View>
        <View style={s.discStats}>
          <Text style={s.stat}><Text style={s.statStrong}>{num(disc.total_hours)} h</Text> no total</Text>
          <Text style={s.stat}><Text style={s.statStrong}>{num(disc.weekly_hours)} h</Text> por semana</Text>
          <Text style={s.stat}><Text style={s.statStrong}>{disc.topics.length}</Text> tópicos</Text>
        </View>
        {disc.recommendation ? (
          <View style={s.tip}>
            <Text style={s.tipLabel}>Dica</Text>
            <Text style={s.tipText}>{disc.recommendation}</Text>
          </View>
        ) : null}
        <View style={s.topics}><TopicHeader />{disc.topics.slice(0, 2).map((t, i) => <TopicRow key={t.id} t={t} n={`${index + 1}.${i + 1}`} />)}</View>
      </View>

      <View>
        {disc.topics.slice(2).map((t, i) => <TopicRow key={t.id} t={t} n={`${index + 1}.${i + 3}`} />)}
      </View>
    </View>
  );
}

const MARKS = ['Estudo', 'Revisão', 'Fixação'] as const;

function TopicHeader() {
  return (
    <View style={s.topicHead}>
      <Text style={[s.topicHeadText, { flex: 1 }]}>TÓPICO</Text>
      {MARKS.map(k => <Text key={k} style={[s.topicHeadText, s.markCol]}>{k.toUpperCase()}</Text>)}
    </View>
  );
}

function TopicRow({ t, n }: { t: Topic; n: string }) {
  return (
    <View style={s.topic} wrap={false}>
      <Text style={s.topicNum}>{n}</Text>
      <Text style={s.topicText}>{t.name}</Text>
      {!t.from_edital ? <Text style={s.extra}>extra</Text> : null}
      {MARKS.map((k, i) => (
        <View key={k} style={s.markCol}>
          {/* "Estudo" ja vem marcado quando o topico foi concluido no app */}
          <View style={[s.check, { marginRight: 0 }, i === 0 && t.is_done ? s.checkDone : {}]}>
            {i === 0 && t.is_done ? <Tick /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/* ─── Como estudar com este plano (metodo) ──────────────────────────────── */

const m = StyleSheet.create({
  lead: { fontSize: 9.5, color: BODY, lineHeight: 1.5, marginTop: -2 },
  step: { marginTop: 14 },
  stepHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  stepNum: {
    width: 18, height: 18, borderRadius: 9, backgroundColor: BRAND, color: '#ffffff',
    fontSize: 8.5, fontFamily: 'Helvetica-Bold', textAlign: 'center', paddingTop: 4.5, marginRight: 8,
  },
  stepTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: INK },
  p: { fontSize: 9, color: BODY, lineHeight: 1.5 },
  b: { fontFamily: 'Helvetica-Bold', color: INK },

  twoCol: { flexDirection: 'row', gap: 10, marginTop: 8 },
  card: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 9 },
  cardLabel: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', letterSpacing: 0.6, marginBottom: 3 },
  cardBig: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: INK, marginBottom: 2 },

  queue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 8, gap: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3 },
  chipN: { fontSize: 7, fontFamily: 'Helvetica-Bold', marginRight: 4 },
  chipT: { fontSize: 8, color: INK },
  arrow: { fontSize: 8, color: MUTED },

  split: { flexDirection: 'row', height: 16, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  splitT: { width: '30%', backgroundColor: BRAND_SOFT, justifyContent: 'center', paddingLeft: 7 },
  splitP: { width: '70%', backgroundColor: BRAND, justifyContent: 'center', paddingLeft: 7 },
  splitTxtT: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: BRAND },
  splitTxtP: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#ffffff' },

  bullets: { marginTop: 6 },
  bullet: { flexDirection: 'row', marginTop: 3 },
  dotB: { width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: BRAND, marginTop: 4.5, marginRight: 7 },

  flow: { flexDirection: 'row', alignItems: 'stretch', marginTop: 8, gap: 6 },
  flowBox: { flex: 1, backgroundColor: SURFACE, borderRadius: 6, padding: 8 },
  flowN: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: BRAND, marginBottom: 2 },
  flowArrow: { fontSize: 10, color: MUTED, alignSelf: 'center' },

  rev: { flexDirection: 'row', marginTop: 8, gap: 8 },
  revCard: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 6, overflow: 'hidden' },
  revHead: { backgroundColor: BRAND, paddingVertical: 6, paddingHorizontal: 9 },
  revWhen: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  revWhenSub: { fontSize: 7.5, color: '#e9e3ff' },
  revBody: { padding: 9, flexGrow: 1 },
  revTime: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: BRAND, marginTop: 6 },
  note: { marginTop: 8, fontSize: 8, color: MUTED, lineHeight: 1.4 },
});

function Bullet({ children }: { children: ReactNode }) {
  return (
    <View style={m.bullet}>
      <View style={m.dotB} />
      <Text style={[m.p, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

/** Fila do ciclo: todas as disciplinas na ordem do plano; as de prioridade alta voltam uma segunda vez. */
function cycleQueue(plan: StudyPlan) {
  const idx = new Map(plan.disciplines.map((d, i) => [d.id, i + 1]));
  const first = plan.disciplines;
  const again = plan.disciplines.filter(d => d.priority === 1);
  return [...first, ...again].map(d => ({ d, n: idx.get(d.id) ?? 0 }));
}

function MethodPage({ plan }: { plan: StudyPlan }) {
  const queue = cycleQueue(plan);
  return (
    <View break>
      <Text style={[s.h2, { marginTop: 4 }]}>Como estudar com este plano</Text>
      <Text style={m.lead}>
        O maior erro em concurso é estudar de forma passiva, só lendo PDF ou assistindo videoaula. O método abaixo
        junta ciclo de estudos, estudo ativo, estudo reverso e revisão espaçada: é o que mais rende por hora estudada.
      </Text>

      {/* 1. Ciclo */}
      <View style={m.step} wrap={false}>
        <View style={m.stepHead}><Text style={m.stepNum}>1</Text><Text style={m.stepTitle}>Estude em ciclo, não em dias da semana</Text></View>
        <Text style={m.p}>
          O ciclo é uma fila circular de matérias em blocos de 1h a 1h30. Um imprevisto não atrasa a grade: você
          retoma de onde parou, o que funciona bem para quem trabalha em turnos, escalas ou plantões.
        </Text>
        <View style={m.queue}>
          {queue.map((q, i) => {
            const p = PRIORITY[q.d.priority] ?? PRIORITY[2];
            return (
              <View key={`${q.d.id}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={[m.chip, { backgroundColor: p.bg }]}>
                  <Text style={[m.chipN, { color: p.fg }]}>{q.n}</Text>
                  <Text style={m.chipT}>{titleCase(q.d.name)}</Text>
                </View>
                <Text style={m.arrow}>{i === queue.length - 1 ? '› volta ao início' : '›'}</Text>
              </View>
            );
          })}
        </View>
        <Text style={m.note}>Sua fila: as disciplinas de prioridade alta aparecem duas vezes em cada volta; as demais, uma vez.</Text>
        <View style={m.twoCol}>
          <View style={m.card}>
            <Text style={[m.cardLabel, { color: GREEN }]}>DIA DE FOLGA OU LIVRE</Text>
            <Text style={m.cardBig}>Avance 3 a 4 blocos</Text>
            <Text style={m.p}>Teoria nova e um simulado longo no NexusIA.</Text>
          </View>
          <View style={m.card}>
            <Text style={[m.cardLabel, { color: '#a16207' }]}>DIA DE TRABALHO OU CANSAÇO</Text>
            <Text style={m.cardBig}>1 bloco curto de 30 a 45 min</Text>
            <Text style={m.p}>Só revisão rápida ou um simulado curto de 15 a 20 questões no NexusIA, pelo celular.</Text>
          </View>
        </View>
      </View>

      {/* 2. Estudo ativo */}
      <View style={m.step} wrap={false}>
        <View style={m.stepHead}><Text style={m.stepNum}>2</Text><Text style={m.stepTitle}>Dentro de cada bloco: estudo ativo</Text></View>
        <View style={m.split}>
          <View style={m.splitT}><Text style={m.splitTxtT}>30% teoria</Text></View>
          <View style={m.splitP}><Text style={m.splitTxtP}>70% prática</Text></View>
        </View>
        <View style={m.bullets}>
          <Bullet><Text style={m.b}>Teoria rápida: </Text>leia o PDF ou a lei seca marcando só palavras-chave, exceções e prazos. Evite resumos longos à mão.</Bullet>
          <Bullet><Text style={m.b}>Questões na hora: </Text>ao fechar o tópico, faça no NexusIA um simulado de 20 a 30 questões da disciplina e da banca do seu concurso.</Bullet>
          <Bullet><Text style={m.b}>Caderno de erros: </Text>não anote o que já sabe. Anote em poucas linhas só por que errou ou o detalhe que a banca cobrou.</Bullet>
        </View>
      </View>

      {/* 3. Estudo reverso */}
      <View style={m.step} wrap={false}>
        <View style={m.stepHead}><Text style={m.stepNum}>3</Text><Text style={m.stepTitle}>Estudo reverso nas matérias em que você já tem base</Text></View>
        <View style={m.flow}>
          <View style={m.flowBox}><Text style={m.flowN}>PRIMEIRO</Text><Text style={m.p}>Faça no NexusIA um simulado da banca sobre o tópico do edital.</Text></View>
          <Text style={m.flowArrow}>›</Text>
          <View style={m.flowBox}><Text style={m.flowN}>DEPOIS</Text><Text style={m.p}>No desempenho do simulado, veja onde acertou menos de 75%.</Text></View>
          <Text style={m.flowArrow}>›</Text>
          <View style={m.flowBox}><Text style={m.flowN}>POR FIM</Text><Text style={m.p}>Volte à teoria só nesses pontos, para tapar as lacunas.</Text></View>
        </View>
      </View>

      {/* 4. Revisao espacada */}
      <View style={m.step} wrap={false}>
        <View style={m.stepHead}><Text style={m.stepNum}>4</Text><Text style={m.stepTitle}>Revisão espaçada: 24 h, 7 dias e 30 dias</Text></View>
        <Text style={m.p}>Sem revisão, cerca de 70% do que foi lido se perde em poucos dias. Use três gatilhos:</Text>
        <View style={m.rev}>
          <View style={m.revCard}>
            <View style={m.revHead}><Text style={m.revWhen}>24 h</Text><Text style={m.revWhenSub}>no dia seguinte</Text></View>
            <View style={m.revBody}>
              <Text style={m.p}>Releia suas marcações e o caderno de erros do dia anterior antes de começar a matéria nova.</Text>
              <Text style={m.revTime}>10 a 15 min</Text>
            </View>
          </View>
          <View style={m.revCard}>
            <View style={m.revHead}><Text style={m.revWhen}>7 dias</Text><Text style={m.revWhenSub}>uma semana depois</Text></View>
            <View style={m.revBody}>
              <Text style={m.p}>Faça no NexusIA um simulado misto de 15 a 20 questões dos assuntos da semana passada.</Text>
              <Text style={m.revTime}>20 a 30 min</Text>
            </View>
          </View>
          <View style={m.revCard}>
            <View style={m.revHead}><Text style={m.revWhen}>30 dias</Text><Text style={m.revWhenSub}>um mês depois</Text></View>
            <View style={m.revBody}>
              <Text style={m.p}>Faça no NexusIA um simulado completo, misturando todas as disciplinas do ciclo.</Text>
              <Text style={m.revTime}>1 h ou mais</Text>
            </View>
          </View>
        </View>
      </View>

    </View>
  );
}

function MarksLegend() {
  const items = [
    ['ESTUDO', 'Fez a teoria e o simulado do tópico no NexusIA.'],
    ['REVISÃO', 'Fez as revisões de 24 h e de 7 dias.'],
    ['FIXAÇÃO', 'Fez 75% ou mais no simulado de 30 dias do NexusIA.'],
  ];
  return (
    <View style={[m.rev, { marginTop: 2, marginBottom: 4 }]} wrap={false}>
      {items.map(([k, d]) => (
        <View key={k} style={[m.flowBox, { flexDirection: 'row', gap: 7 }]}>
          <View style={[s.check, { marginRight: 0, marginTop: 1 }]} />
          <View style={{ flex: 1 }}><Text style={m.flowN}>{k}</Text><Text style={[m.p, { fontSize: 8.5, lineHeight: 1.4 }]}>{d}</Text></View>
        </View>
      ))}
    </View>
  );
}

/* ─── Documento ─────────────────────────────────────────────────────────── */

export function StudyPlanDocument({ plan }: { plan: StudyPlan }) {
  return (
    <Document title={plan.title} author="NexusIA" subject="Plano de Estudos" language="pt-BR">
      <Page size="A4" style={s.page}>
        <View style={s.brandBar} fixed />
        <RunningHeader plan={plan} />
        <Cover plan={plan} />
        <MethodPage plan={plan} />
        <Text style={[s.h2, { marginTop: 4 }]} break>Conteúdo por disciplina</Text>
        <Text style={[m.p, { marginBottom: 8 }]}>Marque os três quadrados de cada tópico conforme avança:</Text>
        <MarksLegend />
        {plan.disciplines.map((d, i) => <DisciplineSection key={d.id} disc={d} index={i} />)}
        <Footer plan={plan} />
      </Page>
    </Document>
  );
}

/* ─── Download ───────────────────────────────────────────────────────────── */

export async function downloadStudyPlanPDF(plan: StudyPlan) {
  const blob = await pdf(<StudyPlanDocument plan={plan} />).toBlob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `plano-estudos-${plan.cargo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
