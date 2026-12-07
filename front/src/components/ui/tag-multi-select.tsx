'use client';

import { useState, useRef, useCallback } from 'react';
import { Check, ChevronsUpDown, X, Tag } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface TagOption {
  id: string;
  name: string;
  color: string;
}

interface TagMultiSelectProps {
  tags:        TagOption[];
  selectedIds: string[];
  onChange:    (ids: string[]) => void;
  disabled?:   boolean;
  placeholder?: string;
  /** View-only: renders chips without interaction */
  readOnly?:   boolean;
}

export function TagMultiSelect({
  tags,
  selectedIds,
  onChange,
  disabled  = false,
  placeholder = 'Adicionar tag...',
  readOnly  = false,
}: TagMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedTags = tags.filter(t => selectedIds.includes(t.id));

  const toggle = useCallback((id: string) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter(s => s !== id)
        : [...selectedIds, id],
    );
  }, [selectedIds, onChange]);

  const remove = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(selectedIds.filter(s => s !== id));
  }, [selectedIds, onChange]);

  /* ── View-only mode ── */
  if (readOnly) {
    if (!selectedTags.length)
      return <span className="text-sm text-muted-foreground italic">Sem tags</span>;
    return (
      <div className="flex flex-wrap gap-1.5">
        {selectedTags.map(t => (
          <span
            key={t.id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-white"
            style={{ backgroundColor: t.color }}
          >
            {t.name}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Selected chips */}
      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedTags.map(t => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-xs font-medium text-white group"
              style={{ backgroundColor: t.color }}
            >
              {t.name}
              {!disabled && (
                <button
                  type="button"
                  onClick={e => remove(t.id, e)}
                  className="rounded-full p-0.5 hover:bg-black/20 transition-colors shrink-0"
                  aria-label={`Remover ${t.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Trigger */}
      {!disabled && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              ref={triggerRef}
              type="button"
              role="combobox"
              aria-expanded={open}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-dashed border-border',
                'text-xs text-muted-foreground bg-background',
                'hover:border-primary/50 hover:text-foreground hover:bg-muted/40',
                'transition-colors',
                tags.length === 0 && 'opacity-50 cursor-not-allowed',
              )}
              disabled={tags.length === 0}
            >
              <Tag className="h-3 w-3 shrink-0" />
              <span>{selectedTags.length === 0 ? placeholder : 'Adicionar mais...'}</span>
              <ChevronsUpDown className="h-3 w-3 opacity-50 ml-0.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="p-0 w-64"
            align="start"
            sideOffset={4}
            onOpenAutoFocus={e => e.preventDefault()}
          >
            <Command>
              <CommandInput placeholder="Buscar tag..." className="h-8 text-sm" />
              <CommandList className="max-h-52">
                <CommandEmpty>
                  <span className="text-xs text-muted-foreground">Nenhuma tag encontrada.</span>
                </CommandEmpty>
                <CommandGroup>
                  {tags.map(tag => {
                    const isSelected = selectedIds.includes(tag.id);
                    return (
                      <CommandItem
                        key={tag.id}
                        value={tag.name}
                        onSelect={() => { toggle(tag.id); }}
                        className="flex items-center gap-2.5 cursor-pointer"
                      >
                        {/* Color dot */}
                        <span
                          className="shrink-0 w-2.5 h-2.5 rounded-full ring-1 ring-black/10"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span className="flex-1 text-sm truncate">{tag.name}</span>
                        <Check
                          className={cn(
                            'h-3.5 w-3.5 shrink-0 text-primary transition-opacity',
                            isSelected ? 'opacity-100' : 'opacity-0',
                          )}
                        />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
              {selectedIds.length > 0 && (
                <div className="border-t border-border/60 p-1.5">
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors py-1 rounded hover:bg-muted/40"
                  >
                    Limpar seleção ({selectedIds.length})
                  </button>
                </div>
              )}
            </Command>
          </PopoverContent>
        </Popover>
      )}

      {tags.length === 0 && !disabled && (
        <p className="text-xs text-muted-foreground italic">Nenhuma tag cadastrada.</p>
      )}
    </div>
  );
}
