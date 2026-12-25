import type { SVGProps } from 'react';

/*
 * Restrained geometric line-work, drawn at 1px in currentColor. Size and opacity come from CSS
 * (`.hl-ornament`), so the same shapes work in every theme. Decorative: hidden from screen readers.
 */

type P = SVGProps<SVGSVGElement>;
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1,
  vectorEffect: 'non-scaling-stroke',
  'aria-hidden': true,
  focusable: false,
} as const;

/** 8-point star (two overlapping squares) centred at (cx, cy) with radius r. */
function star(cx: number, cy: number, r: number) {
  const pts = (rot: number) =>
    [0, 1, 2, 3]
      .map((i) => {
        const a = rot + (i * Math.PI) / 2;
        return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
      })
      .join(' ');
  return [pts(Math.PI / 4), pts(0)];
}

/** Unwan-style header band: a row of interlaced 8-point stars between two rules. */
export function HeaderBand(props: P) {
  const stars = Array.from({ length: 12 }, (_, i) => star(20 + i * 40, 20, 13));
  return (
    <svg
      viewBox="0 0 480 40"
      preserveAspectRatio="xMidYMid slice"
      className="hl-ornament hl-ornament--band"
      {...base}
      {...props}
    >
      <line x1="0" y1="2" x2="480" y2="2" />
      <line x1="0" y1="38" x2="480" y2="38" />
      {stars.map(([a, b], i) => (
        <g key={i}>
          <polygon points={a} />
          <polygon points={b} />
          <circle cx={20 + i * 40} cy="20" r="4" />
        </g>
      ))}
    </svg>
  );
}

/** Chapter divider: rules either side of a small star. */
export function Divider(props: P) {
  const [a, b] = star(60, 8, 6);
  return (
    <svg
      viewBox="0 0 120 16"
      className="hl-ornament hl-ornament--divider"
      role="separator"
      {...base}
      {...props}
    >
      <line x1="0" y1="8" x2="48" y2="8" />
      <polygon points={a} />
      <polygon points={b} />
      <line x1="72" y1="8" x2="120" y2="8" />
    </svg>
  );
}

/** Shamsa rosette, used as the bookmark marker and in empty states. */
export function Rosette(props: P) {
  const rings = [22, 15];
  const petals = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    return `M ${32 + 8 * Math.cos(a)} ${32 + 8 * Math.sin(a)} L ${32 + 28 * Math.cos(a + Math.PI / 16)} ${32 + 28 * Math.sin(a + Math.PI / 16)}`;
  });
  const [a, b] = star(32, 32, 15);
  return (
    <svg viewBox="0 0 64 64" className="hl-ornament hl-ornament--rosette" {...base} {...props}>
      {rings.map((r) => (
        <circle key={r} cx="32" cy="32" r={r} />
      ))}
      <circle cx="32" cy="32" r="29" strokeDasharray="2 3" />
      <polygon points={a} />
      <polygon points={b} />
      {petals.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export { GRAIN_URL } from './tokens.js';
