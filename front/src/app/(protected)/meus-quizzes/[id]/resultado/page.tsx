'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Trophy, ArrowLeft, CheckCircle2, XCircle, MinusCircle,
  Clock, Zap, Loader2, Star,
} from 'lucide-react';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { QuizRanking, RankingEntry } from '@/types/liveQuiz';

export default function QuizResultPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<QuizRanking | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = 'NexusIA | Ranking Final';
    fetch(`${API}/live-quiz/${id}/ranking/`, { credentials: 'include' })
      .then(r => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then(setData)
      .catch(() => router.replace('/meus-quizzes'))
      .finally(() => setLoading(false));
  }, [id, router]);

  if (loading || !data) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  const top3 = data.ranking.slice(0, 3);
  const rest = data.ranking.slice(3);

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] overflow-auto">
        <div className="max-w-4xl mx-auto px-4 lg:px-6 py-6 space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => router.push('/meus-quizzes')}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-bold">{data.quiz_name}</h1>
                <p className="text-sm text-muted-foreground">Ranking Final</p>
              </div>
            </div>
            <Button onClick={() => router.push('/meus-quizzes')} variant="outline" className="gap-2">
              <Zap className="h-4 w-4" />
              Meus Quizzes
            </Button>
          </div>

          {/* Podium */}
          {top3.length > 0 && (
            <div className="flex items-end justify-center gap-4 py-6">
              {/* 2nd place */}
              {top3[1] ? (
                <PodiumCard entry={top3[1]} size="sm" />
              ) : <div className="w-32" />}

              {/* 1st place */}
              {top3[0] && <PodiumCard entry={top3[0]} size="lg" />}

              {/* 3rd place */}
              {top3[2] ? (
                <PodiumCard entry={top3[2]} size="xs" />
              ) : <div className="w-32" />}
            </div>
          )}

          {/* Full ranking table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Trophy className="h-4 w-4 text-yellow-500" />
                Classificação completa
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/30">
                        <th className="text-left py-2 px-4 font-medium text-muted-foreground">#</th>
                        <th className="text-left py-2 px-4 font-medium text-muted-foreground">Participante</th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">Pontos</th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">
                          <CheckCircle2 className="h-3.5 w-3.5 text-green-500 inline" />
                        </th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">
                          <XCircle className="h-3.5 w-3.5 text-destructive inline" />
                        </th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">
                          <MinusCircle className="h-3.5 w-3.5 text-muted-foreground inline" />
                        </th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">
                          <Star className="h-3.5 w-3.5 text-yellow-500 inline" />
                        </th>
                        <th className="text-center py-2 px-3 font-medium text-muted-foreground">
                          <Clock className="h-3.5 w-3.5 inline" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.ranking.map(entry => (
                        <RankingRow
                          key={entry.id}
                          entry={entry}
                          isMe={false /* would need user comparison */}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </ScrollArea>
            </CardContent>
          </Card>

          {/* Legend */}
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> Acertos</span>
            <span className="flex items-center gap-1"><XCircle className="h-3.5 w-3.5 text-destructive" /> Erros</span>
            <span className="flex items-center gap-1"><MinusCircle className="h-3.5 w-3.5 text-muted-foreground" /> Sem resposta</span>
            <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-yellow-500" /> Bônus de velocidade</span>
            <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Tempo total (acertos)</span>
          </div>
        </div>
      </div>
    </Layout>
  );
}

/* ── Podium card ────────────────────────────────────────────────────────────── */
function PodiumCard({ entry, size }: { entry: RankingEntry; size: 'lg' | 'sm' | 'xs' }) {
  const heights = { lg: 'h-28', sm: 'h-20', xs: 'h-14' };
  const medals = { lg: '🥇', sm: '🥈', xs: '🥉' };
  const avatarSize = size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';

  return (
    <div className="flex flex-col items-center gap-2 w-28">
      <Avatar className={cn(avatarSize)}>
        <AvatarImage src={entry.avatar_url ?? undefined} />
        <AvatarFallback className={size === 'lg' ? 'text-base' : 'text-xs'}>
          {entry.name.slice(0, 2).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <p className="text-xs font-medium text-center truncate w-full">{entry.name}</p>
      <div className="font-bold text-sm">{Number.isInteger(entry.score) ? entry.score : entry.score.toFixed(1)} pts</div>
      <div className={cn(
        'w-full rounded-t-lg flex items-center justify-center',
        heights[size],
        size === 'lg' ? 'bg-yellow-500/20 border border-yellow-500/30' :
        size === 'sm' ? 'bg-slate-400/20 border border-slate-400/30' :
        'bg-amber-700/20 border border-amber-700/30',
      )}>
        <span className={size === 'lg' ? 'text-3xl' : 'text-xl'}>{medals[size]}</span>
      </div>
    </div>
  );
}

function RankingRow({ entry, isMe }: { entry: RankingEntry; isMe: boolean }) {
  return (
    <tr className={cn('border-b last:border-0 transition-colors', isMe && 'bg-primary/5')}>
      <td className="py-3 px-4">
        <PositionBadge position={entry.position} />
      </td>
      <td className="py-3 px-4">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar className="h-7 w-7 shrink-0">
            <AvatarImage src={entry.avatar_url ?? undefined} />
            <AvatarFallback className="text-[10px]">{entry.name.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="font-medium truncate">{entry.name}</span>
          {isMe && <Badge variant="outline" className="text-[10px] px-1 py-0">você</Badge>}
        </div>
      </td>
      <td className="py-3 px-3 text-center font-bold tabular-nums">{Number.isInteger(entry.score) ? entry.score : entry.score.toFixed(1)}</td>
      <td className="py-3 px-3 text-center tabular-nums text-green-600 dark:text-green-400">{entry.correct_count}</td>
      <td className="py-3 px-3 text-center tabular-nums text-destructive">{entry.wrong_count}</td>
      <td className="py-3 px-3 text-center tabular-nums text-muted-foreground">{entry.unanswered_count}</td>
      <td className="py-3 px-3 text-center tabular-nums text-yellow-600">{entry.speed_bonus_count}</td>
      <td className="py-3 px-3 text-center tabular-nums text-muted-foreground">{entry.correct_time_sum.toFixed(1)}s</td>
    </tr>
  );
}

function PositionBadge({ position }: { position: number }) {
  if (position === 1) return <span className="text-sm">🥇</span>;
  if (position === 2) return <span className="text-sm">🥈</span>;
  if (position === 3) return <span className="text-sm">🥉</span>;
  return <span className="text-xs text-muted-foreground tabular-nums">{position}º</span>;
}
