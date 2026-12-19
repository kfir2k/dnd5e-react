# Hero’s Codex | DM combat brief for Claude

Use this file as the primary implementation prompt. Start with P0 parts 01–05 unless I specify a different scope. Work through each part in order, checking existing behavior before writing code. Complete and test the requested scope. Leave P1–P3 as the ordered backlog unless requested. The companion checklist uses the same part numbers and does not define a second feature set.

Build the DM tool inside the existing Hero’s Codex React application. The DM should be able to run combat while speaking to friends, recover after interruptions and use physical dice. Choose the interface, navigation within the workspace and responsive layout yourself. No mockup is required. The two archived illustrations are optional historical references. Use the repository and edition-appropriate data for all values.

Preserve the existing theme, keyboard access, wide mode, mobile support, character sheets, backups, map, Party Table and GitHub Pages deployment path. Keep the current stack. Do not deploy or modify production data. Use fixtures and emulators for tests.

## Status

| Part | State |
| --- | --- |
| 01 Enter and leave the DM workspace | Done |
| 02 Run an improvised fight and recover it | Done |
| 03 Connect the party and read shared stats | Done. Saves, darkvision, defenses and stress need the new database rules (below) |
| 04 Find monsters and prepare reusable encounters | Done, with all 334 monsters of the SRD 5.1 |
| 05 Track effects and finish the first release | Done |
| 08 Share initiative safely | Started, on request: players see the round and the effects on them. The turn order is not shared |
| 06, 07, 09–11 | Backlog |

### What was decided

- **Where it opens:** the character list (with "Fight in progress" when one was left running), an icon in the sheet's header
  beside Party Table (hidden on phones, where the header is full), and the Party Table window. "Back to Characters" always
  returns to the character list. A reload returns to the DM Screen if that browser tab was on it.
- **At 0 HP:** players and guests are *down* and keep their turn. Allies, neutrals and enemies are *out* and are skipped.
  "Bring back", or healing above 0, returns them.
- **Unknown HP:** shown as `?`. Damage is counted up, and comes off when a maximum HP is entered.
- **Previous and Undo:** Previous only moves the turn. Undo only reverses edits. It survives a reload and goes back 60 steps,
  but not past the start of the fight.
- **Ending a fight:** asks first. Players and guests stay listed for the next one with their HP and notes; everyone else
  and the log are cleared.
- **No initiative yet:** they act last, marked, until a total is typed or rolled. Players are never rolled for.
- **Monsters:** all 334 of the SRD 5.1 (CC BY 4.0). Every number was compared with a second copy of the SRD; where the two
  differed, with a third and with the game's arithmetic. Eleven records were corrected (`tools/monsters/fixes.mjs` says why for
  each). Monsters outside the SRD, such as the beholder or the mind flayer, can't be shipped; the DM can make them, copy one,
  or change a single creature for one fight.
- **Favorites:** a star on every monster keeps it at the top of the list; "Favorites" shows only those. Kept on this device.
- **Controls:** one crimson button per view for the next thing to do, solid brass for what commits something, quiet plates
  for the rest; fields are one consistent recessed style.
- **Pictures** come from dnd5eapi.co, shrunk and shipped with the app (7 MB in all, downloaded only as they are seen). The
  project does not state who made them or under what licence. Players' devices never download them.
- **Hidden creatures** take their turns as usual and are only marked for the DM. Nothing shared with players mentions them.
- **Linked players** are read only. Their HP comes from their own sheet, never from here, and an HP drop only asks about
  concentration. "Track them here instead" unlinks one.
- **Effects:** "the end of their next turn" skips the turn it was made in. If the creature a clock waits for leaves the fight,
  the clock runs on rounds. Going back a turn revives what ran out; answered questions are never asked or applied again.
- **Players see** the DM's round and the effects on them at the top of their Combat tab, when the DM opened the table. On by
  default, with a switch in the party window; "The player can see its name" can be turned off per effect. An effect that ends
  on someone else's turn shows its name only, so it can't give a hidden creature away. Nothing changes on their sheet.
- **The order can be dragged:** a row with the mouse, the dotted grip with a finger. The arrows under Reorder remain.
- **At 0 HP:** concentration ends, and damage to a downed character counts as one failed death save (correct it by tapping).
- **The party is on the page, inviting is a window:** each player is a tile (connected or not, their own HP, "Add" / "In the
  fight", and a menu for absent). The window behind "Invite players" holds only the code, link, QR and what the players see.
- **A connected player's HP is theirs.** The DM can take over ("Track them here instead") only after their device has left.
- **Opening the screen** with nothing waiting asks first: load a saved encounter, or create a new one.
- **End fight** is a button in view and asks before it ends anything. Before the fight, each row has its own remove button.
- **Signs on the numbers:** ability glyphs and colours from the sheet, green plus / red minus, a filled dot for proficiency,
  shields for weak / resists / immune.
- **The SRD credit line is off the DM Screen**, to move to a credits section. Until that exists the licence's attribution is
  not shown anywhere: it must be there before publishing.
- **Menus for the rarer things:** Reorder, Save and the log sit under the order's "…"; moving, the stat block and
  the portrait under the details' "…". Defeated, Hide and Remove stay as buttons. Numbers and side fold away during a fight.
- **Search and keys:** Ctrl+K or `/` searches the fight, the waiting players, the monsters, saved encounters and actions;
  Enter on a monster adds one and stays open for the next. `N` next turn, `P` previous, `U` undo.
- **Monsters:** All / Favorites / Yours, and a "Quick add" shelf of the starred and the lately used ones.
- **The turn bar** shows who acts with their portrait, and the faces of who follows (a dotted line where the round turns).
- **Players' own "Start encounter"** is hidden while the DM is showing them a running fight.

### Setup needed

Paste `database.rules.json` into Firebase → Realtime Database → Rules and publish it. It adds two
things: one optional, size-limited field that only its own player can write, and the DM's seat, which only the device that opens
the table can take. Until then the table works as before, the extra stats show as "?", and players don't see the round.

### Known limits

- The fight and the saved encounters are on this device only and are not in any backup file. Anyone using it can open them.
- A player on an older version of the app shares the card without the extra stats.
- Rolls use average HP and one damage total per attack; damage after a failed save is shown but typed in by hand.
- The log keeps the latest 600 entries.

### Checks

- `npm run check`, `npm run i18n` and `npm run build` pass. Unit tests: 236, of which 81 are for the DM Screen.
- `npm run e2e` passes: 36 tests, of which 20 are for the DM Screen. `e2e/dm-release.spec.ts` runs the P0 release test below
  with four player tabs, reads everything sent over the table to make sure no hidden creature is in it, and checks a 1366×768
  laptop and a 390 px phone (nothing off the screen, every control named).
- The build from before the DM Screen was compared with the new one: with the DM buttons hidden, every tab of the six sample
  characters is identical in English, Hebrew and at 390 px. The click-through scenarios differ in no step that still runs; 22
  outdated steps run in neither build.
- `database.rules.json` itself is tested, by a small in-memory database that runs its expressions (`src/test/rulesDb.ts`):
  nobody else can take the DM's seat, speak as them or close their table, and everything else works with the older rules too.
  It is not Google's own emulator, which needs Java.
- Not tested: a real Firebase table, a real phone or tablet, Safari or Firefox, or a screen reader.

## Delivery order

| Priority | Parts | Release outcome |
| --- | --- | --- |
| P0 | 01–05 | Run a real session with a prepared or improvised fight, live party reads, reminders and local recovery |
| P1 | 06–08 | Run larger fights and bosses, then share initiative safely |
| P2 | 09–10 | Improve preparation, player requests and session review |
| P3 | 11 | Optional campaign tools, each separately scoped |

Use the numbered parts as checkpoints. Dependencies below are technical prerequisites. If one integration is blocked, continue independent work in scope and record the gap. Never silently mark a partial feature complete.

## P0 · First playable release

### 01 · Enter and leave the DM workspace
Depends on repository inspection only.

- [x] Inspect project instructions, app shell, storage, dice helpers, edition, Bestiary, Party Table, Firebase rules and GitHub Pages base path. Identify reusable components and run baseline checks.
- [x] Put a visible “Open DM Screen” button directly on character selection, including its empty state. One click opens the advanced workspace offline without choosing or creating a character, opening a sheet or joining a table. Support a secondary shortcut from Party Table.
- [x] Provide “Back to Characters”. Preserve selection and sheet data. Opening the workspace grants no shared privileges.

**Pass when** desktop and phone users can enter and return with zero or several characters, without publishing a dummy PC or altering saves.

### 02 · Run an improvised fight and recover it
Depends on 01.

- [x] Start with names and initiative alone. Add AC, HP, notes or portraits later. Support PCs, guests, allies, neutral NPCs and enemies. Keep stable instance IDs, including duplicate names.
- [x] Enter physical rolls, roll missing monster totals with modifiers, resolve ties manually and allow group initiative. Preserve zero and negative totals. Show the current actor, next actor and round. Support reorder, previous, next, late arrivals, removal, defeat and confirmed end. Keep downed PCs in order. Handle an empty list.
- [x] Separate the active turn from inspection and targeting. Apply damage to temporary HP first, clamp known HP, allow healing and manual corrections. Record a private log with before/after values. Previous moves the turn, Undo reverses a local edit.
- [x] Autosave versioned DM state locally after each change. Restore the active fight on reload or return from character selection. Make save failures visible. Keep private state out of character exports and shared records.

**Pass when** an unplanned tavern fight starts with two names. Add a third mid-round, inspect a target, apply and undo damage, cross the round boundary in both directions and reload. Verify exact order, actor, round and HP.

### 03 · Connect the party and read shared stats
Depends on 02.

- [x] Reuse existing code, link and QR flows. Let the DM choose participants, mark absences and add local guests. Subscribe once, clean up on leave and merge by stable member ID. Keep the last known values visibly stale during a disconnect. Distinguish unknown from zero.
- [x] Prioritize shared HP, temp HP, AC, conditions and concentration. Make class, level, saves, initiative modifier, passive Perception and Insight, speed, darkvision, defenses, death saves and custom stats such as Stress accessible when shared. Show missing initiative totals.
- [x] Keep synced sheets player-controlled. DM previews and Undo must never overwrite a remote sheet. Continue local play offline. Keep notes, hidden actors and monster data local. Explain the limits of privacy on shared devices.

**Pass when** Darcy updates HP on her device during a wolf’s turn. The DM sees the change without losing the turn. Disconnect and reconnect twice with no duplicate rows, listeners or unintended writes.

### 04 · Find monsters and prepare reusable encounters
Depends on 02. Use 03 for linked players.

- [x] Reuse compatible data or integrate a permitted, attributed SRD catalog matching the project edition. Support name, type and fractional CR filters, loading, empty, error and retry states. Preserve the existing device-wide Bestiary journal. Allow custom creatures, cloning and encounter-only overrides.
- [x] Make full stat blocks available in planning and combat. Prioritize multiattack sequence, actions, bonus actions, reactions, reach, attack bonuses, damage types, dice, average damage and save DCs. Include abilities, saves, skills, movement, senses, defenses, traits, spells and special actions. Support physical or digital rolls with DM confirmation.
- [x] Name, save, rename, duplicate, load and confirm deletion of templates. Adjust quantities and count individual creatures. Include objectives, private tactics and hidden reinforcements. Snapshot the roster separately for each run. Never overwrite a live run silently. Review initiative before starting.

**Pass when** Old Mill Ambush contains four PCs, two Dire Wolves and one hidden Wight. Display three enemies to the DM. Damage Wolf A only, reveal the Wight mid-round and start a fresh copy with both wolves restored. The original template remains intact.

### 05 · Track effects and finish the first release
Depends on 02–04 for end-to-end testing.

- [x] Track source, targets, duration, expiry anchor, repeat saves and concentration. Support start/end of a specific actor’s turn, a round, an initiative count and manual expiry. Add free-text reminders for homebrew events.
- [x] Prompt for recorded damage to a concentrating creature, ongoing damage, repeat saves and eligible death saves. Allow resolve, dismiss, defer and override. A synced HP correction alone cannot determine a failed save. Preserve unresolved reminders through reloads. Prevent duplicate side effects on Previous or reconnect.
- [x] Verify the first release with the scenario below. Fix regressions before calling P0 playable.

**Pass when** an effect on Wolf B expires at the end of Darcy’s next turn even after reordering. A separate werewolf check appears on Cassian’s turn. Refreshing and stepping backward never applies damage twice.

## P1 · Larger encounters and shared turns

### 06 · Resolve multiple targets
Depends on 02–05.

- [ ] Select targets, enter one damage roll and type, record individual saves and exceptions, flag defenses and preview each result. Permit manual overrides. Commit local changes as one undoable action. Show pending results for linked players separately.

**Pass when** six targets receive mixed results including immunity, and one Undo restores every local value without changing a linked sheet.

### 07 · Manage bosses and waves
Depends on 04–05.

- [ ] Track reactions, legendary actions and resistances, recharge, spell slots and limited uses per instance. Use the chosen edition and creature text for timing. Offer optional reminders and manual corrections for recharge and lair actions.
- [ ] Prepare waves triggered by round, surviving enemy count or manual release. Ask the DM before adding participants. Preserve initiative and secrecy.

**Pass when** two identical monsters spend resources independently and a round-three wave waits for confirmation, including after a refresh.

### 08 · Share initiative safely
Depends on 03–05 and enforceable server-side permissions.

- [ ] Accept a player’s own submitted initiative, preserve manual entry and allow DM correction. Publish an allowlisted view of round, visible order, current and upcoming actor. Provide optional turn alerts. Default to private. Support hidden creatures and aliases, including during a hidden turn.
- [ ] Verify authorization with mocks or Firebase emulators. A join code alone grants no DM authority. Never send private records, hidden IDs, counts, HP or stat blocks. If permissions are insufficient, keep sharing disabled and document required rules.

**Pass when** two player clients can submit only their own rolls, cannot advance combat and receive no secret enemy data, even by inspecting the payload.

## P2 · Preparation and feedback

### 09 · Improve encounter planning
Depends on 03–04.

- [ ] Add favorites, recent monsters, size, environment and trait filters where supported. Allow pinning shared party stats. Estimate difficulty with the selected edition, party size, levels and explicit assumptions. Show current party health and action counts as separate context.

**Pass when** changing attendance updates the estimate and missing inputs produce a clear explanation.

### 10 · Send requests and review combat
Depends on 02 for summaries and 06 plus 08 for player requests.

- [ ] Send targeted save or damage requests with manual or digital responses. Support accept, adjust and decline. Deduplicate retries. Let the DM opt into descriptive health bands or explicit HP disclosure for revealed enemies only.
- [ ] Summarize rounds, damage and healing from confirmed log entries. Label incomplete data. Keep private notes out of player summaries.

**Pass when** reconnecting after accepting a request never deducts HP twice and undone damage is excluded from totals.

## P3 · Optional extensions

### 11 · Expand beyond combat
Depends on a stable P0. Scope each extension independently.

- [ ] Evaluate map integration, persistent NPCs, campaign organization and environmental effects.
- [ ] Evaluate private or public dice, loot, XP distribution and optional audio. Require secure sharing for public events and explicit confirmation for character changes.

**Pass when** each chosen extension has its own use case and test, can be disabled, and leaves quick combat usable without campaign setup.

## P0 release test

Open the DM Screen from an empty picker. Prepare Old Mill Ambush offline. Connect Cassian (Fighter, AC 18, 50 maximum HP), Darcy (Cleric), Dante and Mira. Add two Dire Wolves and a hidden Wight. Verify seven participants. Dante rolls 21 and Wolf A rolls 18. Apply 18 damage to Wolf A at 37 HP. Confirm 19 remaining, Wolf B still at 37 and Dante still active. Advance to Wolf A and inspect Cassian without moving the turn. Add a reminder, return to character selection, resume and refresh. Reconnect Darcy, reveal the Wight and finish the round. Verify no duplicates, lost effects, accidental disclosures or changes to source sheets. Use these values only in tests.

Check a 1366×768 laptop and a 390px phone. Verify keyboard operation, visible focus, named controls, readable HP and accessible turn controls without horizontal page scrolling. Run available build, lint and tests. Record actual results, skipped checks, remaining limitations and any setup required.
