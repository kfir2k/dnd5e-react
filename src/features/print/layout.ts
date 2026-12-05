// ---------- Printable sheet: text sizes ----------
// Long free text (personality, backstory…) is set a size smaller rather than cut off at its box's edge. Which
// features fit on page 1 is measured, not estimated (PrintSheet).

/** A long text's size step: 0 = normal, 1 = smaller, 2 = smallest… (each threshold passed is one step down). */
export function sizeStep(text: string, thresholds: number[]): number {
  const len = (text || '').trim().length;
  return thresholds.filter(t => len > t).length;
}

/** Personality / ideals / bonds / flaws: one size smaller past each of these lengths (print.css .ps-s1, .ps-s2). */
export const TRAIT_STEPS = [230, 420];
