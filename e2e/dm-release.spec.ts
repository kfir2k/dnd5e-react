import { type BrowserContext, expect, type Page, test } from '@playwright/test';

// The DM Screen's first release, end to end: the "Old Mill Ambush" session from plans/dm-combat-brief.md, with the party
// in other tabs of the same browser (the BroadcastChannel table, so nothing touches Firebase).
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
const openDm = async (page: Page) => {
  await page.goto('/');
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
  await expect(page.locator('#dmScreen')).toBeVisible();
  // With no fight waiting, the screen first asks: load one, or make a new one.
  if (await page.locator('#dmNew').count()) await page.click('#dmNew');
};
const local = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    if (location.protocol.startsWith('http')) localStorage.setItem('dnd5e-binder-party-local', '1');
  });
/** A player's own device: a tab with its own character, kept in that tab only. */
async function player(ctx: BrowserContext, code: string, hero: Record<string, unknown>) {
  const page = await ctx.newPage();
  watch(page);
  await page.addInitScript(h => {
    if (!location.protocol.startsWith('http')) return; // about:blank, when they drop out
    const id = `t-${h.name}`;
    const real = Storage.prototype.getItem;
    // The tabs share one storage: give this one its own roster, and its own table memory.
    Storage.prototype.getItem = function (k: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1')
        return JSON.stringify({ list: [id], active: id, meta: { [id]: { t: 1 } } });
      if (this === localStorage && k === 'dnd5e-binder-table-v1') return real.call(sessionStorage, 'table');
      if (this === localStorage && k === `dnd5e-binder-char-${id}`) return real.call(this, k) ?? JSON.stringify(h);
      return real.call(this, k);
    };
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1') return;
      if (this === localStorage && k === 'dnd5e-binder-table-v1') return set.call(sessionStorage, 'table', v);
      set.call(this, k, v);
    };
  }, hero);
  await page.goto(`/#table=${code}`);
  await page.click('.pt-invite .pt-primary');
  await expect(page.locator('#ptGrid')).toContainText(String(hero.name));
  await page.click('#partyModal .close-x');
  return page;
}
async function setHp(page: Page, hp: number) {
  await page.evaluate(v => {
    (window as any).binder.S.hpCurrent = v;
  }, hp);
}
const pickOption = async (page: Page, select: string, text: string) => {
  await page.locator(select).selectOption({ label: text });
};

test('monsters: search, preview, add, change, and the way out when the list will not load', async ({ browser }) => {
  // No service worker here: it would answer the request this test makes fail.
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await ctx.route(/assets\/monsters/, r => r.abort());
  await openDm(page);
  await page.click('#dmByMonster');
  await expect(page.locator('#dmMonErr')).toBeVisible();
  await ctx.unroute(/assets\/monsters/);
  await page.reload();
  await page.click('#dmNew'); // still nothing on the list: the question again
  await page.click('#dmByMonster');
  await expect(page.locator('#dmMons li')).toHaveCount(334);
  await expect(page.locator('#dmFound')).toHaveText('334 monsters');
  const loaded = (sel: string) =>
    page.locator(sel).evaluateAll(a => a.map(e => (e as HTMLImageElement).naturalWidth).filter(w => w > 0).length);
  // The faces on screen, not all of them at once.
  await expect.poll(() => loaded('#dmMons .dm-pic img')).toBeGreaterThan(4);
  expect(await loaded('#dmMons .dm-pic img')).toBeLessThan(200);

  await page.fill('#dmMcr', '1/4');
  await expect(page.locator('#dmFound')).toHaveText('32 monsters');
  await expect(page.locator('#dmMons [data-mon=goblin]')).toContainText('CR 1/4');
  await page.fill('#dmMcr', '');
  await page.fill('#dmMq', 'undead');
  await expect(page.locator('#dmMons li').first()).toContainText('Ghast');
  await page.click('[data-mon=wight]');
  await expect(page.locator('#dmPreview')).toContainText('Life Drain');
  await expect.poll(() => loaded('#dmPreview .dm-art img')).toBe(1);
  await expect(page.locator('#dmPreview')).toContainText('+4 to hit');
  await page.click('#dmMons [data-plus=wight]');
  await page.click('#dmMons [data-plus=wight]');
  // Adding keeps the search and the preview where they were.
  await expect(page.locator('#dmMq')).toHaveValue('undead');
  await expect(page.locator('#dmPreview')).toContainText('×2');
  expect(await names(page)).toEqual(['Wight A', 'Wight B']);
  await page.fill('#dmMq', 'beholder');
  await expect(page.locator('#dmNoMons')).toBeVisible();

  // Favourites: starred from the list, shown alone, and still there after the reload below.
  await page.fill('#dmMq', '');
  await page.click('[data-fav=owlbear]');
  await page.click('#dmFavOnly');
  await expect(page.locator('#dmFound')).toHaveText('1 monster');
  await expect(page.locator('[data-fav=owlbear]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#dmFavOnly');
  await expect(page.locator('#dmMons li').first()).toContainText('Owlbear');

  // A copy of one's own, kept after a reload.
  await page.click('#dmClone');
  await page.fill('#dmMonName', 'Mill Wight');
  await page.fill('#dmMonHp', '60');
  await page.click('#dmMonSave');
  await expect(page.locator('#dmPreview')).toContainText('Mill Wight');
  await page.reload();
  await page.click('#dmByMonster');
  await expect(page.locator('#dmFavOnly')).toHaveText('Favorites: 1');
  await page.fill('#dmMq', 'mill');
  await expect(page.locator('#dmMons li')).toHaveCount(1);
  await expect(page.locator('#dmMons')).toContainText('HP 60');
  await page.click('#dmMons button:has-text("+")');
  await expect(row(page, 'Mill Wight')).toContainText('60 / 60');
  // Its picture came along with the copy.
  await expect.poll(() => loaded('.dm-row .dm-pic img')).toBe(3);
  // A picture that can't be loaded leaves the initial.
  await ctx.route(/monster-art/, r => r.abort());
  await page.reload();
  await expect(row(page, 'Mill Wight').locator('.dm-pic')).toHaveText('M');
  await ctx.close();
});

test('an attack rolled here or on the table is confirmed before it hurts', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openDm(page);
  await page.locator('#dmAdd .dm-sides label', { hasText: 'Player' }).click();
  await page.click('#dmMore');
  await page.fill('#dmHp', '50');
  await page.fill('#dmAc', '18');
  await page.fill('#dmName', 'Cassian');
  await page.fill('#dmInit', '5');
  await page.press('#dmInit', 'Enter');
  await page.click('#dmByMonster');
  await page.click('[data-plus=dire-wolf]');
  await page.locator('[data-init][data-missing]').fill('18');
  await page.keyboard.press('Enter');
  await page.click('#dmStart');
  await page.click('[data-act=Bite]');
  await expect(page.locator('#dmRollHit')).toContainText('+5');
  await expect(page.locator('#dmRollTarget')).toHaveValue(/.+/);
  await expect(row(page, 'Cassian')).toContainText('50 / 50');
  await page.fill('#dmRollDmg', '11'); // the DM's own dice win
  await page.click('#dmRollApply');
  await expect(row(page, 'Cassian')).toContainText('39 / 50');
  await expect(page.locator('#dmLog li').first()).toContainText('from Bite');
  await expect(page.locator('#dmNow')).toHaveText('Dire Wolf');
  await page.click('#dmUndo');
  await expect(row(page, 'Cassian')).toContainText('50 / 50');
});

test('release: Old Mill Ambush with the party at the table', async ({ page, context }) => {
  test.setTimeout(90_000);
  await local(context);
  await page.setViewportSize({ width: 1366, height: 768 });
  await openDm(page);

  // Prepared before anyone is there.
  await page.click('#dmByMonster');
  await page.click('[data-plus=dire-wolf]');
  await page.click('[data-plus=dire-wolf]');
  await page.click('#dmHiddenAdd');
  await page.click('[data-plus=wight]');
  await page.fill('#dmFightName', 'Old Mill Ambush');
  await page.click('#dmEncBtn');
  await page.click('#dmSaveNew');
  await expect(page.locator('#dmEncList')).toContainText('3 enemies');
  await page.click('#dmEncs .close-x');

  // The DM opens the table; nothing of this device's own character is shared.
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  const base = { classId: 'fighter', level: 5 };
  const darcy = await player(context, code, {
    ...base,
    name: 'Darcy',
    classId: 'cleric',
    hpMax: 38,
    hpCurrent: 38,
    ac: 16,
    stress: 3,
    concentration: { name: 'Bless' },
  });
  await expect(darcy.locator('#partyBtn .pt-count')).toHaveText('1');
  const cassian = await player(context, code, { ...base, name: 'Cassian', hpMax: 50, hpCurrent: 50, ac: 18 });
  const dante = await player(context, code, { ...base, name: 'Dante', hpMax: 44, hpCurrent: 44, ac: 17 });
  const mira = await player(context, code, { ...base, name: 'Mira', classId: 'ranger', hpMax: 40, hpCurrent: 40 });
  const sheet = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter(k => k.startsWith('dnd5e-binder-char-t-'))
        .map(k => localStorage.getItem(k)),
    );

  // Chrome draws a tab in the background once a second; the DM's is the one being used.
  await page.bringToFront();
  await expect(page.locator('#dmMembers li')).toHaveCount(4);
  await page.click('#dmParty .close-x'); // the players themselves are on the page, not in the invite window
  await page.click('#dmAddParty');
  // Each of them on the page: connected, in the fight, with the HP of their own sheet.
  await expect(page.locator('#dmMembers li.in .dm-dot.live')).toHaveCount(4);
  await expect(page.locator('#dmMembers li', { hasText: 'Cassian' })).toContainText('HP 50 / 50');
  expect((await names(page)).sort()).toEqual([
    'Cassian',
    'Dante',
    'Darcy',
    'Dire Wolf A',
    'Dire Wolf B',
    'Mira',
    'Wight',
  ]);
  await expect(page.locator('.dm-count')).toContainText('4 players');
  await expect(page.locator('.dm-count')).toContainText('3 enemies');

  for (const [n, i] of [
    ['Dante', '21'],
    ['Dire Wolf A', '18'],
    ['Cassian', '15'],
    ['Darcy', '12'],
    ['Dire Wolf B', '9'],
    ['Wight', '6'],
    ['Mira', '3'],
  ]) {
    const box = page.getByRole('textbox', { name: `Initiative for ${n}`, exact: true });
    await box.fill(i);
    await page.keyboard.press('Enter');
    await expect(box).not.toHaveAttribute('data-missing');
  }
  await page.click('#dmStart');
  await expect(page.locator('#dmNow')).toHaveText('Dante');

  // Dante hits Wolf A for 18; Wolf B is untouched and it is still Dante's turn.
  await row(page, 'Dire Wolf A').locator('.dm-rowbtn').click();
  await page.fill('#dmAmount', '18');
  await page.click('#dmDamage');
  await expect(row(page, 'Dire Wolf A')).toContainText('19 / 37');
  await expect(row(page, 'Dire Wolf B')).toContainText('37 / 37');
  await expect(page.locator('#dmNow')).toHaveText('Dante');
  await page.click('#dmNext');

  // Looking at Cassian: all he shares, nothing to change, and the wolf keeps the turn.
  await row(page, 'Cassian').locator('.dm-rowbtn').click();
  await expect(page.locator('#dmCard')).toContainText('Fighter 5');
  await expect(page.locator('#dmCard')).toContainText('STR +');
  await expect(page.locator('#dmDamage')).toHaveCount(0);
  await expect(page.locator('#dmNow')).toHaveText('Dire Wolf A');
  await page.click('#dmInspector [data-addfx=reminder]');
  await page.fill('#dmFxName', 'Werewolf check');
  await page.press('#dmFxName', 'Enter');
  await expect(page.locator('#dmAllFx')).toContainText('Werewolf check');

  // Held until the end of Darcy's next turn.
  await row(page, 'Dire Wolf B').locator('.dm-rowbtn').click();
  await page.click('#dmInspector [data-addfx=effect]');
  await page.fill('#dmFxName', 'Held');
  await pickOption(page, '#dmFxSource', 'Darcy');
  await pickOption(page, '#dmFxWho', 'Darcy');
  await page.click('#dmFxSave');
  await expect(row(page, 'Dire Wolf B')).toContainText('Held');

  // Darcy is hurt on her own device, in the middle of the wolf's turn.
  await setHp(darcy, 14);
  await expect(row(page, 'Darcy')).toContainText('14 / 38');
  await expect(page.locator('#dmNow')).toHaveText('Dire Wolf A');
  await expect(page.locator('#dmAsks')).toContainText('DC 12');
  await page.click('#dmAsks >> text=Kept it');

  // Out, back, and a reload: the same fight, and the same table.
  await page.click('#dmBack');
  await expect(page.locator('#dmOpen')).toContainText('Dire Wolf A');
  await page.click('#dmOpen');
  await page.reload();
  await expect(page.locator('#dmNow')).toHaveText('Dire Wolf A');
  await expect(page.locator('#dmPartyBtn')).toContainText('4 players');
  await expect(row(page, 'Dire Wolf B')).toContainText('Held');

  // Darcy drops out and comes back, twice.
  for (let i = 0; i < 2; i++) {
    await darcy.goto('about:blank');
    await expect(row(page, 'Darcy')).toContainText('Out of date');
    await expect(row(page, 'Darcy')).toContainText('14 / 38');
    await darcy.goto('/');
    await expect(row(page, 'Darcy')).not.toContainText('Out of date');
    await expect(page.locator('.dm-row')).toHaveCount(7);
  }

  // Cassian's turn brings the reminder; the rest of the round brings the end of the hold.
  await page.click('#dmNext');
  await expect(page.locator('#dmNow')).toHaveText('Cassian');
  await expect(page.locator('#dmAsks')).toContainText('Werewolf check');
  await page.click('#dmAsks >> text=Done');
  await expect(page.locator('#dmAsks')).toHaveCount(0);
  await page.click('#dmNext');
  await expect(page.locator('#dmNow')).toHaveText('Darcy');
  await expect(row(page, 'Dire Wolf B')).toContainText('Held');
  await page.click('#dmNext');
  await expect(row(page, 'Dire Wolf B')).not.toContainText('Held');
  await page.click('#dmPrev');
  await expect(row(page, 'Dire Wolf B')).toContainText('Held');
  await page.click('#dmNext');
  await expect(row(page, 'Dire Wolf B')).not.toContainText('Held');

  // The Wight shows itself, and the round ends.
  await expect(row(page, 'Wight')).toContainText('Hidden');
  await row(page, 'Wight').locator('.dm-rowbtn').click();
  await page.click('#dmHide');
  await expect(row(page, 'Wight')).not.toContainText('Hidden');
  for (let i = 0; i < 3; i++) await page.click('#dmNext');
  await expect(page.locator('#dmRound')).toContainText('2');
  await expect(page.locator('#dmNow')).toHaveText('Dante');
  await expect(row(page, 'Dire Wolf A')).toContainText('19 / 37');

  // What the players can see, and what is on their sheets.
  for (const p of [darcy, cassian, dante, mira]) {
    const text = await p.evaluate(() => document.body.textContent);
    expect(text).not.toMatch(/Wight|Dire Wolf|Old Mill/);
  }
  const saved = (await sheet()).join('');
  expect(saved).not.toMatch(/Wight|Dire Wolf|Werewolf/);
  expect(await cassian.evaluate(() => (window as any).binder.S.hpCurrent)).toBe(50);

  // A fresh copy: both wolves whole, the Wight hidden again, the party as it stands.
  await page.click('#dmEncBtn');
  await page.click('#dmEncList [data-load]');
  await expect(page.locator('.ui-dlg')).toContainText('running');
  await page.click('.ui-dlg-ok');
  await expect(page.locator('.dm-row')).toHaveCount(7);
  await expect(row(page, 'Dire Wolf A')).toContainText('37 / 37');
  await expect(row(page, 'Wight')).toContainText('Hidden');
  await expect(row(page, 'Darcy')).toContainText('14 / 38');
});

test('nothing said at the table mentions what the DM hides', async ({ page, context }) => {
  await local(context);
  await openDm(page);
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  // Listen to the table itself, not to what a player's screen makes of it.
  const spy = await context.newPage();
  await spy.goto('/');
  await spy.evaluate(c => {
    (window as any).heard = [];
    new BroadcastChannel(`dnd5e-binder-party-${c}`).onmessage = e => (window as any).heard.push(JSON.stringify(e.data));
  }, code);
  await player(context, code, { name: 'Mira', classId: 'ranger', level: 3, hpMax: 20, hpCurrent: 20 });
  await page.bringToFront();
  await page.click('#dmParty .close-x'); // the players themselves are on the page, not in the invite window
  await page.click('#dmAddParty');
  await page.click('#dmByMonster');
  await page.click('#dmHiddenAdd');
  await page.click('[data-plus=wight]');
  await page.click('#dmStart');
  await page.click('#dmNext');
  await page.reload();
  await expect(page.locator('#dmPartyBtn')).toContainText('1 player');
  const heard: string[] = await spy.evaluate(() => (window as any).heard);
  expect(heard.some(m => m.includes('Mira'))).toBe(true);
  expect(heard.join('\n')).not.toContain('Wight');
  // Every card on the table is a player's; the DM sent none.
  const cards = heard.map(m => JSON.parse(m)).filter(m => m.t === 'card');
  expect([...new Set(cards.map(m => m.card.name))]).toEqual(['Mira']);
});

test('a DM tab stays the DM after a reload, even with a player in another tab of the same browser', async ({
  page,
  context,
}) => {
  await local(context);
  await page.goto('/');
  await page.fill('#charNameHeader', 'Aria');
  await page.waitForSelector('#charsBtn', { state: 'attached' });
  // On a phone or an upright tablet the tools are behind the hero bar's chevron.
  if (await page.locator('#heroMore').isVisible()) await page.click('#heroMore');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  // The same storage this time, on purpose: the player's tab is the last one to write which table it is at.
  const other = await context.newPage();
  watch(other);
  await other.goto(`/#table=${code}`);
  await other.click('.pt-invite .pt-primary');
  await expect(other.locator('.pt-card')).toHaveCount(1);
  await page.bringToFront();
  await page.reload();
  await expect(page.locator('#dmPartyBtn')).toContainText('1 player');
  await other.bringToFront();
  await expect(other.locator('.pt-card')).toHaveCount(1);
  await other.reload();
  await expect(other.locator('#partyBtn .pt-count')).toHaveText('1');
  await other.close();
});

test('the order is changed by dragging, with a mouse or a finger', async ({ page, browser }) => {
  const fill = async (p: Page) => {
    for (const [n, i] of [
      ['Ann', '20'],
      ['Bob', '15'],
      ['Cid', '10'],
      ['Eve', '5'],
    ]) {
      await p.fill('#dmName', n);
      await p.fill('#dmInit', i);
      await p.press('#dmInit', 'Enter');
      await expect(p.locator('#dmName')).toHaveValue('');
    }
    await p.click('#dmStart');
  };
  const mid = async (p: Page, sel: string, name: string) => {
    const b = (await row(p, name).locator(sel).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  await page.setViewportSize({ width: 1366, height: 768 });
  await openDm(page);
  await fill(page);
  const from = await mid(page, '.dm-who', 'Eve');
  const to = await mid(page, '.dm-who', 'Bob');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y - 10, { steps: 8 });
  await expect(row(page, 'Eve')).toHaveClass(/lifted/);
  await page.mouse.up();
  expect(await names(page)).toEqual(['Ann', 'Eve', 'Bob', 'Cid']);
  // Neither the turn nor what the DM is looking at followed the mouse.
  await expect(page.locator('#dmNow')).toHaveText('Ann');
  await expect(page.locator('#dmInspName')).toHaveValue('Ann');
  await page.click('#dmUndo');
  expect(await names(page)).toEqual(['Ann', 'Bob', 'Cid', 'Eve']);
  // Escape lets go; a plain click is still a click.
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await names(page)).toEqual(['Ann', 'Bob', 'Cid', 'Eve']);
  await row(page, 'Cid').locator('.dm-rowbtn').click();
  await expect(page.locator('#dmInspName')).toHaveValue('Cid');

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phone = await ctx.newPage();
  watch(phone);
  await openDm(phone);
  await fill(phone);
  const cdp = await ctx.newCDPSession(phone);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  const swipe = async (a: { x: number; y: number }, b: { x: number; y: number }) => {
    await touch('touchStart', a);
    for (let i = 1; i <= 8; i++)
      await touch('touchMove', { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 });
    await touch('touchEnd');
  };
  const a = await mid(phone, '.dm-grip', 'Ann');
  const c = await mid(phone, '.dm-grip', 'Cid');
  await swipe(a, { x: a.x, y: c.y + 12 });
  await expect.poll(() => names(phone)).toEqual(['Bob', 'Cid', 'Ann', 'Eve']);
  await expect(phone.locator('#dmNow')).toHaveText('Ann');
  await expect(phone.locator('#dmSheet .dm-sheet')).toHaveCount(0);
  // A swipe on the row itself is scrolling, not dragging.
  const body = await mid(phone, '.dm-who', 'Ann');
  await swipe(body, { x: body.x, y: body.y - 160 });
  expect(await names(phone)).toEqual(['Bob', 'Cid', 'Ann', 'Eve']);
  await ctx.close();
});

test('a player sees the DM’s round and the effects on them, and not the secret ones', async ({ page, context }) => {
  await local(context);
  await page.setViewportSize({ width: 1366, height: 768 });
  await openDm(page);
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  const mira = await player(context, code, { name: 'Mira', classId: 'ranger', level: 3, hpMax: 20, hpCurrent: 20 });
  await mira.click('#tab-combat');
  await expect(mira.locator('#dmStrip')).toHaveCount(0); // no fight yet

  await page.bringToFront();
  await page.click('#dmParty .close-x'); // the players themselves are on the page, not in the invite window
  await page.click('#dmAddParty');
  await page.click('#dmByMonster');
  await page.click('[data-plus=wight]');
  await page.getByRole('textbox', { name: 'Initiative for Mira', exact: true }).fill('18');
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Initiative for Wight', exact: true }).fill('9');
  await page.keyboard.press('Enter');
  await page.click('#dmStart');
  await expect(mira.locator('#dmStrip')).toContainText('1');
  await expect(mira.locator('#dmStrip')).toContainText('No effects on you');

  const effect = async (name: string, shown: boolean) => {
    await row(page, 'Mira').locator('.dm-rowbtn').click();
    await page.click('#dmInspector [data-addfx=effect]');
    await page.fill('#dmFxName', name);
    await page.locator('#dmFxShared').setChecked(shown);
    await page.click('#dmFxSave');
  };
  await effect('Poisoned', true);
  await effect('Marked by the hag', false);
  await expect(page.locator('#dmEffects')).toContainText('Secret');
  const strip = mira.locator('#dmStrip');
  await expect(strip).toContainText('Poisoned');
  await expect(strip).toContainText('until the end of your next turn');
  // The DM runs the fight: her sheet doesn't offer to start a clock of its own beside it.
  await expect(mira.locator('#encGo')).toHaveCount(0);
  await expect(strip).not.toContainText('hag');
  await page.click('#dmNext');
  await page.click('#dmNext');
  await expect(strip.locator('b').first()).toHaveText('2');
  await page.click('#dmNext'); // the end of her next turn
  await expect(strip).not.toContainText('Poisoned');

  // The DM's own switch, a reload on each side, and the end.
  await page.click('#dmPartyBtn');
  await page.click('#dmShare');
  await expect(strip).toHaveCount(0);
  await page.click('#dmShare');
  await expect(strip).toBeVisible();
  await mira.reload();
  await mira.click('#tab-combat');
  await expect(strip.locator('b').first()).toHaveText('2');
  await page.reload();
  await expect(strip.locator('b').first()).toHaveText('2');
  await page.click('#dmEnd');
  await page.click('.ui-dlg-ok');
  await expect(strip).toHaveCount(0);
  await expect(mira.locator('#encGo')).toBeVisible();
  // Her sheet itself was never touched.
  expect(await mira.evaluate(() => JSON.stringify((window as any).binder.S))).not.toMatch(/Poisoned|hag|Wight/);
});

test('on a phone: find a monster, attack, and answer a question', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page);
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('.dm button, .dm input, .dm textarea, .dm select')]
        .filter(e => e.checkVisibility())
        .filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)
        .map(e => e.id || e.textContent || e.className),
    );
    expect(out).toEqual([]);
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('.dm button, .dm input:not([hidden]), .dm textarea, .dm select')]
        .filter(e => e.checkVisibility())
        .filter(
          e =>
            !(
              e.textContent?.trim() ||
              e.getAttribute('aria-label') ||
              (e as HTMLInputElement).labels?.length ||
              e.closest('label')
            ),
        )
        .map(e => e.outerHTML.slice(0, 120)),
    );
    expect(unnamed).toEqual([]);
  };
  await openDm(page);
  await page.click('#dmByMonster');
  await fits();
  await page.click('[data-mon=ogre]');
  await expect(page.locator('#dmPreviewSheet')).toContainText('Greatclub');
  await fits();
  await page.keyboard.press('Escape');
  await page.click('[data-plus=ogre]');
  await page.click('#dmByName');
  await page.locator('#dmAdd .dm-sides label', { hasText: 'Player' }).click();
  await page.click('#dmMore');
  await page.fill('#dmHp', '30');
  await page.fill('#dmName', 'Mira');
  await page.press('#dmName', 'Enter');
  await page.click('#dmEncBtn');
  await fits();
  await page.keyboard.press('Escape');
  await page.locator('[data-init]').first().fill('15');
  await page.keyboard.press('Enter');
  await page.click('#dmStart');
  await page.click('#dmNow');
  await page.click('#dmSheet [data-act=Greatclub]');
  await fits();
  await page.fill('#dmRollDmg', '99');
  await page.click('#dmRollApply');
  await page.click('#dmSheet [data-addfx=effect]');
  await expect(page.locator('#dmFxForm')).toBeVisible();
  await fits();
  // Escape closes the form, not the sheet under it.
  await page.keyboard.press('Escape');
  await expect(page.locator('#dmFxForm')).toHaveCount(0);
  await expect(page.locator('#dmSheet .dm-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.click('#dmNext');
  await expect(page.locator('#dmAsks')).toContainText('death save');
  await fits();
  await page.click('#dmAsks >> text=Success');
  await expect(page.locator('#dmAsks')).toHaveCount(0);
  await ctx.close();
});
