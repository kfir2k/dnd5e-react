import { BUFF_PRESETS } from '../data/equipment';
import { FEATURE_LIB } from '../data/libraries';
import { RULES_DB } from '../data/rules';
import { S } from '../store/state';
import type { TempMod } from '../types';
// Quick-add condition presets for the condition drawer — one tap instead of typing. Text is
// never invented here: the 15 official conditions are pulled straight from RULES_DB's own
// "Conditions" section (data/rules.ts), and the one narrative preset (Raging) reuses Rage's own
// description text from FEATURE_LIB (data/libraries.ts). No icons — bad/buff color-coding (see
// .ck-cond-btn/.ck-cond-chip) carries the distinction instead.
export const STATE_PRESETS = (() => {
  const sec = RULES_DB.find(s => s.s === 'Conditions');
  const list = (sec ? sec.items : []).map(([name, blurb]) => ({
    key: name.toLowerCase(),
    name,
    blurb,
    bad: true,
  }));
  const rage = FEATURE_LIB.find(f => f.n === 'Rage' && f.g === 'Barbarian');
  list.push({
    key: 'raging',
    name: 'Raging',
    blurb: rage ? rage.d : '',
    bad: false,
  });
  return list;
})();
// How the condition picker groups the presets, so a player scanning for "can I still act?" or "am I
// slowed?" finds it under the question it answers. A preset missing here lands in the last group.
export const CONDITION_GROUPS: { label: string; keys: string[] }[] = [
  { label: "Can't act", keys: ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'] },
  { label: 'Senses', keys: ['blinded', 'deafened', 'invisible'] },
  { label: 'Movement', keys: ['grappled', 'prone', 'restrained'] },
  { label: 'Mind', keys: ['charmed', 'frightened'] },
  { label: 'Body', keys: ['poisoned', 'exhaustion'] },
  { label: 'Yours', keys: ['raging'] },
];
export function conditionGroups() {
  const placed = new Set(CONDITION_GROUPS.flatMap(g => g.keys));
  return CONDITION_GROUPS.map((g, i) => ({
    label: g.label,
    presets: [
      ...g.keys.map(k => statePresetFor(k)).filter(p => !!p),
      ...(i === CONDITION_GROUPS.length - 1 ? STATE_PRESETS.filter(p => !placed.has(p.key)) : []),
    ] as typeof STATE_PRESETS,
  }));
}
/** Exhaustion's six levels, one line each (RULES_DB's Exhaustion text, split). */
export const EXHAUSTION_LEVELS = [
  'Disadvantage on ability checks',
  'Speed halved',
  'Disadvantage on attack rolls and saving throws',
  'Hit point maximum halved',
  'Speed reduced to 0',
  'Death',
];
export function statePresetFor(key: string) {
  return STATE_PRESETS.find(p => p.key === key);
}
// Whether a reminder's free-text "when" condition matches a state the character currently has
// active (Combat's Conditions list) — a loose case-insensitive substring match either direction,
// since the condition text is hand-written ("while raging") and the state name is a short label
// ("Raging"). Lets an existing ★ reminder (savenote/note) light up when it actually applies right
// now instead of always looking the same whether the condition is live or not.
export function condActive(cond: string | undefined) {
  if (!cond) return false;
  const c = cond.trim().toLowerCase();
  if (!c) return false;
  const hit = (n: string) => !!n && (c.includes(n) || n.includes(c));
  return (
    (S.states || []).some(s => hit((s.name || '').trim().toLowerCase())) ||
    // A switched-on feature with a linked state (Rage → 'raging') counts as that condition, so its
    // "while raging" reminders light up without the player also adding the Raging condition.
    (S.features || []).some(f => f.toggle && f.on && hit((f.state || '').trim().toLowerCase()))
  );
}
// The linked state is active either way: from the Conditions list or from a switched-on feature.
export function stateActive(key: string) {
  return (S.states || []).some(s => s.key === key) || (S.features || []).some(f => f.toggle && f.on && f.state === key);
}
// Links a Combat condition preset key to a matching BUFF_PRESETS entry by name — lets the Attacks
// tab nudge "you're Raging, add the Rage buff to this weapon?" instead of leaving the player to
// remember it by hand. Extend this table (not the fx system) for any other condition ↔ buff pair.
export const STATE_BUFF_LINKS: Record<string, string> = {
  raging: 'Rage',
};
export function activeLinkedBuffs() {
  const out: { stateName: string; buffName: string; idx: number }[] = [],
    seen = new Set();
  (S.states || []).forEach(s => {
    const buffName = s.key && STATE_BUFF_LINKS[s.key];
    if (!buffName || seen.has(buffName)) return;
    const idx = BUFF_PRESETS.findIndex(p => p.n === buffName);
    if (idx < 0) return;
    seen.add(buffName);
    out.push({
      stateName: s.name || buffName,
      buffName,
      idx,
    });
  });
  return out;
}
// Same idea as STATE_BUFF_LINKS, but for conditions with a well-known effect on movement rather
// than a weapon buff — Restrained/Grappled zero your speed outright, Prone doesn't reduce the
// number but makes moving cost more. These are built-in conditions (RULES_DB), not features, so
// they can't carry an fx array of their own — this table is what lets the Speed field on the
// Combat HUD/Overview surface them as a reminder the same way a feature's statnote would.
export const STATE_SPEED_NOTES: Record<string, string> = {
  restrained: 'Restrained — speed is 0',
  grappled: 'Grappled — speed is 0',
  prone: 'Prone — crawling costs extra movement; standing costs half your speed',
};
export function activeSpeedNotes() {
  const out: string[] = [],
    seen = new Set();
  (S.states || []).forEach(s => {
    const label = s.key && STATE_SPEED_NOTES[s.key];
    if (!label || seen.has(label)) return;
    seen.add(label);
    out.push(label);
  });
  return out;
}
// ---------- Temporary effects on checks & saves (Skills tab) ----------
// S.tempMods: [{id,name,to,kind,n,dice,ends,on,when}] — optional field, older saves simply have none.
//   to:   'all' | 'checks' | 'saves' | 'chk:<ab>' | 'save:<ab>' | 'skill:<skill key>'
//   kind: 'num'  flat ± n, counted in every displayed total (skills, saves, passives)
//         'dice' a die to roll yourself (dice:'-1d4') — shown, never added (it isn't a number yet)
//         'adv' | 'dis'  advantage / disadvantage — shown; passives take ±5 (5e rule)
//         'fail' automatic failure — shown
//   ends: '' until removed · 'short' cleared by any rest · 'long' cleared by a long rest
//   on:   false = parked (kept in the list, switched off)
//   when: free text — makes the entry a reminder ("only for one check") that never changes a number
// Combat's Conditions (S.states) add their own read-only entries through STATE_CHECK_FX, so a condition
// is switched in one place and both tabs agree. The table mirrors RULES_DB's Conditions text.
export const STATE_CHECK_FX: Record<string, TempMod[]> = {
  poisoned: [
    {
      to: 'checks',
      kind: 'dis',
    },
  ],
  frightened: [
    {
      to: 'checks',
      kind: 'dis',
      when: 'while the source is in sight',
    },
  ],
  exhaustion: [
    {
      to: 'checks',
      kind: 'dis',
    },
    {
      to: 'saves',
      kind: 'dis',
      when: 'at exhaustion level 3 or higher',
    },
  ],
  restrained: [
    {
      to: 'save:dex',
      kind: 'dis',
    },
  ],
  paralyzed: [
    {
      to: 'save:str',
      kind: 'fail',
    },
    {
      to: 'save:dex',
      kind: 'fail',
    },
  ],
  stunned: [
    {
      to: 'save:str',
      kind: 'fail',
    },
    {
      to: 'save:dex',
      kind: 'fail',
    },
  ],
  unconscious: [
    {
      to: 'save:str',
      kind: 'fail',
    },
    {
      to: 'save:dex',
      kind: 'fail',
    },
  ],
  blinded: [
    {
      to: 'checks',
      kind: 'fail',
      when: 'checks that rely on sight',
    },
  ],
  deafened: [
    {
      to: 'checks',
      kind: 'fail',
      when: 'checks that rely on hearing',
    },
  ],
};
