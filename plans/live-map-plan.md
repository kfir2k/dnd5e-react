# DM's live map

**Status (2026-12-23): parked.** Not in the app. It was built once, tried on localhost and set aside.

## The idea

The DM, on a laptop, reveals parts of a map to every player at once, like a shared live feed, with pins they can write on
and show.

## What it does

**DM** (a Map button on the DM Screen):
- Adds a map picture. It starts fully covered.
- Reveals or hides areas with a rectangle or a brush, or reveals and covers all. Covered areas only look dimmed to the DM.
- Drops pins and writes on them. A pin stays hidden until "Players see it" is ticked.
- Pings a spot, brings everyone's view to one place, sends a short message or a picture.
- Nothing leaves the laptop until "Go live".

**Players:**
- A notice, then a read-only "DM's map" view in the Map window, with their own pan and zoom.
- A feed of what was shown ("New pin: Old Mill"); tapping an entry jumps there.
- Their own maps are unchanged, and the last view stays on their device after the session.

## Rules it must keep

- Hidden areas never leave the DM's device: it paints covered areas black into the picture (about 1600 px JPEG) before
  sending.
- Hidden pins are not sent at all. The payload is built field by field from what is visible.
- Only the device that opened the table as DM can write it (`rooms/<code>/dm/{live,mapPic,shot}`).
- The picture travels apart from pins and notes, so moving a pin does not resend it.
- Limits: 40 pins, 30 feed entries, 300 characters a note, picture strings up to 900,000 (map) and 300,000 (shown picture).

## The code that was built

Commit `4c10aa1`, on the branch `party-live-map`. Deleting the branches that hold it loses the code.

- `src/features/map/`: `DmTools.tsx`, `PlayerMap.tsx`, `PingMark.tsx`, `atlas.ts`, `dmShare.ts`, `fog.ts`, `payload.ts`,
  `seen.ts`, `stage.ts`, and a changed `MapModal.tsx`
- `src/party/dmLive.ts`, plus publish and subscribe in `transport.ts`, `firebase.ts`, `party.ts`
- `database.rules.json`, `src/styles/live-map.css`, `src/i18n/he/live-map.ts`
- Tests: `src/test/live-map.test.ts`, `e2e/live-map.spec.ts`, additions to `src/test/dm-party.test.ts`

To bring it back: `git switch -c live-map 4c10aa1`, then merge `main` into it. That commit also carries unused groundwork
for the party features (the `parties` database rules, `src/party/records.ts`, two empty files and their tests), which can
be deleted.

At the time, types, lint, unit tests, the Hebrew check and the browser tests passed. Never tried on a real Firebase table
or on tablets.

## To settle when picking it up

- The bar still says "Live" when the DM's internet drops. The table code exposes no connection state yet.
- Players see the map's name, which defaults to the file name.
- The new database rules must be pasted into Firebase before it is pushed.

## Also tried or discussed, not wanted for now

- A Party tab in place of the Bestiary: lasting party, shared journal, "Show everyone", "Join tonight"
- Party stash and coins
- "Who's best at" grid, keeping the screen awake, collapsible Combat panels
- A Play mode (mockups only: https://claude.ai/artifact/T6wmCcRjZZh1E3ogL9Pupq)
