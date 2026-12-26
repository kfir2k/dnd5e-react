import { type BrowserContext, expect, type Page, test } from '@playwright/test';

// New design: while the DM runs the fight, a player's own clock follows it, over the same-browser table.
let errors: string[] = [];
const watch = (page: Page) => page.on('pageerror', e => errors.push(e.message));
test.beforeEach(({ page }) => {
  errors = [];
  watch(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Mira's own device: her own roster and table memory, though the tabs share one storage. */
async function mira(ctx: BrowserContext, code: string) {
  const page = await ctx.newPage();
  watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    const id = 't-mira';
    const hero = { name: 'Mira', classId: 'barbarian', level: 3, hpMax: 30, hpCurrent: 30 };
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (k: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1')
        return JSON.stringify({ list: [id], active: id, meta: { [id]: { t: 1 } } });
      if (this === localStorage && k === 'dnd5e-binder-table-v1') return get.call(sessionStorage, 'table');
      if (this === localStorage && k === `dnd5e-binder-char-${id}`) return get.call(this, k) ?? JSON.stringify(hero);
      return get.call(this, k);
    };
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1') return;
      if (this === localStorage && k === 'dnd5e-binder-table-v1') return set.call(sessionStorage, 'table', v);
      set.call(this, k, v);
    };
  });
  await page.goto(`/#table=${code}`);
  await page.click('.pt-invite .pt-primary');
  await expect(page.locator('#ptGrid')).toContainText('Mira');
  await page.click('#partyModal .close-x');
  return page;
}

test('the DM’s Next starts a player’s turn: she is told, the stones light up, and what ran out ends', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    if (location.protocol.startsWith('http')) localStorage.setItem('dnd5e-binder-party-local', '1');
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
  await page.click('#dmNew');
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  const her = await mira(context, code);
  await page.bringToFront();
  await page.click('#dmParty .close-x');
  await page.click('#dmAddParty');
  await page.click('#dmByMonster');
  await page.click('[data-plus=wight]');
  for (const [name, init] of [
    ['Mira', '9'],
    ['Wight', '18'],
  ]) {
    await page.getByRole('textbox', { name: `Initiative for ${name}`, exact: true }).fill(init);
    await page.keyboard.press('Enter');
  }
  await page.click('#dmStart');

  // The wight goes first. Her clock runs, without a button of its own.
  const clock = () => her.evaluate(() => JSON.parse(JSON.stringify((window as any).binder.S.encounter ?? null)));
  await expect.poll(clock).toMatchObject({ round: 0, init: 9 });
  await expect(her.locator('.hero-turn')).toContainText('Waiting for your first turn');
  await expect(her.locator('.hero-turn button')).toHaveCount(0);

  // On any other tab, the word comes to her.
  await her.click('#tab-spells');
  await page.click('#dmNext');
  await expect(her.locator('.eq-toast')).toContainText('Your turn — round 1.');
  await expect(her.locator('.hero-turn')).toContainText('Your turn');

  await her.click('#tab-combat');
  await expect(her.locator('#dmStrip')).toContainText('Your turn');
  await expect(her.locator('#encTurn, #encGo, #ckNewTurn')).toHaveCount(0);
  await her.evaluate(() => {
    const { S } = (window as any).binder;
    S.states.push({ id: 'x', name: 'Prone', dur: 1 });
  });
  await expect(her.locator('#encTimers')).toContainText('Prone');
  // Her action is spent; the wight's turn changes nothing, her own brings it back.
  const stone = her.locator('.lane-h').first();
  await stone.click();
  const spent = await stone.getAttribute('aria-pressed');
  await page.click('#dmNext');
  await expect(her.locator('#dmStrip')).not.toContainText('Your turn');
  await expect(stone).toHaveAttribute('aria-pressed', spent!);
  await page.click('#dmNext');
  await expect(her.locator('#dmStrip')).toContainText('Your turn');
  await expect(stone).not.toHaveAttribute('aria-pressed', spent!);
  await expect(her.locator('#encBar .enc-ended')).toHaveText('Ended: Prone');
  await expect.poll(clock).toMatchObject({ round: 2 });

  // The DM slips back a turn: she may take it back, and it comes once more.
  await page.click('#dmPrev');
  await expect(her.locator('#encBar')).toContainText('The DM went back');
  await her.click('#encBar .enc-undo');
  await expect(her.locator('#encTimers')).toContainText('Prone');
  await page.click('#dmNext');
  await expect.poll(clock).toMatchObject({ round: 2 });
  await expect(her.locator('#encBar .enc-ended')).toHaveText('Ended: Prone');

  // Neither reload counts it again, and the end of the fight ends her clock.
  await her.reload();
  await expect(her.locator('#dmStrip')).toContainText('Your turn');
  await page.reload();
  await expect(her.locator('#dmStrip')).toContainText('Your turn');
  await expect.poll(clock).toMatchObject({ round: 2 });
  await page.click('#dmEnd');
  await page.click('.ui-dlg-ok');
  await expect.poll(clock).toBe(null);
  await expect(her.locator('#encGo')).toBeVisible();
});
