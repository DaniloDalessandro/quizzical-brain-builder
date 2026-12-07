'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, X, ChevronsUpDown } from 'lucide-react';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface CursoOption {
  id: string;
  nome: string;
  nivel_formacao: string;
  nivel_display: string;
  grau_academico?: string;
  grau_display?: string;
}

interface CourseAutocompleteProps {
  nivel: string;                          // NivelFormacao value (ex: 'SUPERIOR')
  grau?: string;                          // GrauAcademico value (ex: 'BACHARELADO') — opcional
  value: CursoOption | null;              // Curso selecionado
  onChange: (curso: CursoOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function CourseAutocomplete({
  nivel,
  grau = '',
  value,
  onChange,
  placeholder = 'Digite para buscar…',
  disabled = false,
  className,
}: CourseAutocompleteProps) {
  const [query,     setQuery]     = useState('');
  const [options,   setOptions]   = useState<CursoOption[]>([]);
  const [open,      setOpen]      = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Fechar ao clicar fora
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Reset query quando nível ou grau muda
  useEffect(() => {
    setQuery('');
    setOptions([]);
    setOpen(false);
  }, [nivel, grau]);

  const fetchOptions = useCallback(async (q: string) => {
    if (!nivel || q.length < 2) { setOptions([]); setOpen(false); return; }
    setLoading(true);
    setError(false);
    try {
      const params = new URLSearchParams({ q, nivel });
      if (grau) params.set('grau', grau);
      const res = await fetch(
        `${API}/accounts/cursos/?${params.toString()}`,
        { credentials: 'include' },
      );
      if (!res.ok) throw new Error();
      const data: CursoOption[] = await res.json();
      setOptions(data);
      setOpen(true);
    } catch {
      setError(true);
      setOptions([]);
    } finally {
      setLoading(false);
    }
  }, [nivel, grau]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setQuery(q);
    onChange(null); // limpa seleção ao digitar
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => fetchOptions(q), 300);
  };

  const handleSelect = (curso: CursoOption) => {
    onChange(curso);
    setQuery(curso.nome);
    setOpen(false);
    setOptions([]);
  };

  const handleClear = () => {
    onChange(null);
    setQuery('');
    setOptions([]);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setOpen(false); }
    if (e.key === 'ArrowDown' && options.length > 0) {
      e.preventDefault();
      const first = containerRef.current?.querySelector<HTMLButtonElement>('[data-option]');
      first?.focus();
    }
  };

  const handleOptionKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-option]')[idx + 1];
      next?.focus();
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (idx === 0) {
        containerRef.current?.querySelector<HTMLInputElement>('input')?.focus();
      } else {
        const prev = containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-option]')[idx - 1];
        prev?.focus();
      }
    }
    if (e.key === 'Escape') setOpen(false);
  };

  const displayValue = value ? value.nome : query;

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div className="relative">
        <input
          type="text"
          className={cn(
            'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 pr-8 text-sm',
            'ring-offset-background placeholder:text-muted-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          placeholder={!nivel ? 'Selecione o nível primeiro' : placeholder}
          value={displayValue}
          onChange={handleInputChange}
          onFocus={() => { if (options.length > 0) setOpen(true); }}
          onKeyDown={handleKeyDown}
          disabled={disabled || !nivel}
          autoComplete="off"
        />
        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none">
          {loading
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : value
              ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="pointer-events-auto hover:text-foreground transition-colors"
                  tabIndex={-1}
                  aria-label="Limpar curso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )
              : <ChevronsUpDown className="h-3.5 w-3.5" />
          }
        </span>
      </div>

      {open && (
        <div className={cn(
          'absolute z-50 mt-1 w-full rounded-lg border bg-popover shadow-md',
          'max-h-60 overflow-y-auto',
        )}>
          {error ? (
            <p className="px-3 py-2 text-sm text-destructive">Erro ao buscar cursos.</p>
          ) : options.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {query.length < 2 ? 'Digite ao menos 2 caracteres.' : 'Nenhum curso encontrado.'}
            </p>
          ) : (
            options.map((opt, idx) => (
              <button
                key={opt.id}
                data-option
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-sm text-left',
                  'hover:bg-accent hover:text-accent-foreground',
                  'focus:bg-accent focus:text-accent-foreground focus:outline-none',
                  value?.id === opt.id && 'bg-primary/10 text-primary font-medium',
                )}
                onClick={() => handleSelect(opt)}
                onKeyDown={e => handleOptionKeyDown(e, idx)}
              >
                {opt.nome}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
