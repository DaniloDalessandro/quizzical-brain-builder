'use client';

import { Document, Page, Text, View, StyleSheet, Image, pdf } from '@react-pdf/renderer';
import { API } from '@/lib/api';

/* ─── Identidade visual NexusIA ────────────────────────────────────────────── */

const VIOLET = '#7c3aed';
const VIOLET_D = '#5b21b6';
const INK = '#1f2937';
const MUTED = '#6b7280';
const BORDER = '#e5e7eb';
const LIGHT_BG = '#f5f3ff';
const SOFT_BG = '#f9fafb';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/* ─── Estilos ─────────────────────────────────────────────────────────────── */

const s = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 10.5,
    color: INK,
    backgroundColor: '#ffffff',
    paddingTop: 64,
    paddingBottom: 56,
    paddingHorizontal: 56,
  },

  /* ── Cabeçalho fixo (corpo) ── */
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 56,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerLogo: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: VIOLET,
    color: '#ffffff',
    fontFamily: 'Helvetica-Bold',
    fontSize: 12,
    textAlign: 'center',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerName: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: VIOLET_D,
    letterSpacing: 0.4,
  },
  headerTitle: {
    fontSize: 9,
    color: MUTED,
    maxWidth: 280,
  },

  /* ── Rodapé fixo ── */
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 56,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  footerText: { fontSize: 8, color: MUTED },
  footerPage: { fontSize: 8, color: MUTED, fontFamily: 'Helvetica-Bold' },

  /* ── Capa ── */
  cover: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  coverLogo: {
    width: 76,
    height: 76,
    borderRadius: 20,
    backgroundColor: VIOLET,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  coverLogoText: {
    fontSize: 38,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
  },
  coverBrand: {
    fontSize: 22,
    fontFamily: 'Helvetica-Bold',
    color: VIOLET_D,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  coverTagline: {
    fontSize: 9.5,
    color: MUTED,
    letterSpacing: 1.2,
    marginBottom: 36,
  },
  coverTitle: {
    fontSize: 20,
    fontFamily: 'Helvetica-Bold',
    color: INK,
    textAlign: 'center',
    lineHeight: 1.3,
    maxWidth: 420,
    marginBottom: 8,
  },
  coverSubtitle: {
    fontSize: 10,
    color: MUTED,
    textAlign: 'center',
    maxWidth: 420,
    marginBottom: 28,
  },
  coverDivider: {
    width: 64,
    height: 3,
    backgroundColor: VIOLET,
    borderRadius: 2,
    marginBottom: 28,
  },
  coverInfo: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    backgroundColor: SOFT_BG,
    width: 420,
    paddingVertical: 4,
  },
  coverInfoRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  coverInfoLabel: {
    width: 130,
    fontSize: 9,
    color: MUTED,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
  },
  coverInfoValue: {
    flex: 1,
    fontSize: 10,
    color: INK,
  },

  /* ── Questões ── */
  question: {
    marginBottom: 18,
  },
  qHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  qNumber: {
    backgroundColor: VIOLET,
    color: '#ffffff',
    fontFamily: 'Helvetica-Bold',
    fontSize: 11,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  qDiscipline: {
    fontSize: 9,
    color: VIOLET_D,
    backgroundColor: LIGHT_BG,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    fontFamily: 'Helvetica-Bold',
  },
  qText: {
    fontSize: 11,
    lineHeight: 1.6,
    color: INK,
    marginBottom: 10,
  },
  qImage: {
    maxWidth: 420,
    maxHeight: 320,
    marginBottom: 10,
    borderRadius: 6,
    objectFit: 'contain',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 7,
  },
  optionLetterBox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: SOFT_BG,
    borderWidth: 1,
    borderColor: BORDER,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  optionLetterText: {
    color: INK,
    fontFamily: 'Helvetica-Bold',
    fontSize: 10,
    textAlign: 'center',
  },
  // Sem flex: 1. O texto fica numa coluna junto com a imagem da alternativa;
  // com flex a altura do texto ia a zero e a imagem subia por cima dele.
  optionText: {
    fontSize: 10.5,
    lineHeight: 1.5,
    color: INK,
    paddingTop: 3,
  },

  /* ── Gabarito ── */
  gabTitle: {
    fontSize: 22,
    fontFamily: 'Helvetica-Bold',
    color: VIOLET_D,
    textAlign: 'center',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  gabSub: {
    fontSize: 10,
    color: MUTED,
    textAlign: 'center',
    marginBottom: 22,
  },
  gabGrid: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    overflow: 'hidden',
  },
  gabGridHeaderRow: {
    flexDirection: 'row',
    backgroundColor: VIOLET,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  gabGridHeaderCell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.2)',
  },
  gabGridHeaderNum: {
    fontSize: 8,
    color: 'rgba(255,255,255,0.7)',
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
    width: 16,
  },
  gabGridHeaderAns: {
    fontSize: 8,
    color: 'rgba(255,255,255,0.7)',
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
  },
  gabGridRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  gabGridCell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  gabGridNum: {
    fontSize: 9,
    color: MUTED,
    fontFamily: 'Helvetica-Bold',
    width: 16,
  },
  gabGridAns: {
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
    color: VIOLET_D,
  },
  gabCommentBox: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: BORDER,
    borderLeftWidth: 3,
    borderLeftColor: VIOLET,
    borderRadius: 6,
    padding: 12,
    backgroundColor: SOFT_BG,
    wrap: false,
    marginBottom: 12,
  },
  gabCommentHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  gabCommentNum: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: INK,
  },
  gabCommentAns: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: VIOLET_D,
  },
  gabCommentLabel: {
    fontSize: 8.5,
    color: MUTED,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  gabCommentText: {
    fontSize: 10,
    color: INK,
    lineHeight: 1.55,
  },
});

/* ─── Tipos ───────────────────────────────────────────────────────────────── */

export interface SimuladoOption {
  id: string;
  text: string;
  image?: string | null;
  is_correct: boolean;
  order_index: number;
}
export interface SimuladoQuestion {
  id: string;
  text: string;
  image: string | null;
  type: string;
  order_index: number;
  discipline_name: string | null;
  banca_name: string | null;
  banca_sigla: string | null;
  explanation: string | null;
  options: SimuladoOption[];
}
export interface SimuladoExport {
  id: string;
  title: string;
  description: string | null;
  nature_name: string | null;
  banca_name: string | null;
  banca_sigla: string | null;
  cargo: string;
  orgao: string;
  edital: string | null;
  question_count: number;
  scoring_mode: string;
  visibility: string;
  disciplines: { discipline_id: string; discipline_name: string; question_count: number }[];
  creator_name: string;
  generated_at: string;
  user_name: string;
  questions: SimuladoQuestion[];
}

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function fmtDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function letterFor(options: SimuladoOption[], id: string | null): string {
  if (!id) return '-';
  const idx = options.findIndex((o) => o.id === id);
  return idx >= 0 ? (LETTERS[idx] ?? '?') : '-';
}

function correctLetter(q: SimuladoQuestion): string {
  const opt = q.options.find((o) => o.is_correct);
  return letterFor(q.options, opt ? opt.id : null);
}

/** Busca a imagem como data URI (suporta credenciais e evita problemas de CORS). */
async function fetchImageAsDataUri(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/* ─── Logo / Header / Footer ──────────────────────────────────────────────── */

function Logo({ size = 24 }: { size?: number }) {
  return (
    <View style={[s.headerLogo, { width: size, height: size, borderRadius: Math.round(size / 4) }]}>
      <Text
        style={{ fontSize: Math.round(size * 0.5), fontFamily: 'Helvetica-Bold', color: '#ffffff' }}
      >
        N
      </Text>
    </View>
  );
}

function PageHeader({ title }: { title: string }) {
  return (
    <View style={s.header} fixed>
      <View style={s.headerBrand}>
        <Logo size={24} />
        <Text style={s.headerName}>NexusIA</Text>
      </View>
      <Text style={s.headerTitle}>{title}</Text>
    </View>
  );
}

function PageFooter({ generatedAt }: { generatedAt: string }) {
  return (
    <View style={s.footer} fixed>
      <Text style={s.footerText}>NexusIA · Simulado · {fmtDate(generatedAt)}</Text>
      <Text
        style={s.footerPage}
        render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`}
      />
    </View>
  );
}

/* ─── Capa ────────────────────────────────────────────────────────────────── */

function CoverPage({ data }: { data: SimuladoExport }) {
  const discNames = (data.disciplines ?? []).map((d) => d.discipline_name).filter(Boolean);
  const banca = [data.banca_sigla, data.banca_name].filter(Boolean).join(' · ') || 'Não informada';
  const institution = data.orgao || (data.nature_name ?? 'Não informada');

  const rows: { label: string; value: string }[] = [
    { label: 'TÍTULO', value: data.title },
    { label: 'DISCIPLINA(S)', value: discNames.length ? discNames.join(', ') : 'Não informada' },
    { label: 'CARGO', value: data.cargo || 'Não informado' },
    { label: 'BANCA', value: banca },
    { label: 'INSTITUIÇÃO', value: institution },
    { label: 'QUESTÕES', value: String(data.question_count) },
    { label: 'DATA GERAÇÃO', value: fmtDate(data.generated_at) },
    { label: 'GERADO POR', value: data.user_name || data.creator_name || 'N/A' },
  ];

  return (
    <Page size="A4" style={[s.page, { paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0 }]}>
      <View style={s.cover}>
        <View style={s.coverLogo}>
          <Text style={s.coverLogoText}>N</Text>
        </View>
        <Text style={s.coverBrand}>NexusIA</Text>
        <Text style={s.coverTagline}>SIMULADO PROFISSIONAL</Text>
        <Text style={s.coverTitle}>{data.title}</Text>
        {data.description ? <Text style={s.coverSubtitle}>{data.description}</Text> : null}
        <View style={s.coverDivider} />
        <View style={s.coverInfo}>
          {rows.map((row, i) => (
            <View
              key={i}
              style={[s.coverInfoRow, i === rows.length - 1 ? { borderBottomWidth: 0 } : {}]}
            >
              <Text style={s.coverInfoLabel}>{row.label}</Text>
              <Text style={s.coverInfoValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      </View>
    </Page>
  );
}

/* ─── Questão ─────────────────────────────────────────────────────────────── */

const ENUNCIADO_LONGO = 1500;

function temFigura(q: SimuladoQuestion) {
  return Boolean(q.image) || q.options.some((o) => o.image);
}

function QuestionBlock({ q, index }: { q: SimuladoQuestion; index: number }) {
  return (
    // Questão com figura pode passar de uma página: aí ela quebra entre páginas
    // (cada alternativa continua inteira). Presa numa página só, o react-pdf
    // espremia a página toda e os textos ficavam uns sobre os outros.
    <View style={s.question} wrap={temFigura(q)}>
      {/* Cabeçalho e enunciado andam juntos, para o cabeçalho não ficar sozinho no pé
          da página. Enunciado muito longo fica livre para quebrar. */}
      <View wrap={q.text.length > ENUNCIADO_LONGO}>
        <View style={s.qHeader}>
          <Text style={s.qNumber}>QUESTÃO {String(index + 1).padStart(2, '0')}</Text>
          {q.discipline_name ? <Text style={s.qDiscipline}>{q.discipline_name}</Text> : null}
          {q.banca_sigla ? <Text style={s.qDiscipline}>{q.banca_sigla}</Text> : null}
        </View>

        <Text style={s.qText}>{q.text}</Text>
      </View>

      {q.image ? <Image style={s.qImage} src={q.image} /> : null}

      {q.options.map((opt, i) => (
        <View key={opt.id} style={s.option} wrap={false}>
          <View style={s.optionLetterBox}>
            <Text style={s.optionLetterText}>{LETTERS[i] ?? String(i + 1)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            {opt.text ? <Text style={s.optionText}>{opt.text}</Text> : null}
            {opt.image ? <Image style={{ maxHeight: 110, maxWidth: 220, objectFit: 'contain', objectPosition: 'left top', marginTop: opt.text ? 4 : 0 }} src={opt.image} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/* ─── Gabarito ────────────────────────────────────────────────────────────── */

const GAB_COLS = 5;

function GabaritoPage({ data }: { data: SimuladoExport }) {
  const withComment = data.questions.filter((q) => q.explanation && q.explanation.trim());

  // Divide questões em linhas de GAB_COLS colunas
  const rows: SimuladoQuestion[][] = [];
  for (let i = 0; i < data.questions.length; i += GAB_COLS) {
    rows.push(data.questions.slice(i, i + GAB_COLS));
  }

  return (
    <Page size="A4" style={s.page}>
      <PageHeader title={`${data.title}: Gabarito`} />
      <View>
        <Text style={s.gabTitle}>GABARITO</Text>
        <Text style={s.gabSub}>
          {data.title} · {data.question_count} questões
        </Text>
      </View>

      <View style={s.gabGrid}>
        {/* Linha de cabecalho */}
        <View style={s.gabGridHeaderRow}>
          {Array.from({ length: GAB_COLS }).map((_, col) => (
            <View
              key={col}
              style={[s.gabGridHeaderCell, col === GAB_COLS - 1 ? { borderRightWidth: 0 } : {}]}
            >
              <Text style={s.gabGridHeaderNum}>Q</Text>
              <Text style={s.gabGridHeaderAns}>R</Text>
            </View>
          ))}
        </View>

        {/* Linhas de respostas */}
        {rows.map((row, rowIdx) => (
          <View
            key={rowIdx}
            style={[s.gabGridRow, rowIdx === rows.length - 1 ? { borderBottomWidth: 0 } : {}]}
          >
            {row.map((q, colIdx) => {
              const qIdx = rowIdx * GAB_COLS + colIdx;
              return (
                <View
                  key={q.id}
                  style={[s.gabGridCell, colIdx === row.length - 1 ? { borderRightWidth: 0 } : {}]}
                >
                  <Text style={s.gabGridNum}>{String(qIdx + 1).padStart(2, '0')}</Text>
                  <Text style={s.gabGridAns}>{correctLetter(q)}</Text>
                </View>
              );
            })}
            {/* Preenche celulas vazias na ultima linha */}
            {Array.from({ length: GAB_COLS - row.length }).map((_, i) => (
              <View key={`pad-${i}`} style={[s.gabGridCell, { opacity: 0 }]} />
            ))}
          </View>
        ))}
      </View>

      {withComment.length > 0 ? (
        <View style={{ marginTop: 26 }}>
          <Text
            style={{ fontSize: 12, fontFamily: 'Helvetica-Bold', color: INK, marginBottom: 10 }}
          >
            Comentários
          </Text>
          {withComment.map((q) => {
            const i = data.questions.indexOf(q);
            return (
              <View key={q.id} style={s.gabCommentBox} wrap={false}>
                <View style={s.gabCommentHead}>
                  <Text style={s.gabCommentNum}>Questão {String(i + 1).padStart(2, '0')}</Text>
                  <Text style={s.gabCommentAns}>Resposta: {correctLetter(q)}</Text>
                </View>
                <Text style={s.gabCommentLabel}>COMENTÁRIO</Text>
                <Text style={s.gabCommentText}>{q.explanation}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      <PageFooter generatedAt={data.generated_at} />
    </Page>
  );
}

/* ─── Documento ────────────────────────────────────────────────────────────── */

function SimuladoDocument({ data }: { data: SimuladoExport }) {
  return (
    <Document
      title={`${data.title} | Simulado NexusIA`}
      author="NexusIA"
      subject="Simulado"
      creator="NexusIA"
    >
      <CoverPage data={data} />
      <Page size="A4" style={s.page}>
        <PageHeader title={data.title} />
        <View>
          {data.questions.map((q, i) => (
            <QuestionBlock key={q.id} q={q} index={i} />
          ))}
        </View>
        <PageFooter generatedAt={data.generated_at} />
      </Page>
      <GabaritoPage data={data} />
    </Document>
  );
}

/* ─── API + Download ──────────────────────────────────────────────────────── */

export async function fetchSimuladoExport(quizId: string): Promise<SimuladoExport> {
  const res = await fetch(`${API}/simulados/${quizId}/export/`, { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail || 'Erro ao exportar simulado.');
  return data as SimuladoExport;
}

export async function downloadSimuladoPDF(
  quizId: string,
  quizTitleFallback: string
): Promise<void> {
  const data = await fetchSimuladoExport(quizId);

  // Pré-carrega imagens como data URI para garantir renderização em qualquer navegador.
  const imageJobs = data.questions
    .filter((q) => q.image)
    .map(async (q) => {
      const dataUri = await fetchImageAsDataUri(q.image as string);
      if (dataUri) (q as SimuladoQuestion).image = dataUri;
      else (q as SimuladoQuestion).image = null;
    });
  const optionImageJobs = data.questions.flatMap((q) =>
    q.options
      .filter((o) => o.image)
      .map(async (o) => {
        o.image = (await fetchImageAsDataUri(o.image as string)) ?? null;
      }),
  );
  await Promise.all([...imageJobs, ...optionImageJobs]);

  const blob = await pdf(<SimuladoDocument data={data} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safe = (quizTitleFallback || data.title || 'simulado')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  a.download = `simulado-${safe || 'nexusia'}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
