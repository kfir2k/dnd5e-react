import { expect, type Page, test } from '@playwright/test';
import { watchStage } from './stage';

// The Spells tab as a deck of cards (new design): the piles, the hand, preparing by mark and by dragging, and casting.
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});
const spell = (name: string, prep: boolean, over = {}) => ({
  name,
  meta: '1 Action · 60 ft · Instantaneous',
  desc: 'Something happens.',
  castTag: 'action',
  prep,
  ...over,
});
const open = async (page: Page, width: number, height: number, first: object[], over: object = {}) => {
  await page.setViewportSize({ width, height });
  const levels = [[spell('Light', true)], first, [], [spell('Fireball', true, { dmg: '8d6 Fire', dmgType: 'fire' })]];
  const hero = {
    charName: 'Mira',
    classId: 'wizard',
    level: 5,
    spellAbility: 'int',
    hpMax: 30,
    hpCurrent: 30,
    spellsLocked: true,
    spellLevels: Array.from({ length: 10 }, (_, L) => ({
      total: [0, 4, 3, 2][L] ?? 0,
      used: 0,
      spells: levels[L] ?? [],
    })),
    ...over,
  };
  await page.addInitScript(h => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(h));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  }, hero);
  await page.goto('/');
  await page.click('#tab-spells');
  await page.locator('#spellsViewToggle').getByRole('button', { name: 'Deck' }).click();
};
const FIRST = [spell('Shield', true), spell('Sleep', false), spell('Magic Missile', true)];
const hand = (page: Page) => page.locator('.dk-hand .dk-card');
const book = (page: Page) => page.locator('.dk-book .dk-card');
const still = (page: Page) => page.waitForTimeout(700);
const middle = async (page: Page, name: string) => {
  const b = (await page.locator('.dk-card', { hasText: name }).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2] as const;
};

test('a pile is fanned out; the choice of view is kept, and Edit goes to the book', async ({ page }) => {
  await open(page, 1366, 900, FIRST);
  await expect(hand(page)).toHaveCount(2);
  await expect(book(page)).toHaveCount(1);
  await page.click('[data-pile="3"]');
  await expect(hand(page)).toContainText(['Fireball']);
  await page.click('[data-pile="2"]');
  await expect(page.locator('.dk-hand')).toContainText('No spells of this level');
  await page.click('#spellsLockBtn');
  await expect(page.locator('.dk')).toHaveCount(0);
  await expect(page.locator('.spell-card.editable').first()).toBeVisible();
  await page.click('#spellsLockBtn');
  await expect(page.locator('.dk')).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.dk')).toBeVisible();
});

test('a card is prepared by its mark, and by dragging it up or down; Escape puts it back', async ({ page }) => {
  await open(page, 1366, 900, FIRST);
  await still(page);
  await page.locator('.dk-card', { hasText: 'Sleep' }).getByRole('button', { name: 'Prepare' }).click();
  await expect(hand(page)).toHaveCount(3);
  await still(page);
  const [x, y] = await middle(page, 'Sleep');
  const into = (await page.locator('.dk-book').boundingBox())!;
  const drag = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 60, { steps: 4 });
    await page.mouse.move(into.x + 200, into.y + into.height / 2, { steps: 6 });
  };
  await drag();
  await expect(page.locator('.dk-book.over')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.dk-ghost')).toHaveCount(0);
  await expect(hand(page)).toHaveCount(3);
  await still(page);
  await drag();
  await page.mouse.up();
  await expect(book(page)).toHaveCount(1);
  await expect(book(page)).toContainText('Sleep');
  // letting go of a card is not a tap on it
  await expect(page.locator('#drawnCard')).toHaveCount(0);
});

test('a card is turned over and cast: one slot, with Undo; one not prepared can be read too', async ({ page }) => {
  await open(page, 1366, 900, FIRST);
  await page.click('[data-pile="3"]');
  await still(page);
  await expect(page.locator('.cast-stage')).toBeAttached();
  const left = page.locator('[data-pile="3"] .dk-gems i.on');
  await expect(left).toHaveCount(2);
  await page.mouse.click(...(await middle(page, 'Fireball')));
  const played = await watchStage(page);
  await page.locator('#drawnCard').getByRole('button', { name: 'Cast' }).click();
  await played();
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(left).toHaveCount(1);
  await expect(page.locator('.cast-stage')).toBeHidden();
  await page.click('#eqToastUndo');
  await expect(left).toHaveCount(2);
  await page.click('[data-pile="1"]');
  await still(page);
  await page.mouse.click(...(await middle(page, 'Sleep')));
  await expect(page.locator('#drawnCard')).toContainText('Sleep');
});

test('a card is one card: it leaves the hand, turns over, and goes back to its place', async ({ page }) => {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ]) {
    await open(page, width, height, FIRST);
    await still(page);
    const mine = page.locator('.dk-hand .dk-card', { hasText: 'Magic Missile' });
    const was = (await mine.boundingBox())!;
    await page.mouse.click(was.x + was.width / 2, was.y + was.height / 2);
    // its picture side, in the air; its place in the hand is empty
    await expect(page.locator('.dk-front')).toHaveCount(1);
    await expect(page.locator('.dk-card.out')).toHaveCount(1);
    const seen: number[][] = await page.evaluate(async () => {
      const out: number[][] = [];
      for (let el = document.querySelector('.dk-front'); el?.isConnected; ) {
        const r = el.getBoundingClientRect();
        // turned away it isn't seen
        if (new DOMMatrix(getComputedStyle(el).transform).m11 > 0) out.push([r.left, r.right]);
        await new Promise(requestAnimationFrame);
      }
      return out;
    });
    expect(seen.length).toBeGreaterThan(3);
    for (const [left, right] of seen) {
      expect(left).toBeGreaterThanOrEqual(-12);
      expect(right).toBeLessThanOrEqual(width + 12);
    }
    await expect(page.locator('#drawnCard.painted')).toContainText('Magic Missile');
    await page.locator('#drawnCard').getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.dk-front')).toHaveCount(1);
    await expect(page.locator('#drawnCard')).toHaveCount(0);
    await expect(page.locator('.dk-card.out')).toHaveCount(0);
    await expect(page.locator('.dk-front')).toHaveCount(0);
  }
});

test('with reduced motion, and with Escape, the card is simply there and gone', async ({ page }) => {
  await open(page, 1366, 900, FIRST);
  await still(page);
  await page.mouse.click(...(await middle(page, 'Shield')));
  await page.keyboard.press('Escape');
  await expect(page.locator('#drawnCard')).toHaveCount(0, { timeout: 200 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.click(...(await middle(page, 'Shield')));
  await expect(page.locator('#drawnCard')).toBeVisible();
  await expect(page.locator('.dk-front')).toHaveCount(0);
  await page.locator('#drawnCard').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#drawnCard')).toHaveCount(0, { timeout: 200 });
});

test('from Combat to the deck and back there is always one stage', async ({ page }) => {
  await open(page, 1366, 900, FIRST);
  await expect(page.locator('.cast-stage')).toHaveCount(1);
  await page.click('#tab-combat');
  await still(page);
  await expect(page.locator('.cast-stage')).toHaveCount(1);
  await page.click('#tab-spells');
  await still(page);
  await expect(page.locator('.cast-stage')).toHaveCount(1);
  await page.click('#tab-notes');
  await expect(page.locator('.cast-stage')).toHaveCount(0);
});

test('a class that knows its spells has all of them in hand', async ({ page }) => {
  await open(
    page,
    1180,
    820,
    FIRST.map(s => ({ ...s, prep: false })),
    {
      classId: 'sorcerer',
      spellLevels: Array.from({ length: 10 }, (_, L) => ({
        total: L === 1 ? 4 : 0,
        used: 0,
        spells: L === 1 ? FIRST.map(s => ({ ...s, prep: false })) : [],
      })),
    },
  );
  await expect(hand(page)).toHaveCount(3);
  await expect(page.locator('.dk-book')).toHaveCount(0);
});

const many = (n: number) => Array.from({ length: n }, (_, i) => spell(`Spell ${i + 1}`, true));
test('a phone: a hand of six is a fan that stays on the screen', async ({ page }) => {
  await open(page, 390, 844, many(6));
  await still(page);
  await expect(page.locator('.dk-fan.row')).toHaveCount(0);
  for (const c of await hand(page).all()) {
    const b = (await c.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
});
test('a phone: thirty cards are a row that is swiped, and the page never scrolls sideways', async ({ page }) => {
  await open(page, 390, 844, many(30));
  await expect(page.locator('.dk-fan.row .dk-card')).toHaveCount(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('sliding along the fan raises a card, holding one picks it up, and a swipe does neither', async ({ page }) => {
    await open(page, 820, 1180, FIRST);
    await still(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, x?: number, y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] } as never);
    const [ax, ay] = await middle(page, 'Shield');
    const [bx] = await middle(page, 'Magic Missile');
    await touch('touchStart', ax, ay);
    for (let i = 1; i <= 6; i++) await touch('touchMove', ax + ((bx - ax) * i) / 6, ay);
    await expect(page.locator('.dk-card.up')).toContainText('Magic Missile');
    await touch('touchEnd');
    await expect(page.locator('#drawnCard')).toHaveCount(0);
    await expect(page.locator('.dk-ghost')).toHaveCount(0);

    const [x, y] = await middle(page, 'Sleep');
    const into = (await page.locator('.dk-hand').boundingBox())!;
    await touch('touchStart', x, y);
    await expect(page.locator('.dk-ghost')).toHaveCount(1);
    for (let i = 1; i <= 6; i++) await touch('touchMove', x, y + ((into.y + 100 - y) * i) / 6);
    await touch('touchEnd');
    await expect(hand(page)).toHaveCount(3);
    await expect(page.locator('.dk-ghost')).toHaveCount(0);
    await expect(page.locator('#drawnCard')).toHaveCount(0);
  });
});
