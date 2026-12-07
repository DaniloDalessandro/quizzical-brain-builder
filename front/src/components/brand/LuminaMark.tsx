/**
 * Marca da Lumina (estrela de 6 pontas) reproduzida a partir do pacote
 * oficial da marca (Drive > ARTES > LUMINA > pacote > svg).
 *
 * Cores oficiais:
 *   azul  #1442C8 (fundo claro) / #3D7BFF (fundo escuro)
 *   cinza #6E7480 (fundo claro) / #8A9099 (fundo escuro)
 *   tinta #0F1B3D
 *
 * Regras da marca: nao girar, nao inclinar, nao trocar cores,
 * sem sombra ou brilho. Abaixo de 24px usar a reducao de 3 pontas.
 */

export const LUMINA_COLORS = {
  blue: '#1442C8',
  blueOnDark: '#3D7BFF',
  gray: '#6E7480',
  grayOnDark: '#8A9099',
  ink: '#0F1B3D',
} as const;

type Variant = 'light' | 'dark' | 'mono-white' | 'mono-ink';

const SHORT_PETAL = 'M100 34 L113 94.4 L100 104 L87 94.4 Z';
const LONG_PETAL = 'M100 14 L116 92 L100 104 L84 92 Z';

function palette(variant: Variant) {
  switch (variant) {
    case 'dark':
      return { short: LUMINA_COLORS.grayOnDark, long: LUMINA_COLORS.blueOnDark };
    case 'mono-white':
      return { short: '#FFFFFF', long: '#FFFFFF' };
    case 'mono-ink':
      return { short: LUMINA_COLORS.ink, long: LUMINA_COLORS.ink };
    default:
      return { short: LUMINA_COLORS.gray, long: LUMINA_COLORS.blue };
  }
}

export function LuminaMark({
  variant = 'light',
  className,
  title = 'Lumina',
}: {
  variant?: Variant;
  className?: string;
  title?: string;
}) {
  const c = palette(variant);
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label={title}>
      <g fill={c.short}>
        <path d={SHORT_PETAL} />
        <path transform="rotate(120 100 100)" d={SHORT_PETAL} />
        <path transform="rotate(240 100 100)" d={SHORT_PETAL} />
      </g>
      <g fill={c.long}>
        <path transform="rotate(60 100 100)" d={LONG_PETAL} />
        <path transform="rotate(180 100 100)" d={LONG_PETAL} />
        <path transform="rotate(300 100 100)" d={LONG_PETAL} />
      </g>
    </svg>
  );
}

/** Assinatura horizontal (marca + nome), versao para fundo escuro. */
export function LuminaSignature({
  descriptor = 'TECNOLOGIA',
  className,
}: {
  descriptor?: string;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3 ${className ?? ''}`}>
      <LuminaMark variant="dark" className="h-12 w-12 shrink-0" />
      <div className="leading-none">
        <div className="text-2xl font-extrabold tracking-[0.16em] text-white">LUMINA</div>
        <div className="mt-1.5 text-[10px] font-medium tracking-[0.32em] text-[#A8AEBD]">
          {descriptor}
        </div>
      </div>
    </div>
  );
}
