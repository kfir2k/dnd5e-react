import { asiLevels, CLASSES } from '../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { S } from '../store/state';
import type { LibEntry } from '../types';
import { num } from '../util';
import { subclassLevel } from './build';
import { maxSpellLevel } from './casting';
import { asiKey, isMulticlass, primaryLevel, subclassOf } from './classes';
import { raceInfo } from './effects';
import { heritageHas } from './grants';
import { improvements } from './improves';

// ---------- The road from level 1 to 20 ----------
// What each level brings, for the Overview. It is read, never applied: Level Up does that.

export const heroLevel = () => Math.max(1, Math.min(20, num(S.level) || 1));
/** The level the first class has when the hero is `L`, if only that class goes on; 0 = can't be told (which class was
 *  raised at an earlier level of a multiclass hero isn't written anywhere). */
function classAt(L: number) {
  if (!S.classId || (isMulticlass() && L <= heroLevel())) return 0;
  return L - heroLevel() + primaryLevel();
}
export interface RoadMark {
  /** An ability score improvement, or a feat. */
  asi: boolean;
  /** The new proficiency bonus, where it goes up. */
  prof: number;
  /** The class chooses its subclass here. */
  sub: boolean;
}
export function roadMark(L: number): RoadMark {
  const c = classAt(L);
  return {
    asi: c > 0 && asiLevels(S.classId).includes(c),
    prof: L > 1 && (L - 1) % 4 === 0 ? 2 + (L - 1) / 4 : 0,
    sub: c > 0 && !!CLASSES[S.classId] && subclassLevel(S.classId) === c,
  };
}
export interface RoadStep extends RoadMark {
  /** New features, by name. */
  gains: string[];
  /** What the hero already has that grows. */
  grows: string[];
  /** The spell level that opens (0 = none). */
  spells: number;
  /** The feat taken here, or the abilities raised. */
  took: string;
}
const given = (e: LibEntry) => !e.optional && !(e.pool && !e.pickCap);
export function roadStep(L: number): RoadStep {
  const c = classAt(L);
  const id = S.classId;
  const sub = subclassOf(id);
  const name = CLASSES[id]?.name || '';
  const groups = name ? [name, `${name} — ${sub}`] : [];
  const gains = c > 0 ? FEATURE_LIB.filter(e => groups.includes(e.g) && num(e.l || 1) === c && given(e)) : [];
  const ri = raceInfo();
  const born = ri
    ? RACE_LIB.filter(e => e.g === ri.r.name && num(e.l || 1) === L && given(e) && heritageHas(e.n, ri.sub))
    : [];
  const now = c > 0 ? maxSpellLevel(id, c, sub) : 0;
  const names = [...new Set([...gains, ...born].map(e => e.n))];
  const asi = L <= heroLevel() && c > 0 ? S.asi[asiKey(id, c)] : undefined;
  return {
    ...roadMark(L),
    gains: names,
    grows: c > 1 ? [...new Set(improvements(id, sub, c - 1, c).map(x => x.title))].filter(n => !names.includes(n)) : [],
    spells: c > 0 && now > maxSpellLevel(id, c - 1, sub) ? now : 0,
    took: asi?.choice === 'feat' ? asi.feat || '' : '',
  };
}
