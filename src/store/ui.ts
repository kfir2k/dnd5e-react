import { observable } from 'mobx';
import type { Effect } from '../types';

export interface FxDraft extends Partial<Effect> {
  _pickerOpen?: boolean;
  _editIdx?: number;
}
export interface CkUndo {
  msg: string;
  slot?: number;
  prevUsed?: number;
  prevConc?: { name: string; endsAt?: number } | null;
  itemIdx?: number | null;
  noop?: boolean;
  /** What of the turn it took (action, bonus, reaction): given back with it. */
  spent?: string;
  /** Nothing was spent; only the concentration it took over is put back. */
  concOnly?: boolean;
  /** A feature switched on / used that spent uses: whose uses (index), how many, which one to switch back off. */
  featSrc?: number;
  featN?: number;
  featOn?: number;
  prevTemp?: number;
  /** A spell cast without a slot: its card key, to give the use back. */
  freeKey?: string;
  /** Put back: every slot level's used count, and features' used counts [index, used]. */
  restore?: { slots?: number[]; feats?: [number, number][] };
}
export interface TurnStep {
  stepIdx: number;
  atkIdx: number;
  name: string;
}

// View state that is deliberately not part of the sheet: open panels, filters, searches, drafts.
// Nothing here is saved or exported.
/** What the features' table can be sorted by. */
export type FeatCol = 'name' | 'kind' | 'uses' | 'source' | 'level';
/** And the pack's. */
export type PackCol = 'name' | 'kind' | 'qty' | 'weight' | 'price';

export const ui = observable({
  // shell
  tab: 'overview',
  wide: false,
  saveStatus: 'saved',
  saveFlash: false,
  charSelect: false,
  /** The DM Screen is open (in place of the character sheet). */
  dm: false,
  settings: false,
  /** The Appearance window: the two designs and the themes. */
  look: false,
  /** The search over the whole sheet. */
  finder: false,
  /** The damage pad, and what it will do with the number. */
  keypad: null as 'dmg' | 'heal' | 'temp' | null,
  /** On a narrow screen: the hero bar is pulled down to show the rest. */
  heroOpen: false,
  /** The hero panel's number whose breakdown is open. */
  heroStat: '',
  map: false,
  /** The Party Table panel. */
  party: false,
  /** The party drawer on Combat is raised (lowered, it shows just the token row). */
  partyDrawer: false,
  /** The printable sheet is mounted (only while the print dialog is open). */
  printSheet: false,
  wizard: false,
  levelUp: false,
  /** Bumped when backup bookkeeping or the roster changes, so views of localStorage re-read it. */
  rosterTick: 0,
  storagePersisted: null as boolean | null,
  // combat
  /** Combat: which kind of action is shown. On the new design's board, the lane on a narrow screen. */
  ckFilter: 'all',
  /** What of this turn is already spent (action, bonus, reaction). A reminder only; cleared as the next turn starts. */
  spentTurn: new Set<string>(),
  /** The board: the one group a crowded lane is narrowed to, by lane ('' or missing = all of it). */
  laneAt: {} as Record<string, string>,
  ckSearch: '',
  ckUndo: null as CkUndo | null,
  ckOpenKey: null as string | null,
  ckPlanRename: false,
  ckRulesOpen: new Set<number>(),
  ckStateOpen: new Set<string>(),
  ckPlanOpen: new Set<number>(),
  conditions: false,
  /** The old design's two side panels on Combat. */
  customStats: false,
  quickRef: false,
  atkOpen: new Set<number>(),
  atkLegend: false,
  /** The new design's list of weapons to edit stands open (the old one keeps this on the sheet). */
  atkPanel: false,
  wpnModal: null as number | null,
  /** Feature index whose mode / beast form is being picked before it switches on. */
  modePick: null as number | null,
  formPick: null as number | null,
  /** A feature being used that needs a choice first: its cost, a slot, slots to recover, or a slot trade. */
  spendPick: null as { i: number; kind: 'cost' | 'slot' | 'recover' | 'convert' } | null,
  formSearch: '',
  /** The "your own form" editor inside the beast picker (index into S.forms, or -1 for a new one). */
  formEdit: null as number | null,
  turnWiz: null as TurnStep[] | null,
  // overview
  /** The ability whose banner is unrolled, '' = none. */
  ovAb: '',
  /** The stop on the road being read, 0 = the next level. */
  ovLevel: 0,
  // skills
  profModal: false,
  tmCompose: false,
  tmKind: 'pen',
  // spells
  spellModal: null as { L: number; i: number } | null,
  /** Spells tab: whose spell a newly added one is — a classId, '' (the main caster) or 'innate' (no slot). */
  spellLearnAs: '',
  /** Spells tab, two or more casting classes: show only one class's spells — a classId, 'innate', or '' (all). */
  spellClassFilter: '',
  /** The pile of the deck that is fanned out; null = the first one worth looking at. */
  deckAt: null as number | null,
  /** The Add spells picker, open on a level ('all' = every level). */
  spellPicker: null as { level: number | 'all' } | null,
  /** The spell open in the edit window (unlocked Spells tab). */
  spellEdit: null as { L: number; i: number } | null,
  /** Build ▸ Multiclass: the class row whose Customize is open. */
  mcOpen: '',
  // inventory
  eqDrawer: null as { idx: number | null } | null,
  eqSearch: '',
  eqSelectMode: false,
  eqSelected: new Set<number>(),
  /** The pack's table: its order, and the lines unrolled in it (by position). */
  eqSort: { by: 'kind' as PackCol, down: false },
  eqOpen: new Set<number>(),
  itemIndex: false,
  packModal: false,
  equipSlot: null as string | null,
  armorModal: false,
  bagSel: null as number | null,
  bagQ: '',
  toast: null as { id: number; msg: string; undo?: () => void } | null,
  // features
  fxDraft: {} as Record<string, FxDraft>,
  libScopeMine: true,
  mutBookOpen: false,
  featCollapsed: new Set<string>(),
  featQ: '',
  /** Only what can be used, or only what is always on. */
  featKind: '' as '' | 'use' | 'on',
  /** The table's order, and the lines unrolled in it (by position, like the drafts). */
  featSort: { by: 'source' as FeatCol, down: false },
  featOpen: new Set<number>(),
  // notes
  noteSel: null as number | null,
  noteReading: false,
  noteSearch: '',
  noteFilters: new Set<string>(),
  // build
  classPicker: false,
  racePicker: false,
  raceFilter: '',
});

let toastSeq = 0;
/**
 * `undo`, when given, shows an "Undo" button that reverts the change (multi-item actions — packs,
 * kits, bulk paste, bulk delete — where reversing a mistake item by item would be tedious).
 */
export function eqToast(msg: string, undo?: () => void) {
  ui.toast = { id: ++toastSeq, msg, undo };
}
