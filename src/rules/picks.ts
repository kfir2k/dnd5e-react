import { CLASSES } from '../data/classes-races';
import { FEATURE_LIB } from '../data/libraries';
import { CLASS_SPELLS } from '../data/spell-lists';
import { SPELL_ATTACK, SPELL_DB, spellTagsDefault } from '../data/spells';
import { S } from '../store/state';
import type { Feature, LibChoice, LibEntry, SpellDef } from '../types';
import { cardEdits } from './cardEdits';
import { classCastAbility } from './classes';
import { choicesLeft, openChoices, picksOf } from './effects';
import { libEntryToFeature, raceEntryToFeature } from './features';
import { poolOptions } from './grants';
import { dropLibSpells, dropSpells, featureLibSpellsEnt, grantLibSpells, grantSpell, spellCounts } from './innate';
import { cardOrigin, cardRow, rowKey } from './library';
// ---------- What is picked on a card, and what the pick brings along ----------
// Most picks only change numbers (rules/effects.ts choiceFx). Two kinds put something on the sheet: a spell (Magic
// Initiate, Fey Touched) lands on the Spells tab, a pool option (Martial Adept's maneuvers) becomes a card. Both
// carry a link back to the card they came from, so picking again or deleting the card takes them away.

/** The link from what a card brought along back to that card. The same as its own granted spells have. */
export function cardLink(f: Feature) {
  const o = cardOrigin(f);
  return o ? rowKey(o.g, o.n) : f.title;
}
const CLASS_ID = Object.fromEntries(Object.entries(CLASSES).map(([id, c]) => [c.name.toLowerCase(), id]));
/** The class picked under another label of the same card (Magic Initiate: Class). */
function listClass(f: Feature, c: LibChoice) {
  const from = c.listFrom && f.choices?.find(x => x.label === c.listFrom);
  return from ? CLASS_ID[(picksOf(f, from)[0] || '').toLowerCase()] || '' : '';
}
export function spellPicks(f: Feature, c: LibChoice): SpellDef[] {
  if (c.of) return c.of.map(n => SPELL_DB[n.toLowerCase()]).filter(Boolean);
  const cls = listClass(f, c);
  if (c.listFrom && !cls) return [];
  const ids = cls ? [cls] : c.lists;
  return Object.values(SPELL_DB)
    .filter(
      sp =>
        sp.lv === c.lv &&
        (!ids || ids.some(id => CLASS_SPELLS[id]?.has(sp.n))) &&
        (!c.schools || c.schools.includes(sp.sc)) &&
        (!c.ritual || spellTagsDefault(sp.n).ritual) &&
        (!c.attack || SPELL_ATTACK.has(sp.n.toLowerCase())),
    )
    .sort((a, b) => a.n.localeCompare(b.n));
}
export const rowPicks = (c: LibChoice): LibEntry[] =>
  c.pool ? poolOptions(c.pool) : FEATURE_LIB.filter(e => e.g === 'Feats' && (!c.of || c.of.includes(e.n)));

/** What the card's spells are cast with: picked outright, or the ability of the class whose list they are from. */
function castWith(f: Feature, c?: LibChoice) {
  const ask = f.choices?.find(x => x.kind === 'ab' && x.cast);
  const v = (ask && picksOf(f, ask)[0]) || c?.give?.ab || '';
  return v || (c?.listFrom ? classCastAbility(listClass(f, c)) || '' : '');
}
function setCasting(f: Feature) {
  const link = cardLink(f);
  const by = new Map<string, LibChoice>();
  for (const c of f.choices || []) if (c.kind === 'spell') for (const p of picksOf(f, c)) if (p) by.set(p, c);
  for (const row of S.spellLevels)
    for (const sp of row.spells) {
      if (sp.grant !== link) continue;
      const ab = castWith(f, by.get(sp.name));
      if (ab) sp.ab = ab;
    }
}
function addRow(f: Feature, ent: LibEntry) {
  const by = cardLink(f);
  const there = S.features.find(x => x.title === ent.n && x.source?.kind === 'race' && !x.source.by);
  // An older sheet can hold the trait already, from when it was given without asking.
  if (there && there.source!.raceName === ent.g) there.source!.by = by;
  if (S.features.some(x => x.source?.by === by && x.title === ent.n)) return;
  if (ent.g === 'Feats') {
    // A feat already on the sheet by hand is the one meant.
    const own = S.features.find(
      x => x.title === ent.n && x.source?.kind === 'feat' && !x.source.asiLevel && !x.source.asiExtraId,
    );
    if (own && !own.source!.by) own.source!.by = by;
    else {
      S.features.push(libEntryToFeature(ent, { kind: 'feat', by }));
      grantLibSpells(ent);
    }
    return;
  }
  const [cls, sub] = ent.g.split(' — ');
  const classId = CLASS_ID[cls.toLowerCase()];
  S.features.push(
    classId
      ? libEntryToFeature(ent, {
          kind: sub ? 'subclass' : 'class',
          classId,
          className: ent.g,
          ...(sub ? { subclassName: sub } : {}),
          by,
        })
      : raceEntryToFeature(ent, { kind: 'race', raceName: ent.g, by }),
  );
  grantLibSpells(ent);
}
/** Take a picked card away again, unless the player made it their own. */
function dropRow(f: Feature, name: string) {
  const by = cardLink(f);
  const i = S.features.findIndex(x => x.source?.by === by && x.title === name);
  const card = S.features[i];
  if (!card) return;
  if (cardRow(card) && !cardEdits(card).length && !card.combatEdited && !card.cond) {
    dropCardExtras(card);
    S.features.splice(S.features.indexOf(card), 1);
  } else delete card.source!.by;
}
export function setPick(f: Feature, c: LibChoice, at: number, v: string) {
  const was = picksOf(f, c)[at] || '';
  if (!f.chosen) f.chosen = {};
  const next = Array.from({ length: c.n || 1 }, (_, i) => f.chosen![c.label]?.[i] || '');
  next[at] = v;
  f.chosen[c.label] = next;
  const gone = was && !next.includes(was);
  if (c.kind === 'spell') {
    if (gone) dropSpells(cardLink(f), [was]);
    if (v) {
      grantSpell({ s: v, per: 'slot', ...(c.give || {}) }, cardLink(f));
      if (cardRow(f)?.spellUses) spellCounts(f);
    }
  } else if (c.kind === 'row') {
    if (gone) dropRow(f, was);
    const ent = v && rowPicks(c).find(e => e.n === v);
    if (ent) addRow(f, ent);
  }
  if (c.kind !== 'row') setCasting(f);
}
/** The card is about to be deleted: everything it brought along goes with it. */
export function dropCardExtras(f: Feature | undefined) {
  if (!f) return;
  dropLibSpells(featureLibSpellsEnt(f));
  for (const c of f.choices || []) {
    const picked = picksOf(f, c).filter(Boolean);
    if (c.kind === 'spell') dropSpells(cardLink(f), picked);
    if (c.kind === 'row') for (const p of picked) dropRow(f, p);
  }
}
/** Every card with a question still open. */
export const cardsAsking = () => S.features.filter(f => f.choices?.length && choicesLeft(f) > 0);
/** A question with one answer (Primal Awareness: this level's spell) is only a button to add it. */
export const onlyAnswer = (f: Feature, c: LibChoice) => {
  const all = c.kind === 'spell' ? spellPicks(f, c) : c.kind === 'row' && c.of ? rowPicks(c) : [];
  return openChoices(f).includes(c) && all.length === 1 ? all[0].n : '';
};
