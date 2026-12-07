'use client';

/**
 * Banner discreto exibido apenas no ambiente de homologacao.
 * Controlado por NEXT_PUBLIC_ENV=homologation — nunca aparece em producao.
 */
export function HmlBanner() {
  if (process.env.NEXT_PUBLIC_ENV !== 'homologation') return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        background: '#f59e0b',
        color: '#1c1917',
        textAlign: 'center',
        fontSize: '11px',
        fontWeight: 600,
        letterSpacing: '0.08em',
        padding: '4px 8px',
        pointerEvents: 'none',
      }}
    >
      AMBIENTE DE HOMOLOGACAO — dados nao refletem producao
    </div>
  );
}
