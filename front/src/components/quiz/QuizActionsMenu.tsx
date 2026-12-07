'use client';

import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BarChart3, FileText, GraduationCap, Info, Loader2, MoreHorizontal, Share2, Trophy, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { ShareSimuladoDialog } from './ShareSimuladoDialog';
import { GenerateStudyPlanDialog } from '@/components/study-plan/GenerateStudyPlanDialog';
import { downloadSimuladoPDF } from './SimuladoPDF';

export interface QuizMenuData {
  id: string;
  title: string;
  description?: string | null;
  nature_name?: string | null;
  banca_name?: string | null;
  banca_sigla?: string | null;
  cargo?: string;
  question_count?: number;
  time_limit_minutes?: number | null;
  allowed_attempts?: number;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  visibility?: string;
  creator_name?: string;
  origin?: 'mine' | 'incorporated';
}

interface QuizActionsMenuProps {
  quiz: QuizMenuData;
  className?: string;
}

export function QuizActionsMenu({ quiz, className }: QuizActionsMenuProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const [studyPlanOpen, setStudyPlanOpen] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  const handleExportPDF = async (e: Event) => {
    e.preventDefault();
    if (pdfLoading) return;
    setPdfLoading(true);
    try {
      await downloadSimuladoPDF(quiz.id, quiz.title);
      toast.success('PDF gerado com sucesso.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar PDF.';
      toast.error(msg);
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-7 w-7 rounded-full opacity-100 transition-colors duration-150',
              'hover:bg-muted data-[state=open]:bg-muted',
              className,
            )}
            onClick={e => e.stopPropagation()}
          >
            <MoreHorizontal className="h-4 w-4" />
            <span className="sr-only">Opções do simulado</span>
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-52" onClick={e => e.stopPropagation()}>
          <DropdownMenuItem
            className="gap-2 cursor-pointer"
            onSelect={() => window.open(`/simulados/${quiz.id}/ranking`, '_blank')}
          >
            <Trophy className="h-4 w-4 text-primary" />
            Ver Ranking
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2 cursor-pointer"
            onSelect={() => window.open(`/simulados/${quiz.id}/convites`, '_blank')}
          >
            <UserPlus className="h-4 w-4 text-primary" />
            Convites
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 cursor-pointer"
            onSelect={() => setShareOpen(true)}
          >
            <Share2 className="h-4 w-4 text-green-500" />
            Compartilhar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 cursor-pointer"
            onSelect={() => setStudyPlanOpen(true)}
          >
            <GraduationCap className="h-4 w-4 text-violet-500" />
            Gerar Plano de Estudos
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 cursor-pointer"
            onSelect={() => window.open(`/simulados/${quiz.id}/informacoes`, '_blank')}
          >
            <Info className="h-4 w-4 text-blue-500" />
            Informações
            <BarChart3 className="ml-auto h-3.5 w-3.5 text-orange-500" />
          </DropdownMenuItem>
          {quiz.origin === 'mine' && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 cursor-pointer"
                disabled={pdfLoading}
                onSelect={handleExportPDF}
              >
                {pdfLoading
                  ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  : <FileText className="h-4 w-4 text-red-500" />}
                Baixar em PDF
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ShareSimuladoDialog quiz={quiz} open={shareOpen} onOpenChange={setShareOpen} />
      <GenerateStudyPlanDialog
        open={studyPlanOpen}
        onOpenChange={setStudyPlanOpen}
        initialCargo={quiz.cargo || undefined}
        skipCargoSelection={!!quiz.cargo}
      />
    </>
  );
}
