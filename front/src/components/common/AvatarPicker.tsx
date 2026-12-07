'use client';

import { useState, useMemo } from 'react';
import { AVATAR_CATALOG, CATEGORY_LABELS, CATEGORY_ORDER, AvatarItem } from '@/lib/avatars';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { Check, Search } from 'lucide-react';

interface AvatarPickerProps {
  open:       boolean;
  current:    string;
  onSelect:   (url: string) => void;
  onClose:    () => void;
}

export function AvatarPicker({ open, current, onSelect, onClose }: AvatarPickerProps) {
  const [search,      setSearch]      = useState('');
  const [activeTab,   setActiveTab]   = useState<string>('todos');
  const [preview,     setPreview]     = useState<AvatarItem | null>(null);

  const filtered = useMemo(() => {
    let list = AVATAR_CATALOG;
    if (activeTab !== 'todos') list = list.filter(a => a.category === activeTab);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(a =>
        a.label.toLowerCase().includes(q) ||
        CATEGORY_LABELS[a.category]?.toLowerCase().includes(q),
      );
    }
    return list;
  }, [activeTab, search]);

  const handleConfirm = () => {
    if (preview) { onSelect(preview.url); onClose(); }
  };

  const handleClose = () => { setPreview(null); setSearch(''); onClose(); };

  return (
    <Dialog open={open} onOpenChange={v => !v && handleClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[700px] p-0 gap-0 flex flex-col max-h-[calc(100vh-2rem)]">
        <DialogHeader className="px-5 pt-5 pb-3 border-b shrink-0">
          <DialogTitle className="text-base font-semibold">Escolha seu avatar</DialogTitle>
        </DialogHeader>

        {/* Barra de pesquisa */}
        <div className="px-5 py-3 border-b shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Pesquisar avatar..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </div>

        {/* Tabs de categoria */}
        <div className="px-5 py-2 border-b shrink-0 overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            {(['todos', ...CATEGORY_ORDER] as string[]).map(cat => (
              <button
                key={cat}
                onClick={() => setActiveTab(cat)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap',
                  activeTab === cat
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80',
                )}
              >
                {cat === 'todos' ? 'Todos' : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Grid de avatares + preview */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Grid */}
          <ScrollArea className="flex-1">
            <div className="p-4">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Search className="h-8 w-8 text-muted-foreground/30 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum avatar encontrado.</p>
                </div>
              ) : (
                <div className="grid grid-cols-5 sm:grid-cols-7 gap-2">
                  {filtered.map(avatar => {
                    const isSelected = avatar.url === current;
                    const isPreviewing = preview?.url === avatar.url;
                    return (
                      <button
                        key={avatar.id}
                        type="button"
                        onClick={() => setPreview(avatar)}
                        title={avatar.label}
                        className={cn(
                          'relative rounded-xl p-1 transition-all group',
                          isPreviewing
                            ? 'ring-2 ring-primary bg-primary/5 scale-105'
                            : isSelected
                            ? 'ring-2 ring-emerald-500 bg-emerald-500/5'
                            : 'hover:bg-muted/60 hover:scale-105',
                        )}
                      >
                        <img
                          src={avatar.url}
                          alt={avatar.label}
                          className="w-full aspect-square rounded-lg object-cover"
                          loading="lazy"
                        />
                        {isSelected && !isPreviewing && (
                          <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center">
                            <Check className="h-2.5 w-2.5 text-white" />
                          </div>
                        )}
                        {isPreviewing && (
                          <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary flex items-center justify-center">
                            <Check className="h-2.5 w-2.5 text-white" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Painel de preview */}
          {preview && (
            <div className="w-44 border-l bg-muted/20 p-4 flex flex-col items-center gap-3 shrink-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pré-visualização</p>
              <img
                src={preview.url}
                alt={preview.label}
                className="w-24 h-24 rounded-2xl object-cover shadow-md ring-4 ring-background"
              />
              <div className="text-center">
                <p className="text-sm font-semibold leading-tight">{preview.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{CATEGORY_LABELS[preview.category]}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-between items-center gap-3 px-5 py-3 border-t bg-muted/20 shrink-0">
          <p className="text-xs text-muted-foreground">
            {filtered.length} avatar{filtered.length !== 1 ? 'es' : ''} disponíve{filtered.length !== 1 ? 'is' : 'l'}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={handleClose}>Cancelar</Button>
            <Button
              size="sm"
              disabled={!preview}
              onClick={handleConfirm}
              className="bg-primary text-primary-foreground hover:bg-primary/90 min-w-[100px]"
            >
              {preview ? 'Confirmar' : 'Selecionar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
