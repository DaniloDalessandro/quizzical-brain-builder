'use client';

import { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, Building2, CalendarDays, Clock, FileText, Play, Shield, Tag, Trophy, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { nomeSimulado } from '@/lib/nomeSimulado';

interface DisciplineEntry {
  discipline_id: string;
  discipline_name: string;
  question_count: number;
}

export interface ParticipationQuizInfo {
  id: string;
  title: string;
  description?: string | null;
  nature_name?: string | null;
  banca_name?: string | null;
  banca_sigla?: string | null;
  disciplines?: DisciplineEntry[];
  question_count?: number;
  total_points?: number;
  time_limit_minutes?: number | null;
  allowed_attempts?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  visibility?: 'public' | 'private';
  creator_name?: string | null;
  cargo?: string | null;
  orgao?: string | null;
}

interface ParticipationConfirmDialogProps {
  quiz: ParticipationQuizInfo;
  trigger: ReactNode;
  confirmHref?: string;
  onConfirm?: () => void;
  disabled?: boolean;
  disabledReason?: string;
}

function formatDate(date: string | null | undefined) {
  if (!date) return 'Não informado';
  return new Date(date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function InfoItem({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
      <div className="mt-0.5 text-muted-foreground">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase text-muted-foreground">{label}</p>
        <div className="text-sm font-medium leading-snug">{value}</div>
      </div>
    </div>
  );
}

export default function ParticipationConfirmDialog({
  quiz,
  trigger,
  confirmHref,
  onConfirm,
  disabled = false,
  disabledReason,
}: ParticipationConfirmDialogProps) {
  const router = useRouter();
  const href = confirmHref ?? `/simulados/${quiz.id}/participar`;
  const banca = quiz.banca_sigla || quiz.banca_name || 'Não informado';
  const questionCount = quiz.question_count ?? quiz.disciplines?.reduce((sum, d) => sum + d.question_count, 0) ?? 0;

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            {quiz.nature_name && <Badge variant="secondary">{quiz.nature_name}</Badge>}
            {banca !== 'Não informado' && <Badge variant="outline" className="font-mono">{banca}</Badge>}
            <Badge variant={quiz.visibility === 'private' ? 'secondary' : 'default'}>
              {quiz.visibility === 'private' ? 'Privado' : 'Público'}
            </Badge>
          </div>
          <DialogTitle className="text-2xl leading-tight">{nomeSimulado(quiz)}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {quiz.description || 'Sem descrição cadastrada.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {quiz.cargo && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5">
              <p className="text-xs font-medium uppercase text-primary">Cargo</p>
              <p className="text-sm font-semibold">{quiz.cargo}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InfoItem icon={<FileText className="h-4 w-4" />} label="Questões" value={`${questionCount} questão${questionCount === 1 ? '' : 'ões'}`} />
            <InfoItem icon={<Trophy className="h-4 w-4" />} label="Pontuação" value={`${quiz.total_points ?? questionCount} ponto${(quiz.total_points ?? questionCount) === 1 ? '' : 's'}`} />
            <InfoItem icon={<Clock className="h-4 w-4" />} label="Tempo limite" value={quiz.time_limit_minutes ? `${quiz.time_limit_minutes} minutos` : 'Sem limite'} />
            <InfoItem icon={<Shield className="h-4 w-4" />} label="Tentativas" value={quiz.allowed_attempts ? `${quiz.allowed_attempts} tentativa${quiz.allowed_attempts === 1 ? '' : 's'}` : 'Não informado'} />
            <InfoItem icon={<CalendarDays className="h-4 w-4" />} label="Início" value={formatDate(quiz.start_date)} />
            <InfoItem icon={<CalendarDays className="h-4 w-4" />} label="Término" value={formatDate(quiz.end_date)} />
            <InfoItem icon={<Building2 className="h-4 w-4" />} label="Banca" value={banca} />
            <InfoItem icon={<Users className="h-4 w-4" />} label="Criador" value={quiz.creator_name || 'Não informado'} />
          </div>

          {quiz.disciplines && quiz.disciplines.length > 0 && (
            <div className="rounded-lg border border-border/60 p-3">
              <div className="flex items-center gap-2 mb-2">
                <BookOpen className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm font-semibold">Disciplinas</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quiz.disciplines.map(d => (
                  <Badge key={d.discipline_id} variant="secondary" className="gap-1">
                    <Tag className="h-3 w-3" />
                    {d.discipline_name}
                    <span className="font-mono font-bold">{d.question_count}</span>
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {disabled && disabledReason && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {disabledReason}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <DialogClose asChild>
            <Button variant="outline" type="button">Cancelar</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button
              type="button"
              className="gap-2"
              disabled={disabled}
              onClick={() => {
                if (onConfirm) onConfirm();
                else router.push(href);
              }}
            >
              <Play className="h-4 w-4" />
              Confirmar participação
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
