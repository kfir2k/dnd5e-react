// Monster pictures: fetched once from the D&D 5e API (dnd5eapi.co), shrunk, and kept in public/monster-art.
// Called by build.mjs for monsters that have no picture files yet; delete a monster's files to make them again (after
// changing its CROP or HEAD in faces.mjs, say).
//   <id>.webp       the picture, for the stat block (cached the first time it is seen)
//   <id>-face.webp  the head, for lists and the turn order
// The originals are 1.5-2.5 MB each, so they are never loaded by the app itself. MONSTER_ART=<folder> reads them from disk
// (<id>.png) where they are there.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { CROP, HEAD } from './faces.mjs';

const HOST = 'https://www.dnd5eapi.co';
const BIG = 480;
const FACE = 96;
const AT_ONCE = 6;

/**
 * A strip across the picture (the preview's banner) starts at its top, where most heads are. For a face further down: how
 * far down to slide it, in percent.
 */
export const stripAt = id => {
  const y = HEAD[id]?.[1] ?? 0;
  return y > 0.3 ? Math.round(Math.min(1, (y - 0.2) / 0.59) * 100) : 0;
};

async function original(m) {
  const kept = process.env.MONSTER_ART && path.join(process.env.MONSTER_ART, `${m.index}.png`);
  if (kept && fs.existsSync(kept)) return fs.readFileSync(kept);
  const res = await fetch(HOST + m.image);
  if (!res.ok) throw new Error(`${m.index}: picture ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** In the browser: the two WebP files, as base64. */
async function shrink([src, crop, head, big, face]) {
  const img = new Image();
  img.src = src;
  await img.decode();
  // Not every original is square: positions are fractions of its own width and height, sizes of its shorter side.
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  const side = Math.min(w, h);
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  /** A square out of the original, in its pixels. */
  const draw = (x, y, size, px, quality) => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, x, y, size, size, 0, 0, px, px);
    return c.toDataURL('image/webp', quality).split(',')[1];
  };
  const [hx, hy, hs] = head;
  if (crop) {
    const size = crop[2] * side;
    const [x, y] = [clamp(crop[0] * w, w - size), clamp(crop[1] * h, h - size)];
    const at = v => clamp(v - hs / 2, 1 - hs) * size;
    return [draw(x, y, size, big, 0.76), draw(x + at(hx), y + at(hy), hs * size, face, 0.8)];
  }
  // The whole picture; of one that isn't square, the square around the head.
  const [cx, cy, fs] = [hx * w, hy * h, hs * side];
  return [
    draw(clamp(cx - side / 2, w - side), clamp(cy - side * 0.3, h - side), side, big, 0.76),
    draw(clamp(cx - fs / 2, w - fs), clamp(cy - fs / 2, h - fs), fs, face, 0.8),
  ];
}

export async function makeArt(records, dir) {
  const file = (m, x = '') => path.join(dir, `${m.index}${x}.webp`);
  const todo = records.filter(m => m.image && !(fs.existsSync(file(m)) && fs.existsSync(file(m, '-face'))));
  if (!todo.length) return;
  console.log(`making ${todo.length} pictures`);
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
  try {
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, todo.length) }, async () => {
        const page = await browser.newPage();
        for (let m = todo.shift(); m; m = todo.shift()) {
          const src = `data:image/png;base64,${(await original(m)).toString('base64')}`;
          const crop = CROP[m.index] ?? null;
          const head = HEAD[m.index] ?? [0.5, 0.22, 0.42];
          const [big, face] = await page.evaluate(shrink, [src, crop, head, BIG, FACE]);
          fs.writeFileSync(file(m), Buffer.from(big, 'base64'));
          fs.writeFileSync(file(m, '-face'), Buffer.from(face, 'base64'));
        }
      }),
    );
  } finally {
    await browser.close();
  }
}
