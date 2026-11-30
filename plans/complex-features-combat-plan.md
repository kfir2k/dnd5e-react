# Complex class features, shown smartly on Combat — data-driven, no per-class screens

## Context

Some classes have features that the old `fx` system couldn't express, and each one used to need its
own hand-built UI (the Blood Hunter's Mutagencraft station is the example: `MutagenStation`). Druid
(Wild Shape) and Barbarian (Rage) — the classes players find hardest — had nothing: Rage and Wild
Shape were plain text plus use pips.

Goal: a complex feature is **one row in `FEATURE_LIB`** (`src/data/libraries.ts`), and the Combat
screen shows it — what it costs, what it does right now, the attacks it grants — with no
class-specific code. Built in waves: the mechanism + Barbarian + Druid first (Wave 1, **done**),
then the other hard classes (Waves 2–3, **to do**).

User decisions (2026-11-29):
- Wild Shape forms: a built-in starting list of SRD 5.1 beasts **plus** forms the player defines.
- A switched-on feature's damage bonus is **added to the attack's number automatically**, with a
  breakdown line ("Rage +3") — not just a reminder chip.
- Order: mechanism + Barbarian + Druid first; then the rest in waves.

---

## Wave 1 — DONE (2026-11-29, not yet committed at time of writing)

### The mechanism (all fields optional; a feature without them behaves exactly as before)

Feature / `LibEntry` fields (`src/types.ts`), copied onto the sheet by `libMechanics()` in
`src/rules/features.ts`:

| Field | Meaning | Example |
| --- | --- | --- |
| `usesLv` | Max uses from a level table; `-1` = unlimited (card shows ∞) | Rage `[[1,2],[3,3],[6,4],[12,5],[17,6],[20,-1]]` |
| `cost` | Switching on / "Use" spends this many of its own uses | Rage `cost:1` |
| `costFrom` | …or of another feature, matched by title | Wild Companion `costFrom:'Wild Shape'` |
| `state` | While on, counts as that Combat condition (lights `cond` reminders) | Rage `state:'raging'` |
| `modes` | Pick-one variants, chosen in a picker when switched on; only the chosen mode's `fx` count | Starry Form: Archer / Chalice / Dragon |
| `step` | A number that climbs per use and resets on a rest | Relentless Rage `{label:'DC',start:10,by:5,reset:'short'}` |
| `form` | Switching on opens the beast picker (Wild Shape) | Wild Shape `form:true` |
| `onTempHp` | Temp HP formula granted on switch-on (don't stack: higher wins) | Symbiotic Entity `'4*LVL'` |
| `toggleEnds` | Now honoured: `'short'` ends on any rest, `'long'` only on a long rest | |

New effect kinds (`t`), read through `allFx()` in `src/rules/effects.ts`:

| `t` | Fields | Where it shows |
| --- | --- | --- |
| `dmg` | `n` / `lv` (number) and/or `dice` / `lv` (dice strings), `type`, `melee`, `ab`, `cond`, `once` | Added to `atkSummary()` damage + breakdown; `once` = shown as "(once/turn)", not added per swing |
| `atknote` | `kind:'adv'\|'dis'\|'crit'`, `text`, `melee`, `ab`, `lv` | ★ chip on attack cards (`atkCondBonusView`) |
| `resist` | `types[]` or `['all-but:psychic']`, `cond` | 🛡 chip in the HUD strip + a ½ damage button |
| `attack` | `name`, `dice`/`lv`, `type`, `ab`, `hit?`, `reach`, `kind:'bonus'` | A read-only "va:" card in Do Something (`grantedAttacks()` in `rules/cockpit.ts`) |
| `acbase` | `n` formula (`'10+DEX+CON'`) | `computedBaseAC()` when no armor is worn |

Effects with a `cond` apply only while that condition is active (`fxApplies()`), e.g. Totem Bear's
resistance `cond:'while raging'` — a switched-on Rage counts as raging via `state`.

Key code:
- `src/features/features/switches.ts` — **every** switch goes through `switchFeature()`:
  opens the mode/beast picker if needed, then `activateFeature()` spends uses (`spendFor()`), grants
  temp HP, sets the Undo bar; `useFeature()` for non-switch features that spend; `undoFeatureSpend()`.
- `src/rules/forms.ts` — Wild Shape: CR/movement limits (`wildShapeLimits()`, Circle Forms),
  `enterForm`/`revertForm`, `formTakeDamage` (carry-over at 0), `formHeal`, `shapeAfterRest`.
- `src/features/combat/FormCard.tsx` — the beast form card on Combat, the beast picker (with "your own
  form" editor), the mode picker, Moon's heal-with-a-slot row.
- `src/features/combat/cards.tsx` — `FeatSub` (∞ / −+ counter for pools > 10 / pips, "Costs 1 X · N
  left", climbing DC with "Used", "Use" button, live one-line summary), granted-attack cards.
- `src/features/combat/extras.tsx` — ◉ chip shows mode + summary (`fxSummary()` returns one string per
  effect, each rendered in its own span for the Hebrew overlay); resistance chips.
- `src/features/combat/CombatHud.tsx` — damage goes temp HP → beast form → character; ½ button.
- `src/rules/hud.ts` — unarmored AC source in the AC breakdown; `hudLive()` = "now N ft." for speed/
  darkvision bonuses from a switched-on feature.
- `src/rules/features.ts` — `upgradeLibMechanics()` (called from `normalize()` in `migrate.ts`): an
  older saved card tied to its library entry gains the new mechanics **once** (marked `mechV`); a
  hand-set use count is not replaced. `startDerived()` keeps `usesLv` maxima in step with level.
- `S.shape` / `S.forms` are **optional** on the sheet (written only once used), so characters that
  never shape-shift save exactly as before (parity compares saved JSON).

Bugs fixed on the way: `restEndsToggles()` ignored `'long'`; the effect editor's `commitEffect()`
dropped `side`/`lv`/`kind` when editing in place; Combat Superiority's 4/5/6 dice were hard-coded at
pick time (now `usesLv`).

### Data (verified against wikidot pages fetched raw and cached in full)
- Barbarian: Rage (switch, rages by level, +2/+3/+4 STR-melee damage, B/P/S resistance, STR save/
  Athletics reminders), Reckless Attack (switch + side effect), Brutal Critical (★ crit dice),
  Relentless Rage (DC step), Unarmored Defense (`acbase`), Primal Champion (+4 STR/CON), Frenzy,
  Battlerager spikes, Form of the Beast (modes → attacks), Elemental Cleaver, Totem Bear/Elk,
  Divine Fury (`once`).
- Druid: Wild Shape (`form`, 2 uses, unlimited at 20), Wild Companion, Combat Wild Shape (bonus
  action + heal with a slot), Starry Form (modes, Archer attack), Full of Stars, Symbiotic Entity,
  Summon Wildfire Spirit.
- Corrected descriptions (Hebrew updated too): Symbiotic Entity is an action; Wildfire Spirit's
  burst is negated by a DEX save; Starry Form's Dragon; Unarmored Defense (Barbarian).
- `src/data/beasts.ts` — 25 SRD 5.1 beasts (CR 0–6), CC-BY-4.0 notice; full records in
  `wikidot-cache/beasts/<slug>.md`.

### Verified
`npm run check` (43 tests, incl. new `src/test/mechanics.test.ts`), `npm run e2e`, `node
tools/i18n-check.mjs` (100%, 0 errors), browser screenshots EN 1280 + HE 390.
`npm run parity`: DOM 0 differences; flows show **123 deliberate differences** in English — all the
new effect summary on switched-on feature chips/cards (the parity sheets have a switched-on custom
feature and a mutagen) and the layout shift it causes; no saved-state differences. Hebrew flows show
154; the extras (`feature-srcname` value, an inventory toast) exist on the unmodified code too.

### Known gaps left for later
- While in a beast form the HUD's AC/speed stay the druid's (the beast's are on the form card).
- Rage doesn't check heavy armor (nor does Fast Movement).
- Beast names, senses and traits stay English in Hebrew mode.
- Feature dice riders (`dmg` with `dice`) are shown in the damage formula but have no roll box.

---

## Wave 2 — TO DO: Monk, Sorcerer, Paladin, Cleric, Bard, Battle Master, slot recovery

Before each class: read its `wikidot-cache/classes/<class>.md` (and subclass pages) **in full**; if
a feature's text there is summarised rather than verbatim, fetch the page raw (see "How to fetch"
below), overwrite the cache file with the complete page, then add data. Check exact feature titles
in `FEATURE_LIB` before writing `costFrom` (matched by title).

Mechanism additions this wave needs (build these first, with tests):
1. **Formula uses** — `usesScale` accepting a formula like `'5*LVL'` (Lay on Hands pool) via
   `fxAmount()` in `usesScaleBase()`; the −/+ counter already handles big pools.
2. **Spend a spell slot** — a "Use" that asks which slot level and shows the dice for it (Divine
   Smite: 2d8 + 1d8 per level above 1st, max 5d8; +1d8 vs undead/fiends). Generic field, e.g.
   `slotDice:{base:'2d8',per:'1d8',max:'5d8'}`.
3. **Variable cost** — `cost` chosen at use time where the rule says so (Twinned Spell = spell level).
4. **Uses-per-rest by level** — `usesPerLv` (Bard's Font of Inspiration: long → short at 5th).
5. **Slot ↔ point conversion** — Sorcerer Flexible Casting (create slot: 2/3/5/6/7 points for 1st–5th;
   slot → points = its level). A small panel built from data, not a Sorcerer screen.
6. **Slot recovery** — Arcane Recovery / Natural Recovery: pick spent slots totaling ≤ half level
   (rounded up), none 6th+, once per day.
7. **`ab:'best'`** for granted attacks (Martial Arts uses the better of STR/DEX).

Data:
- **Monk** — Ki = monk level from 2nd (short rest); Flurry of Blows / Patient Defense / Step of the
  Wind / Stunning Strike `costFrom` Ki; Unarmored Defense `acbase:'10+DEX+WIS'`; Martial Arts die
  `lv [[1,'1d4'],[5,'1d6'],[11,'1d8'],[17,'1d10']]` as an unarmed-strike `attack`; Unarmored Movement
  speed by level.
- **Sorcerer** — Sorcery Points = level from 2nd (long rest); each Metamagic option `costFrom`
  'Sorcery Points' with its cost; Flexible Casting panel.
- **Paladin** — Lay on Hands pool 5×level (−/+ counter); Divine Smite (slot spend); Improved Divine
  Smite `dmg` 1d8 radiant melee; Channel Divinity + oath options `costFrom`.
- **Cleric** — Channel Divinity `usesLv [[2,1],[6,2],[18,3]]` short rest; domain options `costFrom`.
- **Bard** — Bardic Inspiration die by level (d6/d8/d10/d12 at 1/5/10/15) shown on the card; Font
  of Inspiration via `usesPerLv`.
- **Battle Master** — each maneuver `costFrom:'Combat Superiority'`; superiority die d8 → d10 (10th)
  → d12 (18th) shown.

## Wave 3 — TO DO

- **Blood Hunter** — Crimson Rite as `modes` (rite types as the subclass/level allows) with `dmg`
  dice `lv` by level and the type from the mode, plus a self-damage reminder; Hybrid Transformation
  `cost:1` + melee `dmg` +1/+2/+3. Consider moving `MutagenStation` onto the generic mechanism.
- **Rune Knight** — Giant's Might switch (Large, adv STR, `dmg once` 1d6/1d8/1d10, uses = prof per
  long rest); each rune with its own use.
- **Artificer** infusions; remaining subclass features.
- Wave 1's known gaps above.

---

## How to continue on another machine

1. Pull the branch with this work; `npm install`.
2. Read `CLAUDE.md` ("Complex features as data") and this file.
3. Tell Claude Code: "Continue Wave 2 of `plans/complex-features-combat-plan.md`".

### How to fetch wikidot pages verbatim (WebFetch can only paraphrase them)
WebFetch refuses to quote these pages word for word, which `CLAUDE.md` requires for mechanical data.
What worked: download the raw HTML with `curl -sSL -A "Mozilla/5.0" https://dnd5e.wikidot.com/<page>`
into a fresh scratch folder, convert the `#page-content` div to text with a small Node script (one
table row per line), and save the **whole** page as `wikidot-cache/classes[/subclasses]/<slug>.md`
with its source URL and date. Beasts: `curl https://api.open5e.com/v1/monsters/<slug>/?format=json`
(check `document__slug` is `wotc-srd`; take to-hit/damage from each action's own text — Open5e's
`attack_bonus` disagrees with the text for a few beasts).

### Verification checklist for each wave
- `npm run check`; add cases to `src/test/mechanics.test.ts` (build test characters inside the test —
  don't add them to `Characters/`, parity compares those against `legacy/`).
- `node tools/i18n-check.mjs` — new data strings and UI labels need Hebrew; assembled lines need an
  `I18N_HE_RX` pattern (see the "Feature mechanics on Combat" block at the end of `src/i18n/he/ui.ts`).
- `npm run build`, `npm run parity` (and `PARITY_LANG=he`) — expect only the differences you meant;
  run `LINES=400 node tools/parity/flows.mjs` to see whole diffs.
- `npm run e2e`; look at Combat in a browser in English and in Hebrew at phone width (390).
