// ---------- Whose turn it is, as far as the players are told ----------
// Sent beside the view (dmView.ts), apart from it because a database with older rules refuses it. For each player at the
// table: how many turns of theirs have started, and their own initiative. `now` names a player, never anyone else: while
// a creature the players don't know of acts, it stays as it was, so nothing on their screens gives the creature away.

export interface DmTurn {
  /** Which fight, so a new one is told from the same one after a dropped connection. */
  f: string;
  /** The fight is over. (Nothing at all, instead, means only that the DM isn't here to say.) */
  end?: boolean;
  /** Member id of the player who is acting; '' for anyone else. */
  now: string;
  /** By member id: the round their latest turn started in (0 before their first), and their initiative. */
  at: Record<string, { r: number; i: number | null }>;
}

/** As it arrives from another device: checked, whatever it holds. */
export function normalizeTurn(raw: unknown): DmTurn | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null);
  if (typeof o.f !== 'string' || !o.f) return null;
  const at: DmTurn['at'] = {};
  for (const [id, row] of Object.entries(o.at && typeof o.at === 'object' ? o.at : {})) {
    const r = n((row as Record<string, unknown> | null)?.r);
    if (r != null) at[id] = { r: Math.min(9999, Math.max(0, r)), i: n((row as Record<string, unknown>).i) };
  }
  const t: DmTurn = { f: o.f.slice(0, 40), now: typeof o.now === 'string' ? o.now : '', at };
  if (o.end === true) t.end = true;
  return t;
}
