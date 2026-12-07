'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, BookOpen, Clock, Users, Zap, Trophy, Calendar,
  Loader2, Shuffle, Eye, Timer, Play, Hash,
} from 'lucide-react';
import Layout from '@/components/layout/Layout';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import type { LiveQuizDetail, QuizStatus } from '@/types/liveQuiz';

const STATUS_BADGE: Record<QuizStatus, { label: string; bg: string; color: string }> = {
  draft:     { label: 'Rascunho',     bg: 'hsl(var(--muted))',              color: 'hsl(var(--muted-foreground))' },
  waiting:   { label: 'Aguardando',   bg: 'hsl(45 100% 50% / 0.15)',        color: 'hsl(38 92% 40%)' },
  active:    { label: 'Em andamento', bg: 'hsl(152 60% 45% / 0.15)',        color: 'hsl(152 55% 32%)' },
  finished:  { label: 'Finalizado',   bg: 'hsl(var(--primary) / 0.12)',     color: 'hsl(var(--primary))' },
  cancelled: { label: 'Cancelado',    bg: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' },
};

const ADVANCE_MODE_LABEL: Record<string, string> = {
  timed:           'Aguardar o tempo',
  first_to_answer: 'Primeiro a responder',
};

export default function QuizInfoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [quiz, setQuiz] = useState<LiveQuizDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API}/live-quiz/${id}/`, { credentials: 'include' })
      .then(r => r.json())
      .then((data: LiveQuizDetail) => setQuiz(data))
      .catch(() => { toast.error('Erro ao carregar informações.'); router.replace('/meus-quizzes'); })
      .finally(() => setLoading(false));
  }, [id, router]);

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  if (!quiz) return null;

  const badge = STATUS_BADGE[quiz.status];
  const activeParticipants = (quiz.participants ?? []).filter(p => !p.is_removed);

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] overflow-auto">
        <div className="max-w-[720px] mx-auto px-5 py-7 flex flex-col gap-6">

          {/* Header */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="w-9 h-9 rounded-[10px] border bg-card flex items-center justify-center hover:bg-muted transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[18px] font-extrabold text-foreground truncate">{quiz.name}</h1>
                <span
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0"
                  style={{ background: badge.bg, color: badge.color }}
                >
                  {badge.label}
                </span>
              </div>
              <p className="text-[13px] text-muted-foreground mt-0.5">por {quiz.creator_name}</p>
            </div>
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: BookOpen, label: 'Questões',      value: quiz.question_count },
              { icon: Clock,    label: 'Seg/pergunta',  value: `${quiz.time_per_question}s` },
              { icon: Users,    label: 'Participantes', value: activeParticipants.length },
              { icon: Trophy,   label: 'Vencedores',    value: (quiz as unknown as { winner_count?: number }).winner_count ?? 3 },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-[14px] border bg-card px-4 py-3.5 flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Icon className="h-3.5 w-3.5" />
                  <span className="text-[11.5px] font-semibold">{label}</span>
                </div>
                <p className="text-[22px] font-extrabold text-foreground tabular-nums">{value}</p>
              </div>
            ))}
          </div>

          {/* Config card */}
          <div className="rounded-[16px] border bg-card p-5 flex flex-col gap-4">
            <h2 className="text-[13.5px] font-extrabold text-foreground uppercase tracking-wide">Configurações</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InfoRow icon={Zap} label="Modo de avanço" value={ADVANCE_MODE_LABEL[quiz.advance_mode] ?? quiz.advance_mode} />
              <InfoRow icon={Timer} label="Pausa entre questões" value={quiz.pause_between_questions ? 'Sim' : 'Não'} />
              <InfoRow icon={Shuffle} label="Embaralhar questões" value={quiz.shuffle_questions ? 'Sim' : 'Não'} />
              <InfoRow icon={Shuffle} label="Embaralhar alternativas" value={quiz.shuffle_options ? 'Sim' : 'Não'} />
              <InfoRow icon={Eye} label="Ranking parcial" value={quiz.show_partial_ranking ? 'Visível' : 'Oculto'} />
              <InfoRow icon={Play} label="Entrada após início" value="Permitida" />
              <InfoRow icon={Hash} label="PIN de acesso" value={quiz.join_code ?? '-'} />
              <InfoRow icon={Calendar} label="Criado em" value={new Date(quiz.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })} />
              {quiz.started_at && (
                <InfoRow icon={Calendar} label="Iniciado em" value={new Date(quiz.started_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} />
              )}
              {quiz.ended_at && (
                <InfoRow icon={Calendar} label="Encerrado em" value={new Date(quiz.ended_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} />
              )}
            </div>
          </div>

          {/* Disciplines */}
          {quiz.disciplines?.length > 0 && (
            <div className="rounded-[16px] border bg-card p-5 flex flex-col gap-3">
              <h2 className="text-[13.5px] font-extrabold text-foreground uppercase tracking-wide">Conteúdos</h2>
              <div className="flex flex-wrap gap-2">
                {quiz.disciplines.map(d => (
                  <span key={d.id} className="px-3 py-1.5 rounded-full text-[12.5px] font-semibold bg-muted text-foreground">
                    {d.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Participants */}
          {activeParticipants.length > 0 && (
            <div className="rounded-[16px] border bg-card p-5 flex flex-col gap-3">
              <h2 className="text-[13.5px] font-extrabold text-foreground uppercase tracking-wide flex items-center justify-between">
                Participantes
                <span className="text-primary font-extrabold">{activeParticipants.length}</span>
              </h2>
              <div className="flex flex-col gap-1.5">
                {[...activeParticipants]
                  .sort((a, b) => b.score - a.score)
                  .map((p, i) => (
                    <div key={p.id} className="flex items-center gap-3 px-3 py-2.5 rounded-[10px] bg-muted/40">
                      <span className={cn(
                        'text-[11.5px] font-bold w-5 text-center shrink-0',
                        i === 0 ? 'text-yellow-500' : i === 1 ? 'text-slate-400' : i === 2 ? 'text-amber-700' : 'text-muted-foreground',
                      )}>
                        {i + 1}º
                      </span>
                      <span className="flex-1 text-[13px] font-semibold truncate">{p.name}</span>
                      {quiz.status === 'finished' && (
                        <span className="text-[13px] font-extrabold tabular-nums text-foreground">
                          {Number.isInteger(p.score) ? p.score : p.score.toFixed(1)} pts
                        </span>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </Layout>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string | number }) {
  return (
    <div className="flex items-center gap-2.5 py-2 border-b last:border-0">
      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <span className="text-[12.5px] text-muted-foreground flex-1">{label}</span>
      <span className="text-[13px] font-semibold text-foreground text-right">{value}</span>
    </div>
  );
}
