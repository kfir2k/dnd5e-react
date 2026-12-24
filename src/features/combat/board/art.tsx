import { memo } from 'react';

// What is drawn on the board: the stones over the lanes, and the seal engraved on a card. Both are plain SVG worked out
// from a few numbers, in the colours of the theme (--ec, the lane's; --el, the element's).

type P = [number, number];
interface Facet {
  d: string;
  /** How much light it catches, -1 … 1. */
  l: number;
  /** Which way it flies when the stone breaks. */
  x: number;
  y: number;
  r: number;
}
const at = (deg: number, rx: number, ry = rx): P => [
  Math.sin((deg * Math.PI) / 180) * rx,
  -Math.cos((deg * Math.PI) / 180) * ry,
];

/** A cut stone: a table in the middle, a ring of facets round it. */
function cut(n: number, rx: number, ry: number, table: number, turn = 0): Facet[] {
  const step = 360 / n;
  const outer = Array.from({ length: n }, (_, i) => at(turn + i * step, rx, ry));
  const inner = Array.from({ length: n }, (_, i) => at(turn + (i + 0.5) * step, table * (rx / ry), table));
  const facet = (pts: P[], flat = 0): Facet => {
    const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const len = Math.hypot(x, y) || 1;
    return {
      d: `M${pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}Z`,
      // The light comes from above, a little to one side.
      l: flat || (-0.45 * x - 0.9 * y) / len,
      x: (x / len) * 26,
      y: (y / len) * 26 + 6,
      r: ((x * 7 + y * 13) % 120) - 60,
    };
  };
  const out: Facet[] = [];
  for (let i = 0; i < n; i++) {
    const prev = inner[(i + n - 1) % n];
    out.push(facet([outer[i], prev, inner[i]]), facet([outer[i], inner[i], outer[(i + 1) % n]]));
  }
  out.push(facet(inner, 0.35));
  return out;
}
/** A round emerald, a three-cornered topaz, a ruby lozenge: the shape says it, not only the colour. */
const STONES: Record<string, { f: Facet[]; rim: string }> = {
  action: { f: cut(8, 27, 27, 15), rim: 'M0-30A30 30 0 0 1 0 30A30 30 0 0 1 0-30Z' },
  bonus: { f: cut(3, 33, 33, 13), rim: 'M0-37L32 18.500L-32 18.500Z' },
  reaction: { f: cut(4, 23, 30, 13), rim: 'M0-34L26 0L0 34L-26 0Z' },
};

export const Stone = memo(({ kind, spent = false }: { kind: string; spent?: boolean }) => {
  const s = STONES[kind];
  if (!s) return null;
  return (
    <span className={`stone st-${kind}${spent ? ' spent' : ''}`} aria-hidden="true">
      <svg viewBox="-40 -40 80 80">
        <path className="st-rim" d={s.rim} />
        {s.f.map((f, i) => (
          <path
            key={i}
            className={f.l >= 0 ? 'st-f up' : 'st-f'}
            d={f.d}
            style={{
              '--l': `${Math.round(Math.abs(f.l) * 62)}%`,
              '--x': `${f.x.toFixed(1)}px`,
              '--y': `${f.y.toFixed(1)}px`,
              '--r': `${f.r.toFixed(0)}deg`,
            }}
          />
        ))}
      </svg>
    </span>
  );
});

/** The same three shapes, small and flat, for a step of the plan or a line of text. */
export const Mark = ({ kind, children }: { kind: string; children?: React.ReactNode }) => (
  <span className={`bmark m-${kind}`} aria-hidden={children == null ? true : undefined}>
    <svg viewBox="-40 -40 80 80" aria-hidden="true">
      <path d={STONES[kind]?.rim || 'M-28-28H28V28H-28Z'} />
    </svg>
    {children != null ? <b>{children}</b> : null}
  </span>
);

// ----- The seal on a card -----
/** The same name always gives the same number. */
function seed(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** Waves wound round a ring and laid over each other a little further on each time, as on an engraved banknote. */
function rosette(waves: number, strands: number, r: number, swing: number) {
  let d = '';
  const N = 180;
  for (let k = 0; k < strands; k++) {
    const shift = (k * 2 * Math.PI) / strands;
    for (let i = 0; i <= N; i++) {
      const a = (i * 2 * Math.PI) / N;
      const q = r + swing * Math.sin(waves * a + shift);
      d += `${i ? 'L' : 'M'}${(Math.cos(a) * q).toFixed(1)} ${(Math.sin(a) * q).toFixed(1)}`;
    }
  }
  return d;
}
/** Every action has a seal of its own, engraved from its name. A spell's has one ring for each of its levels. */
export const Seal = memo(({ name, level = 0 }: { name: string; level?: number }) => {
  const h = seed(name);
  const outer = rosette(8 + (h % 7), 6 + ((h >> 4) % 3), 116, 21);
  const inner = rosette(5 + ((h >> 8) % 6), 5 + ((h >> 12) % 3), 68, 14);
  return (
    <svg className="seal" viewBox="-190 -190 380 380" aria-hidden="true">
      <g>
        <path d={outer} />
        {Array.from({ length: level }, (_, i) => (
          <circle key={i} r={144 + i * 5} />
        ))}
      </g>
      <g className="back">
        <path d={inner} />
      </g>
    </svg>
  );
});
