'use client';

import { CheckCircle2, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/ui/status-badge';

export interface QuestionDetailsOption {
  id?: string;
  text: string;
  image?: string | null;
  is_correct: boolean;
}

export interface QuestionDetailsData {
  text: string;
  type: 'multiple_choice' | 'true_false';
  is_active: boolean;
  image: string | null;
  nature_name: string | null;
  discipline_name: string | null;
  banca_name: string | null;
  concurso?: string;
  ano?: number | null;
  tags: { id: string; name: string }[];
  options: QuestionDetailsOption[];
}

const LETRAS = 'ABCDEFGHIJ';

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <div className="text-sm break-words">{children}</div>
    </div>
  );
}

/** Detalhes da pergunta (somente leitura), no layout do protótipo:
 *  enunciado com a figura em destaque, alternativas com letra e correta
 *  marcada, e os metadados num bloco no fim. */
export function QuestionDetails({ question }: { question: QuestionDetailsData }) {
  const opcoes = question.options ?? [];
  const alternativasComFigura = opcoes.some(o => !!o.image);

  return (
    <div className="flex flex-col gap-7 min-w-0">
      {/* Enunciado */}
      <section className="flex flex-col gap-3" aria-labelledby="detalhes-enunciado">
        <h3 id="detalhes-enunciado" className="text-sm font-semibold">Enunciado</h3>
        <div className="rounded-xl border bg-card p-5 flex flex-col gap-5">
          <p className="text-[15px] leading-relaxed whitespace-pre-line break-words">{question.text}</p>
          {question.image && (
            <figure className="m-0 flex flex-col gap-2">
              <a
                href={question.image}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg border bg-white p-3"
                title="Abrir em tamanho real"
              >
                <img
                  src={question.image}
                  alt="Figura do enunciado"
                  className="mx-auto w-full h-auto max-h-[70vh] object-contain"
                />
              </a>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Figura do enunciado</span>
                <a
                  href={question.image}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 font-medium text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Abrir em tamanho real
                </a>
              </figcaption>
            </figure>
          )}
        </div>
      </section>

      {/* Alternativas */}
      <section className="flex flex-col gap-3" aria-labelledby="detalhes-alternativas">
        <h3 id="detalhes-alternativas" className="text-sm font-semibold">Alternativas</h3>
        <ol
          className={
            alternativasComFigura
              ? 'grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))] list-none p-0 m-0'
              : 'flex flex-col gap-2.5 list-none p-0 m-0'
          }
        >
          {opcoes.map((opt, idx) => {
            const letra = question.type === 'true_false' ? (idx === 0 ? 'V' : 'F') : (LETRAS[idx] ?? String(idx + 1));
            const correta = opt.is_correct;
            return (
              <li
                key={opt.id ?? idx}
                className={`rounded-xl border p-3.5 flex gap-3 min-w-0 ${
                  alternativasComFigura ? 'flex-col' : 'items-center'
                } ${correta ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30' : 'bg-card'}`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                      correta ? 'bg-emerald-600 text-white' : 'bg-muted text-foreground'
                    }`}
                  >
                    {letra}
                  </span>
                  {opt.text && <span className="text-sm break-words min-w-0 flex-1">{opt.text}</span>}
                  {correta && (
                    <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Correta
                    </span>
                  )}
                </div>
                {opt.image && (
                  <a
                    href={opt.image}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir em tamanho real"
                    className="flex h-40 items-center justify-center rounded-lg border bg-white p-2"
                  >
                    <img
                      src={opt.image}
                      alt={`Figura da alternativa ${letra}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {/* Metadados */}
      <section aria-label="Dados da pergunta" className="rounded-xl border bg-card p-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
        <Campo rotulo="Formato">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            {question.type === 'multiple_choice' ? 'Múltipla escolha' : 'Verdadeiro / Falso'}
          </Badge>
        </Campo>
        <Campo rotulo="Tipo">{question.nature_name || '—'}</Campo>
        <Campo rotulo="Disciplina">{question.discipline_name || '—'}</Campo>
        <Campo rotulo="Banca">{question.banca_name || '—'}</Campo>
        <Campo rotulo="Concurso">{question.concurso || '—'}</Campo>
        <Campo rotulo="Ano">{question.ano ?? '—'}</Campo>
        <Campo rotulo="Tags">
          {question.tags?.length ? (
            <div className="flex flex-wrap gap-1.5">
              {question.tags.map(t => (
                <Badge key={t.id} className="rounded-full">{t.name}</Badge>
              ))}
            </div>
          ) : '—'}
        </Campo>
        <Campo rotulo="Status">
          <StatusBadge active={question.is_active} />
        </Campo>
      </section>
    </div>
  );
}
