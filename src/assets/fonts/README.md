# Fonts

The Hebrew files are Hebrew-block subsets, used only for Hebrew text: `styles.css` aliases them to the Latin families with
`unicode-range: U+0590-05FF, U+FB1D-FB4F`, so English text never uses them.

- `assistant-hebrew-{400,500,700,800}-normal.woff2` — **Assistant**, beside Alegreya Sans (the interface).
- `david-libre-hebrew-{400,500,700}.woff2` — **David Libre** (the free release of the classic David typeface), beside
  Grenze Gotisch (names and titles), and beside Cinzel and Crimson Pro (the printed sheet).

Latin faces of single themes (`--f-display` in `styles/themes.css`, aliased there as "Binder …"), from their `@fontsource`
packages: Chakra Petch (Cybercore), Orbitron (Synthwave), Bangers (Pop Art), Press Start 2P (Pixel Quest), Cormorant
(Ethereal), Comfortaa (Aurora), Cinzel Decorative (Baroque), Playfair Display (Molten Ruby),
Limelight (Grand Regent), Marcellus (Amethyst Geode).

Source: Google Fonts / `@fontsource/assistant` and the `hebrew` subset of David Libre.
License: SIL Open Font License 1.1 (`https://openfontlicense.org`).
