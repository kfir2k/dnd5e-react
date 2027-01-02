import { expect, type Page, test } from '@playwright/test';

// The docked hero panel of the new design: it slides off and back in, and its portrait holds the hero's life as water.
let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.text().includes('PixiJS') && errors.push(m.text()));
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.addInitScript(() => {
    const w = window as unknown as { draws: number };
    w.draws = 0;
    const was = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...a) {
      w.draws++;
      return was.apply(this, a);
    };
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const hero = { name: 'Vex', classId: 'wizard', classLevel: 'Wizard 1', hpMax: 20, hpCurrent: 20 };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const moving = (page: Page) => page.locator('#hero').evaluate(el => el.getAnimations().length);
const settle = (page: Page) => expect.poll(() => moving(page)).toBe(0);
const wide = (page: Page) => page.locator('#hero').evaluate(el => (el as HTMLElement).offsetWidth);

test('the panel slides off and back in, and can be called back on its way', async ({ page }) => {
  await page.goto('/');
  const fold = page.locator('.hero-fold');
  await expect(fold).toBeVisible();
  expect(await moving(page), 'nothing moves by itself').toBe(0);
  const full = await wide(page);

  await fold.click();
  expect(await moving(page)).toBe(1);
  await expect.poll(() => wide(page)).toBe(84);
  await settle(page);
  await fold.click();
  expect(await moving(page)).toBe(1);
  await settle(page);
  expect(await wide(page)).toBe(full);
  await expect(page.locator('html')).not.toHaveClass(/hero-moving/);

  await page.evaluate(() => {
    const key = document.querySelector<HTMLElement>('.hero-fold')!;
    key.click();
    setTimeout(() => key.click(), 80);
  });
  await page.waitForTimeout(700);
  await settle(page);
  expect(await wide(page)).toBe(full);
  await expect(fold).toHaveAttribute('aria-pressed', 'false');

  // Folded last time: simply there.
  await fold.click();
  await settle(page);
  await page.reload();
  await expect(fold).toBeVisible();
  expect(await moving(page)).toBe(0);
  expect(await wide(page)).toBe(84);
});

test('with reduced motion it is simply folded, and no water is drawn', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForTimeout(1500);
  await expect(page.locator('.hero-water')).toHaveCount(0);
  await page.click('.hero-fold');
  expect(await wide(page)).toBe(84);
});

test('the water moves while the hero is hurt, and only then', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero-water')).toBeVisible();
  const draws = async () => {
    const at = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
    const was = await at();
    await page.waitForTimeout(400);
    return (await at()) - was;
  };
  await expect.poll(draws).toBe(0);
  await page.click('.hp-key.dmg.step >> nth=0');
  await page.waitForTimeout(1500);
  expect(await draws()).toBeGreaterThan(0);
  await page.click('.hp-key.heal.step >> nth=2');
  await expect.poll(draws, { timeout: 15_000 }).toBe(0);
  // Folded, the strip keeps the still picture.
  await page.click('.hero-fold');
  await expect(page.locator('.hero-water')).toHaveCount(0);
});
