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

test('Settings says which binder this is, and whose work is in it', async ({ page }) => {
  await page.goto('/');
  await page.click('#settingsBtn');
  await expect(page.locator('#appVersion')).toHaveText(/^Version \d+\.\d+\.\d+( · build \d+)?$/);
  // The credits wait behind one word.
  const srd = page.locator('.settings-credit a', { hasText: 'SRD 5.1' });
  await expect(srd).toBeHidden();
  await page.click('.settings-credit summary');
  await expect(srd).toBeVisible();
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

test('Level Up: stages, seal, ledger, and Undo puts the level back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.click('#tab-build');
  await page.click('#classRail .bRailItem >> nth=8');
  await expect(page.locator('#saveStatus')).toHaveText('saved');
  const level = async () => (await page.locator('#bEyebrow').textContent()) || '';
  const before = await level();
  await page.click('#levelUpBtn');
  await expect(page.locator('#ascShell')).toBeVisible();
  await page.click('#ascDie');
  while (await page.locator('#ascNext').count()) await page.click('#ascNext');
  await page.click('#lvlupApply');
  await expect(page.locator('#ascLedger')).toBeVisible();
  await page.click('#ascDone');
  await expect(page.locator('#ascShell')).toHaveCount(0);
  await expect(page.locator('#ascUndoBar')).toBeVisible();
  await page.click('#tab-build');
  expect(await level()).not.toBe(before);
  await page.click('#ascUndoBar button >> nth=0');
  await expect(page.locator('#bEyebrow')).toHaveText(before);
});

test('Level Up: abandoning puts back what was picked', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.click('#tab-build');
  await page.click('#classRail .bRailItem >> nth=8');
  await page.click('#levelUpBtn');
  await page.click('.lvlup-pill >> nth=1');
  await page.keyboard.press('Escape');
  await page.click('.ui-dlg-ok');
  await expect(page.locator('#ascShell')).toHaveCount(0);
  await page.click('#levelUpBtn');
  await expect(page.locator('.lvlup-pill.on')).toHaveText(/Take average/);
});

// Party Table, carried between two tabs of one browser (the BroadcastChannel transport — no Firebase needed).
test('two players at one table see each other live, and leaving removes the card', async ({ page }) => {
  const ctx = page.context();
  await ctx.addInitScript(() => localStorage.setItem('dnd5e-binder-party-local', '1'));
  await page.goto('/');
  await page.fill('#charNameHeader', 'Aria');
  await page.click('#partyBtn');
  await page.click('#ptOpen');
  const code = (await page.locator('.pt-code').textContent())!.replace('-', '');
  await expect(page.locator('.pt-card')).toHaveCount(1);

  const other = await ctx.newPage();
  await other.goto(`/#table=${code}`);
  await other.fill('#charNameHeader', 'Brom');
  await other.click('.pt-invite .pt-primary');
  await expect(other.locator('.pt-card')).toHaveCount(2);
  await expect(page.locator('.pt-card')).toHaveCount(2);
  await expect(page.locator('.pt-card').nth(1)).toContainText('Brom');

  // A change on one sheet shows up on the other's card.
  await page.click('#partyModal .close-x');
  await page.fill('#charNameHeader', 'Aria the Bold');
  await expect(other.locator('#ptGrid')).toContainText('Aria the Bold');

  // Combat's pill shows both players without opening anything, and a tap raises the full cards.
  await page.click('#tab-combat');
  await expect(page.locator('#partyPill .pdr-chip')).toHaveCount(2);
  await page.click('#partyPill');
  await expect(page.locator('#partyDrawer')).toHaveClass(/open/);
  await expect(page.locator('#partyDrawer .pt-card')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('#partyDrawer')).not.toHaveClass(/open/);

  await other.click('#ptLeave');
  await expect(page.locator('#partyPill .pdr-chip')).toHaveCount(1);
  await page.click('#partyBtn');
  await expect(page.locator('#partyModal .pt-card')).toHaveCount(1);
  await other.close();
});

test('the encounter clock starts, counts a round and ends', async ({ page }) => {
  await page.goto('/');
  await page.click('#tab-combat');
  await page.click('#encGo');
  await page.fill('#encTyped', '15');
  await page.click('#encStart');
  await expect(page.locator('#encRound')).toHaveText('Waiting for your first turn');
  await page.click('#encTurn');
  await expect(page.locator('#encRound')).toHaveText('Round 1');
  await page.click('#encTurn');
  await expect(page.locator('#encRound')).toHaveText('Round 2');
  await page.click('#encEnd');
  await expect(page.locator('#encGo')).toBeVisible();
});

test('the printable sheet prints all three pages, the spell page too, then goes away', async ({ page }) => {
  await page.goto('/');
  await page.fill('#charNameHeader', 'Paper Hero');
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.click('#settingsBtn');
  await page.click('#printBtn');
  await expect(page.locator('#printSheet')).toHaveCount(1);
  await expect(page.locator('#printSheet')).toBeHidden(); // screen: never shown
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#printSheet')).toBeVisible();
  await expect(page.locator('#printSheet .ps-main .ps-name-v')).toHaveText('Paper Hero');
  await expect(page.locator('#printSheet .ps-page')).toHaveCount(3);
  await expect(page.locator('#root')).toBeHidden();
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(3);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#printSheet')).toHaveCount(0);
});

// Multiclassing: a second class from Build, then a level in it from Level Up.
test('multiclass: add a class on Build, level it up, and the sheet follows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.click('#tab-build');
  await page.click('#classRail .bRailItem >> nth=6'); // Fighter
  await page.fill('#levelIn', '5');
  await page.press('#levelIn', 'Tab');
  await page.click('#mcAddBtn');
  await page.fill('.sug-sheet-search', 'Wizard');
  await page.click('.sug-sheet-opts .sel-opt:has-text("Wizard")');
  await expect(page.locator('#mcPanel .mc-row')).toHaveCount(1);
  await expect(page.locator('#mcPanel .asi-h-sub')).toHaveText('Fighter 5 / Wizard 1');
  await expect(page.locator('#bEyebrow')).toHaveText('Level 6');
  // Two kinds of hit dice, and the Wizard's slots.
  await page.click('#tab-combat');
  await expect(page.locator('.hd-row')).toHaveCount(2);
  await page.click('#tab-spells');
  await expect(page.locator('#spellLevels .spell-level >> nth=1')).toContainText('Level 1');
  // Level Up into the second class.
  await page.click('#levelUpBtn');
  await page.click('.asc-cls-pill:has-text("Wizard")');
  await expect(page.locator('#ascShell .wiz-tag')).toContainText('Wizard 1 → 2');
  while ((await page.locator('#lvlupApply').count()) === 0) await page.click('#ascNext');
  await page.click('#lvlupApply');
  await page.click('#ascDone');
  await page.click('#tab-build');
  await expect(page.locator('#mcPanel .asi-h-sub')).toHaveText('Fighter 5 / Wizard 2');
});

test('a corrected rule changes no card by itself: it is shown beside the card, and the player decides', async ({
  page,
}) => {
  const old = 'One additional action, once per short/long rest (twice at lvl 17).';
  const surge = (title: string, desc: string) => ({
    title,
    desc,
    fx: [],
    combat: true,
    usesMax: 1,
    usesPer: 'short',
    source: { kind: 'class', classId: 'fighter', className: 'Fighter', grantKey: 'class|fighter|Action Surge' },
  });
  const hero = {
    name: 'Old Sheet',
    classId: 'fighter',
    level: 3,
    featuresLocked: true,
    features: [surge('Action Surge', old)],
  };
  await page.addInitScript(h => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(h));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  }, hero);
  await page.goto('/');
  await expect(page.locator('#libNotice')).toContainText('Your cards were not changed');
  await page.click('#libNotice >> text=Got it');
  await page.click('#tab-features');
  const features = page.locator('#page-features');
  await expect(features).toContainText(old);
  // Side by side, whatever the width of the card.
  await features.getByRole('button', { name: 'See the change' }).click();
  const box = page.locator('.rn-modal');
  const [mine, rule] = [box.locator('.rn-side').nth(0), box.locator('.rn-side').nth(1)];
  await expect(mine).toHaveText(old);
  await expect(rule).toContainText('only once on the same turn');
  // Once the window has come to rest: in the new design it turns as it opens.
  await expect(async () => {
    const [a, b] = [(await mine.boundingBox())!, (await rule.boundingBox())!];
    expect(Math.abs(a.y - b.y)).toBeLessThan(4);
    expect(b.x).toBeGreaterThan(a.x + 50);
  }).toPass({ timeout: 3000 });
  // Replace, and back.
  await box.getByRole('button', { name: 'Replace' }).click();
  await expect(features).toContainText('only once on the same turn');
  await expect(page.locator('.rn')).toHaveCount(0); // a card being read says nothing more about it
  await page.click('#eqToastUndo');
  await expect(features).toContainText(old);
  // Later, Undo is in the editor.
  const again = async () => {
    await features.getByRole('button', { name: 'See the change' }).click();
    await box.getByRole('button', { name: 'Replace' }).click();
  };
  const text = features.locator('.desc-ta').first();
  await again();
  await page.click('#featuresLockBtn');
  await expect(text).toHaveValue(/only once on the same turn/);
  await features.getByRole('button', { name: 'Undo' }).click();
  await expect(text).toHaveValue(old);
  // Kept: the editor is quiet too, and the new rule stays.
  await again();
  await features.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.locator('.rn')).toHaveCount(0);
  await expect(text).toHaveValue(/only once on the same turn/);
});

test('a player who keeps their own words is not asked about the correction again', async ({ page }) => {
  const old = 'My own words for it.';
  await page.addInitScript(desc => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const source = { kind: 'class', classId: 'fighter', className: 'Fighter', grantKey: 'class|fighter|Action Surge' };
    const f = { title: 'Action Surge', desc, fx: [], combat: true, usesMax: 1, usesPer: 'short', source };
    const hero = { name: 'Old Sheet', classId: 'fighter', level: 3, featuresLocked: true, features: [f] };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  }, old);
  await page.goto('/');
  await page.click('#libNotice >> text=Got it');
  await page.click('#tab-features');
  const features = page.locator('#page-features');
  const box = page.locator('.rn-modal');
  // Keep mine: it isn't asked again.
  await features.getByRole('button', { name: 'See the change' }).click();
  await box.getByRole('button', { name: 'Keep mine' }).click();
  await expect(page.locator('.rn')).toHaveCount(0);
  await expect(page.locator('#saveStatus')).toHaveText('saved');
  await page.reload();
  await page.click('#tab-features');
  await expect(features).toContainText(old);
  await expect(page.locator('.rn')).toHaveCount(0);
});
