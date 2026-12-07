'use client';

import {
  Document, Page, Text, View, StyleSheet, pdf, Font,
} from '@react-pdf/renderer';

/* ─── Fonte ──────────────────────────────────────────────────────────────── */

// Desativa hifenizacao automatica
Font.registerHyphenationCallback(w => [w]);

/* ─── Tokens de design (computados das variaveis CSS do prototipo) ──────── */

const VIOLET_DEEP  = '#4400cc';  // hsl(260 100% 40%)
const CHIP_BG      = '#ede9fe';  // violet / 0.1 on white
const BORDER       = '#e0e0eb';  // hsl(240 20% 90%)
const TEXT_STRONG  = '#22222a';  // hsl(240 10% 15%)
const TEXT_BODY    = '#42424d';  // hsl(240 8% 28%)
const TEXT_MUTED   = '#868692';  // hsl(240 5% 55%)
const CARD_HDR_BG  = '#f5f5fa';  // muted/0.4 on white
const CHECK_BORDER = '#c4cbd4';  // hsl(215 16% 80%)
const GREEN        = '#16a34a';

const PRIORITY_LABEL: Record<number, string> = { 1: 'Alta', 2: 'Media', 3: 'Baixa' };
const PRIORITY_BG:    Record<number, string> = { 1: '#fce8e8', 2: '#fef3c7', 3: '#dbeafe' };
const PRIORITY_COLOR: Record<number, string> = { 1: '#b71c1c', 2: '#b45309', 3: '#1d4ed8' };

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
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
    fontFamily: 'Helvetica',
    fontSize: 10,
    color: TEXT_BODY,
    backgroundColor: '#ffffff',
    paddingBottom: 48,
  },

  /* Cabecalho */
  header: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 40,
    paddingTop: 26,
    paddingBottom: 22,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerBrand: {
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: 1.0,
    color: VIOLET_DEEP,
    marginBottom: 9,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: 700,
    color: TEXT_STRONG,
    lineHeight: 1.3,
  },
  headerSub: {
    fontSize: 10.5,
    color: TEXT_MUTED,
    marginTop: 4,
  },
  headerChips: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 15,
    flexWrap: 'wrap',
  },
  headerChip: {
    backgroundColor: CHIP_BG,
    borderRadius: 9999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  headerChipText: {
    fontSize: 9.5,
    fontWeight: 700,
    color: VIOLET_DEEP,
  },

  /* Secao principal */
  section: {
    paddingHorizontal: 40,
    paddingTop: 8,
    paddingBottom: 10,
  },

  /* Card de disciplina */
  discCard: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 8,
    marginTop: 14,
    overflow: 'hidden',
  },
  discHeader: {
    backgroundColor: CARD_HDR_BG,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  discName: {
    fontSize: 10.5,
    fontWeight: 700,
    color: TEXT_STRONG,
    flex: 1,
  },
  discBadge: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 8,
    fontWeight: 700,
    marginLeft: 8,
  },
  discBody: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  /* Topicos */
  topic: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 5,
  },
  topicCheck: {
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: CHECK_BORDER,
    marginTop: 1,
    flexShrink: 0,
  },
  topicCheckDone: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },
  topicText: {
    flex: 1,
    fontSize: 9,
    lineHeight: 1.4,
    color: TEXT_BODY,
  },
  topicTextDone: {
    color: TEXT_MUTED,
  },

  /* Rodape */
  pageFooter: {
    position: 'absolute',
    bottom: 16,
    left: 40,
    right: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 8,
  },
  footerText: {
    fontSize: 8.5,
    color: TEXT_MUTED,
  },
});

/* ─── Componentes ────────────────────────────────────────────────────────── */

function PageFooter() {
  return (
    <View style={s.pageFooter} fixed>
      <Text style={s.footerText}>NexusIA · Plano de Estudos</Text>
      <Text
        style={s.footerText}
        render={({ pageNumber, totalPages }) => `Pagina ${pageNumber} de ${totalPages}`}
      />
    </View>
  );
}

export function StudyPlanDocument({ plan }: { plan: StudyPlan }) {
  return (
    <Document title={plan.title} author="NexusIA" subject="Plano de Estudos">
      <Page size="A4" style={s.page}>

        {/* Cabecalho fixo */}
        <View style={s.header} fixed>
          <Text style={s.headerBrand}>NEXUSIA · PLANO DE ESTUDOS COM IA</Text>
          <Text style={s.headerTitle}>{plan.cargo}</Text>
          {(plan.concurso || plan.orgao) && (
            <Text style={s.headerSub}>
              {[plan.concurso, plan.orgao].filter(Boolean).join(' · ')}
            </Text>
          )}
          <View style={s.headerChips}>
            <View style={s.headerChip}>
              <Text style={s.headerChipText}>{plan.disciplines.length} disciplinas</Text>
            </View>
            <View style={s.headerChip}>
              <Text style={s.headerChipText}>{plan.topic_count} topicos</Text>
            </View>
            <View style={s.headerChip}>
              <Text style={s.headerChipText}>Gerado em {fmtDate(plan.generated_at)}</Text>
            </View>
          </View>
        </View>

        {/* Lista de disciplinas */}
        <View style={s.section}>
          {plan.disciplines.map((disc) => (
            <View key={disc.id} style={s.discCard} wrap={false}>
              <View style={s.discHeader}>
                <Text style={s.discName}>{disc.name}</Text>
                <Text style={[s.discBadge, {
                  backgroundColor: PRIORITY_BG[disc.priority],
                  color: PRIORITY_COLOR[disc.priority],
                }]}>
                  {PRIORITY_LABEL[disc.priority]}
                </Text>
              </View>
              <View style={s.discBody}>
                {disc.topics.map((t) => (
                  <View key={t.id} style={s.topic}>
                    <View style={[s.topicCheck, t.is_done ? s.topicCheckDone : {}]} />
                    <Text style={[s.topicText, t.is_done ? s.topicTextDone : {}]}>
                      {t.name}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>

        <PageFooter />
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
  a.download = `plano-estudos-${plan.cargo.toLowerCase().replace(/\s+/g, '-').slice(0, 40)}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
