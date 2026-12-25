import { FEATURE_LIB } from '../data/libraries';
import { SUBCLASS_SPELLS } from '../data/spell-lists';
import { S } from '../store/state';
import type { Feature, LibEntry } from '../types';
import { fmt, num } from '../util';
import { charClasses, classDef, className, featureClassId } from './classes';
import { fxAmount, lvAt, USES_UNLIMITED, usesScaleBase, withLevel } from './effects';
import { fxChipLabel } from './features';
import { cardOrigin, cardRow } from './library';

// ---------- What a level improves ----------
// Level Up lists what is new; this is what was there already and grows: more rage uses, a bigger Sneak Attack,
// auras that reach farther. Worked out from the same rows the sheet reads (uses, dice and effects by level). Where
// a row says it only in words ("30 ft. at 18th level"), the words are shown.

export interface Improvement {
  title: string;
  /** What changes ('' = the feature's die or effect says it itself), and the two values. */
  label: string;
  was: string;
  now: string;
  /** Growth the row only describes: its whole text. */
  text: string;
}
const usesAt = (e: LibEntry | Feature, L: number) => {
  if (e.usesLv?.length) return lvAt(e.usesLv, L) ?? 0;
  // The proficiency bonus is the character's, not the class's: it has a line of its own.
  if (!e.usesScale || e.usesScale === 'prof') return 0;
  return Math.max(1, num(withLevel(L, () => usesScaleBase(e.usesScale))) + num(e.usesScaleBonus));
};
const usesText = (n: number) => (n === USES_UNLIMITED ? 'unlimited' : String(n));
const REST: Record<string, string> = { short: 'short or long rest', long: 'long rest' };

/** The class levels a text names as steps: "at 5th", "at 6th, 11th and 17th", "3× at lvl 11". Not "a 5th-level slot". */
export function stepsNamed(text: string): number[] {
  const out: number[] = [];
  const re = /\blvl (\d+)|(\d+)(?:st|nd|rd|th)\b(?!-level| level (?:or|slot|spell)| level: )/g;
  for (const m of text.matchAll(re)) {
    const before = text.slice(0, m.index);
    if (m[1] || /(?:\b(?:at|from|From|At|by|until)|(?:st|nd|rd|th)(?:,|,? and| &))\s$/.test(before))
      out.push(Number(m[1] || m[2]));
  }
  return out;
}
/** A subclass's spell list grows too, but its spells are named one by one (newSubclassSpells). */
const isSpellTable = (e: LibEntry) => !!SUBCLASS_SPELLS[e.g] && / (?:Spells|Magic)$/.test(e.n);

export function rowImproves(e: LibEntry, from: number, to: number): Improvement[] {
  const out: Improvement[] = [];
  const say = (label: string, was: string, now: string) => {
    if (was !== now) out.push({ title: e.n, label, was, now, text: '' });
  };
  // "Ki 4 → 5" and "Lay on Hands 20 → 25" are amounts already; "Rage 2 → 3" needs the word.
  say(/Points$|^Ki$|^Lay on Hands$/.test(e.n) ? '' : 'Uses', usesText(usesAt(e, from)), usesText(usesAt(e, to)));
  if (e.slotRecover) {
    const back = (L: number) => String(withLevel(L, () => fxAmount(e.slotRecover!.budget || '(LVL+1)/2')));
    say('Slot levels back', back(from), back(to));
  }
  if (e.dieLv) say('', String(lvAt(e.dieLv, from) ?? '—'), String(lvAt(e.dieLv, to) ?? '—'));
  if (e.usesPerLv) {
    const per = (L: number) => REST[String(lvAt(e.usesPerLv, L) ?? e.usesPer ?? '')] || '';
    say('Comes back on a', per(from), per(to));
  }
  for (const x of e.fx || []) {
    if (x.t === 'stat' && x.stat === 'hpmax') continue; // the hit point line counts it
    if (x.t === 'attack' && e.dieLv) continue; // the same die twice (Martial Arts)
    if (x.lv?.length && to < Number(x.lv[0][0])) continue;
    const at = (L: number) => withLevel(L, () => fxChipLabel(x));
    const began = !x.lv?.length || from >= Number(x.lv[0][0]);
    say('', began ? at(from) : '—', at(to));
  }
  // One more to pick: its own card says so, with the list. Spellcasting has the Arcana stage.
  const elsewhere = isSpellTable(e) || e.pickCap?.[to] != null || /^(?:Spellcasting|Pact Magic)\b/.test(e.n);
  if (!out.length && !elsewhere && stepsNamed(e.d || '').some(n => n > from && n <= to))
    out.push({ title: e.n, label: '', was: '', now: '', text: e.d || '' });
  return out;
}

/** Everything `cls` (with its subclass) already had that is better at level `to`. */
export function improvements(cls: string, sub: string, from: number, to: number): Improvement[] {
  const name = classDef(cls)?.name;
  if (!name || from < 1) return [];
  const groups = [name, ...(sub ? [`${name} — ${sub}`] : [])];
  const mine = S.features.filter(f => featureClassId(f) === cls);
  const has = (e: LibEntry) =>
    mine.some(f => {
      const o = cardOrigin(f);
      return o ? o.g === e.g && o.n === e.n : f.title === e.n;
    });
  return FEATURE_LIB.filter(
    e =>
      groups.includes(e.g) &&
      num(e.l || 1) <= from &&
      // What every member of the class has; what is chosen or optional only once it is on the sheet.
      ((!e.optional && (!e.pool || !!e.pickCap)) || has(e)),
  ).flatMap(e => rowImproves(e, from, to));
}
/** What follows the character's own level: race traits and feats on the sheet, the proficiency bonus, cantrips. */
export function characterImproves(from: number, to: number): Improvement[] {
  const line = (title: string, was: string, now: string, text = '') => ({ title, label: '', was, now, text });
  const out: Improvement[] = [];
  const prof = (L: number) => Math.floor((L - 1) / 4) + 2;
  if (prof(from) !== prof(to))
    out.push(
      line(
        'Proficiency bonus',
        fmt(prof(from)),
        fmt(prof(to)),
        'Goes into your attacks, proficient skills and saves, and save DCs.',
      ),
    );
  const tier = (L: number) => (L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1);
  const damaging = S.spellLevels[0].spells.some(sp => /at 5th character level/.test(sp.desc || ''));
  if (tier(from) !== tier(to) && damaging)
    out.push(line('Cantrips', '', '', 'Cantrips that deal damage deal more of it.'));
  for (const f of S.features) {
    if (featureClassId(f)) continue;
    const row = cardRow(f);
    if (row) out.push(...rowImproves(row, from, to));
  }
  return out;
}
/** Spells the subclass gives at exactly this class level, prepared or known without counting. */
export function newSubclassSpells(cls: string, sub: string, level: number): string[] {
  const g = sub ? `${classDef(cls)?.name || ''} — ${sub}` : '';
  const def = SUBCLASS_SPELLS[g];
  if (!def || def.kind === 'list') return [];
  const v = def.pick ? S.features.find(f => f.title === def.pick![0])?.chosen?.[def.pick[1]]?.[0] || '' : '';
  return [...(def.lists[''] || []), ...(v ? def.lists[v] || [] : [])]
    .filter(([lv]) => lv === level)
    .flatMap(([, ...names]) => names);
}

// ---------- Two classes, one feature ----------
const TWICE: [RegExp, string][] = [
  [
    /^Extra Attack/,
    "Extra Attack from two classes doesn't add up: you still attack twice, unless one of them says more.",
  ],
  [/^Unarmored Defense/, 'You already have Unarmored Defense, so by the rules you don’t gain it a second time.'],
  [
    /^Channel Divinity(?: \(|$)/,
    'You gain this class’s Channel Divinity options, but no additional use: uses come only from a class level that says so.',
  ],
];
/** What the rules say when a class brings a feature another class already gave (shown, never enforced). */
export function twiceNotes(cls: string, titles: string[]): string[] {
  const others = new Set(
    charClasses()
      .filter(c => c.classId !== cls)
      .map(c => className(c.classId)),
  );
  if (!others.size) return [];
  const had = S.features.filter(f => featureClassId(f) && featureClassId(f) !== cls).map(f => f.title || '');
  return TWICE.filter(([re]) => titles.some(t => re.test(t)) && had.some(t => re.test(t))).map(([, note]) => note);
}
