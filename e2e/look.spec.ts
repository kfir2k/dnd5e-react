import { expect, type Page, test } from '@playwright/test';

// Two designs over one sheet, and the themes of the new one. Neither may ever touch the character.
let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.setViewportSize({ width: 1180, height: 820 });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const html = (page: Page) => page.locator('html');
const saved = (page: Page) =>
  page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem('dnd5e-binder-roster-v1') || '{}').active;
    return localStorage.getItem(`dnd5e-binder-char-${id}`);
  });
/** Which hero is on screen has changed only once the sheet is there again. */
const newHero = async (page: Page) => {
  await page.click('#charsBtn');
  await page.locator('.cs-new').first().click();
  await expect(page.locator('#tab-overview')).toBeVisible();
};

/** Opens the app in the new design, as somebody who chose it earlier. */
const openNew = async (page: Page) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('dnd5e-binder-look-v1'))
      localStorage.setItem('dnd5e-binder-look-v1', JSON.stringify({ design: 'new' }));
  });
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-design', 'new');
};

test('it starts in the old design; to the new one and back is the same hero, in the same window', async ({ page }) => {
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-design', 'old');
  await expect(page.locator('.scenery, .hero')).toHaveCount(0);
  await page.click('#settingsBtn');
  await page.click('#openLookBtn');
  await page.click('#design-new');

  await expect(html(page)).toHaveAttribute('data-design', 'new');
  await expect(page.locator('#lookModal')).toBeVisible();
  await expect(page.locator('#design-new')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.fill('.hero-hp-max', '30');
  await page.fill('.hero-hp-now', '17');
  await page.locator('.hero-hp-now').blur();

  // It stays through a reload, and the palette leads back.
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-design', 'new');
  await expect(page.locator('#lookModal')).toBeHidden();
  const there = await saved(page);
  expect(JSON.parse(there || '{}')).toMatchObject({ hpCurrent: 17, hpMax: 30 });
  await page.click('#lookBtn');
  await page.click('#design-old');
  await expect(html(page)).toHaveAttribute('data-design', 'old');
  expect(await saved(page)).toBe(there);
});

test('a blow and a spent slot are seen, then gone, and nothing is in the way meanwhile', async ({ page }) => {
  await openNew(page);
  await page.fill('.hero-hp-max', '30');
  await page.fill('.hero-hp-now', '30');
  await page.locator('.hero-hp-now').blur();
  await page.getByRole('button', { name: 'Take 1 damage' }).click();
  await expect(page.locator('.fx-blow.hit b')).toHaveText('−1');
  await page.getByRole('button', { name: 'Heal 1', exact: true }).click();
  await expect(page.locator('.fx-blow.heal b')).toHaveText('+1');
  await expect(page.locator('.hero-hp-now')).toHaveValue('30');

  await page.evaluate(() => {
    const { S } = (window as unknown as { binder: { S: { spellLevels: { total: number; used: number }[] } } }).binder;
    S.spellLevels[2].total = 2;
    S.spellLevels[2].used = 1;
  });
  // Second level: two rings around a star of four points.
  await expect(page.locator('.fx-seal')).toHaveCount(1);
  await expect(page.locator('.fx-seal .turn:first-child circle:not(.runes)')).toHaveCount(2);
});

test('a theme goes on at once, survives a reload and is never saved with the character', async ({ page }) => {
  await openNew(page);
  await page.fill('.hero-hp-max', '30');
  await page.locator('.hero-hp-max').blur();
  await page.click('#lookBtn');
  const paper = () => page.evaluate(() => getComputedStyle(document.body).color);
  const dark = await paper();
  await page.click('#theme-vellum');
  await expect(html(page)).toHaveAttribute('data-theme', 'vellum');
  await expect(html(page)).toHaveAttribute('data-tone', 'light');
  expect(await paper()).not.toBe(dark);
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'vellum');
  expect(await saved(page)).not.toContain('vellum');
});

test('held in the hand, a theme comes in behind a veil, which then is gone', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 1180, height: 820 } });
  const page = await context.newPage();
  await openNew(page);
  await page.locator('#lookBtn').tap();
  await page.locator('#theme-vellum').tap();
  // It carries the new theme's colours before the sheet does.
  await expect(page.locator('.lk-veil')).toHaveAttribute('data-theme', 'vellum');
  await expect(html(page)).toHaveAttribute('data-theme', 'vellum');
  await expect(page.locator('.lk-veil')).toHaveCount(0);
  await expect(page.locator('#theme-vellum')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#theme-slate').tap();
  await expect(html(page)).toHaveAttribute('data-theme', 'slate');
  await expect(page.locator('.lk-veil')).toHaveCount(0);
  await context.close();
});

test('a theme can belong to one hero', async ({ page }) => {
  await openNew(page);
  await page.click('#lookBtn');
  await page.click('#theme-astral');
  await page.check('#lookHero');
  await page.click('#theme-hellfire');
  await expect(html(page)).toHaveAttribute('data-theme', 'hellfire');
  await page.keyboard.press('Escape');
  await newHero(page);
  await expect(html(page)).toHaveAttribute('data-theme', 'astral');
});

test('the living backdrop can be put out', async ({ page }) => {
  await openNew(page);
  await page.click('#lookBtn');
  await page.click('#theme-hellfire'); // the default theme has a still sky
  await expect(page.locator('canvas.atmosphere')).toHaveCount(1);
  await page.uncheck('#lookMotion');
  await page.reload();
  await expect(page.locator('#tab-overview')).toBeVisible();
  await expect(page.locator('canvas.atmosphere')).toHaveCount(0);
});

test('a theme chosen in the old design brings the new one', async ({ page }) => {
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-design', 'old');
  await page.click('#settingsBtn');
  await page.click('#openLookBtn');
  await page.click('#theme-fey');
  await expect(html(page)).toHaveAttribute('data-design', 'new');
  await expect(html(page)).toHaveAttribute('data-theme', 'fey');
});
