import { useId } from 'react';

/* Prof. Tito Gabarito: o professor de IA que assina a análise de desempenho.
 * O desenho fica descrito uma vez só (TITO_FUNDO, TITO_CORPO, TITO_ROSTO) e é usado na tela
 * (ProfessorTitoAvatar, SVG comum) e no PDF (DesempenhoPDF, com os
 * componentes Svg do @react-pdf/renderer). viewBox 0 0 240 240.
 */

export const PROFESSOR_NOME = 'Prof. Tito Gabarito';

type Attrs = Record<string, string | number>;
export interface TitoShape { t: 'circle' | 'rect' | 'ellipse' | 'path' | 'line' | 'polyline'; a: Attrs }

/** Círculo de fundo; também recorta o paletó para ele não sair do avatar. */
export const TITO_CLIP = { cx: 120, cy: 120, r: 116 };

/* Três camadas, na ordem de desenho: fundo, corpo (recortado pelo círculo) e rosto. */
export const TITO_FUNDO: TitoShape[] = [
  // fundo e quadro
  { t: 'circle', a: { ...TITO_CLIP, fill: '#dbeafe' } },
  { t: 'rect', a: { x: 26, y: 70, width: 188, height: 112, rx: 6, fill: '#b8b2a7' } },
  { t: 'rect', a: { x: 32, y: 76, width: 176, height: 100, rx: 3, fill: '#2f6f57' } },
  { t: 'path', a: { d: 'M46 112 L56 94 L66 112 Z', fill: 'none', stroke: '#e8f5ee', strokeWidth: 2.5, strokeLinejoin: 'round' } },
  { t: 'path', a: { d: 'M74 104 H100 M46 122 H96', stroke: '#e8f5ee', strokeWidth: 2.5, strokeLinecap: 'round' } },
  { t: 'polyline', a: { points: '166,96 173,104 188,86', fill: 'none', stroke: '#e8f5ee', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } },
  { t: 'rect', a: { x: 22, y: 180, width: 196, height: 8, rx: 2, fill: '#a0673a' } },
  // ponteiro
  { t: 'line', a: { x1: 168, y1: 150, x2: 206, y2: 62, stroke: '#e0a63a', strokeWidth: 5, strokeLinecap: 'round' } },
];

export const TITO_CORPO: TitoShape[] = [
  // paletó, camisa, gravata e braço
  { t: 'path', a: { d: 'M58 240 C58 186 80 166 120 162 C160 166 182 186 182 240 Z', fill: '#1e3a6e' } },
  { t: 'path', a: { d: 'M104 164 L120 196 L136 164 Z', fill: '#ffffff' } },
  { t: 'path', a: { d: 'M115 170 L125 170 L123 178 L128 206 L120 216 L112 206 L117 178 Z', fill: '#dc2626' } },
  { t: 'path', a: { d: 'M104 164 L94 176 L112 214 L118 196 Z', fill: '#2a4d8f' } },
  { t: 'path', a: { d: 'M136 164 L146 176 L128 214 L122 196 Z', fill: '#2a4d8f' } },
  { t: 'circle', a: { cx: 131, cy: 222, r: 2.4, fill: '#c9a24a' } },
  { t: 'path', a: { d: 'M168 178 C176 168 178 160 172 150', stroke: '#1e3a6e', strokeWidth: 18, strokeLinecap: 'round', fill: 'none' } },
  { t: 'circle', a: { cx: 170, cy: 148, r: 10, fill: '#f6c9a0' } },
];

export const TITO_ROSTO: TitoShape[] = [
  // cabeça
  { t: 'rect', a: { x: 110, y: 146, width: 20, height: 20, rx: 6, fill: '#efb88c' } },
  { t: 'ellipse', a: { cx: 82, cy: 116, rx: 9, ry: 12, fill: '#efb88c' } },
  { t: 'ellipse', a: { cx: 158, cy: 116, rx: 9, ry: 12, fill: '#efb88c' } },
  { t: 'ellipse', a: { cx: 120, cy: 114, rx: 38, ry: 42, fill: '#f6c9a0' } },
  { t: 'path', a: { d: 'M82 112 C78 76 100 62 124 64 C150 66 164 84 158 112 C154 96 146 88 136 86 C124 94 104 96 90 92 C86 98 84 104 82 112 Z', fill: '#7a4a22' } },
  { t: 'path', a: { d: 'M124 64 C132 54 146 54 150 62 C142 60 134 62 130 68 Z', fill: '#7a4a22' } },
  { t: 'path', a: { d: 'M95 98 Q104 93 112 98 M128 98 Q136 93 145 98', stroke: '#5a3415', strokeWidth: 3.5, strokeLinecap: 'round', fill: 'none' } },
  // óculos e olhos
  { t: 'circle', a: { cx: 104, cy: 112, r: 13, fill: '#ffffff', fillOpacity: 0.35, stroke: '#3a2a1c', strokeWidth: 3 } },
  { t: 'circle', a: { cx: 136, cy: 112, r: 13, fill: '#ffffff', fillOpacity: 0.35, stroke: '#3a2a1c', strokeWidth: 3 } },
  { t: 'path', a: { d: 'M117 112 Q120 109 123 112', stroke: '#3a2a1c', strokeWidth: 3, fill: 'none' } },
  { t: 'circle', a: { cx: 104, cy: 113, r: 4.2, fill: '#1e1e26' } },
  { t: 'circle', a: { cx: 136, cy: 113, r: 4.2, fill: '#1e1e26' } },
  { t: 'circle', a: { cx: 105.5, cy: 111.5, r: 1.3, fill: '#ffffff' } },
  { t: 'circle', a: { cx: 137.5, cy: 111.5, r: 1.3, fill: '#ffffff' } },
  // nariz e sorriso
  { t: 'path', a: { d: 'M120 118 Q116 128 121 129', stroke: '#d99a6c', strokeWidth: 2.5, fill: 'none', strokeLinecap: 'round' } },
  { t: 'path', a: { d: 'M104 134 Q120 152 136 134 Z', fill: '#9b1c2a' } },
  { t: 'path', a: { d: 'M107 135 Q120 142 133 135 Z', fill: '#ffffff' } },
  { t: 'path', a: { d: 'M112 144 Q120 149 128 144 Q120 140 112 144 Z', fill: '#f07a8a' } },
];

/** Avatar do professor para as telas (SVG comum). */
export function ProfessorTitoAvatar({ size = 40, className }: { size?: number; className?: string }) {
  const clipId = `tito-${useId().replace(/:/g, '')}`;
  const render = (sh: TitoShape, i: number) => {
    const Tag = sh.t;
    return <Tag key={i} {...sh.a} />;
  };
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} className={className} role="img" aria-label={PROFESSOR_NOME} style={{ flexShrink: 0, display: 'block' }}>
      <defs><clipPath id={clipId}><circle {...TITO_CLIP} /></clipPath></defs>
      {TITO_FUNDO.map(render)}
      <g clipPath={`url(#${clipId})`}>{TITO_CORPO.map(render)}</g>
      {TITO_ROSTO.map(render)}
    </svg>
  );
}
