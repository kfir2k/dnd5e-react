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

## Wave 2 — DONE (2026-12-04, not yet committed at time of writing)

Pages re-fetched raw and cached in full (the old cache files were summaries): `monk`, `sorcerer`,
`paladin`, `cleric`, `bard`, `wizard`, `fighter:battle-master`, `druid:land`.

### Mechanism added (all optional fields; `MECH_V` is now 2)

| Field | Meaning | Example |
| --- | --- | --- |
| `usesScale` formula | Anything that isn't `prof`/`level`/an ability is read as an `fxAmount` formula | Lay on Hands `'5*LVL'` |
| `usesPerLv` | Recharge rest by level, kept in step by `startDerived()` | Bardic Inspiration `[[1,'long'],[5,'short']]` |
| `dieLv` | Die shown on the Combat card | Superiority die `[[3,'d8'],[10,'d10'],[18,'d12']]` |
| `costOpts` | Cost chosen each time in a picker | Focused Aim `[1,2,3]`, Twinned Spell `[1…9]`, Empty Body `[4,8]` |
| `slotDice` | "Use" spends a slot chosen in a picker; message names the dice | Divine Smite `{dice:'2d8',per:'1d8',max:5,type:'radiant',vs:'undead or fiend',vsMax:6}` |
| `slotConvert` | ⇄ panel: its uses ↔ slots (cost per slot level) | Sorcery Points `[2,3,5,6,7]` |
| `slotRecover` | "Recover slots" picker: `budget` (combined levels, formula) or `count`, up to `maxLv` | Arcane Recovery `{budget:'(LVL+1)/2',maxLv:5}`; Harness Divine Power `{count:1,maxLv:'(PROF+1)/2'}` |
| `ab:'best'` | Granted attack uses the better of STR/DEX | Martial Arts unarmed strike |

- `costFrom` also matches a title with a class note: `'Channel Divinity'` finds `Channel Divinity
  (Paladin)` — one pool, as the multiclassing rule has it.
- Code: `src/rules/slots.ts` (slot dice, conversion, recovery, `dieNow`), `src/features/combat/SpendPicker.tsx`
  (one modal for cost / slot / recover / convert, opened through `ui.spendPick`), `useWithSlot`,
  `recoverWith`, `convertSlot` in `switches.ts`; Undo restores slots and uses via `CkUndo.restore`.
- `upgradeLibMechanics()` now adds only what is newer than the card's `mechV` (a v1 Rage that lost its
  resistance doesn't get it back), fills `usesScale` on cards that had no count (old Ki/Lay on Hands),
  and turns a flat `stat` bonus into the library's level table while it still holds the first-level
  amount (Unarmored Movement +10 → +10…+30). `libEntryFor()` prefers the row in the card's own group.

### Data
- **Monk** — Ki = level (short rest); Flurry of Blows, Patient Defense, Step of the Wind (new rows),
  Stunning Strike, Diamond Soul, Quickened Healing (optional, new), Focused Aim (optional, new), Empty
  Body all spend Ki; Unarmored Defense `acbase 10+DEX+WIS`; Martial Arts die + Unarmed Strike attack;
  Unarmored Movement +10/15/20/25/30.
- **Sorcerer** — Sorcery Points = level (long rest) with Flexible Casting; Metamagic is now a pool
  (2/3/4 at 3/10/17) of 10 options (Seeking/Transmuted from Tasha's; the UA Seeking Spell left out),
  each spending its points; Magical Guidance spends 1.
- **Paladin** — Lay on Hands 5×level; Divine Smite slot spend; Improved Divine Smite +1d8 radiant
  melee; Channel Divinity (Paladin) 1/short rest (new row); Harness Divine Power (optional, new).
- **Cleric** — Channel Divinity 1/2/3 at 2/6/18; Channel Divinity: Turn Undead (new row); Harness
  Divine Power (optional, new). 35 domain/oath Channel Divinity options now spend Channel Divinity.
- **Bard** — Bardic Inspiration die d6→d12, short rest from 5th. **Battle Master** — 16 maneuvers
  spend a superiority die; die d8→d10→d12. **Wizard / Land Druid** — Arcane / Natural Recovery.
- Hebrew for every new string (`he/features.ts`, end) and the new UI (`he/ui.ts`, "wave 2" block).

### Verified
`npm run check` (59 tests — Wave 2 cases in `mechanics.test.ts`; the test `build()` now seeds a
proficiency bonus matching the level, else the load treats it as a hand override), `npm run e2e`,
`node tools/i18n-check.mjs` (100%, 0 errors, 0 warnings). Parity: DOM differs only on the Battle
Master sheet (die chip, maneuver cost line); flows — see the commit notes.

### Known gaps left for later
- Flexible Casting can only refill a *spent* slot, not create one above the slot count.
- Unarmored Defense/Movement don't check for a shield; Martial Arts doesn't change monk *weapons* to DEX
  or the die.
- Harness Divine Power's own use counter is spent by the recover picker, but the Combat card has no
  plain "Use" (the picker is the only way).
- Sorcerous Restoration (4 points on a short rest) and Divine Strike riders are still text only.
- `npx vitest` can resolve a different runner on this machine — use `npm test`.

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
3. Tell Claude Code: "Continue Wave 3 of `plans/complex-features-combat-plan.md`".

### How to fetch wikidot pages verbatim (WebFetch can only paraphrase them)
WebFetch refuses to quote these pages word for word, which `CLAUDE.md` requires for mechanical data.
What worked: download the raw HTML with `curl -sSL -A "Mozilla/5.0" https://dnd5e.wikidot.com/<page>`
into a fresh scratch folder, convert the `#page-content` div to text with a small Node script (one
table row per line — collapse the newlines inside each `<tr>` first, or cells land on separate lines), and save the **whole** page as `wikidot-cache/classes[/subclasses]/<slug>.md`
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
