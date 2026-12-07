'use client';

import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Loader2 } from 'lucide-react';

interface CatalogSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ícone renderizado no cabeçalho da sheet */
  icon: React.ReactNode;
  title: string;
  description: string;
  onSave: () => void;
  saving?: boolean;
  saveLabel?: string;
  /** Largura máxima da sheet (padrão: "45vw") */
  maxWidth?: string;
  /** Classes extras para o container do ícone (sobrescreve bg-primary/10) */
  iconContainerClassName?: string;
  /** Estilo inline para o container do ícone */
  iconContainerStyle?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Wrapper padronizado de Sheet para formulários de catálogo admin.
 * Inclui header estilizado, ScrollArea e footer com botões Cancelar/Salvar.
 */
export function CatalogSheet({
  open,
  onOpenChange,
  icon,
  title,
  description,
  onSave,
  saving = false,
  saveLabel,
  maxWidth = '45vw',
  iconContainerClassName,
  iconContainerStyle,
  children,
}: CatalogSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="p-0 flex flex-col w-full"
        style={{ maxWidth: `max(320px, min(${maxWidth}, 96vw))` }}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-border/60 shrink-0">
          <SheetHeader>
            <div className="flex items-center gap-3">
              <div
                className={iconContainerClassName ?? 'p-2 rounded-lg bg-primary/10 shrink-0'}
                style={iconContainerStyle}
              >{icon}</div>
              <div>
                <SheetTitle className="text-left">{title}</SheetTitle>
                <SheetDescription className="text-left">{description}</SheetDescription>
              </div>
            </div>
          </SheetHeader>
        </div>

        {/* Body */}
        <ScrollArea className="flex-1 min-h-0">
          <div className="px-6 py-5 space-y-5">{children}</div>
        </ScrollArea>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border/60 bg-muted/20 shrink-0 flex items-center justify-end gap-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={onSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saveLabel ?? (saving ? 'Salvando…' : 'Salvar')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
