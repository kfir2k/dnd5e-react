import { SKILLS } from '../../data/classes-races';
import { ARMORS } from '../../data/equipment';
import { fxLive, fxNotes, noteBadge } from '../../rules/effects';
import { tmFor, tmTone, tmValText } from '../../rules/tempMods';
import { S } from '../../store/state';

// ---------- What changes a skill's roll, for the three views of the new design ----------

/** `live`: it counts now; `counted`: it is in the number already. */
export interface Why {
  tag: string;
  tone: 'up' | 'down' | '';
  live: boolean;
  counted?: boolean;
  src: string;
  when: string;
}
const isRoll = (w: Why) => w.tag === 'adv' || w.tag === 'dis';

export function whys(k: string): Why[] {
  const ab = SKILLS.find(s => s[0] === k)![2];
  const out: Why[] = [];
  if (k === 'stealth') {
    const a = ARMORS[S.equip?.armor] || ARMORS.none;
    if (a.sd) out.push({ tag: 'dis', tone: 'down', live: true, src: a.n.split(' (')[0], when: '' });
  }
  for (const n of fxNotes(k)) {
    const tag = noteBadge(k, ab, n);
    if (tag == null) continue; // it makes no difference here (already at expertise)
    const tone = n.kind === 'dis' ? 'down' : n.kind === 'adv' ? 'up' : '';
    out.push({ tag, tone, live: fxLive(n), src: n.src, when: n.cond || '' });
  }
  for (const m of tmFor('skill', ab, k)) {
    out.push({
      tag: m.kind === 'adv' || m.kind === 'dis' ? m.kind : tmValText(m),
      tone: tmTone(m) as Why['tone'],
      live: !m.when,
      counted: m.kind === 'num' && !m.when,
      src: m.src || '',
      when: m.when || '',
    });
  }
  return out;
}
/** Where there is room for a word only: advantage and disadvantage once each, however many bring them, then one other. */
export function marks(list: Why[]): Why[] {
  const open = list.filter(w => !w.counted);
  const roll = ['adv', 'dis'].flatMap(tag => {
    const all = open.filter(w => w.tag === tag);
    return all.length ? [all.find(w => w.live) || all[0]] : [];
  });
  const other = open.find(w => !isRoll(w));
  return other ? [...roll, other] : roll;
}
const same = (a: Why) => (b: Why) => a.src === b.src && a.tag === b.tag && a.when === b.when;
/** Advantage or disadvantage on every skill of an ability (Mutagen: Percipient): the list says it once, at the ability. */
export function wholeAbility(ab: string): Why[] {
  const all = SKILLS.filter(s => s[2] === ab).map(([k]) => whys(k).filter(isRoll));
  return all.length < 2 ? [] : all[0].filter(w => all.every(l => l.some(same(w))));
}
/** What the list writes on a skill's own line: not what its ability says already, nor what is in the number. */
export function ownWhys(k: string, whole: Why[]): Why[] {
  return whys(k).filter(w => !w.counted && !whole.some(same(w)));
}
/** A number that stands on four skills or more (Jack of All Trades) is named once above them all. With two such, a bare
 *  number could mean either, so then each is named. */
export function sharedNumber(): string {
  const n = new Map<string, number>();
  for (const [k] of SKILLS)
    for (const w of whys(k)) if (!w.counted && /^[+-]\d+$/.test(w.tag)) n.set(w.src, (n.get(w.src) || 0) + 1);
  const many = [...n].filter(([, c]) => c > 3);
  return many.length === 1 ? many[0][0] : '';
}
