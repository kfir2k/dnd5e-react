import { SP_DUR, SPELL_DB } from '../data/spells';
import { S } from '../store/state';
import type { Cockpit, CockpitCard, Spell } from '../types';
import { fmt, num } from '../util';
import { mainCaster, spellAbilityOf, spellMod, spellModKey, spellNeedsPrep } from './casting';
import { amod, bestAb, fxAtkDmg, fxAttacks, fxDice, fxVal } from './effects';
import { actionOf } from './library';
// ⚔ Combat tab panel — pulls in every feature flagged "Show in Combat". Kept deliberately compact:
// one slim row per feature (name + pips), no card, no always-visible description — tap a row to
// unfold its text only if you need the reminder, tap a pip to track a use. Nothing to skim past.
// ========== Combat cockpit ==========
// One-screen combat dashboard. The "Do Something" grid is a VIEW over data that already lives
// elsewhere (attacks, spellbook, combat-flagged features) plus free-form custom cards. Paper
// rule: every derived field is overridable per card (action type, condition), every card can be
// pinned/hidden, and nothing is enforced — the cockpit reminds and tracks, the player decides.
// A card can hold MORE THAN ONE action-economy tag at once (e.g. an off-hand light weapon is
// both an Action and a Bonus Action attack depending on the moment) — cards[].types is always
// an array; cards[].type is just its first/primary tag, used only for the spine color and sort.
export const CK_TYPES = [
  ['action', 'Action'],
  ['bonus', 'Bonus Action'],
  ['reaction', 'Reaction'],
  ['item', 'Item'],
  ['other', 'Other'],
];
export const CK_TYPE_ORDER: Record<string, number> = {
  action: 0,
  bonus: 1,
  reaction: 2,
  item: 3,
  other: 4,
};
export const CK_PILL: Record<string, string> = {
  action: 'pill-action',
  bonus: 'pill-bonus',
  reaction: 'pill-react',
  item: 'pill-item',
  other: 'pill-cast',
};
// Source categories the "Do Something" grid groups into — orthogonal to the action-economy
// filter above (a Fireball is both "in the Spells zone" and "under the Action filter"). Each
// zone can be shown/hidden independently via the rail (S.cockpit.hiddenZones) so a player who
// only cares about spells this fight can tuck the others out of the way without losing them.
export const CK_ZONES = [
  ['weap', '⚔', 'Weapons'],
  ['spell', '🔮', 'Spells'],
  ['feat', '🎖', 'Features & Feats'],
  ['item', '🎒', 'Items & Notes'],
];
// New tag list for a card, or the single-value legacy field wrapped in an array if it was
// never migrated — every card format has always stored one of these two shapes.
export function ckTypesOf(obj: { actionTypes?: string[] }, legacyVal: string | undefined, fallback: string): string[] {
  return Array.isArray(obj.actionTypes) && obj.actionTypes.length ? obj.actionTypes : [legacyVal || fallback];
}
// Older saves may lack the cockpit fields entirely — normalize on every access.
/** The combat tab's saved layout (filled in by normalizeCockpit on load). */
export function ck(): Cockpit {
  return S.cockpit;
}
/** Fields older saves lack, and the single-plan era folded into a "Default" template. */
export function normalizeCockpit() {
  S.cockpit = S.cockpit || {};
  const c = S.cockpit;
  c.hidden = c.hidden || [];
  c.pins = c.pins || [];
  c.hiddenZones = c.hiddenZones || [];
  c.quickRef = c.quickRef || {
    items: false,
    attacks: false,
    saves: false,
    skills: false,
  };
  S.customCards = S.customCards || [];
  S.states = S.states || [];
  // Plan templates: named step lists for different situations (boss fight, defensive...).
  // Saves from the single-plan era get their old steps folded into a "Default" template.
  if (!Array.isArray(S.turnPlans) || !S.turnPlans.length)
    S.turnPlans = [
      {
        name: 'Default',
        steps: Array.isArray(S.turnPlan) ? S.turnPlan : [],
      },
    ];
  S.turnPlans.forEach(p => {
    p.steps = p.steps || [];
  });
  S.turnPlanIdx = Math.max(0, Math.min(num(S.turnPlanIdx), S.turnPlans.length - 1));
}
export function ckPlan() {
  return S.turnPlans[S.turnPlanIdx];
}
// ----- Granted attacks -----
// Attacks that exist only while something is active: a switched-on feature's {t:'attack'} (Form of the
// Beast's claws, Starry Form's luminous arrow, Battlerager spikes while raging) and the beast form's own
// attacks during Wild Shape. Derived, never stored — they appear and vanish with their source, so they
// carry no editable fields (Do Something shows them as read-only "va:" cards).
export interface GrantedAttack {
  key: string;
  name: string;
  src: string;
  hit: number;
  dmg: string;
  type: string;
  reach: string;
  note: string;
  act: string;
  form: boolean;
}
export function grantedAttacks(): GrantedAttack[] {
  const out: GrantedAttack[] = [];
  const P = num(S.profBonus);
  fxAttacks().forEach(x => {
    const ab = bestAb(x.ab);
    const m = amod(ab);
    // A feature's natural weapon still takes the usual riders (Rage +2 on a STR melee bite).
    const melee = !/^range/i.test(x.reach || '');
    const riders = fxAtkDmg({ melee, oneHand: false, thrown: false, statKey: ab }).filter(r => !r.once);
    const flat = m + riders.reduce((n, r) => n + fxVal(r), 0);
    const extra = riders.map(r => fxDice(r)).filter(Boolean);
    out.push({
      key: `va:${x.src}|${x.name}`,
      name: x.name!,
      src: x.src,
      hit: x.hit != null ? num(x.hit) : P + m,
      dmg: `${fxDice(x) || '1'}${flat ? fmt(flat) : ''}${extra.map(d => ` +${d}`).join('')}`,
      type: x.type || '',
      reach: x.reach || '',
      note: x.text || '',
      act: x.kind === 'bonus' ? 'bonus' : x.kind === 'reaction' ? 'reaction' : 'action',
      form: false,
    });
  });
  const f = S.shape?.form;
  if (f)
    (f.attacks || []).forEach(a =>
      out.push({
        key: `va:form|${a.n}`,
        name: a.n,
        src: f.n,
        hit: num(a.hit),
        dmg: a.dmg,
        type: a.type,
        reach: a.reach || '',
        note: a.note || '',
        act: 'action',
        form: true,
      }),
    );
  return out;
}
// Resolve a card key ("atk:0" / "sp:1.2" / "ft:5" / "cc:0") back to its state object.
export function ckRef(key: string): any {
  if (key.startsWith('va:')) return grantedAttacks().find(v => v.key === key) || null;
  const [kind, rest] = key.split(':');
  if (kind === 'atk') return S.attacks[+rest];
  if (kind === 'ft') return S.features[+rest];
  if (kind === 'cc') return S.customCards[+rest];
  if (kind === 'it') return S.equipment[+rest];
  if (kind === 'sp') {
    const [L, i] = rest.split('.').map(Number);
    return (
      S.spellLevels[L] || {
        spells: [],
      }
    ).spells[i];
  }
  return null;
}
// Action type for a spell: explicit override > cast-time code from the index > guess from the
// editable meta line (custom spells) > 'other'.
export function spellActionType(sp: Spell) {
  if (sp.actionType) return sp.actionType;
  const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
  // 'Ar' = an action, and it can be cast as a ritual too.
  if (db)
    return (
      ({ A: 'action', A8: 'action', B: 'bonus', R: 'reaction' } as Record<string, string>)[db.t.replace(/r$/, '')] ||
      'other'
    );
  const m = (sp.meta || '').toLowerCase();
  if (m.startsWith('bonus')) return 'bonus';
  if (m.startsWith('reaction')) return 'reaction';
  if (m.includes('action')) return 'action';
  return 'other';
}
export function spellIsConc(sp: Spell) {
  const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
  if (db) return (SP_DUR[db.du] || '').startsWith('Conc');
  return (sp.meta || '').toLowerCase().includes('conc');
}
// Spell Save DC / Spell Attack bonus — one formula, shared by recalc() (which paints it onto every
// data-calc="spellDC"/"spellAtk" element) and the cockpit spell cards (which need the raw numbers).
// With a spell (or an ability), its own numbers: a multiclass Cleric/Wizard casts each spell with its
// class's ability, and racial magic with the ability its trait names (spellAbilityOf). Without, the main
// caster's — the sheet's spellcasting ability.
// `key` (with an ability) = whose flat bonuses to add (S.spellMods, a classId); a spell brings its own.
export function spellDCAtk(of?: Spell | string | null, key?: string) {
  const ab = typeof of === 'string' ? of : of ? spellAbilityOf(of) : S.spellAbility;
  if (!ab)
    return {
      dc: null,
      atk: null,
    };
  const bonus = spellMod(of && typeof of === 'object' ? spellModKey(of) : (key ?? (mainCaster() || 'other')));
  const m = amod(ab),
    P = num(S.profBonus);
  return {
    dc: 8 + P + m + bonus.dc,
    atk: P + m + bonus.atk,
  };
}
/** A spell's card, whether or not Combat shows it (an unprepared one is only drawn from the Spells tab's deck). */
export function spellCard(L: number, i: number): CockpitCard {
  const sp = S.spellLevels[L].spells[i];
  const types = Array.isArray(sp.actionTypes) && sp.actionTypes.length ? sp.actionTypes : [spellActionType(sp)];
  return {
    key: `sp:${L}.${i}`,
    kind: 'sp',
    L,
    i,
    name: sp.name,
    types,
    type: types[0],
    cond: sp.cond || '',
    conc: spellIsConc(sp),
    zone: 'spell',
  } as CockpitCard;
}
// Assemble every card the grid can show, from all four sources.
export function cockpitCards() {
  const c = ck();
  const cards: CockpitCard[] = [];
  const add = (c: Omit<CockpitCard, 'i' | 'L' | 'gi' | 'pin'> & Partial<CockpitCard>) => cards.push(c as CockpitCard);
  (S.attacks || []).forEach((a, i) => {
    if (!(a.name || '').trim()) return;
    const types = ckTypesOf(a, a.actionType, 'action');
    add({
      key: 'atk:' + i,
      kind: 'atk',
      i,
      name: a.name,
      types,
      type: types[0],
      cond: a.cond || '',
      zone: 'weap',
    });
  });
  grantedAttacks().forEach(v =>
    add({
      key: v.key,
      kind: 'va',
      name: v.name,
      types: [v.act],
      type: v.act,
      cond: '',
      zone: 'weap',
    }),
  );
  const anyPrep = S.spellLevels.some((lv, L) => L > 0 && lv.spells.some(s => s.prep));
  S.spellLevels.forEach((lv, L) =>
    lv.spells.forEach((sp, i) => {
      if (!(sp.name || '').trim()) return;
      if (L > 0 && anyPrep && !c.showAllSpells && !sp.prep && spellNeedsPrep(sp)) return;
      cards.push(spellCard(L, i));
    }),
  );
  S.features.forEach((f, gi) => {
    const isFeat = !!(f.source && f.source.kind === 'feat');
    // Class/race features stay opt-in (⚔ "Show in Combat"), but a feat — chosen at level-up or
    // added by hand for something the DM granted — always earns a spot here under its own Feats
    // filter, action-usable or not: "what feats do I have" is exactly what you want mid-fight.
    if (!f.combat && !isFeat) return;
    const types = ckTypesOf(f, actionOf(f), num(f.usesMax) > 0 ? 'action' : 'other');
    add({
      key: 'ft:' + gi,
      kind: 'ft',
      gi,
      name: f.title || 'Feature',
      types,
      type: types[0],
      cond: f.cond || '',
      isFeat,
      zone: 'feat',
    });
  });
  S.customCards.forEach((cc, i) => {
    const types = ckTypesOf(cc, cc.type, 'action');
    add({
      key: 'cc:' + i,
      kind: 'cc',
      i,
      name: cc.title || 'Custom',
      types,
      type: types[0],
      cond: cc.cond || '',
      zone: 'item',
    });
  });
  (S.equipment || []).forEach((e, i) => {
    if (!e.combat || !(e.name || '').trim()) return;
    // Blank qty = untracked (always usable); only an explicit 0 counts as "out of stock".
    const tracked = String(e.qty ?? '').trim() !== '';
    const types = ckTypesOf(e, e.actionType, 'item');
    add({
      key: 'it:' + i,
      kind: 'it',
      i,
      name: e.name,
      types,
      type: types[0],
      cond: e.cond || '',
      out: tracked && num(e.qty) <= 0,
      zone: 'item',
    });
  });
  cards.forEach(x => {
    x.pin = c.pins.includes(x.key);
  });
  return cards;
}
