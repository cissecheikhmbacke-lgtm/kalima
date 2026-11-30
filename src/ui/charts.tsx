/*
  charts.tsx: three small inline-SVG charts for the class report. No chart library:
  the data is tiny and the shapes are simple.

    StackedBars   hints per exercise, split by level (one blue ramp, light → night = level)
    BarList       top mistakes (single series, night)
    Columns       quiz score distribution (single series, grey)

  Rules followed (dataviz skill): one axis, thin marks with 4px rounded ends, a 2px surface
  gap between stacked segments, legend for the 3 levels, values as text in text colors,
  a hover tooltip on every mark, and a table view for each chart.
*/
import { useState, type ReactNode } from 'react';

// Design section 7: charts in blue, night and grey. Level 1 is the lightest help.
export const LEVEL_COLORS = ['#9EC3F8', '#1877F2', '#0A1628'];

type Tip = { x: number; y: number; text: string } | null;

function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const on = (text: string) => ({
    onMouseMove: (e: React.MouseEvent) => {
      const box = (e.currentTarget as Element).closest('.chart')!.getBoundingClientRect();
      setTip({ x: e.clientX - box.left, y: e.clientY - box.top, text });
    },
    onMouseLeave: () => setTip(null),
  });
  const node = tip ? (
    <div className="chart__tip" style={{ left: tip.x + 12, top: tip.y - 8 }} role="tooltip">
      {tip.text}
    </div>
  ) : null;
  return { on, node };
}

export function ChartFrame({ title, sub, children, table, legend }: { title: string; sub?: string; children: ReactNode; table: ReactNode; legend?: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="chart">
      <figcaption className="chart__head">
        <div>
          <div className="chart__title">{title}</div>
          {sub && <div className="tiny muted">{sub}</div>}
        </div>
        <button type="button" className="chart__toggle" aria-pressed={asTable} onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Chart' : 'Table'}
        </button>
      </figcaption>
      {legend && !asTable && <div className="chart__legend">{legend}</div>}
      {asTable ? <div className="chart__table">{table}</div> : children}
    </figure>
  );
}

export function StackedBars({ rows }: { rows: Array<{ label: string; values: number[] }> }) {
  const { on, node } = useTip();
  const max = Math.max(1, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  return (
    <div className="hbars">
      {rows.map((r) => {
        const total = r.values.reduce((a, b) => a + b, 0);
        return (
          <div key={r.label} className="hbars__row">
            <div className="hbars__label">{r.label}</div>
            <div className="hbars__track">
              <div className="hbars__bar" style={{ width: `${(total / max) * 100}%` }}>
                {r.values.map((v, i) =>
                  v ? (
                    <div key={i} className="hbars__seg" style={{ flexGrow: v, background: LEVEL_COLORS[i] }} {...on(`${r.label} · level ${i + 1}: ${v} hint${v > 1 ? 's' : ''}`)} />
                  ) : null,
                )}
              </div>
              <span className="hbars__value">{total}</span>
            </div>
          </div>
        );
      })}
      {node}
    </div>
  );
}

export function BarList({ rows, color = 'var(--night)' }: { rows: Array<{ label: string; sub?: string; value: number }>; color?: string }) {
  const { on, node } = useTip();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.label} className="hbars__row hbars__row--stack">
          <div className="hbars__label">
            {r.label}
            {r.sub && <span className="tiny muted"> · {r.sub}</span>}
          </div>
          <div className="hbars__track">
            <div className="hbars__bar" style={{ width: `${(r.value / max) * 100}%` }}>
              <div className="hbars__seg" style={{ flexGrow: 1, background: color }} {...on(`${r.value} time${r.value > 1 ? 's' : ''}`)} />
            </div>
            <span className="hbars__value">{r.value}</span>
          </div>
        </div>
      ))}
      {node}
    </div>
  );
}

export function Columns({ values, labels, color = 'var(--ink-3)', unit }: { values: number[]; labels: string[]; color?: string; unit: string }) {
  const { on, node } = useTip();
  const max = Math.max(1, ...values);
  const W = 420,
    H = 150,
    gap = 10,
    bw = (W - gap * (values.length - 1)) / values.length;
  return (
    <div className="cols">
      <svg viewBox={`0 0 ${W} ${H + 24}`} width="100%" role="img" aria-label={`Distribution: ${values.map((v, i) => `${labels[i]}: ${v}`).join(', ')}`}>
        <line x1={0} x2={W} y1={H} y2={H} stroke="var(--line-strong)" strokeWidth={1} />
        {values.map((v, i) => {
          const h = (v / max) * (H - 20);
          const x = i * (bw + gap);
          return (
            <g key={i}>
              <rect x={x} y={0} width={bw} height={H} fill="transparent" {...on(`${labels[i]}: ${v} ${unit}${v === 1 ? '' : 's'}`)} />
              {v > 0 && <path d={roundedTop(x, H - h, bw, h, 4)} fill={color} pointerEvents="none" />}
              {v > 0 && (
                <text x={x + bw / 2} y={H - h - 6} textAnchor="middle" fontSize={12} fill="var(--ink-soft)" pointerEvents="none">
                  {v}
                </text>
              )}
              <text x={x + bw / 2} y={H + 17} textAnchor="middle" fontSize={12} fill="var(--ink-soft)">
                {labels[i]}
              </text>
            </g>
          );
        })}
      </svg>
      {node}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export function LevelLegend() {
  return (
    <>
      {['Level 1', 'Level 2', 'Level 3'].map((l, i) => (
        <span key={l} className="legend-item">
          <span className="legend-swatch" style={{ background: LEVEL_COLORS[i] }} />
          {l}
        </span>
      ))}
    </>
  );
}
