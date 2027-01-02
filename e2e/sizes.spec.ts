import { expect, type Page, test } from '@playwright/test';

// Settings → Display: the interface and its words, smaller or larger, in both designs. A size belongs to the device.
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const LOOK = 'dnd5e-binder-look-v1';
/** Opens the app as on a device where these sizes were chosen earlier (in the design this project runs). */
const openAt = async (page: Page, size: { ui?: number; text?: number }) => {
  await page.addInitScript(
    ([key, more]) => {
      const look = JSON.parse(localStorage.getItem(key) || '{}');
      if (!look.ui) localStorage.setItem(key, JSON.stringify({ ...look, ...JSON.parse(more) }));
    },
    [LOOK, JSON.stringify(size)],
  );
  await page.goto('/');
  await expect(page.locator('#tab-overview')).toBeAttached();
};
const openSettings = async (page: Page) => {
  await expect(page.locator('#tab-overview')).toBeAttached();
  if (!(await page.locator('#settingsBtn').isVisible())) await page.click('#heroMore');
  await page.click('#settingsBtn');
};
const fontOf = (page: Page, sel: string) =>
  page.locator(sel).evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
const tabs = (page: Page) => page.locator('[id^="tab-"]').evaluateAll(all => all.map(t => t.id));

test('the two sizes: set in Settings, kept, never in the sheet, and back', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/');
  await openSettings(page);
  const words = await fontOf(page, '#settingsTitle');
  const key = page.locator('#size-ui .size-key').first();
  // (its own width: the window is still flying in)
  const widthOf = () => key.evaluate(el => (el as HTMLElement).offsetWidth);
  const wide = await widthOf();
  await expect(page.locator('.size-reset')).toHaveCount(0);

  for (let i = 0; i < 4; i++) await key.click();
  await expect(page.locator('#size-ui output')).toHaveText('80%');
  await expect.poll(widthOf).toBeCloseTo(wide * 0.8, 0);
  await expect.poll(() => fontOf(page, '#settingsTitle')).toBeCloseTo(words * 0.8, 1);

  // The words on top of that; the keys stay as they are.
  await page.locator('#size-text .size-key').last().click();
  await page.locator('#size-text .size-key').last().click();
  await expect.poll(() => fontOf(page, '#settingsTitle')).toBeCloseTo(words * 0.8 * 1.1, 1);
  expect(await widthOf()).toBeCloseTo(wide * 0.8, 0);

  await page.reload();
  await openSettings(page);
  await expect(page.locator('#size-ui output')).toHaveText('80%');
  expect(await fontOf(page, '#settingsTitle')).toBeCloseTo(words * 0.8 * 1.1, 1);
  const sheets = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter(k => k.startsWith('dnd5e-binder-char-'))
      .map(k => Object.keys(JSON.parse(localStorage.getItem(k)!)).filter(f => f === 'ui' || f === 'text')),
  );
  expect(sheets.flat()).toEqual([]);

  await page.click('.size-reset');
  await expect.poll(() => fontOf(page, '#settingsTitle')).toBeCloseTo(words, 1);
  await expect(page.locator('.size-reset')).toHaveCount(0);
});

test('at the smallest size the page fills the screen instead of standing small in its middle', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openAt(page, { ui: 50 });
  await page.locator('#tab-combat').click();
  // (in the new design the tabs and the hero stand on either side, at half their size)
  const width = await page
    .locator('#pages, main')
    .first()
    .evaluate(el => el.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(940);
  await openSettings(page);
  await expect(page.locator('#size-ui output')).toHaveText('50%');
  await expect(page.locator('#size-ui .size-key').first()).toBeDisabled();
});

test('at 80% a screen is laid out as a larger one', async ({ page, browser }) => {
  // 820 × 0.8⁻¹ = 1025: some width rules answer differently there, which is the point.
  await page.setViewportSize({ width: 820, height: 1180 });
  await openAt(page, { ui: 80 });
  const other = await browser.newContext({ viewport: { width: 1025, height: 1475 } });
  const large = await other.newPage();
  await large.addInitScript(
    ([key, look]) => localStorage.setItem(key, look),
    [LOOK, JSON.stringify({ design: await page.locator('html').getAttribute('data-design') })],
  );
  await large.goto('/');
  for (const tab of ['tab-overview', 'tab-combat', 'tab-skills', 'tab-inventory']) {
    const at = [];
    for (const p of [page, large]) {
      await p.locator(`#${tab}`).click();
      const panel = p.locator(`#page-${tab.slice(4)} .panel:visible`).first();
      await expect(panel).toBeVisible();
      at.push((await panel.boundingBox())!.width);
    }
    expect(Math.abs(at[0] / 0.8 - at[1]), tab).toBeLessThan(6);
  }
  await other.close();
});

for (const [name, width, height] of [
  ['tablet', 820, 1180],
  ['phone', 390, 844],
] as const)
  test(`large words push nothing off a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAt(page, { text: 130 });
    for (const tab of await tabs(page)) {
      await page.locator(`#${tab}`).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), tab).toBeLessThanOrEqual(0);
    }
  });

test('the printed sheet is the same at any size', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {};
  });
  const sheet = async () => {
    await openSettings(page);
    await page.click('#printBtn');
    await expect(page.locator('.print-sheet')).toBeAttached();
    return page
      .locator('.print-sheet *')
      .evaluateAll(all =>
        all.map(e => `${getComputedStyle(e).fontSize} ${Math.round(e.getBoundingClientRect().width)}`),
      );
  };
  await openAt(page, { ui: 80, text: 130 });
  const small = await sheet();
  await page.evaluate(
    k => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), ui: 100, text: 100 })),
    LOOK,
  );
  await page.reload();
  expect(small.length).toBeGreaterThan(50);
  expect(await sheet()).toEqual(small);
});
