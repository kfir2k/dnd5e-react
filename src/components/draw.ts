// The pencils the drawn places share (scenery.tsx, sceneryStyles.tsx): each returns the d of a path, on a sheet of W by H.
export const W = 1600;
export const H = 900;
export type Rng = () => number;
export const seeded = (s: number): Rng => {
  let a = s;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const n = (v: number) => Math.round(v * 10) / 10;

/** A skyline by midpoint displacement: `rough` near 1 is broken rock, near 0.4 a rolling hill. */
export function heights(r: Rng, y: number, amp: number, rough: number, depth = 6) {
  let p = [y + (r() - 0.5) * amp, y + (r() - 0.5) * amp];
  let a = amp;
  for (let d = 0; d < depth; d++) {
    const q: number[] = [];
    p.forEach((v, i) => {
      if (i) q.push((p[i - 1] + v) / 2 + (r() - 0.5) * a);
      q.push(v);
    });
    p = q;
    a *= rough;
  }
  return p;
}
export const at = (p: number[], x: number) =>
  p[Math.max(0, Math.min(p.length - 1, Math.round((x / W) * (p.length - 1))))];
export const ground = (p: number[], edge = H + 20) =>
  `M-20 ${edge}${p.map((v, i) => `L${n((i / (p.length - 1)) * (W + 40) - 20)} ${n(v)}`).join('')}L${W + 20} ${edge}z`;

export const pine = (x: number, y: number, h: number) => {
  const w = h * 0.2;
  let d = '';
  for (let i = 0; i < 4; i++) {
    const top = y - h + i * h * 0.2;
    const half = w * (0.45 + i * 0.25);
    d += `M${n(x)} ${n(top)}L${n(x + half)} ${n(top + h * 0.34)}L${n(x - half)} ${n(top + h * 0.34)}z`;
  }
  return `${d}M${n(x - 2)} ${n(y - h * 0.1)}h4v${n(h * 0.2)}h-4z`;
};
export const pines = (r: Rng, p: number[], count: number, lo: number, hi: number, from = 0, to = W) =>
  Array.from({ length: count }, () => {
    const x = from + r() * (to - from);
    return pine(x, at(p, x) + 8, lo + r() * (hi - lo));
  }).join('');

/** A tower: battlements, a pointed roof, or an edge where the top has fallen in. */
export function tower(x: number, y: number, w: number, h: number, top: 'crenel' | 'spire' | 'broken') {
  const [l, t] = [x - w / 2, y - h];
  if (top === 'spire')
    return `M${l} ${y}V${t}h${-w * 0.14}L${x} ${n(t - w * 2.1)}L${n(l + w * 1.14)} ${t}h${n(-w * 0.14)}V${y}z`;
  if (top === 'broken')
    return `M${l} ${y}V${t}l${n(w * 0.2)} ${n(w * 0.34)}l${n(w * 0.16)} ${n(-w * 0.12)}l${n(w * 0.26)} ${n(w * 0.72)}l${n(w * 0.2)} ${n(w * 0.1)}l${n(w * 0.18)} ${n(w * 0.5)}V${y}z`;
  const c = w / 5;
  return `M${n(l - 4)} ${n(t + 12)}V${n(t - 10)}h${n(c)}v10h${n(c)}v-10h${n(c + 8)}v10h${n(c)}v-10h${n(c)}V${n(t + 12)}h-4V${y}H${l}V${n(t + 12)}z`;
}
export const windows = (r: Rng, x: number, y: number, w: number, h: number, count: number) =>
  Array.from({ length: count }, () => {
    const [cx, cy] = [x + (r() - 0.5) * w * 0.5, y - h * (0.25 + r() * 0.65)];
    return `M${n(cx - 2)} ${n(cy + 5)}v-7q2-4 4 0v7z`;
  }).join('');
export const disc = (x: number, y: number, r: number) =>
  `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0z`;

/** A peak with a lit side and a cold one. */
export function peak(r: Rng, x: number, y: number, w: number, h: number) {
  const j = [0.24, 0.5, 0.76].map((k, i) => [x + (i % 2 ? 1 : -1) * w * 0.05 * (0.6 + r()), y - h * (1 - k)]);
  const mid = j.map(([a, b]) => `L${n(a)} ${n(b)}`).join('');
  return {
    cold: `M${n(x)} ${n(y - h)}${mid}L${n(x + w * 0.06)} ${y}L${n(x + w / 2)} ${y}z`,
    lit: `M${n(x)} ${n(y - h)}${mid}L${n(x + w * 0.06)} ${y}L${n(x - w / 2)} ${y}z`,
  };
}
