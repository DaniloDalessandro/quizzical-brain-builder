'use client';

import { BookLoader } from './BookLoader';

/**
 * Full-screen loader for the initial app auth check.
 * Replaces the blank screen shown when (protected)/layout.tsx
 * is waiting for useAuth() to resolve.
 */
export function AppLoader() {
  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-background"
      aria-label="Carregando aplicação"
    >
      <div className="flex flex-col items-center gap-10">
        {/* Brand mark */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-[0_4px_14px_rgba(124,58,237,0.35)]">
            <span className="text-white font-black text-base tracking-tight select-none">N</span>
          </div>
          <span className="text-xl font-black tracking-tight text-foreground select-none">
            NexusIA
          </span>
        </div>

        {/* Book loader */}
        <BookLoader context="auth" />
      </div>
    </div>
  );
}
