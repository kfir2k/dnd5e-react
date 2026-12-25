import { expect, type Page, test } from '@playwright/test';

// The new design's Overview: the six banners, what one unrolls, and the road of levels.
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
  await page.click('#tab-overview');
};

test('a banner unrolls its ability: the score, the save and the temporary change are set there', async ({ page }) => {
  await open(page, 1180, 820);
  const dex = page.locator('.bn.ab-dex');
  await dex.click();
  await expect(dex).toHaveAttribute('aria-expanded', 'true');
  await page.fill('#ovAbility input', '16');
  await expect(dex.locator('.bn-mod')).toHaveText('+3');
  await page.click('#ovAbility .ab-prof');
  await expect(dex.locator('.bn-save')).toHaveClass(/lit/);
  await expect(dex.locator('.bn-save b')).toHaveText('+5');
  await page.locator('#ovAbility .ab-temp-btn').first().click();
  await expect(dex.locator('.bn-score')).toContainText('15');
  await page.click('#ovAbility .ab-temp-val');
  await expect(dex.locator('.bn-score b')).toHaveText('16');

  // Another banner takes its place; the same one again rolls it up.
  await page.click('.bn.ab-con');
  await expect(page.locator('#ovAbility h2')).toHaveText('Constitution');
  await page.click('.bn.ab-con');
  await expect(page.locator('#ovAbility')).toBeHidden();
});
test('on a phone an ability unrolls under its own row', async ({ page }) => {
  await open(page, 390, 844);
  await page.click('.bn.ab-dex');
  await page.waitForTimeout(600);
  const y = (s: string) => page.locator(s).evaluate(e => e.getBoundingClientRect().top);
  expect(await y('#ovAbility')).toBeGreaterThan(await y('.bn.ab-dex'));
  expect(await y('#ovAbility')).toBeLessThan(await y('.bn.ab-int'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('the road tells what a level brings, by tap and by arrow', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('[data-lv="5"]');
  await expect(page.locator('#ovStep')).toContainText('Level 5');
  await expect(page.locator('#ovStep')).toContainText('Proficiency +3');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#ovStep')).toContainText('Level 6');
  await expect(page.locator('[data-lv="6"]')).toBeFocused();
});
