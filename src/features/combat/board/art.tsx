import { memo } from 'react';

// What is drawn on the board: the stones over the lanes, the light each throws across its lane's head, and the seal
// engraved on a card. All plain SVG worked out from a few numbers, in the colours of the theme (--ec, the lane's; --st,
// its stone's; --el, the element's).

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
const claw = (deg: number, r: number) => {
  const [a, b, c] = [at(deg - 9, r), at(deg, r - 9), at(deg + 9, r)];
  return `M${[a, b, c].map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}Z`;
};
const claws = (degs: number[], r: number) => degs.map(g => claw(g, r)).join('');
const STONES: Record<string, { f: Facet[]; rim: string; claws: string }> = {
  action: {
    f: cut(8, 27, 27, 15),
    rim: 'M0-30A30 30 0 0 1 0 30A30 30 0 0 1 0-30Z',
    claws: claws([45, 135, 225, 315], 33),
  },
  bonus: { f: cut(3, 33, 33, 13), rim: 'M0-37L32 18.500L-32 18.500Z', claws: claws([0, 120, 240], 40) },
  reaction: { f: cut(4, 23, 30, 13), rim: 'M0-34L26 0L0 34L-26 0Z', claws: claws([0, 180], 38) + claws([90, 270], 30) },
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
        <path className="st-claw" d={s.claws} />
        <path className="st-spark" d="M-9-19Q-8-12-1-11-8-10-9-3-10-10-17-11-10-12-9-19Z" />
      </svg>
    </span>
  );
});

// ----- The light a stone throws -----
// Across the head of its lane, a mosaic of its own cut: octagons, triangles, lozenges. Bright beside the stone, gone
// before the far edge, and dark while the stone is spent.
const [CAST_W, CAST_H] = [760, 80];
const CAST_X = 48;
function mosaic(kind: string) {
  const tiles: P[][] = [];
  if (kind === 'bonus') {
    const [w, h] = [34, 30];
    for (let j = 0; j * h < CAST_H; j++)
      for (let i = -1; i * (w / 2) < CAST_W; i++) {
        const x = i * (w / 2) - 3;
        const up = (i + j) % 2 === 0;
        const [a, b] = up ? [(j + 1) * h, j * h] : [j * h, (j + 1) * h];
        tiles.push([
          [x, a],
          [x + w, a],
          [x + w / 2, b],
        ]);
      }
  } else if (kind === 'reaction') {
    const [w, h] = [28, 40];
    for (let j = -1; j * (h / 2) < CAST_H; j++)
      for (let i = -1; i * w < CAST_W; i++) {
        const [x, y] = [i * w + (j & 1 ? w / 2 : 0) + 6, j * (h / 2)];
        tiles.push([
          [x, y],
          [x + w / 2, y + h / 2],
          [x, y + h],
          [x - w / 2, y + h / 2],
        ]);
      }
  } else {
    const [s, c] = [38, 11];
    for (let j = -1; j * s < CAST_H; j++)
      for (let i = -1; i * s < CAST_W; i++) {
        const [x, y] = [i * s + 10, j * s + 8];
        tiles.push(
          [
            [x + c, y],
            [x + s - c, y],
            [x + s, y + c],
            [x + s, y + s - c],
            [x + s - c, y + s],
            [x + c, y + s],
            [x, y + s - c],
            [x, y + c],
          ],
          [
            [x, y - c],
            [x + c, y],
            [x, y + c],
            [x - c, y],
          ],
        );
      }
  }
  // Seven strengths of light, one path each.
  const out = Array.from({ length: 7 }, () => '');
  for (const t of tiles) {
    const x = t.reduce((n, p) => n + p[0], 0) / t.length;
    const y = t.reduce((n, p) => n + p[1], 0) / t.length;
    const off = Math.hypot(x - CAST_X, y - CAST_H / 2);
    if (off < 33) continue; // the stone's own place
    const own = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) ** 2;
    const light = Math.exp(-(((x - CAST_X) / 330) ** 2)) * (0.2 + 0.8 * own) * 7.6;
    // Hushed where the lane's name is written; it plays again beyond it.
    const k = Math.floor(Math.min(light, x < 78 ? 5.5 : x < 280 ? 2.4 : 4.4));
    // a hair's breadth between them, as between set stones
    if (k > 0)
      out[k] +=
        `M${t.map(p => `${(x + (p[0] - x) * 0.93).toFixed(1)} ${(y + (p[1] - y) * 0.93).toFixed(1)}`).join('L')}Z`;
  }
  return out;
}
const CAST: Record<string, string[]> = {};
export const Cast = memo(({ kind }: { kind: string }) => {
  CAST[kind] ??= mosaic(kind);
  return (
    <span className="cast" aria-hidden="true">
      <svg viewBox={`0 0 ${CAST_W} ${CAST_H}`} width={`${CAST_W / 16}rem`} height={`${CAST_H / 16}rem`}>
        {CAST[kind].map((d, i) => (d ? <path key={i} d={d} opacity={(i / 6) ** 1.25} /> : null))}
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
