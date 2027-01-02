# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A tablet-friendly, offline-capable D&D 5e character binder: **React 19 + TypeScript (strict) + MobX, built with Vite**.
It is a faithful port of an earlier vanilla-JS app, which is kept untouched in `legacy/` as the reference the parity
checks compare against. Never edit `legacy/`; it is not shipped.

## Running it

Node 22+ is required.

- `npm install`, then `npm run dev` (hot reload), `npm run build` (type-check + production build into `dist/`),
  `npm run preview` (serve that build).
- `npm run check` = types, lint and format (Biome), unit tests (Vitest). Run it before calling a change done.
- `npm run e2e` = Playwright smoke tests against the production build, in both designs (projects `old`, the default, and `new`).
  `--project=new` runs one; what only one design has is tested in `shell.spec.ts`, `board.spec.ts`, `deck.spec.ts`, `overview.spec.ts`, `turns.spec.ts`, `hero-panel.spec.ts` (new) and `look.spec.ts` (the switch, themes, effects).
- `npm run i18n` = the Hebrew translation accuracy gate.
- `npm run rules` = the game data against the cached Wikidot pages (names, levels, numbers). `node tools/rules/sheets.mjs <other checkout>` = what a
  data change does to every character in `Characters/`. See "Changing game data".
- `node tools/contrast.mjs [themes]` (after a build, with `npx vite preview --port 4173` running) = can every word be read in
  every theme; exits 1 below WCAG AA. Run it after any colour change. `VIEWS=` and `SIZE=820x1180` narrow it; `AA=7` asks for what the high contrast themes aim at.
- `npm run parity` (after a build) = same DOM, geometry and behaviour as `legacy/`, for every character in
  `Characters/`. It is the safety net of the port: a *deliberate* change of behaviour will show up as a difference —
  confirm it is the one you meant. `PARITY_LANG=he` and `PARITY_SIZE=390x844` run it in Hebrew / at another screen size;
  `node tools/parity/flows.mjs "<part of a scenario name>"` runs one scenario (`TRACE=1` for step detail), `PART=2/4` a quarter of them (run the four side by side: the whole takes minutes). A step that runs
  in neither app is reported too: fix the scenario, it is no longer testing anything. **Since the redesign every screen differs
  by design**, so run `SAVED_ONLY=1 node tools/parity/flows.mjs`: it compares only the saved character (`hp and header` and `cockpit`
  drive controls that have moved; compare with an earlier build to tell new differences from old ones). Once the app has moved on far enough, retire it together with `legacy/`.
- After `npm install <pkg>` on Windows, check `git diff package-lock.json` for removed entries: npm can drop
  Linux-only optional packages (it dropped `@emnapi/core`/`@emnapi/runtime`, needed by Rolldown's wasm fallback),
  and then CI's `npm ci` fails at once. Put such entries back from the previous lockfile.
- Pushing to `main` deploys `dist/` to GitHub Pages (`.github/workflows/deploy.yml`; Pages source = GitHub Actions).
  The build uses relative URLs, so it works from any folder — but not from `file://`.

Settings ends with `Version 2.0.0 · build 52` (`__BUILD__`, filled in by `vite.config.ts`): the build is the number of commits, so it goes up by itself and two devices can be compared.
The deploy checks out the whole history for it (`fetch-depth: 0`). Raise `version` in `package.json` by hand, for something big.

## Where things live

| Path | What |
| --- | --- |
| `src/data/` | Game data only: plain typed tables, no logic beyond decoding, no state, no DOM. |
| `src/rules/` | The rules engine: reads the sheet, returns numbers/labels, or mutates the sheet (`applyBuild`). No React. |
| `src/store/state.ts` | `S` (the character on screen), `defaultState()`, `replaceState()`. |
| `src/store/roster.ts` | Roster, autosave, load/switch/create, backups, import/export. |
| `src/store/migrate.ts`, `migrations.ts` | Old save shapes normalised on every load; `startDerived()` (Auto AC, stat-scaled uses). |
| `src/store/ui.ts` | View state (open panels, filters, drafts). Never saved. |
| `src/store/media.ts` | Map/bestiary pictures (IndexedDB). |
| `src/components/` | Shared UI: fields, tables, modal, dialogs, select sheet, suggest sheet, glyphs, ambience. |
| `src/features/<tab>/` | One folder per tab, plus `levelup`, `map`, `print`, `roster`, `wizard`. |
| `src/features/combat/board/` | Combat in the new design: `board.ts` (what stands where, using, the plan; no React), `Lanes`, `Drawn` (the card), `Plan`, `face.tsx` (what a row says), `art.tsx` (stones, seals). |
| `src/features/dm/` | DM Screen. Logic without React: `fight.ts`, `effects.ts`, `link.ts` (party), `library.ts`, `dice.ts`, `store.ts`. The rest is views. |
| `tools/monsters/` | Generator of `src/data/monsters.ts` from SRD records. |
| `src/party/` | Party Table: the shared card (`card.ts`), the session (`party.ts`), transports, the panel, the live map’s types (`dmLive.ts`), pictures from device to device (`direct.ts`). |
| `src/app/` | The shell: `layout.ts` (which shape), `Tabs`, `Header` (the hero panel), `Keypad` (damage pad), `Finder` (search), `tools.tsx`, `App`; `look.ts` (which design, which theme), `themes.ts`, `LookWindow` (Appearance), `design.tsx` (the new design as one module). |
| `src/classic/` | The old design as one module: its shell, Combat and Overview. |
| `src/i18n/` | Language switch, the Hebrew overlay engine, `he/` dictionaries. |
| `src/styles/` | New design: `themes.css` (every colour token, one block per theme) + `styles.css` + `immersive.css` + `redesign.css` (the pages and their windows) + `overview.css` (Overview) + `skills.css` (the skill list) + `battle.css` (Combat) + `shell.css` (everything around a page) + `scenery.css` (the paint of the drawn places) + `spectacle.css` (movement, character select) + `depth.css` (how far things stand from the page, windows) + `dm.css`, `print.css`, loaded in that order. `classic/`: the old design's own copies. `look.css`: the Appearance window, in both. |
| `public/` | Art and icons, served as is. |

## Verifying game data against dnd5e.wikidot.com

**The players' table uses the rules as that site gives them, so the site is the rulebook** (5e 2014). Where a race page has more than one
printing, the first one on the page is the race's own; the others are variants.

The mechanical content in the `src/data/*.ts` files (classes, races, spells, items, armor/weapons,
class features/feats) is meant to mirror the 5e SRD as published on https://dnd5e.wikidot.com —
`src/data/spells.ts` already cites that site as its source in its own header comment. **Whenever you
add a new entry or edit an existing one in these files, cross-check it against the corresponding
page on that site before treating the change as done:**

- Spells (`src/data/spells.ts`, `SPELL_RAW`) — `https://dnd5e.wikidot.com/spells` has one master table
  per spell level with the same fields stored here (school, casting time, range, duration,
  components); individual spells are at `https://dnd5e.wikidot.com/spell:<kebab-case-name>` for
  full text.
- Classes (`src/data/classes-races.ts`, `CLASSES`) — `https://dnd5e.wikidot.com/<class-name>` (e.g.
  `/fighter`, `/wizard`) has hit die, saving throws, proficiencies, and the level-progression table.
- Races (`src/data/classes-races.ts`, `RACES`) — `https://dnd5e.wikidot.com/lineage` indexes every
  race; each has its own page with ability bonuses, speed, and traits.
- Items/equipment (`src/data/items.ts`, `src/data/equipment.ts`) — split across
  `https://dnd5e.wikidot.com/adventuring-gear`, `/armor`, `/weapons`, `/wondrous-items`, `/tools`.
- Class features & feats (`src/data/libraries.ts`, `FEATURE_LIB`) — the same class pages above list
  features by level; feats are at `https://dnd5e.wikidot.com/feat:<name>`.
- Backgrounds (`src/data/backgrounds.ts`, `BACKGROUNDS`/`BACKGROUND_LIB`) —
  `https://dnd5e.wikidot.com/background:<kebab-case-name>` (e.g. `/background:acolyte`) has skill/tool/
  language proficiencies, starting equipment and gold, and the signature feature's full text.

Only verify mechanical fields this way (level, school, range/duration, hit die, ability bonuses,
AC/damage, uses-per-rest, etc.) — the short one-line descriptions already in these files are
deliberate paraphrases, not literal quotes from the site, so don't rewrite them to match the
site's wording unless they're actually incorrect.

### Scope: official content, not just the core PHB

This app's scope is **everything official/published and non-UA**, not "PHB-only." Rune Knight,
Psi Warrior, and plenty of other Tasha's Cauldron/Xanathar's/other-sourcebook content are already
built out in full elsewhere in `FEATURE_LIB` — so don't assume a feature, option, or subclass is
"out of scope" just because it isn't in the core Player's Handbook or looks unfamiliar. The only
things to actually exclude are Unearthed Arcana/playtest material and homebrew with no published
source. When a wikidot page marks something `(UA)`, leave it out; when it doesn't, it's in scope
even if it's from a later book. If genuinely unsure whether something is UA vs. published, check
rather than guessing either way.

### Shared "choose one from a list" options differ per class — verify per class, not once

Several features across classes work the same way structurally but draw from a *different* option
list per class — Fighting Style (Fighter/Paladin/Ranger/Blood Hunter/College of Swords) is the
clearest example, but the same pattern applies to anything similar (e.g. a shared feat or
maneuver-style choice gated per class). **Never assume the option list you verified for one class
applies unchanged to another** — wikidot's own per-class pages disagree with each other on this:
the same option can be core for one class, marked `(UA)`-only for a second, and simply absent for
a third (e.g. Interception is official for Fighter and Paladin but UA-only for Ranger; Thrown
Weapon Fighting is official for Fighter and Ranger but UA-only for Paladin; Paladin and Ranger each
also get their own unique option — Blessed Warrior / Druidic Warrior — that doesn't exist for
Fighter at all). Fetch and check **that specific class's own page** before adding or copying a
shared option list across classes.

### Changing game data: patches, not hand edits

Every card on a sheet is a copy of its library row, so a changed row must say what it was: otherwise older cards can't be offered the correction
and stop being recognised as untouched. **Never edit a row of `FEATURE_LIB`, `RACE_LIB` or `BACKGROUND_LIB` by hand.** Write a patch
(`plans/rules-audit/patches/*.json`: group, name, fields, and the site's own words as `quote`) and run `node tools/rules/apply.mjs patch.json`
(`--same` while the current `LIB_V` hasn't been released). It checks the fields, rewrites the row and records the old one in `src/data/superseded.ts`.
**No card is ever changed or taken away by itself, edited or not** (the table asked for exactly this: people must not find their cards replaced). On load
`updateLibraryCards()` (`rules/libUpdate.ts`) only marks a card whose row was corrected since `S.libV` (`Feature.news.left`, the fields); the card gets one quiet line, "This
feature has a correction · See the change" (`components/RuleNews.tsx`), which opens the card and the corrected rule in two columns (`newsParts()` in `rules/ruleNews.ts`) with
Keep mine and Replace. After Replace the card being read says nothing more: a toast offers Undo at once, and until the sheet is next opened the card's
editor has Undo and Keep it (which ends it). A new kind of field needs words in `PARTS` there, or nothing is offered for it. Keep it that simple.
Any new code that writes to a card on load is a bug (`sheet.test.ts` compares every card in `Characters/` with its file). What a card doesn't say about its action is read from its
row when shown (`actionOf()`). `cardEdits()` in `rules/cardEdits.ts` tells an edited card apart: only an untouched one goes away when the player changes the build. Then: `npm run rules`, Hebrew for the new strings
(`node tools/rules/hebrew.mjs "<heading>" pairs.json` → `src/i18n/he/corrections.ts`; the old entries stay for old cards), `npm run i18n`. A difference that is right as it is goes in `tools/rules/known.mjs` with its reason.

**New entries** (a background, a lineage, a variant): a batch file `{backgrounds, races, subs, rows}` → `node tools/rules/entries.mjs batch.json` (the tables), then `apply.mjs --same batch.patch.json` (its rows).

**Variants of a lineage** (`RACES[id].subs`): the race's own rows are the first printing on its page; every other printing or bloodline is a sub. Where only the others have a
name, the first printing is the sub with the **empty id** (`'': {name}`), so older sheets need no migration. `own` = its scores replace the race's; `drops` = the race's rows it
doesn't have; its own rows carry a word of its name in brackets ("Radiant Soul (Protector)"; `heritageHas()` in `rules/grants.ts`, common words don't count). Free picks are
`raceFlexAmounts()`: `flex` +1s, `flexBy` other sizes, `motm` +2/+1 or three +1s (then `S.flexBonus` has three places).

### Quotes, not summaries

Fetch pages with `node tools/rules/fetch.mjs <slug>…` (`fighter:battle-master`, `monk:four-elements:disciplines`, `feat:tough`, `lineage:elf`): it saves the page's own text, so what is in the
cache can be quoted. Use WebFetch only for what a script can't read.

A WebFetch summary is an LLM's paraphrase of a page, not the page itself, and it can confidently
state a rule (a uses-per-rest limit, a recharge mechanic, a duration) that simply isn't in the
source. **Before changing or adding any numeric/mechanical detail (dice, DCs, uses-per-rest,
durations, prerequisites), ask WebFetch explicitly for the "VERBATIM, word-for-word quoted text,"
not a summary** — a paraphrase-only answer is not sufficient grounds to change game data. If an
already-cached file has a verbatim quote for the same feature, that quote outranks a fresh
summary-only fetch; re-fetch with a verbatim-quote prompt to resolve the conflict rather than
trusting whichever came later.

### Cache fetched wikidot pages locally

`wikidot-cache/` (see its own `README.md`) holds pages already fetched from
`dnd5e.wikidot.com`, split into `spells/`, `classes/`, `races/`, `items/`, `backgrounds/`,
`feats/`. **Before fetching a page from wikidot, open and read the matching cache file if one
exists** — don't just check that the filename is there, read its actual content, since a citation
you need might already be sitting in it. Don't re-fetch over the network something already cached.

**Whenever you fetch a page, save all of it, not the part today's task needs**: a partial page looks complete to the next session. `tools/rules/fetch.mjs` does
that; a page saved any other way must hold every table row, feature and option in its exact words, or say what is missing. For a page that might be stale use
`--force`, which replaces the whole of it.

## Architecture

**State**: `S` (`src/store/state.ts`) is one deep **MobX observable** holding the entire character sheet. Rules read it,
event handlers write it directly (`S.hpCurrent -= 5`), and every component wrapped in `observer()` that read a changed
field re-renders. There is no reducer and no `save()` call to remember. Consequences:
- **Wrap every component that reads `S` or `ui` in `observer()`.** A forgotten one shows stale data.
- `S` is never reassigned, only refilled (`replaceState`), so importing it is always safe.
- Objects are cloned into observables when stored: after `S.list.push(obj)`, edit `S.list[i]`, not `obj`. Likewise
  `(S.x = S.x || {})` evaluates to the *raw* object — assign first, then read `S.x` back.
- Test for a key with `key in S.x`, not `Object.hasOwn`/`hasOwnProperty` — MobX does not track those.
- Don't write to `S` while rendering. Missing fields in old saves are filled once, in `migrate.ts` → `normalize()`.
- Use `toJS(S.part)` for a snapshot (undo).

**Autosave**: a MobX `Reaction` in `roster.ts` serialises the sheet, so any change marks it "saving…" and writes 350 ms
later to the active slot. `flushSave()` runs before switching heroes and when the page is hidden. Loading never counts
as an edit.

**Fields** (`components/fields.tsx`): `Field`/`Area`/`Pick` are uncontrolled on purpose — the DOM keeps what is being
typed (a cleared number box stays empty), and the stored value is written back only when it changes from elsewhere or
the field is left. `BindInput path="hpMax"` binds to a path of `S`; editing a build-derived field that way claims it
as an override. `onText` = every keystroke, `onCommit` = native change. Use these, not raw `<input value>`.

**Text nodes**: write interpolated text as one template — `{`Level ${n}`}`, not `Level {n}` — so it reaches the DOM as a
single text node. The Hebrew overlay matches whole nodes.

**Multi-character roster**: `ROSTER` (`{list, active, meta}`) tracks all characters, each under its own localStorage key.

**Tabs**: `App.tsx` renders each page inside React's `<Activity>`: hidden tabs keep their state but have their effects
torn down until shown. Modals, drawers are rendered through portals into `<body>`, outside the pages
(a fixed element inside an animated page would be positioned against that page). `ErrorBoundary` keeps one broken panel
from blanking the sheet.

**Build-derived vs. player-overridden fields**: many fields (speed, vision, saves, slots…) are computed from
class/race/level, but the player can hand-type over them. `BUILD_FIELDS` + `bovHas`/`bovClaim`/`bovSet`/`bovReset`
(`rules/build.ts`) track which have been taken over; `applyBuild()` recomputes the rest.

**Feature effects (`fx`)**: class features, feats, and race traits carry a small mechanical-effect DSL —
`{t:'stat',...}`, `{t:'skill',...}`, `{t:'save',...}`, `{t:'note',...}`, `{t:'statnote',...}` — read by `allFx()`
(`rules/effects.ts`) and applied live throughout stat calculations, so a granted bonus stays correct as
level/abilities change. `FEATURE_LIB` in `src/data/libraries.ts` is the canonical source; picking one from the library
auto-attaches its `fx`.

**Switchable features**: a feature with `toggle:true` (a mutagen, Hybrid Transformation, Crimson Rite, or any feature the
player flags "On/Off") only contributes its `fx` while `on` is true. An effect tagged `side:true` is the drawback;
`f.sideOff` suppresses just those. `toggleEnds` makes a rest switch it off (`restEndsToggles()`). The switch is
`featSwitchView()` in `FeaturesPage.tsx`. Related extras: `stat:'ab-str'`…`'ab-cha'` adds to an ability score,
`lv:[[fromLevel,amount],…]` is a level-stepped amount, `kind:'dis'` is a disadvantage reminder. All optional.

**Complex features as data** (no per-class code — add a `FEATURE_LIB` row and Combat shows it): `usesLv` (uses from
a level table, `-1` = unlimited), `cost` / `costFrom:'<title>'` (switching on or "Use" spends its own or another
feature's uses, with Undo), `state:'raging'` (switched on = that condition is active for `cond` matching), `modes`
(pick-one variants, chosen when switched on), `step` (a climbing DC that resets on a rest), `form:true` (opens the
Wild Shape picker), `onTempHp`. Effect kinds read live: `dmg` (added to matching attacks' damage; `melee`/`ab`
filters, `once` = once per turn), `hit` (added to the attack roll; both also take `ranged`, `onehand`, `thrown`), `atknote` (★ on attacks), `resist`, `attack` (a granted attack card), `acbase`
(unarmored AC formula), `savebonus` (a flat number on saves), `halfprof`, `immune`, `move` (fly, swim, climb; without `n` it is the walking
speed), and the stats `init`, `passive`, `vision`, `attune`… Amounts take `min`, `abs`, `up` (round up). Every switch goes through `switchFeature()` (`features/features/switches.ts`). Older saved
cards are offered the mechanics they lack like any correction (`olderCardLacks()`, `libUpdate.ts`), never given them. Beast forms: `rules/forms.ts`,
`S.shape`/`S.forms` (both optional — written only once used), SRD stat blocks in `src/data/beasts.ts`, the form card and
pickers in `combat/FormCard.tsx`.

**Mutagencraft station**: `MutagenStation` (Combat and Features) shows when the sheet is an Order of the Mutant Blood
Hunter (`hasMutagencraft()`). A known formula is an ordinary feature with `brewed`/`on` flags; a rest clears both.
Caps (`MUT_BREW`, Mutagencraft's `pickCap`) are shown, never enforced.

**The shell** (`src/app/`, `styles/shell.css`): around every page, in one of two shapes chosen only in `layout.ts`
(`useDocked()`, class `docked` on `<html>`):
- *docked* (wide, or a tablet held sideways): `[tab rail | page | hero panel]`, both side columns fixed, only the page scrolls.
  The hero panel folds to a strip (`ui.wide`, which also widens the DM Screen).
- *bar* (upright tablet, phone): the hero is a sticky bar whose chevron (`#heroMore`, `ui.heroOpen`) drops the rest and the
  tools (`#charsBtn`, `#settingsBtn`… are hidden until then); what it lets down (`.hero-drop`) lays itself out by its own width (container `drop`): cards side by side, Quick View across all of it; the tabs are a dock along the bottom.

The hero panel (`Header.tsx`) is the only place for hit points, AC/initiative/speed/passive (tap one for its breakdown),
death saves, conditions, slots, limited uses, Quick View and custom stats, on every tab. A page repeats one of them only when
`useHeroPanel()` says the panel is not open beside it. Its Conditions are one list (`.hero-conds`): the spell being held (`Held`, with the save
that keeps it), then the conditions, every row full width with its ✕ in one column and its kind in `--c`. The portrait is the health gauge (`--life`). HP changes go through
`changeHp()` (Undo toast); `HpSteps` is the row of −10 … +10, under Damage and Heal while docked, first under the bar's chevron otherwise. **Pips: lit = still yours, hollow = spent; one tap changes one.** Keys, read by `e.code` in
`Tabs.tsx`: 1–9 and 0 tabs, `H` damage pad, `/` or Ctrl+K search; `keyIsTaken()` keeps them off while typing or with a window
open (a closed window may stay in the document: ask `windowOpen()`). `Finder.tsx` only finds and opens; add a command to
`commands()`. `ui.spentTurn` (action/bonus/reaction used) only dims cards, and is never saved.

**Two designs** (`src/app/look.ts`): `LOOK.design` is `'old'` (**the default, for now**: `stored()` is the one place that says so)
or `'new'`, read before React renders. `main.tsx` loads one of two lazy
modules (`app/design.tsx`, `classic/index.tsx`), each with its own stylesheets, so neither's CSS reaches the other; switching saves the
sheet, reloads and reopens the Appearance window. Both run over the same pages, rules and saved character. **The old design is frozen: it
looks as it did at commit de042ec, plus the Appearance row in Settings, and whatever the rules need said (action and recharge badges, what a level improves,
the corrections notice), in its own styling.** Where a shared page differs, it asks `pick(newValue, oldValue)` or `CLASSIC`; so a
change to a shared page must leave the old branch as it is. Never import a stylesheet from a shared component (except `look.css`,
`themes.css` in `LookWindow`). Don't write `cond ? import(a) : import(b)`: the bundler then loads both designs' CSS.

**Display sizes** (Settings, both designs; `src/app/size.ts`, `LOOK.ui` 50–120%, `LOOK.text` 80–130%): write CSS in plain px and rem as always. While building, `tools/css-sizes.ts` turns every px
over 1 into rem and gives every rem font size the factor `--words`, so the root's font size is the size of the whole interface and `--words` that of the words alone; at 100% nothing differs by a pixel. A font size in px
is a picture's (an icon): it doesn't follow the words. `@media` widths are rewritten in the page by `size.ts`; `print.css` and `scenery.css` are left alone, and so is a length in `pt`: the page's own greatest width has one (`max(1480px, 1110pt)`), so a smaller interface fills the screen. **A script that lays things out in px of its own multiplies by
`scale()`, and asks for a width with `media()` or `scaled()`, never a bare `matchMedia`**; what it measures on the screen needs nothing. An SVG's `width` attribute and a width in a `style` are in rem. Not CSS `zoom` (it
shifts `vh` and measurements), not the viewport tag (Safari on an iPad ignores it). `sizes.spec.ts`, `sizes.test.ts`.

**The hero panel moves** (`app/useFold.ts`): its fold key slides it off past the edge (the page has its new width at once, and the panel keeps its own until it is gone: `leaving`) or back in, its parts one after
the other. Only on a tap, never on load. **The water in the portrait** (`app/portrait/`): docked and unfolded, the life gauge is a surface drawn by PixiJS over the two still pictures, which stay as what is seen without it. `water.ts`
shares the casting stage's download and its rule (only types from the app). It ripples while the hero is hurt, splashes on `HIT`, has threads along the edge for a held spell and motes for inspiration, and **stops drawing when
nothing of it moves** (`hero-panel.spec.ts` counts its frames).

**Themes** (`themes.ts`, `styles/themes.css`): a theme is one block of custom properties on `[data-theme=…]`, which sits on `<html>` and on
each swatch card (so a swatch is the theme itself, small). To add one: a row in `THEMES`, a block in `themes.css`, a scene in
`SCENES` (`scenery.tsx`; the art styles' are in `sceneryStyles.tsx`, the luxury ones' in `sceneryLuxe.tsx`, painted in SVG gradients of the `--sc-*` colours; the drawing helpers of all in `draw.ts`), its two strings in `he/ui.ts` (`themes.test.ts` checks all four), then `tools/contrast.mjs` in every view. The picker groups them by `THEME_SETS` (dark, light, and `set: 'simple' | 'pastel' | 'contrast' | 'luxe' | 'style'`); `airColors` recolours a theme's weather. `--rivets` holds any background layers fixed on a panel (stitches, rope, snow); the hide of Leather Tome is `src/assets/leather.webp`, shadow only, so any colour can lie under it; on black no shadow shows, so Black Grimoire's `leather-black.webp` is the light on the same grain. A dark theme in a very light place sets `--hall` (the shade behind character select's title) and `--off`.
A theme may have its own hand for titles: a "Binder …" `@font-face` pair in `themes.css` (Latin and Hebrew, `size-adjust` so a title keeps its room), files in `src/assets/fonts`. Check its digits: ability modifiers
are set in it. A light theme gives it as `--face`, which holds on artwork too. The **simple** themes (`set: 'simple'`) are one colour, plain or fading (`--sky`; Walnut & Gold adds gold to its brown): no place (`NOWHERE` in `scenery.tsx`), no weather, no class art, titles in `--f-ui`. Vaporwave's head and Baroque's ceiling (`bust.webp`, `ceiling.webp`) are CC0 pictures of The Cleveland Museum of Art; pictures a theme needs offline go in `globPatterns` (`vite.config.ts`).
Words that stand on the place itself, outside any panel, get `background: var(--loose)`: transparent, except where a theme's place is too busy to read on. **No page may write a colour: only tokens.** Light themes (`data-tone=light`) turn `--gold-lt`,
`--red-lt`… *darker*, so "lighter text on a dull fill of the same hue" fails there: a chosen state is `--gold` with `--ink`, or a 20%
tint with `--gold-lt`/`--bright`. Don't dim text with `opacity`; use `--muted`/`--faint`. Anything standing on a picture stays dark in a light theme (the
"islands" list at the end of `themes.css`). Colours that come from data go through `var(--tint)`. A theme can be one hero's own
(`LOOK.heroes`). The change itself (`wear()` in `LookWindow.tsx`): an eye that opens (a view transition) with a mouse, and on touch, or where there are no view transitions, a disc of the new ground (`.lk-veil`) that hides the moment the page takes to restyle. `components/atmosphere.tsx` is the living backdrop: one canvas, 30 fps at most, stopped while hidden, a still picture with
reduced motion; Slate has none.

**The place behind the page** (new design): `components/scenery.tsx` draws each theme's landscape as three flat SVG layers from a fixed
seed, in the `--sc-*` colours of `themes.css` (their paint is `scenery.css`, under `.scn`, because each theme's card in the Appearance window shows its place too: `<Place small/>`); the layers drift by a
scroll-driven CSS animation, no script. `<Backdrop/>` is the same place for a screen that covers the sheet (character select, DM Screen).
**On Combat nothing shows through**: `#page-combat` makes `--panel-fill` solid, `--stand` cuts panels out of the dark, and the place is dimmed. Elsewhere panels let it glimmer through (`--panel-fill`), so run `tools/contrast.mjs` after touching either. While docked, `<html>` has a background
(the scrollbar's gutter), so `body` must have none: otherwise it covers everything with a negative z-index.

**Moments** (new design, `components/spectacle.tsx` + `styles/spectacle.css`): a blow or cure over the portrait (`HIT`, set by
`screenFlash(kind, amount)`), a seal when exactly one slot is spent (one ring per spell level), the heartbeat at a quarter of the hit points
(`data-wound` on `<html>`), the marker that slides between tabs, panels rising in, the hall of heroes. Transform and opacity only,
`pointer-events: none`, `aria-hidden`, and nothing at all with reduced motion: they repeat what the numbers say, never say it alone.

**How things open** (new design, `components/opening.ts`): what opens comes out of what was tapped, and only as the answer to a tap (a click listener remembers it): never on
load, on a tab shown again, on filtering or on a key. A window flies out of its card (`useFlyOut`, in `Modal`), an editor in the page unfolds (`useUnfold`; a weapon from its strip's height), Edit/Done
turns the cards over, the item drawer's fields rise. The first piece (the name) isn't faded: it comes along. Closed, each goes back the way it came: `flyBack()` puts the element React
has let go of back for a moment (inert, no longer `aria-modal`), and an inline editor is `const [ref, here] = useUnfold(open)`, mounted or shown while `here`. By Source / By Level: the same
cards travel to their new places (`rearrange()`). `resize()` is for a part whose room changes. In a test, wait for it to settle before measuring. Heights are
animated here, the one exception to "transform and opacity only", under half a second; fields can be typed in meanwhile.

**Look** (the default theme, Slate): slate, bone, brass, blood; every surface leans a little to `--class`, the hero's class
colour. `--f-display` (Grenze Gotisch) is for names and panel titles at 1.4rem and up, `--f-ui` (Alegreya Sans) for everything
else; sentence case, nothing under 13px. The rules for pages are at the top of `redesign.css`: one 8px scale (`--s1`…`--s4`), `--ctl`
40px controls, frameless 16px panels, ruled cells instead of boxes in boxes, colour only where it means something. **A page
asks how wide it is itself (`@container page`), never `@media` width**: the same tablet gives it very different room docked and
upright. An ability is always shown by its seal (its glyph on a round ground of its colour; `--seal`, `--seal-d` in `redesign.css`), on Overview and Skills alike. Spells is a sticky rail beside the book
from 900px. While editing, a spell's card has its own ✕ (`removeSpell()`: asks, then Undo). A tab's lock is `EditSwitch` (`components/common.tsx`: Edit / Done). The feature filters are `ui.featQ` (words) and `ui.featKind`
(All, To use, Always on; `isUsable()`), and both override collapsed groups. A feature card's edge says what it asks for, in Combat's lane colours (gold = only its uses); one that is always on has no edge and no fill.
What explains a page (the marks on Skills, the sums on Spells) waits behind one tap. A reminder on four skills or more is named once above them (`sharedNumber()`), and advantage on every skill of an
ability once at that ability's head (`wholeAbility()`, both in `skillFacts.ts`). Skills has three views (`S.skillsView`, new design only): the list (a pillar to an ability), tiles (a mosaic without holes) and icons (the wheel, `SkillWheel.tsx`: `lay()` places 18 medallions around a stage; a
test asks that nothing covers a name). The other two are in `SkillViews.tsx`, the styles in `skills.css`. In all three a skill is its medallion (`sk-<skill>.svg`), solid in its ability's colour once trained, ringed for expertise; a tag says adv or dis
(filled = counts now, outlined = situational) and a tap opens the reasons and the proficiency. No lines or bars between skills (asked for). `coinsInGold()` (`rules/build.ts`) is the purse in gp.

**Overview** (new design, `features/overview/`, `styles/overview.css`): the abilities are **six banners** hanging from a rod on the drawn place itself, with no panel (`Banners.tsx`): seal, modifier, the
whole score (bonuses included), and the save on a shield, filled only when proficient. A banner has no controls; tapping it (`ui.ovAb`) unrolls one panel under its row with the sum behind the score, the temporary change,
the save's proficiency and that ability's skills. A trained skill is a pennon in its ability's colour (`--ab`), the best first; which ones show is `shown.ts`, shared with the old design. Above them, **the road**
(`Road.tsx`, `rules/road.ts`): 20 stops, a gem for a score increase, feat or subclass, a ring where proficiency rises; the chosen stop (`ui.ovLevel`, 0 = the next level) says what it brings. It only reads:
on a multiclass sheet, levels ahead assume the first class goes on, and levels behind say nothing of classes. The last row is a flex row, so any number of tiles fills it. The old Overview's own cards are in `classic/OverviewPage.tsx`.

**Depth** (new design, `styles/depth.css`, last word on it): four heights, the same in every theme: a field is `--sunk`, a panel has the theme's `--panel-r` and `--panel-edge` with
`--crown` and `--rise`, a card on it `--rise-s`, the rail and the hero `--front`. A new surface joins the lists there instead of bringing a shadow or a radius of its own (Combat's lanes keep
`--stand`). Panels stand 16px apart. A window (`.modal`) takes the theme's corners, is never taller than the screen, and has its ✕ (40px) in one place; its header is `.fp-head`. The veil behind it is the
theme's own ground. Words may not stand on the place itself: give them `--panel-fill` or `--loose`.

**The battle board** (Combat, new design): ordered by what a turn asks, never by where a thing comes from. Three lanes (action, bonus action,
reaction), each under a stone that is whole while that part of the turn is yours and shatters when it is used (`ui.spentTurn`; the stones are
`--st-*` in `themes.css`). A row is one button that says three things in three fixed places: name, how it lands, what it does (`face()`), and has
no controls of its own; a slot is shown once, beside its level. A lane's head (`.lane-top`) carries its stone and `<Cast>`, a mosaic of the stone's own cut that goes dark with it, and stays at the top while its lane
scrolls. With no plan its keys stand in the fight's row (`PlanStart`) and the plan takes no panel. A spell level nothing can be cast from any more folds to a line (`Part`); a row that would end the concentration being held says so (`Conc` in `face.tsx`).
The lanes stand in `.bcols`, which holds what is sticky off the items under it. What isn't an action has its own place: items, "Always on" (`isPassive`), the
standard moves at each lane's foot. More than six items and others (`BESIDE` in `Lanes.tsx`) leave the side column for a panel as wide as the board, in the order of
their kinds (`itemKinds()`), with an index once there are over 12 and a way down to it (`.bjump`) beside the lanes. Identical weapons are one row (`twinKey`); over 12 rows a lane gets an index (`ui.laneAt`). Tapping a row
draws its card (`draw()` → `DrawnCard`, `ui.ckOpenKey` + `HAND`): **one gold key, and everything that is set rather than used behind the foot**.
Whatever is used goes through `using(lane, fn)`, which marks the lane (once a picker it opened is answered) and lets Undo give it back
(`ckUndo.spent`). While a plan is being made (`HAND.planning`) tapping a row adds a step. Under 700px the stones are tabs and one lane shows.
How a spell lands is `spellLanding()` (`rules/spells.ts`): a save from its text, a roll to hit from `SPELL_ATTACK` or its text; unknown = nothing said.
Shared with the old design: `cockpitCards()`, the actions in `cards.tsx`, `Attacks`, `EncounterBar`, `TurnWizard`, `FormCard`; its windows are in
`combat/overlays.tsx`.

**Casting** (new design, `combat/board/cast/`): a spell used from its drawn card becomes its magic, full screen for two seconds, on one PixiJS canvas nothing can tap. `castLook()` (`look.ts`) picks the look: damage type,
then healing, then school. A look is a row in `recipes.ts` (colours, a `SHAPE` of `shaders.ts`, its sparks); the level only adds detail. `stage.ts` (with `app/portrait/water.ts`) is the only file that may import Pixi and may import only types from the app, or the app's
code lands in its chunk (check that `dist/index.html` doesn't name `cast-stage`). It is fetched when Combat is shown (`warmUp()`), destroyed when it is left, kept offline on first use (`sw.ts`, not precached), and has no frame loop between casts.
The real card is eaten away by a CSS mask (`--burn`) the stage drives. Nothing else may move while it plays (a tablet drops frames): the card's seal is paused and the lane's stone breaks only when the stage is clear (`HAND.aloft`, `looksSpent()`). Without it (no WebGL, not loaded yet, Living backdrop off) the card burns as the others do. `node tools/cast-sheet.mjs` draws every look on one sheet; `FPS=1` times them.

**The deck** (new design, `features/spells/Deck.tsx`, `styles/deck.css`; `S.spellsView`, optional): the Spells tab as cards. A pile for every level with its slots on it, the chosen one (`ui.deckAt`) fanned out, or a swiped row when a fan would be
too tight (`TIGHT`); under it the spells that aren't prepared, moved by their mark or by dragging (a finger holds first). Only for reading, preparing and casting: Edit shows the book. A tapped card is taken out of the hand and turned over (`combat/board/flip.ts`: two elements on one path, each seen only while it faces the player;
its place stays empty, and it goes back there). Its back is Combat's own card (`draw()` → `DrawnCard`, class `painted`), so a cast is the same one; `spellCard()` (`cockpit.ts`) makes a card for a spell Combat leaves out. A card's picture is its look of `castLook()`, painted by the casting shader: after changing a look run `node tools/spell-art.mjs`. Cards are dark in every theme (an island).

**Combat cockpit** (old design; the same cards): the "Do Something" cards (`cockpitCards()` in `rules/cockpit.ts`, rendered by `combat/cards.tsx`),
turn plans (`S.turnPlans`) and zone filters are a view over attacks/spells/features/items plus custom cards. Conditions,
reminders, Quick View: `combat/extras.tsx`. Roll helper: `combat/TurnWizard.tsx` (never writes to the sheet).

**Encounter Clock**: `combat/encounter.ts` + `EncounterBar.tsx`. `S.encounter = {round, init}` (optional, written
only while a fight runs; a rest or End clears it). "My turn" advances the round and ends what ran out: a switched-on
feature's `endsAt` (from its library `rounds`, set by `activateFeature` → `featureStarted`), `S.concentration.endsAt`
(from the spell's `SP_DUR` code), a condition's `dur`. Expiry goes through `deactivateFeature()`. Damage taken in
`applyHpDelta()` asks for the concentration save (`afterDamage()`); 0 HP ends it.

**Following the DM's fight** (new design, `combat/follow.ts`): while a DM runs a fight this player is in, "My turn" is pressed for them. The DM's device sends `DmTurn` (`party/dmTurn.ts`,
built by `dmTurn()` in `link.ts`, path `dm/turn`): the fight's id, each player's own count of started turns, and which *player* is acting. **While a hidden creature acts it must not change** (`acting()`).
`S.encounter.dm = {f, r}` is which fight and how many of its turns this sheet has counted, so one arriving twice counts once; `end` ends the clock, silence (no `turn`) only gives it its own buttons back.

**Party Table**: `src/party/`. While joined, a reaction republishes `buildCard()` (a few numbers computed from the
usual rules functions; never notes or inventory) when it changes, and everyone's cards land in `PARTY.members`.
Transport: Firebase Realtime Database (`firebaseConfig.ts`, rules in `database.rules.json`, setup in
`docs/party-table.md`) or, with `localStorage['dnd5e-binder-party-local']='1'`, a `BroadcastChannel` between tabs
(e2e tests, development). Invite links are `#table=CODE`. With no Firebase config the Table button is hidden.
On Combat, `PartyDrawer.tsx` (a portal under `<body>`) shows every player in a small floating pill (ring + HP);
a tap or swipe up raises a sheet with the full cards (`ui.partyDrawer`); the Table button among the tools keeps opening, joining and the invite link/QR.
The last player to leave deletes the room's `created` stamp (the rules allow it only once no members are left).

**DM's live map**: the Map button on the DM Screen opens the atlas with the DM's tools (`features/map/DmTools.tsx`). Three places, so the picture keeps the screen: one key at the
top (`ShareKey`; what is behind it is `SharePanel`: message, picture, who is there, the three settings `LIVE.set`, invite, stop), one dock (`DmDock`), and the menu of a spot (hold or
right-click, `SpotMenu`). A new button belongs in the panel or that menu, not in a new row. A map starts covered and is uncovered by rectangle or brush (`fog.ts`), pins are hidden until
"Players see it", and "Share with players" is the only way anything leaves the device (`dmShare.ts`): one tap, which opens a table first if there is none.
**Hidden areas must never leave it**: the DM's device composes the picture with covered areas painted black (a square covered all over is never sent), and `payload.ts` builds what is said
field by field from visible pins only. **No picture goes through Firebase** (asked for; the only exception is a player's 64 px portrait): `dm/live` holds words and numbers, written only from the DM seat, and pictures go
straight from the DM's device to each player's over WebRTC (`party/direct.ts`; the wire format is at its top). The database only introduces the devices (`rtc/<uid>`: the player's offer, the DM's answer, deleted once linked). There
is no fallback: a player out of reach is told, and the DM sees it by their name (`PARTY.direct`, `PARTY.links`). The map travels in 512 px squares: `composeTiles()` (`fog.ts`) draws again only those a stroke touched, the link sends
each player what they lack, and what covers something goes first. `rev` names the picture, not its state, and joins squares to pins whichever comes first (`seen.ts`); `Picture.tsx` draws them on one canvas. A map has at most
16 megapixels (`MAX_PIXELS`, an iPad's limit for a canvas). Safari also limits all of a page's canvases together, discarded ones included: **give every large canvas back with `freeCanvas()`** (`store/media.ts`), or maps come out at an eighth of their size. And against tracking it changes what a page reads back from a canvas by up to 3 in 255 (opaque black: its alpha): never compare such a value exactly. Encode with `toDataURL()`, not `toBlob()`: Chrome holds that back up to a second a picture while anything on the page moves. The tests use real links between tabs. Players get a read-only "DM's map" view in the Map window (`PlayerMap.tsx`), kept after the
session (`seen.ts`). **What `focus` means is told by its time**, so the database shape stayed as it was (top of `dmShare.ts`, `isCall()`): the time of a new map's note = open it on their
screens, the time of the ping = call everyone, its own time = the DM's view moved (followed only by a map that is open and not moved by hand, `pv.free`; never news). The map opens by itself only when
the player isn't `busy()`; otherwise `MapNotice` asks. Pan and zoom are shared (`stage.ts`). The styles are `styles/live-map.css` for both designs; `classic/live-map.css` imports it and adds the
colours the old one has no names for. `<MapModal />` sits outside `SheetLayer` so it works over the DM Screen.

**DM Screen**: `src/features/dm/`, opened from character select (`DmEntry`), the tools and the Party Table window. It takes
the whole page: while `ui.dm` is on, `SheetLayer` in `App.tsx` hides the sheet and its windows in an `<Activity>`, so a new
overlay that must work over both belongs outside that layer. It never reads or writes `S`, the roster or the party card.
`DM.fight` (`store.ts`) is one MobX object written to its own key synchronously on every change. `Fight.list` *is* the turn
order; refer to combatants by id, never index. Two kinds of change: `nextTurn`/`prevTurn` move the turn and nothing else;
everything else goes through `edit()` in `fight.ts`, which writes the private log and an Undo step holding only the fields
that changed. Undo never moves the turn unless that edit did. At 0 HP players and guests are *down* (keep their turn),
everyone else is `out` (skipped). Unknown AC/HP is `null`, not 0. Whom the DM is looking at is `view.sel` (`parts.tsx`),
separate from `fight.active`. Names go through `<Name>`/`<Nm>` (isolated, `translate="no"`). What is built and what is next:
`plans/dm-combat-brief.md`.
- **Monsters** (`src/data/monsters.ts`, its own lazy chunk) are **generated** by `tools/monsters/build.mjs` from the SRD 5.1
  records in `srd-5.1.json`: all 334. Never edit the output. `--check` compares every number with a second copy of the SRD; a
  difference stops the build until it is looked up and put in `fixes.mjs`, as a correction (`FIXES`, with its reason) or as
  right as it is (`KNOWN`). Only SRD content (CC BY 4.0) can be shipped. Its credit (SRD 5.1 by Wizards of the Coast LLC, CC BY 4.0; pictures from
  dnd5eapi.co) is behind "Credits" at the foot of Settings, one quiet line (asked for: keep it that small), and has to stay somewhere: the licence requires it. Not on the DM Screen (asked for). A fight keeps its own copy of
  each stat block (`Fight.stats`, keyed by `Combatant.stat`), so library edits never reach a running fight.
- **Monster pictures**: `art.mjs` shrinks the originals from dnd5eapi.co into `public/monster-art`; where the head is, is in
  `faces.mjs`. They are not precached: `keepFaces()` fills the `binder-monsters` cache when a DM opens the list.
- **Effects and questions** (`effects.ts`): the turn passing is a list of keyed moments (`"3/<id>/end"`). An effect stores the
  keys that counted (`seen`) and "ran out" is derived, so Previous/Next over the same moment can't count twice; `Fight.back`
  remembers what a moment gone back over had *not* counted for. `Ask`s are keyed the same way. Moments only ask; HP change
  only in the answers, each one `edit()`.
- **Party link** (`link.ts`): `PARTY.watch` = this device is at the table as a DM: it reads and never publishes. A linked
  combatant (`member`) mirrors that player's card outside Undo, and `fight.ts` refuses to change its HP or AC. An HP drop only
  asks about concentration. Unknown (no max HP, AC 0) is `null`. `PartyMore` (saves, darkvision, resistances, stress) travels
  apart from the card because databases with older rules refuse it.
- **What players see** (`party/dmView.ts`, built by `dmView()` in `link.ts`, shown by `combat/DmStrip.tsx`): the round, and the
  names of the effects on them with `shared: true`. With whose turn it is (`dmTurn.ts`) and the live map it is all a DM's device sends; add a field there and in
  `database.rules.json` only after asking what it could give away (hidden creatures, someone else's turn). Only the device
  that opened the table as DM may send it (`PARTY.lead`): `dm/uid` can be written only in the same write as `created`.
- **Rules tests**: `src/test/rulesDb.ts` is a small in-memory database that runs the real `database.rules.json`. Change the
  rules together with a test in `dm-party.test.ts`.
- **Dragging the order** is `dragRow.ts` (transforms only; one `moveTo()` on drop). The Reorder arrows stay: they are the
  keyboard's way.
- **Controls** (top of `styles/dm.css`): three ranks of button. `.dm-btn.go` is the crimson seal, the one next thing to
  press, one per view; `.gold` is solid brass for what commits something (Add, Save);
  a plain `.dm-btn` is a quiet plate and `.quiet` is text only. `.hurt`/`.heal` are the filled damage and healing keys.
  Fields are "wells" styled once for every `input[type=text|search]`, `textarea` and `select` under `.dm`; tick boxes go in
  `.dm-check`. New controls should use these, not new one-off styles. Alegreya Sans exists at 400/500/700/800 only.
- **Saved encounters**, the DM's own monsters, the starred favourites (`LIB.favs`) and the monsters used lately (`LIB.recent`,
  the "Quick add" shelf) are `LIB`, under their own key. Saving and loading copy everything.
- **Layout**: the players are on the page (`Roster` in `Party.tsx`: a tile each, with their own HP and one button to put
  them in the fight; above the order before the fight, under it once it runs). The window behind the top button
  (`PartyWindow`) is only the session: code, link, QR, and what the players are shown. A linked player's HP is never changed
  here; "Track them here instead" is offered only once their device has left the table.
- **The first question**: with no fight and an empty list the screen shows only two choices, load a saved encounter or make
  a new one (`Start` in `DmScreen.tsx`, `view.building`); a list or a fight already there skips it. Before the fight every
  row has its own remove button; End fight is a button in view and always asks first.
- **Numbers say what they are** (`StatBlock.tsx`): abilities use the sheet's own glyphs and colours (`AB_ICON`/`AB_COLOR`),
  `Mod` colours a bonus or penalty beside its sign, a filled dot marks proficiency, `Ic` gives defences and the other lines
  their icon. Never colour alone: each comes with a sign, a shape or a word.
- **Fewer buttons in view**: what is needed mid-turn stays a button; the rest goes in a `Menu` (`parts.tsx`: the order's
  "…" holds Reorder, Save, the log; the details' "…" holds moving, the stat block, the portrait). A new rare action
  belongs in one of those, not in a new row of buttons. Prefer a button that says what it does over a tick box.
- **Search** (`Palette.tsx`, Ctrl+K or `/`): one field over the fight, the players waiting, the monsters, saved encounters
  and the things to do. It only finds and opens; add a new command to `commands()` there. Keys `N`/`P`/`U` (next, previous,
  undo) are read by position (`e.code`) in `DmScreen.tsx`, never while typing or with a window open.
- **Players**: while the DM shows a running fight (`PARTY.dm`), the player's Combat tab hides its own "Start encounter"
  (`EncounterBar.tsx`); a clock already running stays so it can be ended.

**Printable sheet**: `features/print/PrintSheet.tsx` mounts only while printing (Settings → Print): the classic
three-page sheet as fixed A4 pages. `styles/print.css` lays it out out of sight at A4 size on screen, so the component
can *measure* which features fit on page 1 (the rest move to page 2) and shrink long text to fit its box; under
`@media print` it replaces the app. Chrome lays the page out on the printer's paper, not `@page`'s A4: smaller paper
scales the sheet down (`zoom`), larger paper prints it at A4 size, centred — scaling up made Chrome split pages.

**Derived numbers**: `rules/hud.ts` (`calc()` readouts and the breakdown line under each), `rules/tempMods.ts`
(`skillTotal`/`saveTotal`/`passiveOf` — the only places those totals are computed).

**Wizard**: `features/wizard/` keeps its own draft (`WIZ`) and only touches storage via `createChar()` at the end.

**Level Up (Ascension)**: `features/levelup/` is a full-screen staged flow (Vitality → Power → Path → Arcana →
Gifts, then Seal and a Ledger) on the wizard's stage classes. Picks write to `S` live through the usual machinery;
opening takes a `toJS(S)` snapshot that Abandon and Undo restore (always via `restore()` — one action, as `load()`
does). The stage list is fixed on opening (`ascStages()`). Spells known/prepared come from `SPELLCASTING` in
`data/classes-races.ts`, shown and never enforced. The Vitality stage picks which class gains the level (`ASC.cls`,
`setAscClass()` recomputes the later stages; read it through `ascCls()`); a class joined there that picks its subclass at
1st level holds it in `ASC.sub` until the Seal. `hpSources()` names what is worth HP every level (any library row whose `hpmax` amount
reads `LVL`); where the hero's card lacks the effect or there is no card, that level's share goes into `S.hpMax` itself. **What improves** (`rules/improves.ts`) is read from the same rows as the sheet: uses, dice and effects by level;
growth a row says only in words ("30 ft. at 18th level") shows the row's text, found by `stepsNamed()`, so write a step in a text as "at 11th", never "at level 11".
`stillOpen()` names decisions not made, `asksNow()` puts the new cards' questions on the Ledger; neither blocks. `level-up.test.ts` holds every class level against
the cached class tables.

**Multiclassing** (`rules/classes.ts`): the first class stays in `classId`/`subclass`; every other class is a row in
`S.multiclass` (`{classId, level, subclass, skills?}`, optional — written only once a second class is added). **`S.level`
is the total character level**; the first class's own level is what the others leave (`primaryLevel()`). Read class
levels through `charClasses()`/`classLevel(id)`, never `S.level`, for anything a class level drives: a feature's level
tables, `usesScale:'level'` and the `LVL` token read its own class's level (`featureLevel(f)` — `allFx()` stamps it on
each effect as `lvl`, `withLevel()` scopes it for formulas); the proficiency bonus, XP and race traits stay on `S.level`.
ASIs of another class are keyed `'<classId>:<L>'` in `S.asi` (`asiKey()`). Hit dice pool by die size (`hdPools()`; the
first class's die keeps `S.hdUsed`, others `S.hdSpent[die]`). Add/level/remove classes only via `addClass`,
`setExtraLevel`, `removeClass`, `gainClassLevel`, `addCustomClass` (`rules/build.ts`); prerequisites (`MC_PREREQ`) and
multiclass proficiencies (`MC_PROFS`) are in `data/classes-races.ts`, shown and never enforced. A row's `ov`
(`ClassOverrides`: name, hit die, caster type, ability, saves it adds) takes over its defaults; a **custom class**
(`classId` `'custom-…'`, a DM's story class) is defined only by its `ov` — read any class through `classDef(id)` /
`className(id)`, not `CLASSES`. The first class's caster type is the `castType` build field; a hit-dice line typed
in Build ▸ Customize is the pool as typed.

**Spellcasting across classes** (`rules/casting.ts`): slots are the class's own table with one Spellcasting class, else
the Multiclass Spellcaster table at the combined caster level (full + ⌊half/2⌋ + ⌈artificer/2⌉ + ⌊third/3⌋; Eldritch
Knight / Arcane Trickster are `third`, from the subclass). **Pact Magic is its own pool, `S.pact` `{total, used, lv}`**
(the `pact` build field; back on a short rest). A slot is named by a ref: 1–9 or `PACT_SLOT` (`rules/slots.ts`
`slotPool()`). Each spell belongs to a class (`Spell.cls`; untagged = `mainCaster()`) and is cast with its ability
(`spellAbilityOf()`, `spellDCAtk(sp)`), plus that class's flat bonuses in `S.spellMods[classId]` (`{dc, atk}`). **Slot-free casting**: `Spell.free` `{n, per:'long'|'short'|'will', used, lv?,
noSlot?}` (racial, feat or item magic, Mystic Arcanum), with `Spell.ab` for its ability; rests reset it. A library row's
`spells` (`LibSpell`) are added as such spells when its card is added from the library (`rules/innate.ts`
`grantLibSpells`, linked by `Spell.grant`, removed with the card) — existing sheets are never changed on load.

**Choices on a card** (`LibEntry.choices`, answered in `f.chosen[label]`, asked by `components/FeatChoices.tsx` in both designs, `rules/picks.ts`): `ab`, `skill`,
`opt` change numbers (`$` in the choice's `fx` = the pick); `spell` puts a spell on the Spells tab (from a list, a school, or named outright); `row` puts a pool's
option on the sheet as its own card (`source.by` = the card it came from, not counted against the class's own number). Change a pick only through `setPick()`,
delete a card with `dropCardExtras()`: what it brought goes with it. `row` without a pool picks a feat (those in `of`, or any). A row's `adds` = spells it puts on the class's list (dragonmarks, guilds). `from` = the level it is asked at; `cardsAsking()` = what is still open. The label is the key: never
rename it. `optional: true` (Tasha's optional features) = offered, marked, never added by itself. `fills: '<title>'` = its uses also pay for what costs that
feature. `spellUses` = once its spell is on the sheet, the spell counts the uses.

**Which spells** (`data/spell-lists.ts`, generated by `tools/rules/spell-lists.mjs` from the cached class pages: never edit): the picker opens on the class's
list with All spells one tap away; a spell from elsewhere is marked, never refused. Domain, oath and circle spells are `SUBCLASS_SPELLS` read by `rules/subclassSpells.ts`:
they are added with `Spell.always` (always prepared, not counted) and offered once to older sheets. `spellDmgAt(sp, slot)` is the damage at a slot, `''` when the text isn't sure.

**At a glance** (`rules/describe.ts`, drawn by `components/badges.tsx` in both designs): what a card takes (Action, Bonus Action, Reaction, No action, Passive: a
shape and a word, never colour alone), what is left, when it comes back, what it costs. A store others draw on (Ki) names no action; a card the player wrote says
nothing until they set it. **Tables** (`components/table.tsx`, new design only) show a page's list as one 36px line each: Features (`FeaturesTable.tsx`, `S.featuresView: 'table'`, which the
old design shows as By Source) and the pack (`inventory/PackTable.tsx`, `S.eqView`, optional). What is used is used on the line (a cell marked `ft-use`), a tap elsewhere unrolls the rest, a heading sorts (`ui.featSort`, `ui.eqSort`; open
lines are kept by position: `openWithout()` when one is deleted). Columns go one by one as the page narrows, and the unrolled line says what they said. Limited uses are one control everywhere, `UsePips`: a tap spends one or gives it back (the old design's cards say it in words). Long rules are cut at three lines: the text is tapped and unrolls (`Unrolling`;
`holdColumns()` keeps the other cards in their columns meanwhile); the old design has a "Full rule" link.

**Speed**: `S.speed` is the race's speed or what the player typed; show `speedNow()`/`speedText()` (`rules/hud.ts`), never the field. An effect can ask for armor:
`needs: 'armor' | 'light' | 'no-armor' | 'no-armor-shield' | 'no-heavy'` (`light` = light or none). A cantrip's shown damage is `spellDmgNow()`.

**Migrations**: `load()` always runs `migrateAll()`. When changing the shape of persisted state, add a migration and a
case to `src/test/sheet.test.ts`.

**Data files hold game rules only — no rendering, no DOM.**

**Service worker**: `src/sw.ts` (Workbox, precaches the app; art is cached on first view) builds to `sw.js` — the same
name as the original app's, so installed binders update themselves.

## Persistence

Everything is `localStorage`, no backend:
- `dnd5e-binder-char-<id>` — one character's full state (JSON of `S`)
- `dnd5e-binder-roster-v1` — the roster (`ROSTER`)
- `dnd5e-binder-maps-v3` — the atlas: `{maps:[{id,name,w,h,pins}],active}` — text only; each map's picture is in
  IndexedDB (`dnd5e-binder-media`, key `map:<id>`). The older single-map `dnd5e-binder-map-v2` (picture inline) is
  moved across once by `migrate()` in `MapModal.tsx` and then removed.
- `dnd5e-binder-bestiary-v1` — the bestiary entries (`{list:[…]}`, text only); pictures in IndexedDB under `beast:<id>`.
  **Neither the maps nor the bestiary are part of `S`, a character export, or "Back up all".**
- `dnd5e-binder-live-dm-v1` — the DM's live session (which map, the notes). `dnd5e-binder-live-map-v1` — what the DM last
  showed this device. Covered areas are in IndexedDB under `fog:<mapId>`; pictures under `live:tile:<rev>:<square>`, `live:shot`,
  `live:dm-shot` (`live:map`: a map in one piece, from before the squares).
- `dnd5e-binder-wide-v1` — UI-only: hero panel folded / DM Screen widened, independent of character/roster
- `dnd5e-binder-tab-v1` — UI-only last-open tab (restored at boot by `restoreView()`), independent of character/roster
- `dnd5e-binder-table-v1` — UI-only `{code, t, watch?}`: the Party Table this device last joined, quietly rejoined on reload
  for 12 hours. Never in `S` or any export. `dnd5e-binder-table-role` (`sessionStorage`) is this tab's own part, `dm` or `player`.
  (`dnd5e-binder-party-local` = `'1'` switches the table to the
  same-browser transport.)
- `dnd5e-binder-dm-library-v1` — the DM's saved encounters and own monsters, `{v:1, encounters, monsters, favs, recent}`. Same privacy
  as the next one.
- `dnd5e-binder-dm-v1` — the DM Screen's fight, `{v:1, fight, absent, share}`: private to this device, never in `S`, an export, "Back up
  all" or the party card. Portraits are in IndexedDB under `dm:<id>`. One that can't be read is moved to
  `dnd5e-binder-dm-rescue-<ts>`. (`dnd5e-binder-dm-open` in `sessionStorage` = this tab was on the DM Screen, so a reload
  returns to it.)
- `dnd5e-binder-look-v1` — UI-only `{design, theme, heroes:{<character id>:<theme>}, motion, ui, text}`: this device's design, themes and sizes. Never in `S`
  or any export. (`dnd5e-binder-look-reload` in `sessionStorage` = reopen the Appearance window after the switch's reload.)
- `dnd5e-binder-lang-v1` — UI-only language, `'en'` (default) or `'he'`; read by `src/i18n/i18n.ts` before
  React renders, written only by the language controls (Settings → Language, and the corner of the character-select
  screen). Never in `S` or any export. (`dnd5e-binder-lang-reload` in `sessionStorage` is a one-shot flag
  set across that switch's reload, holding which screen to reopen: `'settings'` or `'chars'`.)
- `dnd5e-binder-backup-v1` — backup bookkeeping only (last-export time per character id, nudge
  snooze, iOS tip dismissed); drives the backup nudge bar. Never written into `S` or any export.
- `dnd5e-binder-rescue-<id>-<ts>` — raw text of a save that failed to parse, parked by `load()`
  before a blank sheet replaces it
- `dnd5e-binder-ascension` (`sessionStorage`) — `{id, snap}`: the sheet as it was when Level Up opened, kept
  while the ritual is open so a reload can offer "Resume / Put it back". Cleared on Seal or Abandon.

Characters can be exported/imported as standalone `.json` files (Settings, or the character-select
screen) — see the `Characters/` folder for example exports. Import always creates a *new* roster
entry rather than overwriting the current sheet. **The single-character export format is exactly
`S` as JSON and must stay that way** — players have these files on disk. "Back up all" writes a
separate bundle shape, `{format:'dnd5e-binder-bundle', version, exported, chars:[<plain character
files>]}`; `parseImport()` recognises a bundle only by that `format` marker, so any other object is
treated as a single character, exactly as before.

## UI language (Hebrew)

The app is written in English; Hebrew is an overlay. `src/i18n/engine.ts` (lazy-loaded, Hebrew only) runs a `MutationObserver` over
`document.body` and swaps UI text that **exactly matches** a key in `I18N_HE` (text nodes, plus the
`placeholder`/`title`/`aria-label`/`alt`/`data-placeholder`/option-label attributes). Anything without an
entry simply stays English, so nothing can break and translation can grow a piece at a time. It is
switched **only** from the two bilingual `translate="no"` `LangSwitch` controls — Settings → Language, and
the top corner of the character-select screen (`LangSwitch` in `Roster.tsx`); the
switch saves, writes `dnd5e-binder-lang-v1` and reloads back onto the screen it was made on. English mode
installs no observer and does no work.

**Display-time only, always.** Never edit `src/data/*.ts` to translate, and never translate by changing the
strings the app copies into `S` (`grantKey`, `featureIsPristine`, library joins, `S.classLevel`… all compare
English text). The engine skips `contenteditable` (the backstory editor's `innerText` is saved straight into
`S`), `textarea`, `translate="no"`, and the containers that show *untranslated* game data (items, weapons,
languages, proficiencies — see `SKIP` in `engine.ts`). Game data that HAS Hebrew entries (spells, features,
race traits, backgrounds) is translated everywhere it appears, by exact match; one without an entry stays
English. Long game-data sentences are never run through the regex patterns (`PROSE` in `engine.ts`), and the
open-ended patterns only accept known vocabulary — a half-translated sentence is a bug.

**Translating game data (spells, features, race traits, backgrounds, rules)** — done on the `experimental/hebrew-ui`
branch for everything the data files hold (`node tools/i18n-check.mjs` reports 100% in every group); not yet
merged to `main`. Weapons (`src/i18n/he/weapons.ts`: names, special texts, the picker's stat line), the class
one-liners (`CLASS_FLAVOR`) and the conditions inside feature effects (`fx` cond, shown in ★ chips) are covered
too (checker groups `weapons`, `names:class-flavor`, `effects`). Items, armor, languages and proficiencies
are NOT translated. Read
`i18n-glossary-he.md` first (terms, style rules, open ★ decisions). When game data is added or edited in
`src/data/*.ts`, the new English string shows up as untranslated in the checker's coverage — translate it too.
- Entries are `[English, Hebrew]` pairs passed to `heAdd([...])` in `src/i18n/he/<kind>.ts`, name and description
  as separate pairs, English copied exactly from the data file. A second, different Hebrew for the same
  English is recorded as a conflict instead of silently overwriting.
- `node tools/i18n-check.mjs` is the accuracy gate — run it after every batch. It compares each Hebrew entry
  with its English for every digit and `NdM` die, damage types, conditions, ability names, number words
  (two/half/twice…), the terms in `tools/i18n-terms.mjs`, leftover English, and conflicting duplicates. It
  exits non-zero on errors. It cannot judge style — a human proofreads.
  `--todo spells:0` / `features:Bard` prints the next entries to translate; `--groups` lists the groups;
  `--review spells:0` writes a side-by-side EN|HE page to `tools/review/` (git-ignored locally) for proofreading;
  `--review-all` writes every group's page plus `tools/review/index.html`.
- **A saved character keeps its own copy** of each spell/feature text from the day it was added, and the
  library has been edited since — so a sheet often holds an *older or hand-pasted version* that no library
  translation matches. `node tools/i18n-check.mjs --character Characters/<file>.json` lists exactly what is on
  that sheet and still English, flagging the older versions with the library's current text; give each its own
  `heAdd` entry (keep the numbers/terms in step with the library translation). This is how to cover one
  player's sheet without translating the whole library.
- The pickers' search boxes (spell/feature/race/background libraries, Combat cards, subclass/feat sheet) match
  a name typed in either language: filters go through `srch()` in `src/util.ts`, which searches the English text
  plus its Hebrew display text. Use `srch()` for any new filter over translated game data.
- **Editable fields show library text in Hebrew too** (the unlocked Features tab's name/description, the
  class a feature is filed under): `field()` in `engine.ts` swaps the *displayed value* of the feature
  `[data-li]` / `[data-srcname]` inputs and textareas whose value is exactly a game-data string with an entry.
  S keeps the English until the player types in that field (those fields write to S on `input`/`change`
  only) — and then the Hebrew text is theirs, which is safe for features because grants are tracked by
  `source.grantKey`, not the title. **Only extend this to a field whose text the app never looks up or
  parses.** Spell rows are excluded on purpose: `SPELL_DB` is keyed by the English name and
  `spellRulesCallout()` reads the English description. `BindInput` fields are out too: some (Overview's class line) are parsed as English.

**Adding or changing UI text:**
- A new static label/placeholder/tooltip: add `'English exactly as rendered': 'עברית'` to `I18N_HE`
  (keys are whitespace-collapsed; HTML entities are decoded, so write `&`, not `&amp;`). Split text sits
  in separate DOM nodes where the app splits it — a paragraph with `<b>`/`<i>` needs one entry per piece.
- A sentence with a number or name in it: add a `[regex, (m, tr, has) => hebrew]` to `I18N_HE_RX`
  (`tr()` translates a captured piece through the dictionary; `has()` says whether a piece has an entry, for
  patterns that must only accept known vocabulary — return `null` to decline; `heN(n, one, many)` picks
  singular/plural).
- A sentence the JS assembles from several fixed words (the Build summary line): wrap those words in
  `I18N.t('…')` — the identity in English — and give each an entry. Don't rely on regexing the result.
- A word that means something else elsewhere (weapon tag "Light" vs the cantrip): key it
  `'<first class of its parent>|Light'` (see `wpn-tag|Light`) so it only applies in that element.
- Keep HP/AC/DC, dice notation and the formula tokens PROF/LVL/STR… in Latin wherever the player is told what
  to *type* — the formula fields parse those tokens. Elsewhere the engine writes ability abbreviations out in
  full on screen ("+2 CHA" → "+2 כריזמה", "Dex +0" → "זריזות +0"; `abFull()` in `engine.ts`). It leaves alone
  any text mentioning PROF/LVL (formula help and formulas) and English prose, and the context-keyed lookups.
- Find what's still untranslated by running the app in Hebrew and calling `I18N.missing()` in the console
  (`copy(I18N.missingSkeleton())` gives paste-ready dictionary lines). Game-data text will show up in it too.

**The layout mirrors in Hebrew.** `engine.ts` puts `dir="rtl"` on `<html>`, and `src/styles/styles.css` is written with
CSS logical properties (`margin-inline-start`, `padding-inline-end`, `border-inline-start`, `inset-inline-end`,
`text-align:start`, `float:inline-end`, `border-start-end-radius`…), which render exactly like the old
left/right values in English and flip on their own in Hebrew. **Write new CSS the same way — never a bare
`left`/`right`/`margin-left`/`padding-right`/`border-left`** unless it must stay physical. The deliberate
exceptions, and what can't be expressed logically, are in the "Right-to-left layout" block at the end of
`src/styles/styles.css`: `left:50%` + `translateX(-50%)` centering; the campaign map (pan/zoom anchors top-left); the two
Combat side handles (`writing-mode:vertical-rl` turns "inline" into up/down, so they keep physical sides and are
swapped there by hand); slide-in transforms, which multiply by `var(--flip)` (1, or −1 in RTL). In JS, read
`scrollLeft` direction-agnostically (it runs negative in an RTL scroller — see `Tabs.tsx`), swap
ArrowLeft/ArrowRight in RTL, and set `style.insetInlineStart` rather than `style.left`. Number pairs that read
left-to-right even in Hebrew (`current / max` HP) get `direction:ltr` in that block.

Inside the mirrored page the engine still fixes up text direction. After translating a node it puts
`dir="auto"` (or `rtl` when a line opens with an English name but is mostly Hebrew) on its *text box* — never
on a flex/grid container, which `dir` would mirror. Untranslated English that is a sentence, or starts/ends on
punctuation, gets `dir="auto"` too, so its full stop stays on the right end. Each run of Latin/number text
inside Hebrew becomes an LTR island (U+2066/U+2069), so `1d4+4` / `+2` / `Bard 6` stay in one piece, and a bare
signed number node (`+4`, `-10`, `±0`) is wrapped the same way so its sign doesn't jump to the other side.
Where the app renders the player's own text next to a label, wrap it in `<bdi>` (see the Overview whisper
lines). Arrows are not mirrored by bidi: in Hebrew text "forward/next" is `←` and "back" is `→` (`‹ ›` *are*
mirrored automatically). Keep invisible bidi characters out of source: write them as
`\u2066` escapes.

**Fonts:** none of the Latin faces has Hebrew. `styles.css` aliases bundled Hebrew files (`src/assets/fonts`) to the same family names
with `unicode-range` limited to the Hebrew block: Assistant to Alegreya Sans, David Libre to Grenze Gotisch, and David Libre to
Cinzel and Crimson Pro (the printed sheet and the wizard's portrait card only). **Those `@font-face` weight/style descriptors must mirror the
`@fontsource` imports in `src/main.tsx`**: the browser picks a weight/style set first and only then looks glyphs up inside it,
so a Hebrew face with different descriptors gets chosen for Latin text too and strips it of glyphs. If you change those
imports, change those rules to match. Any `font:` shorthand resets the figures, so `shell.css` sets lining figures for all.

**Verifying:** check in a browser: English must look exactly as before (the only
intended difference is that Hebrew text already in the app now uses the bundled font) — after any CSS change,
screenshot the tabs and overlays in English before and after and diff them pixel for pixel; a logical-property
slip shows up there at once. In Hebrew, click every tab/modal and check `I18N.missing()`, check both drawers
slide in from the correct edge, the tab strip scrolls from the right at phone width, watch for clipped labels
and Hebrew-only overflow at tablet widths, and confirm no translated text appears in a saved character (the
export is still exactly `S`).

## End-of-task changelog line

After finishing a change (a bug fix, a new feature, a data addition/correction — anything the user
might want in a GitHub commit message or release notes), end the response with a short suggested
title line for it, clearly marked so it's easy to spot and copy, e.g.:

> **Changelog:** Add advantage-on-save reminders to Features/Skills/Overview

Keep it to one line, written the way a changelog entry reads (imperative, no trailing period), not
a recap of the conversation. This is a convenience, not a commit — don't run any git commands
because of it, and skip it entirely for pure investigation/discussion turns with no actual change.
