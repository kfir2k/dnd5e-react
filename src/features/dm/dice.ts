import { d20 } from './fight';

// ---------- Dice for the DM ----------
/** The parts of "2d6+3": [count, sides] pairs and the flat rest. Null when it isn't dice at all. */
export function readDice(s: string): { dice: [number, number][]; flat: number } | null {
  const t = s.replace(/\s+/g, '').replace(/−/g, '-').toLowerCase();
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(t)) return null;
  const out = { dice: [] as [number, number][], flat: 0 };
  for (const part of t.match(/[+-]?[^+-]+/g) ?? []) {
    const m = /^([+-]?)(\d*)d(\d+)$/.exec(part);
    if (m) out.dice.push([Math.min(100, Number(m[2] || 1)) * (m[1] === '-' ? -1 : 1), Math.max(1, Number(m[3]))]);
    else out.flat += Number(part);
  }
  return out;
}
export const average = (s: string) => {
  const r = readDice(s);
  return r ? Math.max(0, Math.floor(r.dice.reduce((n, [c, d]) => n + (c * (d + 1)) / 2, r.flat))) : 0;
};
/** Rolls it. A critical hit rolls the dice twice and adds the flat part once. */
export function roll(s: string, crit = false, rand: () => number = Math.random): number {
  const r = readDice(s);
  if (!r) return 0;
  let n = r.flat;
  for (const [c, d] of r.dice)
    for (let i = 0; i < Math.abs(c) * (crit ? 2 : 1); i++) n += (1 + Math.floor(rand() * d)) * Math.sign(c);
  return Math.max(0, n);
}
export { d20 };
