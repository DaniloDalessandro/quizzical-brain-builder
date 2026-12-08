'use client';

import type { ReactNode } from 'react';
import {
  Document, Page, Text, View, StyleSheet, pdf, Font,
  Svg, G, Defs, ClipPath, Circle, Rect, Ellipse, Path, Line, Polyline,
} from '@react-pdf/renderer';
import { API } from '@/lib/api';
import { PROFESSOR_NOME, TITO_CLIP, TITO_CORPO, TITO_FUNDO, TITO_ROSTO, type TitoShape } from './ProfessorTito';

/* Relatório de desempenho em PDF
 * Página 1: resultado (números, diagnóstico, acerto por disciplina com o corte
 * de 75% do estudo reverso e evolução por tentativa).
 * Página 2: análise (pontos fortes e críticos, o que estudar por tópico e
 * próximos passos no método do plano de estudo, sempre com simulados no NexusIA).
 * Os dados vêm de GET /simulados/<id>/relatorio-desempenho/.
 */

Font.registerHyphenationCallback(w => [w]);

const BRAND      = '#4400cc';
const BRAND_SOFT = '#ede9fe';
const INK        = '#1e1e26';
const BODY       = '#3f3f4a';
const MUTED      = '#6b6b78';
const LINE       = '#e3e3ec';
const SURFACE    = '#f7f7fa';
const TRACK      = '#ececf3';

type Situacao = 'Domina' | 'Revisar' | 'Prioridade';

const SIT: Record<Situacao, { fg: string; bg: string; bar: string }> = {
  Domina:     { fg: '#166534', bg: '#dcfce7', bar: '#15803d' },
  Revisar:    { fg: '#92400e', bg: '#fef3c7', bar: '#d97706' },
  Prioridade: { fg: '#9f1239', bg: '#fde8e8', bar: '#dc2626' },
};

export interface RelatorioDesempenho {
  simulado: { titulo: string; banca: string | null; questoes: number; disciplinas: number };
  resumo: {
    nota_ultima: number; evolucao: number | null; media: number;
    tentativas: number; acertos_ultima: number; questoes: number;
  };
  tentativas: { numero: number; data: string | null; acertos: number; questoes: number; nota: number; tempo_segundos: number | null }[];
  disciplinas: { nome: string; acertos: number; total: number; pct: number; situacao: Situacao }[];
  diagnostico: string;
  pontos_fortes: string[];
  pontos_criticos: string[];
  o_que_estudar: { disciplina: string; topico: string; erros: number; situacao: Situacao }[];
  proximos_passos: { quando: string; texto: string }[];
}

/** Nomes chegam em CAIXA ALTA do banco (PR 24); no PDF ficam como título. */
function titleCase(s: string) {
  if (!s || s !== s.toUpperCase()) return s;
  const minusc = new Set(['a', 'o', 'e', 'da', 'de', 'do', 'das', 'dos', 'em', 'na', 'no', 'para', 'por', 'com']);
  return s.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    if (/^[ivxlcdm]+$/.test(w) && w.length <= 4) return w.toUpperCase();
    if (!/[aeiouáéíóúâêôãõà]/.test(w)) return w.toUpperCase();
    if (i > 0 && minusc.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('');
}

const fmtData = (s: string | null) => (s ? new Date(s).toLocaleDateString('pt-BR') : '—');

function fmtTempo(seg: number | null) {
  if (!seg) return '—';
  const h = Math.floor(seg / 3600);
  const m = Math.round((seg % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 9.5, color: BODY, paddingTop: 36, paddingBottom: 52, paddingHorizontal: 40 },
  brandBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: BRAND },
  runHead: { position: 'absolute', top: 16, left: 40, right: 40 },
  runHeadInner: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: LINE },
  runHeadBrand: { fontSize: 8, color: BRAND, fontFamily: 'Helvetica-Bold', letterSpacing: 0.6 },
  runHeadText: { fontSize: 8, color: MUTED },

  eyebrow: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: BRAND, letterSpacing: 1.2, marginTop: 6 },
  title: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 8, lineHeight: 1.2 },
  subtitle: { fontSize: 10.5, color: MUTED, marginTop: 5 },

  kpis: { flexDirection: 'row', gap: 10, marginTop: 18 },
  kpi: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12 },
  kpiValue: { fontSize: 17, fontFamily: 'Helvetica-Bold', color: INK },
  kpiLabel: { fontSize: 8, color: MUTED, marginTop: 3 },
  kpiHint: { fontSize: 7.5, color: '#166534', fontFamily: 'Helvetica-Bold', marginTop: 2 },

  h2: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 20, marginBottom: 7 },
  p: { fontSize: 9.5, lineHeight: 1.55, color: BODY },
  note: { fontSize: 7.5, color: MUTED },

  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: LINE },
  head: { backgroundColor: SURFACE, borderBottomColor: LINE, paddingVertical: 5 },
  th: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: MUTED, letterSpacing: 0.5 },
  td: { fontSize: 9, color: BODY },
  tdStrong: { fontSize: 9, color: INK, fontFamily: 'Helvetica-Bold' },
  cell: { paddingHorizontal: 6 },

  track: { height: 7, backgroundColor: TRACK, borderRadius: 2, position: 'relative' },
  fill: { height: 7, borderRadius: 2 },
  cut: { position: 'absolute', left: '75%', top: -3, width: 1.5, height: 13, backgroundColor: INK },

  badge: { fontSize: 7, fontFamily: 'Helvetica-Bold', borderRadius: 9999, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },

  cols: { flexDirection: 'row', gap: 10 },
  box: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 8, overflow: 'hidden' },
  boxHead: { paddingVertical: 7, paddingHorizontal: 10, fontSize: 10, fontFamily: 'Helvetica-Bold' },
  boxBody: { paddingVertical: 8, paddingHorizontal: 10, gap: 4 },
  bullet: { flexDirection: 'row' },
  bulletDot: { width: 9, fontSize: 9.5 },

  check: { width: 10, height: 10, borderRadius: 2, borderWidth: 1.2, borderColor: '#b9bfca' },

  step: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: LINE },
  stepWhen: { width: 70, fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: BRAND },

  cta: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: BRAND, borderRadius: 8, paddingVertical: 11, paddingHorizontal: 14 },
  ctaTitle: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  ctaText: { fontSize: 8.5, color: '#e4dcff', marginTop: 2, lineHeight: 1.4 },
  ctaUrl: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: BRAND, backgroundColor: '#ffffff', borderRadius: 6, paddingVertical: 6, paddingHorizontal: 9 },

  prof: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, marginBottom: 12, backgroundColor: SURFACE, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  profName: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: INK },
  profSub: { fontSize: 8.5, color: MUTED, marginTop: 3, lineHeight: 1.4 },

  footer: { position: 'absolute', bottom: 20, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: LINE, paddingTop: 7 },
  footerText: { fontSize: 7.5, color: MUTED },
});

function Badge({ sit }: { sit: Situacao }) {
  const c = SIT[sit] ?? SIT.Revisar;
  return <Text style={[s.badge, { color: c.fg, backgroundColor: c.bg }]}>{sit}</Text>;
}

function Kpi({ value, label, hint }: { value: string; label: string; hint?: string }) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiValue}>{value}</Text>
      <Text style={s.kpiLabel}>{label}</Text>
      {hint ? <Text style={s.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View style={s.boxBody}>
      {items.map((t, i) => (
        <View key={i} style={s.bullet}>
          <Text style={s.bulletDot}>•</Text>
          <Text style={[s.p, { flex: 1, fontSize: 9 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Box({ title, fg, bg, children }: { title: string; fg: string; bg: string; children: ReactNode }) {
  return (
    <View style={s.box} wrap={false}>
      <Text style={[s.boxHead, { color: fg, backgroundColor: bg }]}>{title}</Text>
      {children}
    </View>
  );
}

function Resultado({ r }: { r: RelatorioDesempenho }) {
  const sub = [r.simulado.banca ? `Simulado ${r.simulado.banca}` : 'Simulado',
    `${r.simulado.questoes} questões`, `${r.simulado.disciplinas} disciplinas`].join(' · ');
  const ev = r.resumo.evolucao;
  return (
    <View>
      <Text style={s.eyebrow}>NEXUSIA · RELATÓRIO DE DESEMPENHO</Text>
      <Text style={s.title}>{titleCase(r.simulado.titulo)}</Text>
      <Text style={s.subtitle}>{sub}</Text>

      <View style={s.kpis}>
        <Kpi value={`${r.resumo.nota_ultima}%`} label="última tentativa"
             hint={ev ? `${ev > 0 ? '+' : ''}${ev} pontos desde a 1ª` : undefined} />
        <Kpi value={`${r.resumo.media}%`} label="média das tentativas" />
        <Kpi value={String(r.resumo.tentativas)} label={r.resumo.tentativas === 1 ? 'tentativa' : 'tentativas'} />
        <Kpi value={`${r.resumo.acertos_ultima} de ${r.resumo.questoes}`} label="acertos na última" />
      </View>

      <Text style={s.h2}>Diagnóstico</Text>
      <Text style={s.p}>{r.diagnostico}</Text>

      <View wrap={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Text style={s.h2}>Acerto por disciplina (última tentativa)</Text>
          <Text style={[s.note, { marginBottom: 8 }]}>A linha marca 75%, o corte do estudo reverso</Text>
        </View>
        <View style={[s.row, s.head]}>
          <Text style={[s.th, s.cell, { flex: 1 }]}>DISCIPLINA</Text>
          <Text style={[s.th, s.cell, { width: 60, textAlign: 'right' }]}>ACERTOS</Text>
          <Text style={[s.th, s.cell, { width: 150 }]} />
          <Text style={[s.th, s.cell, { width: 40, textAlign: 'right' }]}>%</Text>
          <Text style={[s.th, s.cell, { width: 72 }]}>SITUAÇÃO</Text>
        </View>
        {r.disciplinas.map(d => (
          <View key={d.nome} style={s.row}>
            <Text style={[s.tdStrong, s.cell, { flex: 1, fontFamily: 'Helvetica' }]}>{titleCase(d.nome)}</Text>
            <Text style={[s.td, s.cell, { width: 60, textAlign: 'right' }]}>{d.acertos} de {d.total}</Text>
            <View style={[s.cell, { width: 150 }]}>
              <View style={s.track}>
                <View style={[s.fill, { width: `${Math.min(100, d.pct)}%`, backgroundColor: (SIT[d.situacao] ?? SIT.Revisar).bar }]} />
                <View style={s.cut} />
              </View>
            </View>
            <Text style={[s.tdStrong, s.cell, { width: 40, textAlign: 'right' }]}>{d.pct}%</Text>
            <View style={[s.cell, { width: 72 }]}><Badge sit={d.situacao} /></View>
          </View>
        ))}
        <Text style={[s.note, { marginTop: 6 }]}>Domina: 75% ou mais · Revisar: de 60% a 74% · Prioridade: abaixo de 60%</Text>
      </View>

      <View wrap={false}>
        <Text style={s.h2}>Evolução</Text>
        <View style={[s.row, s.head]}>
          <Text style={[s.th, s.cell, { width: 70 }]}>TENTATIVA</Text>
          <Text style={[s.th, s.cell, { flex: 1 }]}>DATA</Text>
          <Text style={[s.th, s.cell, { width: 80, textAlign: 'right' }]}>ACERTOS</Text>
          <Text style={[s.th, s.cell, { width: 80, textAlign: 'right' }]}>TEMPO</Text>
          <Text style={[s.th, s.cell, { width: 50, textAlign: 'right' }]}>NOTA</Text>
        </View>
        {r.tentativas.map(t => (
          <View key={t.numero} style={s.row}>
            <Text style={[s.tdStrong, s.cell, { width: 70 }]}>{t.numero}ª</Text>
            <Text style={[s.td, s.cell, { flex: 1 }]}>{fmtData(t.data)}</Text>
            <Text style={[s.td, s.cell, { width: 80, textAlign: 'right' }]}>{t.acertos} de {t.questoes}</Text>
            <Text style={[s.td, s.cell, { width: 80, textAlign: 'right' }]}>{fmtTempo(t.tempo_segundos)}</Text>
            <Text style={[s.tdStrong, s.cell, { width: 50, textAlign: 'right' }]}>{t.nota}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/* Mesmo desenho do avatar da tela (ProfessorTito.tsx), com as formas do react-pdf. */
const PDF_SHAPE = { circle: Circle, rect: Rect, ellipse: Ellipse, path: Path, line: Line, polyline: Polyline } as const;

function TitoShapes({ shapes }: { shapes: TitoShape[] }) {
  return (
    <>
      {shapes.map((sh, i) => {
        const El = PDF_SHAPE[sh.t] as unknown as (p: Record<string, unknown>) => JSX.Element;
        return <El key={i} {...sh.a} />;
      })}
    </>
  );
}

function ProfessorTito({ size = 60 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 240 240" style={{ width: size, height: size }}>
      <Defs><ClipPath id="titoClip"><Circle {...TITO_CLIP} /></ClipPath></Defs>
      <TitoShapes shapes={TITO_FUNDO} />
      <G clipPath="url(#titoClip)"><TitoShapes shapes={TITO_CORPO} /></G>
      <TitoShapes shapes={TITO_ROSTO} />
    </Svg>
  );
}

function Analise({ r }: { r: RelatorioDesempenho }) {
  return (
    <View break>
      <View style={s.prof} wrap={false}>
        <ProfessorTito />
        <View style={{ flex: 1 }}>
          <Text style={s.profName}>Análise do {PROFESSOR_NOME}</Text>
          <Text style={s.profSub}>
            Seu professor de IA no NexusIA · corrigiu {r.resumo.questoes} questões e separou o que estudar primeiro
          </Text>
        </View>
      </View>
      {(r.pontos_fortes.length || r.pontos_criticos.length) ? (
        <View style={s.cols}>
          <Box title="Pontos fortes" fg={SIT.Domina.fg} bg={SIT.Domina.bg}>
            <Bullets items={r.pontos_fortes.length ? r.pontos_fortes : ['Continue resolvendo simulados para encontrar seus pontos fortes.']} />
          </Box>
          <Box title="Pontos críticos" fg={SIT.Prioridade.fg} bg={SIT.Prioridade.bg}>
            <Bullets items={r.pontos_criticos.length ? r.pontos_criticos : ['Nenhum ponto crítico nesta tentativa.']} />
          </Box>
        </View>
      ) : null}

      {r.o_que_estudar.length ? (
        <View>
          <Text style={s.h2}>O que estudar</Text>
          <View style={[s.row, s.head]} wrap={false}>
            <Text style={[s.th, s.cell, { width: 78 }]}>SITUAÇÃO</Text>
            <Text style={[s.th, s.cell, { flex: 1 }]}>TÓPICO</Text>
            <Text style={[s.th, s.cell, { width: 70, textAlign: 'right' }]}>NESTA PROVA</Text>
            <Text style={[s.th, s.cell, { width: 58, textAlign: 'center' }]}>ESTUDADO</Text>
          </View>
          {r.o_que_estudar.map((t, i) => (
            <View key={i} style={s.row} wrap={false}>
              <View style={[s.cell, { width: 78 }]}><Badge sit={t.situacao} /></View>
              <View style={[s.cell, { flex: 1 }]}>
                <Text style={s.tdStrong}>{t.topico}</Text>
                <Text style={[s.note, { marginTop: 1 }]}>{titleCase(t.disciplina)}</Text>
              </View>
              <Text style={[s.td, s.cell, { width: 70, textAlign: 'right' }]}>{t.erros} {t.erros === 1 ? 'erro' : 'erros'}</Text>
              <View style={[s.cell, { width: 58, alignItems: 'center' }]}><View style={s.check} /></View>
            </View>
          ))}
        </View>
      ) : null}

      <View wrap={false}>
        <Text style={s.h2}>Próximos passos</Text>
        {r.proximos_passos.map(p => (
          <View key={p.quando} style={s.step}>
            <Text style={s.stepWhen}>{p.quando}</Text>
            <Text style={[s.p, { flex: 1, fontSize: 9 }]}>{p.texto}</Text>
          </View>
        ))}
      </View>

      <View style={s.cta} wrap={false}>
        <View style={{ flex: 1 }}>
          <Text style={s.ctaTitle}>Monte seu plano de estudo com estes resultados</Text>
          <Text style={s.ctaText}>No NexusIA, gere um plano a partir deste simulado: as disciplinas em Prioridade entram com mais horas no ciclo.</Text>
        </View>
        <Text style={s.ctaUrl}>nexusimulator.com</Text>
      </View>
    </View>
  );
}

export function DesempenhoDocument({ r }: { r: RelatorioDesempenho }) {
  const titulo = titleCase(r.simulado.titulo);
  return (
    <Document title={`Desempenho - ${titulo}`} author="NexusIA" subject="Relatório de desempenho" language="pt-BR">
      <Page size="A4" style={s.page}>
        <View style={s.brandBar} fixed />
        <View style={s.runHead} fixed render={({ pageNumber }) => (pageNumber === 1 ? null : (
          <View style={s.runHeadInner}>
            <Text style={s.runHeadBrand}>NEXUSIA · RELATÓRIO DE DESEMPENHO</Text>
            <Text style={s.runHeadText}>{titulo}</Text>
          </View>
        ))} />
        <Resultado r={r} />
        <Analise r={r} />
        <View style={s.footer} fixed>
          <Text style={s.footerText}>Gerado com IA pela NexusIA em {new Date().toLocaleDateString('pt-BR')}</Text>
          <Text style={s.footerText} render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function fetchRelatorioDesempenho(quizId: string): Promise<RelatorioDesempenho> {
  const res = await fetch(`${API}/simulados/${quizId}/relatorio-desempenho/`, { credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || 'Erro ao gerar o relatório.');
  return data as RelatorioDesempenho;
}

export async function downloadDesempenhoPDF(quizId: string) {
  const r = await fetchRelatorioDesempenho(quizId);
  const blob = await pdf(<DesempenhoDocument r={r} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const nome = r.simulado.titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  a.href = url;
  a.download = `desempenho-${nome || 'simulado'}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
