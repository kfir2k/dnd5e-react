import { expect, type Page, test } from '@playwright/test';

// The DM Screen. Any uncaught error or console error fails the test.
let errors: string[] = [];
const watch = (page: Page) => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
};
test.beforeEach(({ page }) => {
  errors = [];
  watch(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const row = (page: Page, name: string) => page.locator('.dm-row', { hasText: name });
const names = (page: Page) => page.locator('#dmList .dm-line .dm-nm').allTextContents();
async function add(page: Page, name: string, init = '', side = 'Enemy') {
  await page.locator('#dmAdd .dm-sides label', { hasText: side }).click();
  await page.fill('#dmName', name);
  await page.fill('#dmInit', init);
  await page.press('#dmInit', 'Enter');
  await expect(page.locator('#dmName')).toHaveValue('');
}
/** Every stored character and the roster, as text. */
const sheets = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter(k => /binder-(char|roster)/.test(k))
      .sort()
      .map(k => `${k}=${localStorage.getItem(k)}`),
  );
const openFromPicker = async (page: Page) => {
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
  await expect(page.locator('#dmScreen')).toBeVisible();
  // With no fight waiting, the screen first asks: load one, or make a new one.
  if (await page.locator('#dmNew').count()) await page.click('#dmNew');
};

test('opens from an untouched character list and comes back, changing no save', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  const before = await sheets(page);
  await page.click('#dmOpen');
  await expect(page.locator('#dmTitle')).toBeFocused();
  await expect(page).toHaveTitle(/DM Screen/);
  // The sheet is put away, not underneath: nothing of it can be seen or tabbed to.
  await expect(page.locator('#tabs')).toBeHidden();
  await expect(page.locator('#charSelect')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('dnd5e-binder-dm-v1'))).toBe(null);
  await page.click('#dmBack');
  await expect(page.locator('#charSelect')).toBeVisible();
  await expect(page.locator('#dmOpen')).toBeFocused();
  await expect(page).not.toHaveTitle(/DM Screen/);
  expect(await sheets(page)).toEqual(before);
  await page.click('#csBack');
  await expect(page.locator('#tabs')).toBeVisible();
});

test('with several heroes the chosen one and every sheet stay as they were', async ({ page }) => {
  await page.goto('/');
  await page.fill('#charNameHeader', 'First');
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.click('.cs-new >> nth=0');
  await page.fill('#charNameHeader', 'Second');
  await page.click('#tab-combat'); // its side handles and drawers must not show over the DM Screen
  await expect(page.locator('#saveStatus')).toHaveText('saved');
  const before = await sheets(page);
  await page.click('#dmBtn');
  await expect(page.locator('#dmScreen')).toBeVisible();
  await page.click('#dmNew');
  const strays = await page.evaluate(() =>
    [...document.querySelectorAll('body > *:not(#root), body > *:not(#root) *')]
      .filter(e => e.checkVisibility() && e.getBoundingClientRect().width > 0)
      .map(e => `${e.tagName}.${e.className}`),
  );
  expect(strays).toEqual([]);
  await add(page, 'Wolf', '12');
  await page.click('#dmBack');
  expect(await sheets(page)).toEqual(before);
  await expect(page.locator('.cs-card.active')).toContainText('Second');
  await page.locator('.cs-card', { hasText: 'Second' }).click();
  await expect(page.locator('#charNameHeader')).toHaveValue('Second');
  await expect(page.locator('#page-combat')).toBeVisible();
});

test('the Party Table window leads there too, without joining or publishing anything', async ({ page }) => {
  await page.context().addInitScript(() => localStorage.setItem('dnd5e-binder-party-local', '1'));
  await page.goto('/');
  await page.click('#partyBtn');
  await page.click('#ptDm');
  await expect(page.locator('#dmScreen')).toBeVisible();
  await expect(page.locator('#partyModal')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('dnd5e-binder-table-v1'))).toBe(null);
});

test('a tavern fight: two names, a third mid-round, damage, undo, both ways over the round, reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await openFromPicker(page);
  await add(page, 'Cassian', '14', 'Player');
  await add(page, 'Drunk', '9');
  await page.click('#dmStart');
  await expect(page.locator('#dmNow')).toHaveText('Cassian');
  await expect(page.locator('#dmUpNext')).toContainText('Drunk');

  // A third one walks in, in the middle of the round.
  await page.click('#dmAddOpen');
  await page.click('#dmMore');
  await page.fill('#dmHp', '37');
  await page.fill('#dmAc', '14');
  await add(page, 'Bouncer', '11');
  expect(await names(page)).toEqual(['Cassian', 'Bouncer', 'Drunk']);
  await expect(page.locator('#dmNow')).toHaveText('Cassian');

  // Looking at and hurting someone else is not a turn.
  await row(page, 'Bouncer').locator('.dm-rowbtn').click();
  await expect(page.locator('#dmNotActing')).toContainText('Cassian');
  await page.fill('#dmAmount', '18');
  await page.press('#dmAmount', 'Enter');
  await expect(page.locator('#dmHpNow')).toContainText('19 / 37');
  await expect(page.locator('#dmLog li').first()).toContainText('18 damage');
  await expect(page.locator('#dmLog li').first()).toContainText('37 → 19');
  await expect(page.locator('#dmNow')).toHaveText('Cassian');
  await page.click('#dmUndo');
  await expect(page.locator('#dmHpNow')).toContainText('37 / 37');
  await expect(page.locator('#dmLog li').first()).toContainText('undone');
  await page.fill('#dmAmount', '5');
  await page.click('#dmDamage');

  // Over the round boundary and back.
  for (let i = 0; i < 3; i++) await page.click('#dmNext');
  await expect(page.locator('#dmRound')).toContainText('2');
  await expect(page.locator('#dmNow')).toHaveText('Cassian');
  await page.click('#dmPrev');
  await expect(page.locator('#dmRound')).toContainText('1');
  await expect(page.locator('#dmNow')).toHaveText('Drunk');
  await page.click('#dmNext');
  await page.click('#dmNext');

  const same = async () => {
    await expect(page.locator('#dmRound')).toContainText('2');
    await expect(page.locator('#dmNow')).toHaveText('Bouncer');
    expect(await names(page)).toEqual(['Cassian', 'Bouncer', 'Drunk']);
    await expect(row(page, 'Bouncer')).toContainText('32 / 37');
  };
  await same();
  await page.reload();
  await same();
  // Out to the characters and back in.
  await page.click('#dmBack');
  await expect(page.locator('#dmOpen')).toContainText('round 2');
  await expect(page.locator('#dmOpen')).toContainText('Bouncer');
  await page.reload();
  await openFromPicker(page);
  await same();
  // Undo still works after all that.
  await page.click('#dmUndo');
  await expect(row(page, 'Bouncer')).toContainText('37 / 37');
});

test('called-out totals, rolls for monsters, a tie settled by hand, and the end', async ({ page }) => {
  await page.goto('/');
  await openFromPicker(page);
  for (const n of ['Darcy', 'Dante']) await add(page, n, '', 'Player');
  await page.click('#dmMore');
  await page.fill('#dmMod', '2');
  await page.fill('#dmCount', '2');
  await add(page, 'Dire Wolf');
  expect(await names(page)).toEqual(['Darcy', 'Dante', 'Dire Wolf A', 'Dire Wolf B']);

  // Enter moves on to the next one without a total.
  await page.locator('[data-init]').first().fill('0');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Initiative for Dante')).toBeFocused();
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmRollAll')).toHaveText(/1|2/);
  await page.click('#dmRollAll');
  await expect(page.locator('#dmRollAll')).toHaveCount(0);
  const rolled = await page.locator('[data-init]').evaluateAll(a => a.map(e => (e as HTMLInputElement).value));
  expect(rolled.filter(v => v === '0').length).toBe(2);
  expect(rolled[0]).toBe(rolled[1]); // one initiative for the pack

  // Darcy and Dante are tied at 0.
  await page.getByRole('button', { name: 'Move Dante earlier' }).click();
  await expect(page.getByRole('button', { name: 'Move Dante later' })).toBeVisible();
  expect((await names(page)).slice(2)).toEqual(['Dante', 'Darcy']);

  await page.click('#dmStart');
  await expect(page.locator('#dmNow')).toHaveText('Dire Wolf A');
  await page.click('#dmEnd');
  await page.click('.ui-dlg-cancel');
  await expect(page.locator('#dmNow')).toBeVisible();
  await page.click('#dmEnd');
  await page.click('.ui-dlg-ok');
  expect(await names(page)).toEqual(['Dante', 'Darcy']);
  await expect(page.locator('#dmStart')).toBeVisible();
});

test('an empty order, and a save the browser refuses, are both said out loud', async ({ page }) => {
  await page.goto('/');
  await openFromPicker(page);
  await add(page, 'Rat', '3');
  await page.click('#dmStart');
  await page.click('#dmRemove');
  await expect(page.locator('#dmEmpty')).toBeVisible();
  await expect(page.locator('#dmNext')).toBeDisabled();
  await page.click('#dmUndo');
  await expect(page.locator('#dmNow')).toHaveText('Rat');

  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    (window as any).restoreStorage = () => {
      Storage.prototype.setItem = real;
    };
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.click('#dmInspector .dm-quick button >> nth=0');
  await expect(page.locator('#dmSaveError')).toBeVisible();
  await expect(page.locator('#dmSaved')).toHaveText('Not saved');
  await page.evaluate(() => (window as any).restoreStorage());
  await page.click('#dmSaveError button');
  await expect(page.locator('#dmSaveError')).toHaveCount(0);
});

test('on a phone: sheet for details, turns within reach, no sideways scrolling', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page);
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // Page width alone says nothing about the bar pinned to the bottom edge.
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('.dm button, .dm input, .dm textarea')]
        .filter(e => e.checkVisibility())
        .filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)
        .map(e => e.id || e.className),
    );
    expect(out).toEqual([]);
  };
  await page.goto('/');
  await openFromPicker(page);
  await fits();
  await add(page, 'Bartholomew the Exceedingly Long-Winded', '21', 'Player');
  await page.click('#dmMore');
  await page.fill('#dmHp', '37');
  await add(page, 'Wolf', '8');
  await page.fill('#dmMod', '-30'); // whatever the die says, after the wolf
  await add(page, 'Bandit');
  await expect(page.locator('#dmRollAll')).toBeVisible();
  await fits();
  await page.click('#dmRollAll');
  await page.click('#dmStart');
  await fits();
  await row(page, 'Wolf').locator('.dm-rowbtn').click();
  const sheet = page.locator('#dmSheet .dm-sheet');
  await expect(sheet).toBeVisible();
  await page.fill('#dmAmount', '6');
  await page.click('#dmDamage');
  await expect(sheet.locator('#dmHpNow')).toContainText('31 / 37');
  await fits();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row(page, 'Wolf').locator('.dm-rowbtn')).toBeFocused();
  await expect(page.locator('#dmNow')).toContainText('Bartholomew');
  const next = (await page.locator('#dmNext').boundingBox())!;
  expect(next.height).toBeGreaterThanOrEqual(44);
  expect(next.y + next.height).toBeLessThanOrEqual(844);
  await page.click('#dmNext');
  await expect(page.locator('#dmNow')).toHaveText('Wolf');
  await page.click('#dmBack');
  await expect(page.locator('#dmOpen')).toBeInViewport();
  await ctx.close();
});

test('works offline, and by keyboard alone', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.locator('#dmOpen').focus();
  await page.keyboard.press('Enter');
  await page.locator('#dmNew').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmName')).toBeFocused(); // straight to typing
  await page.keyboard.type('Wight');
  await page.keyboard.press('Tab');
  await page.keyboard.type('15');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmName')).toBeFocused();
  await page.keyboard.type('Mira');
  await page.keyboard.press('Enter');
  await page.locator('#dmStart').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmNext')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmNow')).toHaveText('Mira');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmNow')).toHaveText('Wight');
});

test('portraits and notes are kept, through a removal, an undo and a reload', async ({ page }) => {
  await page.goto('/');
  await openFromPicker(page);
  await add(page, 'Wight', '4');
  await page.click('#dmStart');
  await page.setInputFiles('#dmPicFile', 'public/icons/icon-192.png');
  const art = () => page.locator('.dm-row .dm-pic').evaluate(e => getComputedStyle(e).backgroundImage);
  await expect.poll(art).toMatch(/^url\("data:image\/jpeg/);
  await page.fill('#dmNotes', 'Life drain, then flees');
  await page.click('#dmRemove');
  await page.click('#dmUndo');
  await page.reload();
  await expect.poll(art).toMatch(/^url\("data:image\/jpeg/);
  await expect(page.locator('#dmNotes')).toHaveValue('Life drain, then flees');
});

test('two tabs on the DM Screen show the same fight', async ({ page }) => {
  await page.goto('/');
  await openFromPicker(page);
  await add(page, 'Rat', '3');
  const other = await page.context().newPage();
  watch(other);
  await other.goto('/');
  await openFromPicker(other);
  expect(await names(other)).toEqual(['Rat']);
  await add(other, 'Cat', '9');
  await expect.poll(() => names(page)).toEqual(['Cat', 'Rat']);
  await add(page, 'Dog', '5');
  await expect.poll(() => names(other)).toEqual(['Cat', 'Dog', 'Rat']);
  await other.close();
});

test('the screen asks first: load a saved encounter or make a new one; a row leaves the list by its own button', async ({
  page,
}) => {
  await page.goto('/');
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
  // Nothing is being built yet, and nothing is saved to load.
  await expect(page.locator('#dmNew')).toBeVisible();
  await expect(page.locator('#dmLoad')).toBeDisabled();
  await expect(page.locator('#dmName')).toBeHidden();
  await page.click('#dmNew');
  await add(page, 'Rat', '9');
  await add(page, 'Bat', '7');
  await add(page, 'Cat', '5');
  await page.getByRole('button', { name: 'Take Bat off the list' }).click();
  expect(await names(page)).toEqual(['Rat', 'Cat']);
  await page.click('#dmUndo');
  expect(await names(page)).toEqual(['Rat', 'Bat', 'Cat']);
  await page.fill('#dmFightName', 'Cellar');
  await page.click('#dmEncBtn');
  await page.click('#dmSaveNew');
  await page.click('#dmEncs .close-x');
  // With a list waiting, coming back goes straight to it.
  await page.click('#dmBack');
  await page.click('#dmOpen');
  await expect(page.locator('#dmName')).toBeVisible();
  await page.click('#dmOrderMenu');
  await page.click('#dmClear');
  await page.click('.ui-dlg-ok');
  await page.click('#dmBack');
  await page.click('#dmOpen');
  // Empty again: the question, and this time there is something to load.
  await expect(page.locator('#dmLoad')).toContainText('1 saved encounter');
  await page.click('#dmLoad');
  await page.click('#dmEncList [data-load]');
  expect(await names(page)).toEqual(['Rat', 'Bat', 'Cat']);
  // Once it runs, the rows keep to the turn: no remove buttons, and End fight is in view and asks first.
  await page.click('#dmRollAll');
  await page.click('#dmStart');
  await expect(page.locator('[data-remove]')).toHaveCount(0);
  await page.click('#dmEnd');
  await expect(page.locator('.ui-dlg-ok')).toBeVisible();
  await page.click('.ui-dlg-cancel');
  await expect(page.locator('#dmNow')).toBeVisible();
});

test('search, the keys and the menus reach everything without hunting for it', async ({ page }) => {
  await page.goto('/');
  await openFromPicker(page);
  await add(page, 'Dante', '15', 'Player');
  await add(page, 'Rat', '9');

  // One field: a monster by name goes straight into the fight, and again for a second one.
  await page.keyboard.press('Control+k');
  await expect(page.locator('#dmFindQ')).toBeFocused();
  await page.fill('#dmFindQ', 'dire wolf');
  await expect(page.locator('#dmFindList [aria-selected=true]')).toContainText('Dire Wolf');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmFindList [aria-selected=true]')).toContainText('×2');
  // Someone already there is only shown; something to do is done.
  await page.fill('#dmFindQ', 'rat');
  await expect(page.locator('#dmFindList [data-hit^="c:"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmSearch')).not.toHaveClass(/open/);
  await expect(page.locator('#dmInspName')).toHaveValue('Rat');
  expect(await names(page)).toEqual(['Dante', 'Rat', 'Dire Wolf A', 'Dire Wolf B']);
  await page.click('#dmRollAll');
  await page.click('#dmSearchBtn');
  await page.fill('#dmFindQ', 'start');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dmNow')).toBeVisible();
  // What was used is on the shelf the next time the monsters are opened.
  await page.click('#dmAddOpen');
  await page.click('#dmByMonster');
  await page.click('#dmQuick [data-quick=dire-wolf]');
  await expect(page.locator('.dm-row')).toHaveCount(5);
  await page.click('#dmAddOpen');

  // The keys, by their place on the keyboard; never while typing.
  const first = await page.locator('#dmNow').textContent();
  await page.locator('#dmTitle').focus();
  await page.keyboard.press('n');
  await expect(page.locator('#dmNow')).not.toHaveText(first!);
  await page.keyboard.press('p');
  await expect(page.locator('#dmNow')).toHaveText(first!);
  await row(page, 'Rat').locator('.dm-rowbtn').click();
  await page.fill('#dmNotes', 'n p u /');
  await page.press('#dmNotes', 'n');
  await expect(page.locator('#dmNow')).toHaveText(first!);
  await page.locator('#dmTitle').focus();
  await page.keyboard.press('/');
  await expect(page.locator('#dmFindQ')).toBeFocused();
  await page.keyboard.press('Escape');

  // The rarer things are one menu away, and it closes on Escape without closing anything else.
  await page.click('#dmInspMenu');
  await expect(page.locator('.dm-menu-pop [role=menuitem]:not(:disabled)').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#dmInspMenu')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#dmInspMenu')).toBeFocused();
  await expect(page.locator('#dmInspName')).toHaveValue('Rat');
  await page.click('#dmDetailsBtn');
  await expect(page.locator('#dmDetails')).toBeVisible();
  await page.click('#dmOrderMenu');
  await page.click('#dmReorder');
  await expect(page.locator('#dmEnd')).toBeVisible(); // in plain view, not in the menu
  await expect(page.getByRole('button', { name: /^Move Rat (earlier|later)$/ }).first()).toBeVisible();
  await expect(page.locator('#dmNow')).toBeVisible();
});
