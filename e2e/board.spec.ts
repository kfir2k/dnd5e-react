import { expect, type Page, test } from '@playwright/test';
import { watchStage } from './stage';

// Combat in the new design: the lanes and their stones, the card drawn from a row, the plan, and the board on a phone.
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

const weapon = (name: string, die: string) => ({
  name,
  weapon: 'custom',
  die,
  dmgStat: 'dex',
  magic: 0,
  miscAtk: 0,
  miscDmg: 0,
  rolled: '',
  buffs: [],
});
const spell = (name: string, meta: string, desc: string, over = {}) => ({ name, meta, desc, prep: true, ...over });
const HERO = {
  charName: 'Mira',
  classId: 'wizard',
  level: 5,
  spellAbility: 'int',
  hpMax: 30,
  hpCurrent: 30,
  attacks: [weapon('Dagger', '1d4'), weapon('Dagger', '1d4'), weapon('Longbow', '1d8')],
  spellLevels: Array.from({ length: 10 }, (_, L) => ({
    total: L === 1 ? 4 : L === 3 ? 2 : 0,
    used: 0,
    spells:
      L === 1
        ? [
            spell('Hex', '1 Bonus Action · 90 ft · Conc., up to 1 hour', 'Curse a target.', {
              castTag: 'bonus',
              conc: true,
            }),
            spell('Shield', '1 Reaction · Self · 1 round', '+5 AC.', { castTag: 'reaction' }),
          ]
        : L === 3
          ? [
              spell('Fireball', '1 Action · 150 ft · Instantaneous', '8d6 fire damage (Dex half; more per level).', {
                castTag: 'action',
                dmg: '8d6 Fire',
                dmgType: 'fire',
              }),
            ]
          : [],
  })),
};
const open = async (page: Page, width: number, height: number, over: object = {}) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    hero => {
      if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
      localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
      localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
    },
    { ...HERO, ...over },
  );
  await page.goto('/');
  await page.click('#tab-combat');
};
const row = (page: Page, lane: string, name: string) =>
  page.locator(`.lane.ln-${lane} .brow`).filter({ has: page.locator('.bn', { hasText: name }) });
const stone = (page: Page, lane: string) => page.locator(`.lane.ln-${lane} .lane-h`);
const slots = (page: Page, L: number) => page.locator(`#hero .cslot-row >> nth=${L}`).locator('.pip:not(.used)');

test('casting from a drawn card spends the slot, the stone and nothing else; Undo gives all of it back', async ({
  page,
}) => {
  await open(page, 1366, 900);
  await row(page, 'bonus', 'Hex').click();
  const card = page.locator('#drawnCard');
  await expect(card).toContainText('Needs concentration');
  await card.getByRole('button', { name: 'Cast' }).click();
  await expect(card).toHaveCount(0);
  await expect(stone(page, 'bonus')).toHaveAttribute('aria-pressed', 'true');
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'false');
  await expect(slots(page, 0)).toHaveCount(3);

  await page.click('#eqToastUndo');
  await expect(slots(page, 0)).toHaveCount(4);
  await expect(stone(page, 'bonus')).toHaveAttribute('aria-pressed', 'false');
});

test('a row says how it lands: the save for a fireball, the bonus for a weapon, twins as one row', async ({ page }) => {
  await open(page, 1366, 900);
  await expect(row(page, 'action', 'Fireball')).toContainText('DEX Save DC');
  await expect(row(page, 'action', 'Fireball')).not.toContainText('Attack');
  await expect(row(page, 'action', 'Dagger')).toHaveCount(1);
  await expect(row(page, 'action', 'Dagger')).toContainText('×2');
  await expect(row(page, 'reaction', 'Shield')).toHaveCount(1);
});

test('a stone goes and comes back by hand, and a new turn brings all of them back', async ({ page }) => {
  await open(page, 1180, 820);
  await stone(page, 'action').click();
  await stone(page, 'reaction').click();
  await stone(page, 'reaction').click();
  await expect(stone(page, 'reaction')).toHaveAttribute('aria-pressed', 'false');
  await page.click('#ckNewTurn');
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#ckNewTurn')).toHaveCount(0);

  await page.locator('.ln-action .moves').getByText('Dodge').click();
  await page.locator('#drawnCard').getByRole('button', { name: 'Do it' }).click();
  await page.click('#encGo');
  await page.fill('#encTyped', '14');
  await page.click('#encStart');
  // a fight starts with a whole turn, and so does every round of it
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'false');
  await stone(page, 'action').click();
  await page.click('#encTurn');
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'false');
});

test('a plan is made by tapping the board, in order, and a step is moved from its card', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#ckPlanEdit');
  await row(page, 'action', 'Longbow').click();
  await row(page, 'bonus', 'Hex').click();
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(page.locator('#ckPlan .pl-n')).toHaveText(['Longbow', 'Hex']);
  await page.click('#ckPlanEdit');
  await page.locator('.pl-step').first().click();
  await page.getByRole('button', { name: 'Move later' }).click();
  await expect(page.locator('#ckPlan .pl-n')).toHaveText(['Hex', 'Longbow']);
  await expect(page.locator('.dc-step h3')).toHaveText('Step 2 of 2');
  await page.keyboard.press('Escape');
  await expect(page.locator('#drawnCard')).toHaveCount(0);
});

test('a step is dragged to its new place', async ({ page }) => {
  await open(page, 1366, 900);
  await page.click('#ckPlanEdit');
  await row(page, 'action', 'Longbow').click();
  await row(page, 'bonus', 'Hex').click();
  await row(page, 'reaction', 'Shield').click();
  const at = async (i: number) => (await page.locator('#ckPlan li').nth(i).boundingBox())!;
  const [a, c] = [await at(0), await at(2)];
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 22, { steps: 3 });
  await page.mouse.move(c.x + c.width / 2, c.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#ckPlan .pl-n')).toHaveText(['Hex', 'Shield', 'Longbow']);
  await expect(page.locator('#drawnCard')).toHaveCount(0);
});

test('a crowded lane has an index that leaves one part of it, and all of it again', async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, i) => weapon(`Blade ${i + 1}`, '1d6'));
  const more = HERO.spellLevels.map((lv, L) => ({
    ...lv,
    total: L && L < 4 ? 2 : 0,
    spells: L < 4 ? [{ ...HERO.spellLevels[3].spells[0], name: `Bolt ${L}` }] : [],
  }));
  await open(page, 1366, 900, { attacks: many, spellLevels: more });
  const rows = page.locator('.lane.ln-action .brow');
  await expect(rows).toHaveCount(16);
  const index = page.locator('.ln-action .bindex');
  await index.getByRole('button', { name: '2nd Level' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Bolt 2');
  await index.getByRole('button', { name: 'All' }).click();
  await expect(rows).toHaveCount(16);
});

test('on a phone the stones are the tabs, and one lane is shown at a time', async ({ page }) => {
  await open(page, 390, 844);
  await expect(page.locator('.lane.ln-action')).toBeVisible();
  await expect(page.locator('.lane.ln-bonus')).toBeHidden();
  await page.locator('.btab.t-reaction').click();
  await expect(page.locator('.lane.ln-reaction')).toBeVisible();
  await expect(page.locator('.lane.ln-action')).toBeHidden();
  await row(page, 'reaction', 'Shield').click();
  await page.locator('#drawnCard').getByRole('button', { name: 'Cast' }).click();
  await expect(page.locator('.btab.t-reaction .stone')).toHaveClass(/spent/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a weapon is edited from its card, and a card of one’s own is written, used and undone', async ({ page }) => {
  await open(page, 1180, 820);
  await row(page, 'action', 'Longbow').click();
  await page.getByRole('button', { name: 'Edit weapon' }).click();
  await expect(page.locator('.ck-atk-panel .atk-open .atk-combo')).toHaveValue('Longbow');

  await page.click('#ckAddCustom');
  const card = page.locator('#drawnCard');
  await card.getByPlaceholder('Card name').fill('Kick sand');
  await card.locator('.dc-uses input').fill('2');
  await card.getByRole('button', { name: /^Use/ }).click();
  await expect(page.locator('#eqToast')).toContainText('Used Kick sand');
  await expect(row(page, 'action', 'Kick sand').locator('.bpips i.used')).toHaveCount(1);
});

test('a full bag gets the width of the board, in order of its kinds', async ({ page }) => {
  const item = (name: string, type: string) => ({ name, type, qty: '1', desc: '', combat: true, att: false });
  const bag = [
    ...['Rope', 'Torch', 'Crowbar', 'Lantern', 'Tent'].map(n => item(n, 'G')),
    ...['Potion of Healing', 'Acid', 'Oil', 'Antitoxin', 'Holy Water'].map(n => item(n, 'C')),
    ...['Wand of Web', 'Immovable Rod', 'Cloak of Elvenkind'].map(n => item(n, 'M')),
  ];
  await open(page, 1366, 900, { equipment: bag });
  const more = page.locator('.lane.ln-more');
  const names = more.locator('.brow .bn');
  await expect(names).toHaveCount(13);
  await expect(names.first()).toHaveText('Acid');
  const [lanes, wide] = [(await page.locator('#battleBoard').boundingBox())!, (await more.boundingBox())!];
  expect(Math.abs(lanes.width - wide.width)).toBeLessThan(2);
  expect(wide.height).toBeLessThan(500);
  await page.setViewportSize({ width: 1366, height: 500 });
  await expect(more).not.toBeInViewport();
  await page.click('.bjump');
  await expect(more).toBeInViewport();
  // The lanes stay in view as they scroll, but never under the items.
  const reaction = page.locator('.lane.ln-reaction');
  const [r, m] = [(await reaction.boundingBox())!, (await more.boundingBox())!];
  expect(r.y + r.height).toBeLessThanOrEqual(m.y);
  await more.getByRole('button', { name: 'Magic Items' }).click();
  await expect(names).toHaveCount(3);
  // A search leaves it where it is.
  await page.fill('#ckSearch', 'rope');
  await expect(names).toHaveText(['Rope']);
  await expect(page.locator('#battleBoard > .ln-more')).toHaveCount(1);
  // One lane at a time on a phone: there it is a tab of its own.
  await page.fill('#ckSearch', '');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(more).toBeHidden();
  await page.click('.btab.t-more');
  await expect(more).toBeVisible();
});

test('a few items stand beside the lanes', async ({ page }) => {
  await open(page, 1366, 900, {
    equipment: [{ name: 'Rope', type: 'G', qty: '1', desc: '', combat: true, att: false }],
  });
  await expect(page.locator('.bside > .ln-more .brow')).toHaveCount(1);
  await expect(page.locator('.bjump')).toHaveCount(0);
});

test('a level with nothing left to cast it with folds to a line, and opens again', async ({ page }) => {
  const bolt = (name: string) => ({ ...HERO.spellLevels[3].spells[0], name });
  const levels = HERO.spellLevels.map((lv, L) =>
    L === 3 ? { total: 2, used: 1, spells: [bolt('Fireball'), bolt('Lightning Bolt')] } : lv,
  );
  await open(page, 1180, 820, { spellLevels: levels });
  const third = page.locator('.ln-action .g-sp3');
  await expect(third.locator('.brow')).toHaveCount(2);
  await third.locator('.bslots .pip:not(.used)').first().click();
  await expect(third.locator('.brow')).toHaveCount(0);
  await third.getByRole('button', { name: 'Show 2 spells' }).click();
  await expect(third.locator('.brow')).toHaveCount(2);
  await third.getByRole('button', { name: 'Fold' }).click();
  await expect(third.locator('.brow')).toHaveCount(0);
  // looked for by name, it is found whatever is left to cast it with
  await page.fill('#ckSearch', 'fireball');
  await expect(row(page, 'action', 'Fireball')).toHaveCount(1);
  await page.fill('#ckSearch', '');
  await third.locator('.bslots .pip.used').first().click();
  await expect(third.locator('.brow')).toHaveCount(2);
});

test('a row says that casting it would end the concentration being held', async ({ page }) => {
  await open(page, 1180, 820, { concentration: { name: 'Bless' } });
  await expect(row(page, 'bonus', 'Hex').locator('.bconc')).toHaveText('Ends Bless');
  await row(page, 'bonus', 'Hex').click();
  await page.locator('#drawnCard').getByRole('button', { name: 'Cast' }).click();
  await expect(row(page, 'bonus', 'Hex').locator('.bconc')).toHaveText('Holding');
});

test('the head of a long lane stays in sight, so its stone can be used from anywhere in it', async ({ page }) => {
  const many = Array.from({ length: 14 }, (_, i) => weapon(`Blade ${i + 1}`, '1d6'));
  await open(page, 1180, 820, { attacks: many });
  await page.evaluate(() => scrollTo(0, 600));
  await expect(stone(page, 'action')).toBeInViewport({ ratio: 0.95 });
  await stone(page, 'action').click();
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'true');
});

for (const [name, width, height] of [
  ['docked', 1280, 800],
  ['a phone', 390, 844],
] as const)
  test(`${name}: with no plan its keys share the fight's row, and making one opens the panel`, async ({ page }) => {
    await open(page, width, height);
    await expect(page.locator('#ckPlanPanel')).toHaveCount(0);
    await expect(page.locator('.bb-top #ckPlanEdit')).toBeVisible();
    // the first thing to do is on the first half of the screen, or near it
    expect((await row(page, 'action', 'Longbow').boundingBox())!.y).toBeLessThan(height * 0.62);
    await page.locator('#ckPlanEdit').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#ckPlanPanel')).toBeVisible();
    await expect(page.locator('#ckPlanEdit')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#ckPlanPanel')).toHaveCount(0);
    await expect(page.locator('.bb-top #ckPlanEdit')).toBeFocused();
  });

for (const [name, width, height] of [
  ['a tablet held sideways', 1038, 676],
  ['a phone', 390, 700],
] as const)
  test(`${name}: a card longer than the screen scrolls, and its last keys stay inside it`, async ({ page }) => {
    const long = spell('Magic Missile', '1 Action · 120 ft · Instantaneous', 'A dart strikes its target. '.repeat(40), {
      castTag: 'action',
      dmg: '3d4+3 Force',
      dmgType: 'force',
    });
    const spellLevels = HERO.spellLevels.map((lv, L) => (L === 1 ? { ...lv, spells: [long] } : lv));
    await open(page, width, height, { spellLevels });
    if (width < 700) await stone(page, 'action').waitFor();
    await row(page, 'action', 'Magic Missile').click();
    const card = page.locator('#drawnCard');
    for (const last of [card.locator('.sd-link'), card.getByRole('button', { name: 'Settings' })]) {
      await last.scrollIntoViewIfNeeded();
      await expect
        .poll(async () => {
          const [c, b] = [(await card.boundingBox())!, (await last.boundingBox())!];
          return c.y >= 0 && c.y + c.height <= height + 1 && b.y >= c.y && b.y + b.height <= c.y + c.height;
        })
        .toBe(true);
    }
  });

test('a blood curse spends the one use of Blood Maledict, and then no curse can be used', async ({ page }) => {
  const curse = (title: string) => ({
    title,
    desc: 'Mark a creature.',
    combat: true,
    actionType: 'bonus',
    costFrom: 'Blood Maledict',
    fx: [],
    source: { kind: 'class', className: 'Blood Hunter' },
  });
  await open(page, 1180, 820, {
    classId: 'bloodhunter',
    autoGrant: false,
    features: [
      { title: 'Blood Maledict', desc: 'Curses.', combat: true, usesMax: 1, usesPer: 'short', usesUsed: 0, fx: [] },
      curse('Blood Curse of the Marked'),
      curse('Blood Curse of Binding'),
    ],
  });
  await expect(row(page, 'bonus', 'Marked')).toContainText('1 left');
  await row(page, 'bonus', 'Marked').click();
  const use = page.locator('#drawnCard').getByRole('button', { name: 'Use', exact: true });
  await use.click();
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(row(page, 'bonus', 'Marked')).toContainText('0 left');
  await row(page, 'bonus', 'Binding').click();
  await expect(use).toBeDisabled();
});

// ----- A spell is cast on a stage of its own (board/cast): what it draws is judged by eye (tools/cast-sheet.mjs) -----
const stage = (page: Page) => page.locator('.cast-stage');
const cast = async (page: Page, lane: string, name: string) => {
  await row(page, lane, name).click();
  await page.locator('#drawnCard').getByRole('button', { name: 'Cast' }).click();
};

test('the stone breaks once the spell is over, not behind it', async ({ page }) => {
  await open(page, 1180, 820);
  await expect(stage(page)).toBeAttached();
  const stone = page.locator('.lane.ln-action .stone');
  await row(page, 'action', 'Fireball').click();
  // Read within the page, at once: the card is gone in under a second, and a slow machine takes longer than that to answer.
  const during = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('#drawnCard .bkey.go')!.click();
    await new Promise(ok => setTimeout(ok));
    return {
      pressed: document.querySelector('.lane.ln-action .lane-h')!.getAttribute('aria-pressed'),
      broken: !!document.querySelector('.lane.ln-action .stone.spent'),
      seal: getComputedStyle(document.querySelector('#drawnCard .seal g')!).animationPlayState,
    };
  });
  expect(during).toEqual({ pressed: 'true', broken: false, seal: 'paused' });
  await expect(stage(page)).toBeHidden();
  await expect(stone).toHaveClass(/spent/);
  // Cut short it breaks as well, and a stone already broken stays so during the next cast.
  await page.click('#eqToastUndo');
  await expect(stone).not.toHaveClass(/spent/);
  await cast(page, 'action', 'Fireball');
  await page.mouse.click(5, 5);
  await expect(stone).toHaveClass(/spent/);
  await row(page, 'action', 'Fireball').click();
  const still = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('#drawnCard .bkey.go')!.click();
    await new Promise(ok => setTimeout(ok));
    return !!document.querySelector('.lane.ln-action .stone.spent');
  });
  expect(still).toBe(true);
});

test('a cast spends one slot, never stands in the way, and is over by itself', async ({ page }) => {
  await open(page, 1180, 820);
  await expect(stage(page)).toBeAttached();
  const played = await watchStage(page);
  await cast(page, 'action', 'Fireball');
  await played();
  // the stage has a seal of its own
  await expect(page.locator('.fx-seal')).toHaveCount(0);
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(slots(page, 1)).toHaveCount(1);
  await expect(stage(page)).toBeHidden();
  await expect(stone(page, 'action')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#eqToastUndo');
  await expect(slots(page, 1)).toHaveCount(2);
});

test('the next tap clears what is in the air, and the next card is there to stay', async ({ page }) => {
  await open(page, 1180, 820);
  await expect(stage(page)).toBeAttached();
  await cast(page, 'action', 'Fireball');
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await row(page, 'bonus', 'Hex').click();
  await expect(stage(page)).toBeHidden();
  await expect(page.locator('#drawnCard')).toContainText('Hex');
  await page.waitForTimeout(1500);
  await expect(page.locator('#drawnCard')).toContainText('Hex');
});

test('the stage is given back when Combat is left, and is there again on return', async ({ page }) => {
  await open(page, 1180, 820);
  await expect(stage(page)).toBeAttached();
  await cast(page, 'action', 'Fireball');
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await page.keyboard.press('1');
  await expect(stage(page)).toHaveCount(0);
  await page.click('#tab-combat');
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(stage(page)).toHaveCount(1);
});

test('without WebGL a spell burns like any card, and with reduced motion it just closes', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...a: unknown[]) {
      return kind.startsWith('webgl') ? null : real.call(this, kind, ...a);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await open(page, 1180, 820);
  await page.waitForTimeout(1500);
  await expect(stage(page)).toHaveCount(0);
  await cast(page, 'action', 'Fireball');
  await expect(page.locator('.dcard.burn')).toHaveCount(1);
  await expect(page.locator('#drawnCard')).toHaveCount(0);
  await expect(slots(page, 1)).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await cast(page, 'bonus', 'Hex');
  await expect(page.locator('#drawnCard')).toHaveCount(0, { timeout: 300 });
  await expect(slots(page, 0)).toHaveCount(3);
});
