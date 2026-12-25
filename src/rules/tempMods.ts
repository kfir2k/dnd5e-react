import { ABILITIES, SKILLS } from '../data/classes-races';
import { S } from '../store/state';
import type { TempMod } from '../types';
import { fmt, num } from '../util';
import { STATE_CHECK_FX } from './conditions';
import { amod, fxSaveBonuses, fxSaveProf, fxVal, skillProf } from './effects';
// Quick-add spells — numbers from this app's own spell data (Bane/Bless: ∓1d4 to saves, and attacks;
// Guidance/Resistance: +1d4 to one check/save; Mind Sliver: −1d4 to the next save).
export const TM_PRESETS: TempMod[] = [
  {
    name: 'Bless',
    to: 'saves',
    kind: 'dice',
    dice: '+1d4',
  },
  {
    name: 'Bane',
    to: 'saves',
    kind: 'dice',
    dice: '-1d4',
  },
  {
    name: 'Guidance',
    to: 'checks',
    kind: 'dice',
    dice: '+1d4',
    when: 'one check of your choice',
  },
  {
    name: 'Resistance',
    to: 'saves',
    kind: 'dice',
    dice: '+1d4',
    when: 'one save of your choice',
  },
  {
    name: 'Mind Sliver',
    to: 'saves',
    kind: 'dice',
    dice: '-1d4',
    when: 'your next saving throw',
  },
];
export function tmList() {
  if (!Array.isArray(S.tempMods)) S.tempMods = [];
  return S.tempMods;
}
export function skillAbOf(k: string) {
  const s = SKILLS.find(x => x[0] === k);
  return s ? s[2] : 'str';
}
// Every live entry: the player's own (switched on) plus the ones implied by active conditions.
export function tmAll() {
  const own: TempMod[] = tmList()
    .filter(m => m.on !== false)
    .map(m =>
      Object.assign(
        {
          src: m.name || '',
          own: true,
        },
        m,
      ),
    );
  const fromStates: TempMod[] = [];
  (S.states || []).forEach(s =>
    (STATE_CHECK_FX[s.key] || []).forEach(e =>
      fromStates.push(
        Object.assign(
          {
            src: s.name || s.key,
            state: s.key,
          },
          e,
        ),
      ),
    ),
  );
  return own.concat(fromStates);
}
export function tmMatch(m: TempMod, type: string, ab?: string, k?: string) {
  const t = m.to || '';
  if (t === 'all') return true;
  if (type === 'save') return t === 'saves' || t === 'save:' + ab;
  return t === 'checks' || t === 'chk:' + ab || (type === 'skill' && t === 'skill:' + k);
}
export function tmFor(type: string, ab?: string, k?: string) {
  return tmAll().filter(m => tmMatch(m, type, ab, k));
}
export function tmFlat(list: TempMod[]) {
  return list.filter(m => m.kind === 'num' && !m.when).reduce((s, m) => s + num(m.n), 0);
}
// Net advantage from the unconditional entries: both at once cancel out (5e rule).
export function tmEdge(list: TempMod[]) {
  const a = list.some(m => m.kind === 'adv' && !m.when),
    d = list.some(m => m.kind === 'dis' && !m.when);
  return a && d ? 'cancel' : a ? 'adv' : d ? 'dis' : '';
}
// The one place a skill / save total is computed — Skills, Overview chips, Combat's Quick View and the
// passive scores all read these, so a temporary effect shows the same number everywhere.
export function skillTotal(k: string) {
  const ab = skillAbOf(k);
  return amod(ab) + skillProf(k, ab) + tmFlat(tmFor('skill', ab, k));
}
export function saveTotal(ab: string) {
  const prof = S.saveProf[ab] || fxSaveProf(ab) ? num(S.profBonus) : 0;
  const features = fxSaveBonuses(ab).reduce((n, x) => n + fxVal(x), 0);
  return amod(ab) + prof + features + tmFlat(tmFor('save', ab));
}
export function passiveOf(k: string, extra?: number) {
  const e = tmEdge(tmFor('skill', skillAbOf(k), k));
  return 10 + skillTotal(k) + num(extra) + (e === 'adv' ? 5 : e === 'dis' ? -5 : 0);
}
// Short, language-neutral value text for one entry: "−2", "+1d4", "DIS", "ADV", "FAIL".
export function tmValText(m: TempMod) {
  if (m.kind === 'num') return fmt(num(m.n)).replace('-', '−');
  if (m.kind === 'dice') {
    const d = String(m.dice || '').trim();
    return d[0] === '-' ? '−' + d.slice(1) : d[0] === '+' ? d : '+' + d;
  }
  return (
    {
      adv: 'ADV',
      dis: 'DIS',
      fail: 'FAIL',
    }[m.kind] || ''
  );
}
export function tmTone(m: TempMod) {
  if (m.kind === 'adv') return 'up';
  if (m.kind === 'dis' || m.kind === 'fail') return 'down';
  if (m.kind === 'num') return num(m.n) < 0 ? 'down' : 'up';
  if (m.kind === 'dice') return /^-/.test(m.dice || '') ? 'down' : 'up';
  return '';
}
// What an entry applies to, as one translatable label (each has an I18N_HE entry).
export function tmTargetLabel(to: string) {
  if (to === 'all') return 'All checks & saves';
  if (to === 'checks') return 'All ability checks';
  if (to === 'saves') return 'All saving throws';
  const [kind, key] = (to || '').split(':');
  if (kind === 'skill') {
    const s = SKILLS.find(x => x[0] === key);
    return s ? s[1] : key;
  }
  const ab = ABILITIES.find(([k]) => k === key);
  const name = ab ? ab[1] : key;
  return kind === 'save' ? name + ' saves' : name + ' checks';
}
// Rest clean-up: 'short' entries end on any rest, 'long' ones on a long rest.
export function tmRest(kind: string) {
  const before = tmList().length;
  S.tempMods = tmList().filter(m => !(m.ends === 'short' || (kind === 'long' && m.ends === 'long')));
  return before - S.tempMods.length;
}
export const TM_KINDS = [
  ['pen', 'Penalty'],
  ['bon', 'Bonus'],
  ['adv', 'Advantage'],
  ['dis', 'Disadvantage'],
  ['fail', 'Auto-fail'],
];
