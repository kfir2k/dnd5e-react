// ---------- What the DM shows the players ----------
// The only thing a DM's device ever sends: the round, and for each player the effects on them that the DM chose to show.
// No monsters, no names but the effect's own, no notes, no HP, and no word about what is kept back. Built in
// features/dm/link.ts, shown on the player's Combat tab.

/** When an effect ends, as far as it concerns the player: start or end of their own turns, rounds, or not said. */
export type DmWhen = 's' | 'e' | 'r' | '';
export interface DmFx {
  n: string;
  w: DmWhen;
  /** How many of those are left. */
  l: number;
}
export interface DmView {
  round: number;
  /** By member id. */
  fx: Record<string, DmFx[]>;
}
export const MAX_FX = 12;

/** As it arrives from another device: checked, whatever it holds. */
export function normalizeView(raw: unknown): DmView | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0);
  const round = n(r.round);
  if (!round) return null;
  const fx: DmView['fx'] = {};
  for (const [id, list] of Object.entries(r.fx && typeof r.fx === 'object' ? r.fx : {})) {
    const rows = Object.values(list && typeof list === 'object' ? list : {}) as Record<string, unknown>[];
    fx[id] = rows
      .filter(x => x && typeof x.n === 'string' && x.n)
      .slice(0, MAX_FX)
      .map(x => ({
        n: String(x.n).slice(0, 80),
        w: x.w === 's' || x.w === 'e' || x.w === 'r' ? x.w : '',
        l: n(x.l),
      }));
  }
  return { round, fx };
}
