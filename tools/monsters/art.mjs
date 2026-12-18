// Monster pictures: fetched once from the D&D 5e API (dnd5eapi.co), shrunk, and kept in public/monster-art.
// Called by build.mjs for monsters that have no picture files yet; delete a monster's files to make them again.
//   <id>.webp       the picture, for the stat block (cached the first time it is seen)
//   <id>-face.webp  the head, for lists and the turn order (small enough to be part of the offline app)
// The originals are 1.5-2.5 MB each, so they are never loaded by the app itself.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const HOST = 'https://www.dnd5eapi.co';
const BIG = 512;
const FACE = 112;

/** The part of the original worth keeping, as fractions: left, top, size (square). */
const CROP = {
  goblin: [0.19, 0.335, 0.66], // the original is a mock game cover: without its title and logos
  'young-red-dragon': [0.02, 0.02, 0.96],
  zombie: [0.04, 0.02, 0.92],
};
/** Where the head is in the kept picture: centre x, centre y, and how much around it. */
const HEAD = {
  bandit: [0.5, 0.19, 0.36],
  'bandit-captain': [0.52, 0.17, 0.36],
  bugbear: [0.6, 0.26, 0.46],
  'cult-fanatic': [0.5, 0.21, 0.4],
  'dire-wolf': [0.27, 0.24, 0.46],
  ghoul: [0.48, 0.2, 0.38],
  'giant-spider': [0.48, 0.55, 0.62],
  goblin: [0.5, 0.2, 0.46],
  guard: [0.5, 0.18, 0.36],
  hobgoblin: [0.47, 0.2, 0.42],
  kobold: [0.44, 0.27, 0.5],
  mage: [0.5, 0.16, 0.36],
  ogre: [0.6, 0.18, 0.4],
  orc: [0.55, 0.25, 0.46],
  owlbear: [0.5, 0.2, 0.42],
  skeleton: [0.48, 0.15, 0.34],
  troll: [0.6, 0.2, 0.42],
  wight: [0.355, 0.1, 0.2],
  'young-red-dragon': [0.57, 0.25, 0.42],
  zombie: [0.5, 0.36, 0.72],
};

/**
 * A strip across the picture (the preview's banner) starts at its top, where most heads are. For a face further down: how
 * far down to slide it, in percent.
 */
export const stripAt = id => {
  const y = HEAD[id]?.[1] ?? 0;
  return y > 0.3 ? Math.round(Math.min(1, (y - 0.2) / 0.59) * 100) : 0;
};

export async function makeArt(records, dir) {
  const todo = records.filter(
    m => m.image && !['', '-face'].every(x => fs.existsSync(path.join(dir, `${m.index}${x}.webp`))),
  );
  if (!todo.length) return;
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage();
    for (const m of todo) {
      const res = await fetch(HOST + m.image);
      if (!res.ok) throw new Error(`${m.index}: picture ${res.status}`);
      const src = `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
      const out = await page.evaluate(
        async ([src, crop, head, big, face]) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          const draw = (x, y, size, px, q) => {
            const c = document.createElement('canvas');
            c.width = c.height = px;
            const g = c.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, x * side, y * side, size * side, size * side, 0, 0, px, px);
            return c.toDataURL('image/webp', q).split(',')[1];
          };
          const [x, y, size] = crop;
          const [hx, hy, hs] = head;
          const inside = v => Math.max(0, Math.min(1 - hs, v - hs / 2));
          return [
            draw(x, y, size, big, 0.8),
            draw(x + inside(hx) * size, y + inside(hy) * size, hs * size, face, 0.82),
          ];
        },
        [src, CROP[m.index] ?? [0, 0, 1], HEAD[m.index] ?? [0.5, 0.22, 0.46], BIG, FACE],
      );
      fs.writeFileSync(path.join(dir, `${m.index}.webp`), Buffer.from(out[0], 'base64'));
      fs.writeFileSync(path.join(dir, `${m.index}-face.webp`), Buffer.from(out[1], 'base64'));
      console.log(`picture: ${m.index}`);
    }
  } finally {
    await browser.close();
  }
}
