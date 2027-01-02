import { expect, type Page, test } from '@playwright/test';

// The shell around the pages: the hero panel (docked, folded, as a bar), the damage pad, the search and the keys.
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
  await page.fill('.hero-hp-max', '30');
  await page.fill('.hero-hp-now', '20');
};
const hp = (page: Page) => page.locator('.hero-hp-now');

test('the damage pad: temporary HP go first, the result is shown before, and Undo restores both', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#heroDmg');
  await page.getByRole('button', { name: 'Temporary' }).click();
  await page.keyboard.press('5');
  await page.click('#padGo');
  await expect(page.locator('.hero-temp')).toHaveText('+5 temp');

  await page.click('#heroDmg');
  await page.locator('#hpPad').getByText('1', { exact: true }).click();
  await page.locator('#hpPad').getByText('2', { exact: true }).click();
  await expect(page.locator('#padOut')).toContainText('20 → 13');
  await page.click('#padGo');
  await expect(page.locator('#hpPad')).toHaveCount(0);
  await expect(hp(page)).toHaveValue('13');
  await expect(page.locator('.hero-temp')).toHaveCount(0);

  await page.click('#eqToastUndo');
  await expect(hp(page)).toHaveValue('20');
  await expect(page.locator('.hero-temp')).toHaveText('+5 temp');
});

test('quick hit points: 1, 5 and 10 either way in one tap, docked and under the bar', async ({ page }) => {
  await open(page, 1180, 820);
  await page.locator('.hero-hp-now').blur();
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).click();
  for (const [name, now] of [
    ['Take 10 damage', '10'],
    ['Take 5 damage', '5'],
    ['Take 1 damage', '4'],
    ['Heal 1', '5'],
    ['Heal 5', '10'],
    ['Heal 10', '20'],
  ]) {
    await tap(name);
    await expect(hp(page)).toHaveValue(now);
  }
  await page.click('#eqToastUndo');
  await expect(hp(page)).toHaveValue('10');
  await tap('Heal 10');
  await tap('Heal 10');
  await tap('Heal 10');
  await expect(hp(page)).toHaveValue('30'); // never past the maximum

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.hp-steps')).toBeHidden();
  await page.click('#heroMore');
  await tap('Take 5 damage');
  await expect(hp(page)).toHaveValue('25');
});

test('the keys: a digit opens a tab, H the damage pad, Ctrl+K the search; none of them while typing', async ({
  page,
}) => {
  await open(page, 1366, 768);
  await page.locator('.hero-hp-now').blur();
  await page.keyboard.press('3');
  await expect(page.locator('#page-combat')).toBeVisible();
  await page.keyboard.press('h');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect(hp(page)).toHaveValue('13');

  await page.keyboard.press('Control+k');
  await page.fill('#findQ', 'stealth');
  await expect(page.locator('#findList [role=option]').first()).toContainText('Stealth');
  await page.keyboard.press('Enter');
  await expect(page.locator('#findQ')).toHaveCount(0);
  await expect(page.locator('#page-skills')).toBeVisible();

  await page.fill('#charNameHeader', '');
  await page.locator('#charNameHeader').pressSequentially('h3/');
  await expect(page.locator('#charNameHeader')).toHaveValue('h3/');
  await expect(page.locator('#hpPad')).toHaveCount(0);
  await expect(page.locator('#page-skills')).toBeVisible();
});

test('the hero panel folds to a strip that still has the hit points, and unfolds', async ({ page }) => {
  await open(page, 1180, 820);
  const width = () => page.locator('#hero').evaluate(e => e.offsetWidth);
  const wide = await width();
  await page.click('.hero-fold');
  await expect.poll(width).toBeLessThan(100);
  await expect(hp(page)).toBeVisible();
  await page.click('#heroHeal');
  await page.keyboard.press('4');
  await page.keyboard.press('Enter');
  await expect(hp(page)).toHaveValue('24');
  await page.click('.hero-fold');
  await expect.poll(width).toBe(wide);
});

for (const [name, w, h] of [
  ['upright tablet', 820, 1180],
  ['small upright tablet', 768, 1024],
  ['phone', 390, 844],
] as const)
  test(`${name}: the bar's chevron opens the rest, and no tab scrolls sideways`, async ({ page }) => {
    await open(page, w, h);
    await expect(page.locator('#charsBtn')).toBeHidden();
    await page.click('#heroMore');
    await expect(page.locator('#charsBtn')).toBeVisible();
    await expect(page.locator('#levelUpBtn')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#charsBtn')).toBeHidden();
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
    ]) {
      await page.click(`#tab-${id}`);
      await expect(page.locator(`#page-${id}`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0);
    }
  });

test('one tap on a slot spends one, and one on a spent slot gives it back', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#tab-spells');
  const level = page.locator('#spell-ch-1');
  const total = level.locator('input[type=number]');
  if (!(await total.count())) await page.locator('#page-spells .lock-toggle').click();
  await total.first().fill('4');
  await total.first().blur();
  const lit = page.locator('#hero .cslot-row .pip:not(.used)');
  await expect(lit).toHaveCount(4);
  // the first on the screen, not the next in line: still only one is spent
  await page.locator('#hero .cslot-row .pip').last().click();
  await expect(lit).toHaveCount(3);
  await page.locator('#hero .cslot-row .pip.used').click();
  await expect(lit).toHaveCount(4);
});

test("the spells a subclass offers don't push the book under the casting numbers", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const hero = { charName: 'Tovi', classId: 'cleric', level: 5, subclass: 'Life Domain', spellAbility: 'wis' };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.click('#tab-spells');
  const at = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const beside = async () => {
    const [rail, book] = [await at('.ledger-head'), await at('#spellLevels')];
    expect(book.x).toBeGreaterThan(rail.x + rail.width);
    return book;
  };
  const offer = await at('.sub-offer');
  expect(offer.height).toBeLessThan(120);
  expect((await beside()).y).toBeGreaterThanOrEqual(offer.y + offer.height);
  await page.click('#subOfferAdd');
  await expect(page.locator('.sub-offer')).toHaveCount(0);
  await beside();
});

// What a tap opens comes out of what was tapped (components/opening.ts). Counts what a script animates, not the stylesheets.
const moving = (page: Page, tap: string, within: string) =>
  page.evaluate(
    async ([tap, within]) => {
      document.querySelector<HTMLElement>(tap)?.click();
      await new Promise(requestAnimationFrame);
      const el = document.querySelector(within);
      return (el?.getAnimations({ subtree: true }) ?? []).filter(
        a => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition),
      ).length;
    },
    [tap, within],
  );
const weapon = async (page: Page) => {
  await open(page, 1180, 820);
  await page.click('#tab-combat');
  await page.click('#ckAtkHead');
  await page.click('#ckAtkPanel .add-btn');
  await page.locator('.atk-combo').last().fill('Rapier');
};

test('a weapon unfolds from its strip, can be typed in while it does, and is still when its page is shown again', async ({
  page,
}) => {
  await weapon(page);
  const card = page.locator('#attackList .atk-card').last();
  const last = '#attackList .atk-card:last-child';
  expect(await moving(page, `${last} .atk-collapse`, last)).toBeGreaterThan(0);
  await expect(card).toHaveClass(/atk-collapsed/);
  await expect.poll(async () => (await card.boundingBox())!.height).toBeLessThan(120); // folded
  const strip = (await card.boundingBox())!.height;

  expect(await moving(page, `${last} .atk-mini-head`, last)).toBeGreaterThan(3);
  await card.locator('.atk-note').fill('Silvered');
  await expect(card.locator('.atk-note')).toHaveValue('Silvered');
  await expect.poll(async () => (await card.boundingBox())!.height).toBeGreaterThan(strip * 3);

  // Once it has come to rest.
  await expect.poll(() => moving(page, '#nothing', '#attackList')).toBe(0);
  await page.click('#tab-notes');
  expect(await moving(page, '#tab-combat', '#attackList')).toBe(0);
});

test('an editor window flies out of its card; the pencil turns the cards over', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#tab-features');
  if (await page.locator('#featuresLockBtn.locked').count()) await page.click('#featuresLockBtn');
  expect(await moving(page, '#featuresLockBtn', '#featureList')).toBeGreaterThan(0);
  await expect(page.locator('#featuresLockBtn')).toHaveClass(/locked/);
  await page.click('#heroMore, #settingsBtn');
  await expect(page.locator('.modal-bg.open .modal')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await moving(page, '#settingsBtn', '.modal-bg.open')).toBeGreaterThan(2);
});

test('with reduced motion nothing that opens moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await weapon(page);
  const last = '#attackList .atk-card:last-child';
  expect(await moving(page, `${last} .atk-collapse`, last)).toBe(0);
  expect(await moving(page, `${last} .atk-mini-head`, last)).toBe(0);
  expect(await moving(page, '#settingsBtn', '.modal-bg.open')).toBe(0);
});

test('what closes folds away and is gone: the weapons, how to read them, a window', async ({ page }) => {
  await weapon(page);
  await page.click('#atkLegendBtn');
  await expect(page.locator('#atkLegend')).toBeVisible();
  expect(await moving(page, '#atkLegendBtn', '#ckAtkPanel')).toBeGreaterThan(0);
  await expect(page.locator('#atkLegend')).toBeHidden();
  // Opened again before it is shut: it stays.
  await page.click('#atkLegendBtn');
  await moving(page, '#atkLegendBtn', '#ckAtkPanel');
  await moving(page, '#atkLegendBtn', '#ckAtkPanel');
  await page.waitForTimeout(600);
  await expect(page.locator('#atkLegend')).toBeVisible();
  await page.locator('#atkLegend').click(); // not inert

  // A weapon folds with what was typed, and leaves no copy behind.
  const last = '#attackList .atk-card:last-child';
  expect(await moving(page, `${last} .atk-collapse`, last)).toBeGreaterThan(0);
  await expect(page.locator('#attackList .atk-combo')).toHaveCount(0);

  expect(await moving(page, '#ckAtkHead', '#ckAtkPanel')).toBeGreaterThan(0);
  await expect(page.locator('#attackList')).toBeHidden();

  await page.click('#settingsBtn');
  await page.locator('.modal-bg.open .close-x').click();
  await expect(page.locator('.modal')).toHaveCount(0);
  await page.click('#settingsBtn');
  await expect(page.locator('.modal-bg.open .modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);
});

test('features: By Level takes the cards to their new places, and a group folds', async ({ page }) => {
  await open(page, 1180, 820);
  await page.click('#tab-features');
  if (await page.locator('#featuresLockBtn.locked').count()) await page.click('#featuresLockBtn');
  const by = (n: number) => `#featuresViewToggle button:nth-child(${n})`;
  await page.waitForTimeout(1000); // so that only the switch moves
  expect(await moving(page, by(2), '#featureList')).toBeGreaterThan(0);
  await expect(page.locator('.fv-tl-node').first()).toBeVisible();
  await page.click(by(1));
  const cards = page.locator('.fv-group-clip').first();
  await expect(cards).toBeVisible();
  expect(await moving(page, '.fv-group-head', '#featureList')).toBeGreaterThan(0);
  await expect.poll(async () => (await cards.boundingBox())!.height).toBe(0);
  await page.locator('.fv-group-head').first().click();
  await expect.poll(async () => (await cards.boundingBox())!.height).toBeGreaterThan(40);
});

test('features: what can be used apart from what is always on, and a use spent on its card', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const f = (title: string, over = {}) => ({ title, desc: `${title}.`, fx: [], source: { kind: 'custom' }, ...over });
    const features = [
      f('Second Breath', { usesMax: 3, usesUsed: 0, usesPer: 'long', combat: true }),
      f('Quick Hands', { actionTypes: ['bonus'], combat: true }),
      ...['Keen Eye', 'Thick Skin', 'Old Friends', 'Sea Legs'].map(t => f(t)),
    ];
    const hero = { charName: 'Tovi', classId: 'fighter', level: 5, featuresLocked: true, features };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.click('#tab-features');
  const cards = page.locator('#featureList .cf-name');
  const all = await cards.count();
  await page.click('#featKinds >> text=To use');
  await expect(cards.filter({ hasText: 'Second Breath' })).toHaveCount(1);
  await expect(cards.filter({ hasText: 'Keen Eye' })).toHaveCount(0);
  const use = await cards.count();
  const pips = page.locator('.feature-card', { hasText: 'Second Breath' }).locator('.pip');
  await pips.first().click();
  await expect(page.locator('#hero .hero-use', { hasText: 'Second Breath' }).locator('.pip.used')).toHaveCount(1);
  await page.click('#featKinds >> text=Always on');
  await expect(cards.filter({ hasText: 'Second Breath' })).toHaveCount(0);
  expect(use + (await cards.count())).toBe(all);
  // the search leads to a card whatever the page was narrowed to
  await page.keyboard.press('Control+k');
  await page.fill('#findQ', 'Second Breath');
  await page.locator('#findList [role=option]').first().click();
  await expect(cards.filter({ hasText: 'Second Breath' })).toBeVisible();
});

test('skills: a reminder on many skills is named once, and its number stands on each line', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const skills = ['acrobatics', 'arcana', 'history', 'nature', 'religion'];
    const jack = {
      title: 'Dabbler',
      desc: 'A bit of all.',
      source: { kind: 'custom' },
      fx: [{ t: 'note', skills, kind: 'flat', n: 1 }],
    };
    const hero = { charName: 'Tovi', classId: 'fighter', level: 5, features: [jack] };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.click('#tab-skills');
  await expect(page.locator('.sk-shared')).toContainText('Dabbler');
  const line = page.locator('.sk-line', { hasText: 'Arcana' });
  await expect(line).toContainText('★');
  await expect(line).not.toContainText('Dabbler');
  await expect(page.locator('.sk-legend')).toHaveCount(0);
  await page.click('#skLegendBtn');
  await expect(page.locator('.sk-legend')).toBeVisible();
});

test('skills: what covers a whole ability is said once at its head, and no reminder leaves its line', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const note = (title: string, skills: string[], kind: string, over = {}) => ({
      title,
      desc: 'x',
      source: { kind: 'custom' },
      fx: [{ t: 'note', skills, kind, cond: 'when it matters' }],
      ...over,
    });
    const hero = {
      charName: 'Vex',
      classId: 'bloodhunter',
      level: 5,
      autoGrant: false,
      features: [
        note('Percipient', ['animal', 'insight', 'medicine', 'perception', 'survival'], 'adv', {
          toggle: true,
          on: true,
        }),
        note('Side effect', ['deception', 'intimidation', 'performance', 'persuasion'], 'dis'),
        note('Bane of Hunters', ['survival', 'arcana'], 'adv'),
        note('A rather long name of a boon', ['survival', 'arcana'], 'dis'),
      ],
    };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.click('#tab-skills');
  await expect(page.locator('.sk-own', { hasText: 'Percipient' })).toHaveCount(1);
  await expect(page.locator('.sk-ab-wis .sk-ab')).toContainText('Percipient');
  await expect(page.locator('.sk-ab-cha .sk-ab')).toContainText('Side effect');
  const survival = page.locator('[data-skill=survival]');
  await expect(survival.locator('.sk-own')).toHaveCount(2);
  expect(
    await page.locator('.sk-line .sk-own').evaluateAll(all =>
      all.every(x => {
        const [a, b] = [x.getBoundingClientRect(), x.closest('.sk-line')!.getBoundingClientRect()];
        return a.bottom <= b.bottom + 1 && a.left >= b.left - 1 && a.right <= b.right + 1;
      }),
    ),
  ).toBe(true);

  // in all three views: what is behind a skill is one tap away, and its proficiency is set there
  for (const view of ['List', 'Tiles', 'Icons']) {
    await page.locator('#skillsViewToggle').getByRole('button', { name: view }).click();
    await expect(page.locator('[data-skill]')).toHaveCount(18);
    await expect(survival.locator('.sk-tag.live')).toHaveCount(view === 'List' ? 0 : 1);
    await survival.click();
    const detail = page.locator('.sk-detail:visible');
    await expect(detail).toContainText('Bane of Hunters');
    const was = Number(await survival.locator('.sk-num').textContent());
    const level = (name: string) => detail.getByRole('button', { name, exact: true }).click();
    await level('Expertise');
    expect(Number(await survival.locator('.sk-num').textContent())).toBeGreaterThan(was);
    await level('Not proficient');
    if (view === 'Icons') continue;
    await survival.click();
    await expect(detail).toHaveCount(0);
  }

  // on the wheel nothing covers a skill's name, however wide the page is
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1038, 676],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const covered = await page.locator('.skw-node .sk-nm').evaluateAll(names =>
      names.flatMap(nm => {
        const a = nm.getBoundingClientRect();
        return [...document.querySelectorAll('.skw-node :is(.sk-nm, .sk-num, .sk-tag, .sk-medal)')]
          .filter(x => {
            const b = x.getBoundingClientRect();
            const over = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const deep = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            return x !== nm && over > 3 && deep > 3;
          })
          .map(x => `${nm.textContent} / ${x.closest('.skw-node')!.getAttribute('data-skill')} ${x.className}`);
      }),
    );
    expect(covered, `${width}px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(1);
  }
  await page.reload();
  await expect(page.locator('.sk-wheel')).toBeVisible();
});

test('features: a long rule unrolls from its own text, and no card changes column meanwhile', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const f = (n: number) => ({
      title: `Card ${n}`,
      desc: n % 2 ? 'Short.' : 'A long rule that goes on for a while, said once more. '.repeat(18),
      fx: [],
      source: { kind: 'custom' },
    });
    const hero = { charName: 'Tovi', level: 5, featuresLocked: true, features: [0, 1, 2, 3, 4, 5].map(f) };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.click('#tab-features');
  const card = page.locator('.feature-card', { hasText: 'Card 0' });
  const text = card.locator('.locked-desc');
  const key = card.getByRole('button', { name: 'Full rule' });
  const tall = async () => Math.round((await text.boundingBox())!.height);
  const columns = () =>
    page.locator('.feature-card').evaluateAll(all => all.map(c => Math.round(c.getBoundingClientRect().left)));
  await expect(key).toHaveAttribute('aria-expanded', 'false');
  const [was, stood] = [await tall(), await columns()];
  expect(new Set(stood).size).toBeGreaterThan(1);
  // Every frame of it, from the tap to the end.
  const seen = await page.evaluate(async () => {
    const cards = [...document.querySelectorAll<HTMLElement>('.feature-card')];
    const el = cards[0].querySelector<HTMLElement>('.locked-desc')!;
    const out: { h: number; x: string }[] = [];
    el.click();
    for (const end = performance.now() + 700; performance.now() < end; ) {
      await new Promise(requestAnimationFrame);
      out.push({ h: el.offsetHeight, x: cards.map(c => Math.round(c.getBoundingClientRect().left)).join() });
    }
    return out;
  });
  expect(new Set(seen.map(s => s.x))).toEqual(new Set([stood.join()]));
  const full = await tall();
  expect(full).toBeGreaterThan(was * 2);
  expect(seen.some(s => s.h > was + 5 && s.h < full - 5)).toBe(true);
  // back by the keyboard
  await card.getByRole('button', { name: 'Show less' }).press('Enter');
  await expect.poll(tall).toBe(was);
  expect(await columns()).toEqual(stood);
});

test('features: as a table, a line spends, switches, sorts and unrolls', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const f = (title: string, levelAt: number, over = {}) => ({
      title,
      levelAt,
      desc: `${title} does its thing. `.repeat(12),
      fx: [],
      source: { kind: 'custom' },
      ...over,
    });
    const features = [
      f('Zeal', 1, { usesMax: 3, usesUsed: 0, usesPer: 'long' }),
      f('Bark Hide', 7, { toggle: true, on: false, fx: [{ t: 'stat', stat: 'ac', n: 2 }] }),
      f('Quick Hands', 3, { actionTypes: ['bonus'] }),
      ...['Keen Eye', 'Old Friends', 'Sea Legs'].map((t, n) => f(t, 4 + n)),
    ];
    const hero = { charName: 'Tovi', classId: 'fighter', level: 9, featuresLocked: true, features };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.click('#tab-features');
  await page.click('#featuresViewToggle >> text=Table');
  const rows = page.locator('.ft-row');
  const row = (name: string) => rows.filter({ has: page.locator('.ft-name', { hasText: name }) });
  const names = () => page.locator('.ft-name button').allInnerTexts();
  await expect(rows).toHaveCount(
    await page.evaluate(() => document.querySelectorAll('#featureList [data-row]').length),
  );
  for (const b of await rows.all()) expect((await b.boundingBox())!.height).toBeLessThanOrEqual(41);

  // what is on the line is used there, and doesn't unroll it
  await row('Zeal').locator('.pip').first().click();
  await expect(row('Zeal').locator('.pip.used')).toHaveCount(1);
  await row('Bark Hide').getByRole('switch').click();
  await expect(row('Bark Hide').getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.ft-more')).toHaveCount(0);

  // the rest of the line unrolls it, also by key, and closes it
  await row('Keen Eye').locator('.ft-kind').click();
  await expect(row('Keen Eye').locator('.ft-body .locked-desc')).toBeVisible();
  await row('Keen Eye').locator('.ft-name button').press('Enter');
  await expect(page.locator('.ft-more')).toHaveCount(0);

  // a heading sorts, and turns the order round
  await page.click('.ft-h-name button');
  const up = await names();
  expect(up).toEqual([...up].sort((a, b) => a.localeCompare(b)));
  await page.click('.ft-h-name button');
  expect(await names()).toEqual([...up].reverse());
  await expect(page.locator('.ft-h-name')).toHaveAttribute('aria-sort', 'descending');

  // editing: the line opens its editor; a new card comes with its own open, and a deleted one closes no other
  await page.click('#featuresLockBtn');
  await row('Sea Legs').locator('.ft-kind').click();
  await expect(row('Sea Legs').locator('input.feature-title')).toHaveValue('Sea Legs');
  await page.click('#addFeatureBtn');
  await expect(page.locator('input.feature-title:focus')).toHaveValue('');
  await row('Quick Hands').locator('.ft-kind').click();
  await row('Quick Hands').locator('.del-btn').first().click();
  await page.click('.ui-dlg-ok');
  await expect(row('Quick Hands')).toHaveCount(0);
  await expect(row('Sea Legs').locator('input.feature-title')).toBeVisible();

  // it is the hero's own choice, and nothing runs off a phone
  await page.waitForTimeout(600);
  await page.reload();
  await expect(rows.first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const spare = () =>
    page.evaluate(
      () => document.querySelector('.ft')!.parentElement!.clientWidth - document.querySelector('.ft')!.scrollWidth,
    );
  await expect.poll(spare).toBeGreaterThanOrEqual(0);
});

test('inventory: as a table, a line counts, unrolls, is picked and is dragged to its slot', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const it = (name: string, type: string, qty: string, over = {}) => ({
      name,
      type,
      qty,
      desc: '',
      combat: false,
      att: false,
      ...over,
    });
    const equipment = [
      it('Rope', 'G', '1', { wt: 10, price: '1 gp' }),
      it('Cloak of Moss', 'M', '1', { desc: 'It is green. '.repeat(30), price: '900 gp' }),
      it('Potion', 'C', '4', { price: '50 gp', combat: true }),
      it('Chalk', 'G', '', { price: '1 cp' }),
    ];
    const hero = { charName: 'Tovi', classId: 'fighter', level: 3, equipment };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.setViewportSize({ width: 1366, height: 1000 });
  await page.goto('/');
  await page.click('#tab-inventory');
  await expect(page.locator('.eq-card')).toHaveCount(4);
  await page.click('#packViewToggle >> text=Table');
  const rows = page.locator('#equipList .ft-row');
  const row = (name: string) => rows.filter({ has: page.locator('.ft-name', { hasText: name }) });
  const names = () => page.locator('#equipList .ft-name button').allInnerTexts();
  await expect(rows).toHaveCount(4);
  await expect(page.locator('.eq-card')).toHaveCount(0);

  await row('Potion').locator('[data-eqstep="1"]').click();
  await expect(row('Potion').locator('.eq-medal')).toHaveText('5');
  await expect(page.locator('.ft-more')).toHaveCount(0);

  // by price: what it is worth, not how it is spelled
  await page.click('.ft-h-price button');
  expect(await names()).toEqual(['Cloak of Moss', 'Potion', 'Rope', 'Chalk']);

  await row('Cloak').locator('.ft-text').click();
  await expect(row('Cloak').locator('.locked-desc')).toBeVisible();
  await row('Cloak').locator('.ft-edit').click();
  await expect(page.locator('#eqName')).toHaveValue('Cloak of Moss');
  await page.click('#eqDrawerClose');

  // from its name to the cloak's slot; the click a drag ends with opens nothing
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(500);
  await row('Cloak').locator('.ft-name button').scrollIntoViewIfNeeded();
  const from = (await row('Cloak').locator('.ft-name button').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 20, { steps: 4 });
  const slot = page.locator('#doll [data-equip="cloak"]');
  const to = (await slot.boundingBox())!;
  await page.mouse.move(to.x + 30, Math.max(90, to.y + 20), { steps: 8 });
  await page.mouse.up();
  await expect(slot).toContainText('Cloak of Moss');

  // picked by a tap anywhere on the line, and deleted together
  await page.click('#eqSelectBtn');
  await row('Rope').locator('.ft-cat').click();
  await row('Chalk').locator('.ft-name button').click();
  await expect(page.locator('#eqBulkCount')).toHaveText('2 selected');
  await page.click('#eqBulkDeleteBtn');
  await expect(rows).toHaveCount(2);

  await page.waitForTimeout(600);
  await page.reload();
  await expect(rows).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  const spare = () =>
    page.evaluate(() => {
      const t = document.querySelector('#equipList .ft')!;
      return t.parentElement!.clientWidth - t.scrollWidth;
    });
  await expect.poll(spare).toBeGreaterThanOrEqual(0);
});
test('spells: while editing, a spell is removed from its card, after a question and with Undo', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('dnd5e-binder-roster-v1')) return;
    const names = ['Bless', 'Cure Wounds', 'Shield of Faith'];
    const spells = names.map(name => ({ name, prep: true, meta: '', desc: 'x', note: 'mine' }));
    const spellLevels = Array.from({ length: 10 }, (_, L) => ({ total: 0, used: 0, spells: L === 1 ? spells : [] }));
    const hero = { charName: 'Tovi', classId: 'cleric', level: 3, spellsLocked: true, spellLevels };
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(hero));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  });
  await page.goto('/');
  await page.click('#tab-spells');
  const names = page.locator('#page-spells .sc-name');
  await expect(names).toHaveText(['Bless', 'Cure Wounds', 'Shield of Faith']);
  await expect(page.locator('.sc-del')).toHaveCount(0);
  await page.click('#spellsLockBtn');
  const cure = page.locator('.spell-card', { hasText: 'Cure Wounds' });
  // (once the cards have turned over)
  await expect.poll(async () => Math.round((await cure.locator('.sc-del').boundingBox())!.width)).toBe(40);

  // no is no, and the editor doesn't open behind the question
  await cure.locator('.sc-del').click();
  await expect(page.locator('.ui-dlg')).toContainText('Cure Wounds');
  await page.click('.ui-dlg-cancel');
  await expect(names).toHaveCount(3);
  await expect(page.locator('.spell-edit-modal')).toHaveCount(0);

  await cure.locator('.sc-del').click();
  await page.click('.ui-dlg-ok');
  await expect(names).toHaveText(['Bless', 'Shield of Faith']);
  await page.click('#eqToastUndo');
  await expect(names).toHaveText(['Bless', 'Cure Wounds', 'Shield of Faith']);

  // the same from the spell's own window
  await cure.locator('.sc-name').click();
  await page.locator('.spell-edit-modal .del-btn').click();
  await page.click('.ui-dlg-ok');
  await expect(names).toHaveText(['Bless', 'Shield of Faith']);
  await expect(page.locator('.spell-edit-modal')).toHaveCount(0);
});

for (const [w, h, columns, saves] of [
  [1032, 1376, 5, 6],
  [820, 1180, 5, 6],
  [390, 844, 2, 3],
] as const)
  test(`what the bar lets down uses its width at ${w}, and rolls up again`, async ({ page }) => {
    await open(page, w, h);
    await page.click('#heroMore');
    for (const name of ['Saves', 'Skills'])
      await page.locator('#quickRefToggles').getByText(name, { exact: true }).click();
    const across = (sel: string) =>
      page.locator(sel).evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(await across('.hero-drop .qr-skills')).toBe(columns);
    expect(await across('.hero-drop .qr-saves .ck-qr-grid')).toBe(saves);
    // Every tool says its name, whole, and nothing is pushed off the side.
    await expect(page.locator('.hero-drop .tools button')).toHaveCount(6);
    for (const key of await page.locator('.hero-drop .tools button').all())
      expect(await key.evaluate(el => getComputedStyle(el, '::after').content)).toContain(
        (await key.getAttribute('aria-label'))!,
      );
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.hero-drop')).toBeHidden();
    await expect(page.locator('.hero-drop .hero-more')).toHaveCount(0);
  });
