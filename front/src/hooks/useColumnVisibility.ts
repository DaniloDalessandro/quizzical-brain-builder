'use client';

import { useState, useEffect, useCallback } from 'react';
import { VisibilityState } from '@tanstack/react-table';

/**
 * Persiste preferências de visibilidade de colunas no localStorage.
 * Colunas de auditoria começam ocultas; no máximo `maxVisible` colunas são exibidas.
 *
 * @param tableKey      - chave única por tabela (ex: 'questions', 'quizzes')
 * @param allColumns    - lista ordenada de ids de colunas
 * @param auditCols     - ids sempre ocultos por padrão
 * @param maxVisible    - máx de colunas visíveis inicialmente (padrão 5)
 * @param alwaysVisible - ids que devem sempre ser visíveis (ex: 'is_active')
 */
export function useColumnVisibility(
  tableKey: string,
  allColumns: string[],
  auditCols: string[],
  maxVisible = 5,
  alwaysVisible: string[] = [],
) {
  const storageKey = `col-visibility:${tableKey}`;

  const buildDefault = useCallback((): VisibilityState => {
    const state: VisibilityState = {};
    // 1ª passagem: oculta colunas de auditoria
    allColumns.forEach(id => {
      state[id] = !auditCols.includes(id);
    });
    // 2ª passagem: aplica maxVisible mantendo as colunas fixas
    const nonAudit = allColumns.filter(id => !auditCols.includes(id));
    const required = nonAudit.filter(id => alwaysVisible.includes(id));
    const optional = nonAudit.filter(id => !alwaysVisible.includes(id));
    const slots = maxVisible - required.length;
    const hidden = optional.slice(slots); // hide the tail that exceeds maxVisible
    hidden.forEach(id => { state[id] = false; });
    return state;
  }, [allColumns, auditCols, maxVisible, alwaysVisible]);

  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
    if (typeof window === 'undefined') return buildDefault();
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) return JSON.parse(stored) as VisibilityState;
    } catch { /* ignore */ }
    return buildDefault();
  });

  // Persiste no localStorage ao mudar visibilidade
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(columnVisibility));
    } catch { /* ignore */ }
  }, [columnVisibility, storageKey]);

  const resetVisibility = useCallback(() => {
    const def = buildDefault();
    setColumnVisibility(def);
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
  }, [buildDefault, storageKey]);

  return { columnVisibility, setColumnVisibility, resetVisibility };
}
