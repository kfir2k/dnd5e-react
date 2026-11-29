import { expect, test } from '@playwright/test';

// Any uncaught error or console error (React's warnings included) fails the test.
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

test('a new hero is built, saved and still there after a reload', async ({ page }) => {
  await page.goto('/');
  await page.click('#tab-build');
  await page.click('#classRail .bRailItem >> nth=8');
  await page.fill('#charNameHeader', 'Reload Test');
  await expect(page.locator('#saveStatus')).toHaveText('saved');
  const cls = await page.locator('#bName').textContent();
  await page.reload();
  await expect(page.locator('#charNameHeader')).toHaveValue('Reload Test');
  await expect(page.locator('#bName')).toHaveText(cls!);
});

test('an edit made just before closing the page is not lost', async ({ page }) => {
  await page.goto('/');
  await page.fill('#charNameHeader', 'Quick');
  await page.reload(); // inside the 350 ms autosave delay
  await expect(page.locator('#charNameHeader')).toHaveValue('Quick');
});

test('every tab opens', async ({ page }) => {
  await page.goto('/');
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
    'overview',
  ]) {
    await page.click(`#tab-${id}`);
    await expect(page.locator(`#page-${id}`)).toBeVisible();
    await expect(page.locator(`#page-${id} [role=alert]`)).toHaveCount(0);
  }
});

test('two heroes never mix', async ({ page }) => {
  await page.goto('/');
  await page.fill('#charNameHeader', 'First');
  await page.click('#charsBtn');
  await page.click('.cs-new >> nth=0');
  await page.fill('#charNameHeader', 'Second');
  await page.click('#charsBtn');
  await page.locator('.cs-card', { hasText: 'First' }).click();
  await expect(page.locator('#charNameHeader')).toHaveValue('First');
});

test('Hebrew mirrors the page and is remembered', async ({ page }) => {
  await page.goto('/');
  await page.click('#settingsBtn');
  await page.click('#settingsModal [data-lang=he]');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#settingsModal.open')).toBeVisible();
  await expect(page.locator('#tab-combat .tab-lbl')).toHaveText(/[\u0590-\u05FF]/);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#tabs .tab-btn')).toHaveCount(10);
});

test('the wizard builds a hero from start to finish', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.click('#charsBtn');
  await page.click('.wiz-entry');
  await page.click('.wiz-sigil >> nth=0');
  const next = async () => {
    await page.click('#wizNext');
    await page.waitForTimeout(700);
  };
  await next();
  await page.click('.wiz-choose');
  if (await page.locator('.wiz-pill').count()) await page.click('.wiz-pill >> nth=0');
  await next();
  await page.click('.wiz-choose');
  await next();
  await expect(page.locator('.wiz-ab-in')).toHaveCount(6);
  await next();
  const chips = page.locator('#wizShell .wiz-skillchip:not(.sel):not([disabled])');
  await expect(chips.first()).toBeVisible();
  while (await page.locator('#wizNext').isDisabled()) await chips.first().click();
  await next();
  await expect(page.locator('.wiz-featcard').first()).toBeVisible();
  if (await page.locator('#wizNext').isDisabled()) await page.click('.wiz-optcard >> nth=0');
  await next();
  await expect(page.locator('.wiz-eqgroup').first()).toBeVisible();
  for (const g of await page.locator('.wiz-eqgroup').all()) await g.locator('.wiz-optcard').first().click();
  await next();
  await page.fill('.wiz-name-input', 'Fresh Hero');
  await next();
  await page.click('#wizFinBegin');
  await expect(page.locator('#charNameHeader')).toHaveValue('Fresh Hero');
});

test('inventory: every category opens, and Auto AC switches on and off', async ({ page }) => {
  await page.goto('/');
  await page.click('#tab-inventory');
  for (const chip of await page.locator('.eq-chip').all()) {
    await chip.click();
    await expect(page.locator('.eq-panel')).toBeVisible();
  }
  const box = page.locator('#acAutoChk');
  const was = await box.isChecked();
  await page.click('.doll-auto');
  await expect(box).toBeChecked({ checked: !was });
  await page.click('.doll-auto');
  await expect(box).toBeChecked({ checked: was });
});

test('an item can be worn by press-and-hold dragging on a touch screen', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 820, height: 1180 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.click('#tab-inventory');
  await page.click('#eqNewItemBtn');
  await page.fill('#eqName', 'Amulet of Touch');
  await page.click('#eqSaveBtn');
  const tile = page.locator('.bag-tile').first();
  const slot = page.locator('.doll-slot[data-slot="neck"]');
  await slot.scrollIntoViewIfNeeded();
  const [a, b] = [(await tile.boundingBox())!, (await slot.boundingBox())!];
  const at = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  const [from, to] = [at(a), at(b)];
  await touch('touchStart', from);
  await page.waitForTimeout(500);
  for (let i = 1; i <= 6; i++)
    await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
  await page.waitForTimeout(150);
  await touch('touchEnd');
  await expect(slot).toContainText('Amulet of Touch');
  await ctx.close();
});

test('in Hebrew, names the rules look up stay English in their fields', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dnd5e-binder-lang-v1', 'he'));
  await page.goto('/');
  await page.click('#tab-combat');
  await page.click('#ckAtkHead');
  await page.click('.ck-atk-panel .add-btn');
  await page.click('.wpn-browse-btn >> nth=-1');
  await page.fill('#weaponModalSearch', 'whip');
  await page.click('#weaponModalList .item >> nth=0');
  await page.locator('.atk-mini-head').last().click();
  await expect(page.locator('.atk-card .atk-combo').last()).toHaveValue('Whip');
});
