# Character Binder — D&D 5e

A tablet-friendly, offline-capable character sheet for D&D 5e. React 19, TypeScript and MobX, built with Vite. Everything
is saved automatically in the browser as you play; there is no account and no server.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev        # development, with hot reload
npm run build      # production build in dist/
npm run preview    # serve that build
```

| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint/format (Biome) and unit tests (Vitest) |
| `npm run e2e` | Browser smoke tests (Playwright) |
| `npm run i18n` | Checks the Hebrew translation against the game data |
| `npm run parity` | Compares the build with the original app in `legacy/` |

Pushing to `main` deploys to GitHub Pages. In the repository settings, set **Pages → Source** to **GitHub Actions** once.

New to this? [docs/how-to.md](docs/how-to.md) walks through setting up from zero, running and debugging locally, and
uploading and publishing a fix, one command at a time.

## What it does

- **Build** — pick class, level, subclass and race; proficiency bonus, hit dice, saves and spell slots follow. Anything can
  be overridden by hand and stays yours.
- **Smart Wizard** — guided character creation, step by step.
- **Combat** — HP, AC, attacks with buffs, a "Do Something" card grid, turn plans, conditions, death saves, and a roll
  helper for physical dice.
- **Skills, Spells, Features, Inventory** — searchable libraries with the mechanical effects already attached.
- **DM Screen** — initiative, turns and hit points for a fight, the players' live stats, all 334 SRD monsters, searchable, with pictures and rolls,
  saved encounters, effects and reminders, with undo and recovery after a reload. Players at the table see the round and the effects on them. Opens from the
  character list, needs no character, and stays on this device.
- **Notes, Bestiary, Map** — a campaign notebook, a monster journal, and an atlas with pins.
- **Hebrew** — the interface, spells, features, race traits, backgrounds and weapons, mirrored right-to-left (items, armor and
  languages stay in English).

## Your data

Characters live in the browser's local storage (pictures of maps and creatures in IndexedDB). Use **Settings → Back up** to
save them as `.json` files; import always adds a new hero and never overwrites one. The storage keys and file formats are
the same as the original app's, so existing characters and backups keep working at the same address.

## Where things are

`src/data` game tables · `src/rules` the rules engine · `src/store` state, saving, migrations · `src/features` one folder
per tab · `src/components` shared UI · `src/i18n` Hebrew · `legacy` the original vanilla-JS app, for reference.
