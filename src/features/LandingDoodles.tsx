/*
  LandingDoodles.tsx: the faint handwriting around the hero (landing.css, .lp-doodle).
  Every subject, not only maths: chemistry (a semi-developed and a developed formula of
  ethanol, a benzene ring, photosynthesis), physics, university maths and probability.

  The items sit inside the hero column but outside its box (right/left: calc(100% + n)),
  so they can never land behind the text whatever the width. Each one drifts a few pixels,
  slowly and in alternate directions; nothing moves under prefers-reduced-motion.
  Below 1100 px only the four "corner" items stay, small, in the hero's top and bottom
  padding (the ones beside the text would overlap it).
*/
import type { CSSProperties, ReactNode } from 'react';

type Item = { id: string; node: ReactNode; dur: number; dx: number; dy: number; corner?: boolean; wide?: boolean };

/** Ethanol, developed: every bond drawn. */
function Ethanol() {
  const H = (x: number, y: number) => (
    <text x={x} y={y} textAnchor="middle">
      H
    </text>
  );
  return (
    <svg width="176" height="96" viewBox="0 0 176 96" aria-hidden>
      <g fontSize="20" fill="currentColor" style={{ fontFamily: 'var(--font-hand)' }}>
        {H(10, 55)}
        <text x="52" y="55" textAnchor="middle">
          C
        </text>
        <text x="96" y="55" textAnchor="middle">
          C
        </text>
        <text x="138" y="55" textAnchor="middle">
          O
        </text>
        {H(168, 55)}
        {H(52, 15)}
        {H(96, 15)}
        {H(52, 94)}
        {H(96, 94)}
      </g>
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d="M19 48h24M61 48h26M105 48h24M147 48h13" />
        <path d="M52 20v14M96 20v14M52 60v16M96 60v16" />
      </g>
    </svg>
  );
}

/** Benzene: a hexagon with its inner circle. */
function Benzene() {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(42 + 34 * Math.cos(a)).toFixed(1)},${(42 + 34 * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden>
      <polygon points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="42" cy="42" r="19" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

const ITEMS: Item[] = [
  { id: 'd1', node: 'CH₃–CH₂–OH', dur: 8, dx: 4, dy: -3, wide: true },
  { id: 'd2', node: <Ethanol />, dur: 10, dx: -3, dy: 4, wide: true },
  { id: 'd3', node: <Benzene />, dur: 9, dx: 3, dy: 3, corner: true },
  { id: 'd4', node: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂', dur: 7, dx: -4, dy: 2, wide: true },
  { id: 'd5', node: 'F = m·a', dur: 6, dx: 3, dy: -4, corner: true },
  { id: 'd6', node: 'E = mc²', dur: 8.5, dx: -3, dy: -3, corner: true },
  { id: 'd7', node: 'PV = nRT', dur: 7.5, dx: 4, dy: 3 },
  { id: 'd8', node: '∫₀¹ x² dx', dur: 9.5, dx: -4, dy: 3 },
  { id: 'd9', node: 'lim x→0 sin x / x = 1', dur: 6.5, dx: 3, dy: -2, wide: true },
  { id: 'd10', node: 'P(A∩B)', dur: 10, dx: -3, dy: 4, corner: true },
];

export function Doodles() {
  return (
    <div className="lp-doodles" aria-hidden data-testid="hero-doodles">
      {ITEMS.map((it) => (
        <span
          key={it.id}
          className={`lp-doodle lp-doodle--${it.id}${it.corner ? ' is-corner' : ''}${it.wide ? ' is-wide' : ''}`}
          style={{ '--dur': `${it.dur}s`, '--dx': `${it.dx}px`, '--dy': `${it.dy}px` } as CSSProperties}
        >
          {it.node}
        </span>
      ))}
    </div>
  );
}
