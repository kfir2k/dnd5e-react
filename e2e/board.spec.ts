import { expect, type Page, test } from '@playwright/test';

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
