'use client';

import { useEffect, useState } from 'react';
import {
  BarChart2, BookOpen, CalendarCheck, CheckCircle2, Crown, HelpCircle,
  Trophy, User, UserPlus, Users, Zap, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';

interface PainelStats {
  usuarios: { total: number; pagos: number; gratis: number; novos: number };
  simulados: { total: number; publicados: number };
  participacoes: { usuarios: number; concluidas: number };
  quizzes: { total: number; finalizados: number };
  perguntas: { total: number; ativas: number };
  disciplinas: { total: number };
  planos_estudo: { total: number };
}

const TONS = {
  primary: { card: 'from-primary/10 to-primary/5 border-primary/20', icone: 'text-primary' },
  accent: { card: 'from-accent/10 to-accent/5 border-accent/20', icone: 'text-accent' },
  green: { card: 'from-green-500/10 to-green-500/5 border-green-500/20', icone: 'text-green-500' },
  amber: { card: 'from-amber-500/10 to-amber-500/5 border-amber-500/20', icone: 'text-amber-500' },
} as const;

interface CardInfo {
  titulo: string;
  valor: number;
  detalhe: string;
  icone: LucideIcon;
  tom: keyof typeof TONS;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');

function montarGrupos(s: PainelStats): { titulo: string; cards: CardInfo[] }[] {
  const { usuarios: u } = s;
  const pctPagos = u.total > 0 ? Math.round((u.pagos / u.total) * 100) : 0;
  return [
    {
      titulo: 'Usuários',
      cards: [
        { titulo: 'Total de Usuários', valor: u.total, detalhe: 'contas ativas', icone: Users, tom: 'primary' },
        { titulo: 'Usuários Grátis', valor: u.gratis, detalhe: 'sem assinatura', icone: User, tom: 'accent' },
        { titulo: 'Usuários Pagos', valor: u.pagos, detalhe: `${pctPagos}% das contas ativas`, icone: Crown, tom: 'amber' },
        { titulo: 'Novos Usuários', valor: u.novos, detalhe: 'nos últimos 30 dias', icone: UserPlus, tom: 'green' },
      ],
    },
    {
      titulo: 'Simulados',
      cards: [
        { titulo: 'Total de Simulados', valor: s.simulados.total, detalhe: 'simulados cadastrados', icone: BarChart2, tom: 'primary' },
        { titulo: 'Simulados Publicados', valor: s.simulados.publicados, detalhe: 'fora do rascunho', icone: Trophy, tom: 'accent' },
        { titulo: 'Participantes', valor: s.participacoes.usuarios, detalhe: 'usuários que já fizeram simulado', icone: Users, tom: 'amber' },
        { titulo: 'Simulados Concluídos', valor: s.participacoes.concluidas, detalhe: 'tentativas finalizadas', icone: CheckCircle2, tom: 'green' },
      ],
    },
    {
      titulo: 'Quizzes e conteúdo',
      cards: [
        { titulo: 'Quizzes', valor: s.quizzes.total, detalhe: `${fmt(s.quizzes.finalizados)} finalizados`, icone: Zap, tom: 'primary' },
        { titulo: 'Perguntas', valor: s.perguntas.total, detalhe: `${fmt(s.perguntas.ativas)} ativas`, icone: HelpCircle, tom: 'accent' },
        { titulo: 'Disciplinas', valor: s.disciplinas.total, detalhe: 'disciplinas ativas', icone: BookOpen, tom: 'amber' },
        { titulo: 'Planos de Estudo', valor: s.planos_estudo.total, detalhe: 'planos ativos', icone: CalendarCheck, tom: 'green' },
      ],
    },
  ];
}

function StatCard({ titulo, valor, detalhe, icone: Icone, tom }: CardInfo) {
  return (
    <Card className={cn('bg-gradient-to-br', TONS[tom].card)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2">
        <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
        <Icone className={cn('h-5 w-5 shrink-0', TONS[tom].icone)} aria-hidden="true" />
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <div className="text-2xl sm:text-3xl font-bold tabular-nums">{fmt(valor)}</div>
        <p className="text-xs text-muted-foreground">{detalhe}</p>
      </CardContent>
    </Card>
  );
}

/** Cards de totais do painel do administrador. */
export function AdminStatsCards() {
  const [stats, setStats] = useState<PainelStats | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    const controle = new AbortController();
    setErro(false);
    fetch(`${API}/simulados/stats/painel/`, { credentials: 'include', signal: controle.signal })
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setStats(await r.json() as PainelStats);
      })
      .catch(() => { if (!controle.signal.aborted) setErro(true); });
    return () => controle.abort();
  }, [tentativa]);

  if (erro) {
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">Não foi possível carregar os totais.</p>
        <Button variant="outline" size="sm" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</Button>
      </Card>
    );
  }

  if (!stats) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-[116px] rounded-xl" />)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {montarGrupos(stats).map(grupo => (
        <section key={grupo.titulo} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground">{grupo.titulo}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {grupo.cards.map(card => <StatCard key={card.titulo} {...card} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
