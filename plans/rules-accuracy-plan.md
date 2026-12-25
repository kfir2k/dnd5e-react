# Rules accuracy and presentation: audit and roadmap

Audited 2026-12-25 on `experimental/ui-redesign` (4bee36a). Rules: D&D 5e **2014**, reference dnd5e.wikidot.com.
Progress is noted under each phase. This plan replaces the "remaining classes" list in `wikidot-feature-verification-plan.md`.

- Every finding, with a verbatim source quote and a proposed fix: [rules-audit/findings.json](rules-audit/findings.json) (788 rows).
- All 77 listed feats, extracted: [rules-audit/feats.json](rules-audit/feats.json).

**Principle for every phase: guide, don't restrict.** A rule may fill in, suggest, sort, explain or warn. It never blocks, hides
without a way back, or overwrites something the player typed.

---

## 1. What the audit found

### How it was checked
Pages were downloaded as HTML and turned into text by script, so nothing passed through a paraphrase. Tables were compared by script. Feature
wording was compared by seven read-only Sonnet reviewers, and each of their quotes was then matched against the page text (782 of 788 match; the
other 6, all races, are marked for a second look in Phase 2). Opus checked engine claims in the code or by running it, and spot-checked the
severe findings; it did not re-check all 788. Fix from the quote, not from the summary.

### What is already right
| Area | Result |
| --- | --- |
| Spell level, school, casting time, range, duration, components, ritual, concentration | 522 spells compared; one casting time incomplete, none wrong. The eight tagged "(UA)" on the site's index are published: keep them |
| Slots: full, half, third, Artificer, Pact Magic, multiclass table | Correct by code review, with existing tests |
| Known / prepared / cantrip tables, Mystic Arcanum, multiclass prerequisites | No error found, except that Blood Hunter's prerequisite (INT 13, and STR or DEX 13) is missing |
| Subclasses from Wizards of the Coast books | All present |
| Invocation level and pact prerequisites | All match |
| Upcasting and cantrip scaling | Correct in the spell *text* (but not in the number shown, see E5) |
| Types, lint, 246 unit tests, Hebrew gate | Green before any change |

### Findings by kind
| Kind | Total | Severe (wrong result at the table) |
| --- | --- | --- |
| Wrong text or number | 209 | 124 |
| Right text, but the app doesn't track it (action type, uses, automatic bonus) | 358 | 15 |
| Text leaves out something needed in play | 156 | 1 |
| Feature or trait missing | 65 | 4 |

Races are the weakest area (150 findings), then Paladin (67), Blood Hunter (64) and Warlock (60). Fighter and Cleric were marked "fully verified" by the earlier
pass and still have 18 wrong statements: that pass relied on web summaries. Scripted text is the standard from here on.

### Engine problems (each one affects many characters)
| # | Problem | Evidence |
| --- | --- | --- |
| E1 | **Always-prepared spells don't exist.** Domain, oath, circle and specialist lists are text at best and missing for all 14 domains and 9 oaths. Nothing is added, and nothing is left out of the prepared count | A Life Cleric 5 has no domain spells |
| E2 | **No spell knows its classes.** The picker and Level Up offer a Cleric every spell in the game, with no hint | No such data in `src/data` |
| E3 | **Action types are missing.** 113 class rows name an action, bonus action or reaction and carry no type | Rogue 10: Cunning Action and Uncanny Dodge under "Always on", while the Bonus Action and Reaction lanes say "Nothing on this sheet needs it yet" |
| E4 | 21 ritual spells cast as an action (Detect Magic, Silence, Water Breathing…) land in "Other": `spellActionType()` compares with `'A'`, the data says `'Ar'` | Run |
| E5 | Cantrip damage is always the 1st-level die | Cleric 6 shows Sacred Flame 1d8; it is 2d8 |
| E6 | **Level Up uses the old CON.** Raising CON at an ASI level counts the old modifier, and earlier levels get nothing | Fighter 4, CON 15→16: max HP 36, should be 40 |
| E7 | Tough and Dwarven Toughness freeze at the level they were added | `libEntryToFeature`, `raceEntryToFeature` |
| E8 | Race and background cards drop the action type and every mechanic newer than plain uses | `raceEntryToFeature`, `backgroundEntryToFeature` |
| E9 | 46 of 77 feats are only a name. The other 31 never apply their ability score increase | Resilient: no save, no +1 |
| E10 | No effect adds a flat number to saves (Aura of Protection), and "while wearing armor" can't be said (Defense gives +1 AC unarmored) | `saveTotal()`, `fxStat('ac')` |
| E11 | Speed shows the typed value; a permanent bonus appears only in the breakdown | Monk 10: 30, not 50 |
| E12 | **Level Up says "HP only" when it isn't.** It lists new cards, never growth: Extra Attack (2), 3d8 Divine Strike, more ki, a new spell level | Shown at 122 of 266 class levels, one subclass per class (ASI levels included; for some it is true) |
| E13 | An ability can pass 20 with no notice | STR 19 + 2 = 21 |
| E14 | **Correcting the library doesn't reach existing characters, and has a side effect.** A card keeps its old text, stops counting as untouched, and is then left behind on a subclass change | Run: `featureIsPristine` turns false |
| E15 | All six basic blood curses are granted at 1st level; a Blood Hunter knows one | `grantedPlan()`: the rows have no `pool` |

E14 has to be solved **before** any text is corrected.

### Missing content (official, not Unearthed Arcana)
- Spells: **Conjure Fey**, **Create Spelljamming Helm**; Plant Growth lacks its 8-hour casting.
- Feats: 28 from Bigby, Planescape, Dragonlance, Eberron, Book of Many Things and Mordenkainen's; third-party ones (7 Tal'Dorei, 3 Plane Shift) fall under D3.
- Lineages: Custom Lineage, Warforged, Kalashtar, Dhampir, Hexblood, Reborn, the Fizban dragonborn, the Spelljammer races and others.
- Backgrounds: about 60, mostly from setting and adventure books.
- Class features: Monk Extra Attack, Thousand Forms, and most of Tasha's optional features.
- Subclasses: only third-party ones (Tal'Dorei, Exploring Eberron, Plane Shift).

### Presentation
- The new Combat page has the right structure (three lanes, "Always on", limited uses). Its faults come from the data (E3, E4, E5, E8).
- The old design shows the same cards with Action / Bonus / Reaction tags, so data fixes improve both designs at once.
- While reading, neither Features page says at a glance what kind of thing a feature is, what it costs or when it comes back.

---

## 2. Decisions

Settled 2026-12-25: the table plays by dnd5e.wikidot.com, and the rest was left to judgement.

| # | Question | Decision | Affects |
| --- | --- | --- | --- |
| D1 | Which printing of a race? The data mixes *Volo's / Mordenkainen's* traits with *Monsters of the Multiverse* ones (Kobold, Goblin, Orc, Hobgoblin, Minotaur…) | The printing a race's page puts first (*Monsters of the Multiverse* where it has one, as the +2/+1 data already assumes). The others on the page come back as variants in Phase 7 | Phase 2 |
| D2 | Tasha's optional class features (Steady Aim, Favored Foe, Primal Companion…) | Offered and marked "Optional", never added automatically | Phases 2, 5 |
| D3 | Third-party books hosted on Wikidot (Tal'Dorei, Exploring Eberron, Plane Shift) | In, last, and marked with their book: they are on the site, and Blood Hunter is one already. UA and homebrew pages stay out | Phase 7 |
| D4 | CLAUDE.md freezes the old design as it looked at de042ec | Lift the freeze only for the badges and Level Up lines of Phases 5 and 6, in the old design's own styling | Phases 5, 6 |

"Legacy UI" is read as the **old design** (`src/classic/`). The `legacy/` folder stays untouched.

---

## 3. Roadmap

Order: make corrections safe → fix what is wrong for everyone → correct the data → add what is missing → show it better.

### Phase 0. Make corrections safe
1. **`tools/rules/`**: fetch a page into `wikidot-cache/` as verbatim text; `npm run rules` compares spells, class lists, race core fields
   and feature levels with the cache and exits 1 on a difference. Known site errors (Tsunami, Create Homunculus, Spirit of Death in the index)
   go in a list with their reason, as `tools/monsters/fixes.mjs` does.
2. Replace the old summary files in the cache with verbatim text, keeping their hand-written notes.
3. **Updating cards (E14):** record a hash of each library text that gets replaced. On load, a card whose text is a known older version *is*
   untouched and takes the new text and mechanics. A card the player edited is never changed; it gets a quiet "The rules text was updated" with
   *View* and *Use it*. Uses spent, on/off state and Undo are kept.
4. `apply-patch` script: takes corrections as JSON (`group`, `name`, fields, quote), writes `libraries.ts`, records the old hash, and lists the
   Hebrew strings to redo. Old Hebrew entries stay, for old saves.

*Done when:* a sheet exported today loads with the same choices, uses and edits; an untouched card updates; an edited one doesn't.
*Since 25 December 2026:* untouched cards no longer update by themselves either; every correction is only offered (Phase 7).

**Done 2026-12-25.** `src/data/superseded.ts`, `src/rules/library.ts`, `src/rules/libUpdate.ts`, `LibNotice.tsx`; `tools/rules/` (`fetch`, `check` = `npm run rules`,
`apply`, `sheets`). The cache is verbatim. The check also covers armor and weapons, which the audit had not: they agree with the site.
Found on the way and fixed: with automatic features on, a maneuver, invocation or curse picked in Level Up vanished the next time the build was
worked out (`pickStands()` in `grants.ts`).

### Phase 1. Engine fixes
E4, E5, E6, E7, E8, E11, E13, E15, plus Eldritch Mind (gives save proficiency) and Observant (passive Investigation).
- E6: max HP moves by the CON change × level, shown as its own line. A hand-set maximum is only offered the change.
- E13: "Above 20: usually the maximum" beside the score, no cap.
- E11: show the total and keep the typed base. A speed typed by hand counts as the player's own total: only what is switched on is added to it.

*Done when:* each has a unit test that fails today.

**Done 2026-12-25** (`src/test/rules-engine.test.ts`), with effects that ask for armor (`needs`) brought forward from Phase 3, the race and spell
rows `npm run rules` named, and Blood Hunter's multiclass requirement.

### Phase 2. Correct the data
All 209 wrong statements, 156 incomplete texts and the action types, by class, then races. Severe first. The 16 Battle Master maneuvers and the
Elemental Disciplines were not checkable from the pages fetched: fetch their own pages here.

*Done when:* every finding is fixed or marked "right as it is" with a reason, and `npm run rules` and `npm run i18n` pass.

### Phase 3. Automatic effects and feats
1. New effect kinds, only these: a flat save bonus (all or one ability, optional condition) and `needs: 'armor' | 'no-armor' | 'no-heavy'`.
2. Fill in passive bonuses: initiative (Swashbuckler, Gloom Stalker, War Magic, Chronurgy), natural armor, resistances, skills, senses.
3. Uses that grow (Action Surge, Indomitable, Experimental Elixir, runes) through the existing `usesLv`.
4. All 77 feats get a row. A feat may ask for a choice (ability, skill, damage type) when taken; prerequisites are shown, not enforced.

*Done when:* E9 and E10 are gone, and a table test covers one character per class at 1, 5, 11 and 20.

### Phase 4. Spells
1. **Class lists** (E2), generated from the nine class pages already cached. The picker opens on "Cleric spells" with **All spells** one tap away;
   a spell from outside the list can always be added and says "Not on the Cleric list". Optional Tasha's additions are marked.
2. **Always-prepared spells** (E1): the existing `LibEntry.spells` gains a class level and "always prepared". About 30 lists are granted this way;
   9 Ranger and Sorcerer lists are extra spells known; 9 Warlock lists only widen what can be learned. Already on the sheet: marked, not doubled.
   Existing characters get one offer to add them.
3. Damage at the level it is cast (E5 extended): the card shows the die for the chosen slot.
4. The two missing spells and Plant Growth.
5. Over the known or prepared count: a warning with the count, never a block.

*Done when:* a Life Cleric 5 has its six domain spells, always prepared and uncounted, and removing the domain removes only those.

**Phases 2, 3 and 4 done 2026-12-25.** 885 reviewed changes in `rules-audit/patches/` (each with the site's words), written by Sonnet per class, checked by
other Sonnet agents against the page and by Opus. New: `savebonus`, `halfprof`, `immune`, `move`, choices on cards (ability, skill, spell, pool option), optional
features, class spell lists, always-prepared spells, damage per slot, counts that say when they are over.
Left as text, because the app can't work it out: uses that several cards share in an unusual way (Curse Specialist's extra Blood Maledict), Profane Soul's
pact slots, Sorcerous Restoration's 4 points, damage tied to one chosen weapon (Crimson Rite, Elemental Cleaver), resistance that depends on a condition (not shown on the damage
pad), the other background features a page offers (Bad Reputation, Retainers), and the +1/+1/+1 option of *Monsters of the Multiverse* races (Phase 7).

### Phase 5. Level Up
1. **"What improves"** beside "What is new": compare the class at both levels and list each change, e.g. "Sneak Attack 5d6 → 6d6". It is computed
   from the same tables the sheet uses, so it can't disagree with it. "HP only" appears only when true.
2. New always-prepared spells and a newly reached spell level are announced.
3. Choices (subclass, fighting style, maneuvers, expertise, feats) show how many are left and why an option is unusual. Sealing with choices open is
   allowed and says so.
4. Feat and ability choices show their effect before choosing. Multiclass: prerequisites, proficiencies gained, and "no second Extra Attack".

*Done when:* all 14 classes × 20 levels match the class table by script.

**Done 2026-12-25** (`rules/improves.ts`, `level-up.test.ts`: 14 classes × 19 level-ups against the site's tables). Expertise is now asked on its card, and a
Bard's second Expertise at 10th level, which never reached the sheet because both rows had one name, does.

### Phase 6. Presentation in both designs
One shared description of a card (`rules/describe.ts`): kind, cost, uses left, recharge, short text, full text. Each design draws it in its own style.
- Badge with icon **and** word: Action, Bonus Action, Reaction, Passive, Free / Special. Never colour alone.
- "2 of 3 · short rest", "Costs 1 ki", "Recharges on a long rest".
- Short text first; "Full rule" opens the details and the source book.
- Badges for *Always prepared*, *Concentration*, *Ritual*, *Not on your list*, *Optional*, *Custom*.

*Done when:* both designs are checked at 1180×820, 820×1180 and 390×844, in English and Hebrew, and `tools/contrast.mjs` passes in every theme.

**Done 2026-12-25**, checked at 1180×820, 820×1180 and 390×844 in both languages; contrast passes in all nine themes. Left out: the source book on each card
(the rows don't hold it, except where the text names a setting book).

### Phase 7. More content
By D1 and D3: missing feats, lineages and variants, backgrounds. Independent of the rest, so it can be cut or spread out.

---

**Done 2026-12-25.** 64 backgrounds, 24 lineages and 88 variants (523 rows), each checked against its page by a second reader; a race's first printing is its own and the
others are picked beside it on Build. No card, edited or not, is changed by a correction: it shows both side by side, with Keep mine, Replace and Undo (`rules/ruleNews.ts`, `components/RuleNews.tsx`).
Left as text: Curse Specialist's extra Blood Maledict, Profane Soul's slots, Sorcerous Restoration, damage tied to one weapon (Crimson Rite, Elemental Cleaver), conditional
resistances on the damage pad, the source book on each card, Custom Lineage's darkvision (set by hand on Build). New lineages have no portraits of their own and aren't in the wizard's short list.

## 4. Who does what

| Work | Model |
| --- | --- |
| Phases 0 and 1, new effect kinds, always-prepared design, Level Up comparison, final review of each phase | Opus |
| Corrections by class, feat rows, spell lists, Hebrew, design work from an agreed description, tests | Sonnet |

**No two agents edit the same file.** `libraries.ts` holds every class, so data agents don't touch it: each writes a patch file and the Phase 0
script applies them one after another. The file isn't split. Hebrew is handled the same way.

**Batches** (Phases 2 and 3): Barbarian + Bard + Cleric · Druid + Fighter + Monk · Paladin + Ranger + Rogue · Sorcerer + Warlock + Wizard ·
Artificer + feats + Blood Hunter · races. Each gets only its rows of `findings.json` and its cached pages.

**QA is a different agent from the writer.** It sees the patched row and the page, not the writer's reasoning. A disagreement goes to Opus.
Goes straight to Opus: rules that interact (multiclassing, Extra Attack, Channel Divinity), anything needing a new effect, two printings that differ.

**Gate after each phase:** `npm run check`, `npm run rules`, `npm run i18n`, `npm run e2e` in both designs, `SAVED_ONLY=1` parity, and every
file in `Characters/` loaded before and after with the differences read. Then a commit you can go back to.

## 5. Risks
| Risk | Answer |
| --- | --- |
| Changing characters in play | Phase 0 first; numbers that change on load are listed once ("What changed on this sheet") |
| Homebrew overwritten | Only text that matches a known library version is ever updated |
| Hebrew falls behind | The patch script lists the strings; the gate must be at 100% before a phase closes |
| Blood Hunter is third-party content on Wikidot (from D&D Beyond) | Audited like the rest; it stays because the app already ships it |
| Items, armor and weapons | Not covered by this audit; add them to `npm run rules` in Phase 0 |

## 6. Left out on purpose
2024 rules, Unearthed Arcana, a new state model, enforcing any rule, and rewriting descriptions that are only short, not wrong.
