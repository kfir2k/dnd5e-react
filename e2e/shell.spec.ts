import { expect, type Page, test } from '@playwright/test';

// The shell around the pages: the hero panel (docked, folded, as a bar), the damage pad, the search and the keys.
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

const open = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.fill('.hero-hp-max', '30');
  await page.fill('.hero-hp-now', '20');
};
const hp = (page: Page) => page.locator('.hero-hp-now');

test('the damage pad: temporary HP go first, the result is shown before, and Undo restores both', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#heroDmg');
  await page.getByRole('button', { name: 'Temporary' }).click();
  await page.keyboard.press('5');
  await page.click('#padGo');
  await expect(page.locator('.hero-temp')).toHaveText('+5 temp');

  await page.click('#heroDmg');
  await page.locator('#hpPad').getByText('1', { exact: true }).click();
  await page.locator('#hpPad').getByText('2', { exact: true }).click();
  await expect(page.locator('#padOut')).toContainText('20 → 13');
  await page.click('#padGo');
  await expect(page.locator('#hpPad')).toHaveCount(0);
  await expect(hp(page)).toHaveValue('13');
  await expect(page.locator('.hero-temp')).toHaveCount(0);

  await page.click('#eqToastUndo');
  await expect(hp(page)).toHaveValue('20');
  await expect(page.locator('.hero-temp')).toHaveText('+5 temp');
});

test('the keys: a digit opens a tab, H the damage pad, Ctrl+K the search; none of them while typing', async ({
  page,
}) => {
  await open(page, 1366, 768);
  await page.locator('.hero-hp-now').blur();
  await page.keyboard.press('3');
  await expect(page.locator('#page-combat')).toBeVisible();
  await page.keyboard.press('h');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect(hp(page)).toHaveValue('13');

  await page.keyboard.press('Control+k');
  await page.fill('#findQ', 'stealth');
  await expect(page.locator('#findList [role=option]').first()).toContainText('Stealth');
  await page.keyboard.press('Enter');
  await expect(page.locator('#findQ')).toHaveCount(0);
  await expect(page.locator('#page-skills')).toBeVisible();

  await page.fill('#charNameHeader', '');
  await page.locator('#charNameHeader').pressSequentially('h3/');
  await expect(page.locator('#charNameHeader')).toHaveValue('h3/');
  await expect(page.locator('#hpPad')).toHaveCount(0);
  await expect(page.locator('#page-skills')).toBeVisible();
});

test('the hero panel folds to a strip that still has the hit points, and unfolds', async ({ page }) => {
  await open(page, 1180, 820);
  const width = () => page.locator('#hero').evaluate(e => e.offsetWidth);
  const wide = await width();
  await page.click('.hero-fold');
  await expect.poll(width).toBeLessThan(100);
  await expect(hp(page)).toBeVisible();
  await page.click('#heroHeal');
  await page.keyboard.press('4');
  await page.keyboard.press('Enter');
  await expect(hp(page)).toHaveValue('24');
  await page.click('.hero-fold');
  await expect.poll(width).toBe(wide);
});

for (const [name, w, h] of [
  ['upright tablet', 820, 1180],
  ['small upright tablet', 768, 1024],
  ['phone', 390, 844],
] as const)
  test(`${name}: the bar's chevron opens the rest, and no tab scrolls sideways`, async ({ page }) => {
    await open(page, w, h);
    await expect(page.locator('#charsBtn')).toBeHidden();
    await page.click('#heroMore');
    await expect(page.locator('#charsBtn')).toBeVisible();
    await expect(page.locator('#levelUpBtn')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#charsBtn')).toBeHidden();
    for (const id of [
      'build',
      'combat',
      'skills',
      'spells',
      'inventory',
      'features',
      'character',
      'notes',
      'bestiary',
    ]) {
      await page.click(`#tab-${id}`);
      await expect(page.locator(`#page-${id}`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0);
    }
  });

test('one tap on a slot spends one, and one on a spent slot gives it back', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#tab-spells');
  const level = page.locator('#spell-ch-1');
  const total = level.locator('input[type=number]');
  if (!(await total.count())) await page.locator('#page-spells .lock-toggle').click();
  await total.first().fill('4');
  await total.first().blur();
  const lit = page.locator('#hero .cslot-row .pip:not(.used)');
  await expect(lit).toHaveCount(4);
  // the first on the screen, not the next in line: still only one is spent
  await page.locator('#hero .cslot-row .pip').last().click();
  await expect(lit).toHaveCount(3);
  await page.locator('#hero .cslot-row .pip.used').click();
  await expect(lit).toHaveCount(4);
});

test("the spells a subclass offers don't push the book under the casting numbers", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const hero = { charName: 'Tovi', classId: 'cleric', level: 5, subclass: 'Life Domain', spellAbility: 'wis' };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.click('#tab-spells');
  const at = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const beside = async () => {
    const [rail, book] = [await at('.ledger-head'), await at('#spellLevels')];
    expect(book.x).toBeGreaterThan(rail.x + rail.width);
    return book;
  };
  const offer = await at('.sub-offer');
  expect(offer.height).toBeLessThan(120);
  expect((await beside()).y).toBeGreaterThanOrEqual(offer.y + offer.height);
  await page.click('#subOfferAdd');
  await expect(page.locator('.sub-offer')).toHaveCount(0);
  await beside();
});
