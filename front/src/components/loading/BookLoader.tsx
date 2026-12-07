'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/* ─── Types ──────────────────────────────────────────────────────────────── */

export type LoaderContext =
  | 'auth'
  | 'study'
  | 'analytics'
  | 'profile'
  | 'admin'
  | 'default';

const MESSAGES: Record<LoaderContext, string[]> = {
  auth:      ['Verificando credenciais…', 'Preparando seu perfil…', 'Carregando dados…'],
  study:     ['Carregando questões…', 'Preparando simulado…', 'Organizando conteúdo…', 'Montando seu simulado…', 'Buscando informações…'],
  analytics: ['Calculando desempenho…', 'Gerando estatísticas…', 'Analisando resultados…', 'Processando dados…', 'Quase pronto…'],
  profile:   ['Carregando perfil…', 'Buscando informações…', 'Preparando seus dados…'],
  admin:     ['Carregando painel…', 'Buscando dados do sistema…', 'Verificando permissões…'],
  default:   ['Preparando sua experiência…', 'Carregando…', 'Organizando conteúdo…', 'Quase pronto…'],
};

/* Progress schedule: [delay_ms, target_%] */
const PROGRESS_SCHEDULE: [number, number][] = [
  [400,   18],
  [1100,  34],
  [2200,  51],
  [3600,  65],
  [5200,  76],
  [7500,  87],
  [10500, 93],
];

/* ─── Component ──────────────────────────────────────────────────────────── */

interface BookLoaderProps {
  context?: LoaderContext;
  /** Override the cycling message with a fixed one */
  message?: string;
  className?: string;
}

export function BookLoader({ context = 'default', message, className }: BookLoaderProps) {
  const [progress, setProgress] = useState(5);
  const [msgIdx,   setMsgIdx]   = useState(0);
  const msgs = MESSAGES[context];

  /* simulate progress */
  useEffect(() => {
    const ids: ReturnType<typeof setTimeout>[] = [];
    PROGRESS_SCHEDULE.forEach(([delay, target]) => {
      ids.push(setTimeout(() => setProgress(target), delay));
    });
    return () => ids.forEach(clearTimeout);
  }, []);

  /* cycle messages */
  useEffect(() => {
    const id = setInterval(() => setMsgIdx(i => (i + 1) % msgs.length), 2400);
    return () => clearInterval(id);
  }, [msgs.length]);

  return (
    <>
      {/* Custom keyframes injected once per render tree */}
      <style>{`
        @keyframes bk-page-turn {
          0%   { transform: rotateY(0deg);    opacity: 1; }
          38%  { transform: rotateY(-90deg);  opacity: 1; }
          68%  { transform: rotateY(-180deg); opacity: 1; }
          82%  { transform: rotateY(-180deg); opacity: 0; }
          98%  { transform: rotateY(0deg);    opacity: 0; }
          100% { transform: rotateY(0deg);    opacity: 1; }
        }
        @keyframes bk-msg-swap {
          0%, 85%, 100% { opacity: 1;   transform: translateY(0); }
          40%, 60%      { opacity: 0;   transform: translateY(-4px); }
        }
        @keyframes bk-shimmer {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(250%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .bk-page, .bk-shimmer-bar { animation: none !important; }
        }
      `}</style>

      <div
        className={cn('flex flex-col items-center gap-5', className)}
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label={message ?? msgs[msgIdx]}
      >
        {/* ── Book ── */}
        <div style={{ perspective: 700 }} className="relative">
          <div className="flex items-end gap-0">

            {/* Left page - "already read" / received pages */}
            <div
              className="relative rounded-l-[3px] bg-white overflow-hidden"
              style={{
                width: 58,
                height: 74,
                border: '1.5px solid #e2e8f0',
                borderRight: 'none',
                boxShadow: 'inset -6px 0 10px rgba(0,0,0,0.035)',
              }}
            >
              {/* Simulated text lines */}
              {[72, 58, 68, 52, 64, 48].map((w, i) => (
                <div
                  key={i}
                  className="absolute h-[3px] rounded-full bg-slate-100"
                  style={{ top: 10 + i * 10, left: 8, width: `${w}%` }}
                />
              ))}
              {/* Gradient to suggest depth near spine */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-violet-50/40 pointer-events-none" />
            </div>

            {/* Spine */}
            <div
              style={{
                width: 6,
                height: 78,
                background: 'linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%)',
                borderRadius: 2,
                zIndex: 20,
                flexShrink: 0,
                boxShadow: '0 0 8px rgba(124,58,237,0.35)',
              }}
            />

            {/* Right page - "to be read" / source */}
            <div
              className="relative rounded-r-[3px] bg-white overflow-hidden"
              style={{
                width: 58,
                height: 74,
                border: '1.5px solid #e2e8f0',
                borderLeft: 'none',
                boxShadow: 'inset 6px 0 10px rgba(0,0,0,0.035)',
              }}
            >
              {/* Simulated text lines */}
              {[68, 62, 72, 54, 66, 50].map((w, i) => (
                <div
                  key={i}
                  className="absolute h-[3px] rounded-full bg-slate-100"
                  style={{ top: 10 + i * 10, left: 8, width: `${w}%` }}
                />
              ))}

              {/* Shimmer overlay suggesting content loading */}
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div
                  className="bk-shimmer-bar absolute inset-0"
                  style={{
                    background: 'linear-gradient(90deg, transparent 0%, rgba(124,58,237,0.06) 50%, transparent 100%)',
                    animation: 'bk-shimmer 1.8s ease-in-out infinite',
                  }}
                />
              </div>

              {/* The flipping page */}
              <div
                className="bk-page absolute inset-0 rounded-r-[3px]"
                style={{
                  transformOrigin: 'left center',
                  animation: 'bk-page-turn 2.2s ease-in-out infinite',
                  background: 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 80%, #c4b5fd 100%)',
                  zIndex: 5,
                  backfaceVisibility: 'hidden',
                }}
              >
                {[60, 70, 52, 66, 56, 62].map((w, i) => (
                  <div
                    key={i}
                    className="absolute h-[3px] rounded-full"
                    style={{
                      top: 10 + i * 10,
                      left: 8,
                      width: `${w}%`,
                      background: 'rgba(109,40,217,0.18)',
                    }}
                  />
                ))}
              </div>

              {/* Gradient near spine */}
              <div className="absolute inset-0 bg-gradient-to-l from-transparent via-transparent to-violet-50/40 pointer-events-none" />
            </div>
          </div>

          {/* Book shadow */}
          <div
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 opacity-[0.12]"
            style={{
              width: 126,
              height: 7,
              background: '#7c3aed',
              borderRadius: '50%',
              filter: 'blur(5px)',
            }}
          />
        </div>

        {/* ── Progress + Message ── */}
        <div className="w-48 space-y-2">
          {/* Bar */}
          <div className="h-[3px] bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-700 ease-out"
              style={{
                width: `${progress}%`,
                background: 'linear-gradient(90deg, #7c3aed, #6d28d9)',
              }}
            />
          </div>

          {/* Message + percent */}
          <div className="flex items-center justify-between gap-2">
            <p
              className="text-[11px] text-slate-500 truncate"
              style={{ animation: 'bk-msg-swap 2.4s ease-in-out infinite' }}
            >
              {message ?? msgs[msgIdx]}
            </p>
            <span className="text-[11px] font-mono font-semibold text-slate-400 tabular-nums shrink-0">
              {progress}%
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
