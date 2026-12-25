// Behavioural parity: the same clicks and keystrokes are driven through the original app and the new build, and after
// every step both the visible screen and the saved character must be the same.
// Usage: node tools/parity/flows.mjs [flow-substring]
// SAVED_ONLY=1 compares the saved character alone: the screens no longer match since the redesign.
import { characters, openApp, start } from './lib.mjs';

const only = process.argv[2];
// PART=2/4 runs the second quarter of the scenarios, so four runs side by side cover them all.
const [part, parts] = (process.env.PART || '1/1').split('/').map(Number);
const chars = Object.fromEntries(characters());
const base = chars['Din Karter.json'];
const caster = chars['Cassian Starfall.json'];
const clone = o => JSON.parse(JSON.stringify(o));
const make = (src, over) => Object.assign(clone(src), over);

// Everything that only shows up in unusual states, on one sheet.
const busy = make(base, {
  featuresLocked: false,
  spellsLocked: false,
  buildCustomOpen: true,
  featuresView: 'source',
  hpTemp: 6,
  stress: 5,
  inspiration: true,
  xp: '1200',
  portrait: '',
  states: [
    { id: 'st1', name: 'Poisoned', key: 'poisoned', dur: null },
    { id: 'st2', name: 'Raging', key: 'raging', dur: 2 },
    { id: 'st3', name: 'Marked', key: '', dur: 0 },
    { id: 'st4', name: 'Prone', key: 'prone', dur: null },
  ],
  tempMods: [
    { id: 't1', name: 'Curse', to: 'skill:stealth', kind: 'num', n: -2, ends: 'short', on: true },
    { id: 't2', name: 'Bless', to: 'saves', kind: 'dice', dice: '+1d4', ends: '', on: true },
    { id: 't3', name: 'Off', to: 'all', kind: 'adv', ends: 'long', on: false },
    { id: 't4', name: 'Fog', to: 'chk:wis', kind: 'dis', when: 'by sight', ends: '', on: true },
  ],
  tempAbility: { str: -2, dex: 1, con: 0, int: 0, wis: 0, cha: 0 },
  concentration: { name: 'Bless' },
  customCards: [
    {
      title: 'Battle cry',
      body: 'Shout loud\nsecond line',
      actionTypes: ['bonus', 'other'],
      cond: 'first turn',
      usesMax: 2,
      usesUsed: 1,
    },
  ],
  turnPlans: [
    {
      name: 'Default',
      steps: [
        { key: 'atk:0', name: 'Attack', type: 'action', note: 'aim' },
        { key: 'atk:99', name: 'Gone', type: 'bonus' },
        { key: 'cc:0', name: 'Battle cry', type: 'bonus' },
      ],
    },
    { name: 'Boss', steps: [] },
  ],
  turnPlanIdx: 0,
  asiExtra: [
    { id: 'x1', choice: 'asi', a: 'str', b: 'str', feat: '', label: 'Boon' },
    { id: 'x2', choice: 'feat', a: '', b: '', feat: '', label: '' },
  ],
  features: [
    ...base.features,
    {
      title: 'Custom Aura',
      desc: 'Text',
      fx: [
        { t: 'stat', stat: 'ac', n: 'PROF' },
        { t: 'statnote', stat: 'speed', n: 10, cond: 'while raging' },
        { t: 'savenote', ab: 'str', cond: 'while raging' },
        { t: 'note', skills: ['stealth', 'arcana'], kind: 'flat', n: '2*PROF', cond: 'at night' },
        { t: 'statformula', label: 'Maneuver DC', n: '8+PROF+STR' },
      ],
      combat: true,
      csShow: true,
      toggle: true,
      on: true,
      usesMax: 3,
      usesUsed: 1,
      usesPer: 'long',
      source: { kind: 'custom' },
      levelAt: null,
    },
  ],
  equip: {
    ...base.equip,
    armor: 'studded',
    armorMagic: 1,
    shield: true,
    shieldMagic: 0,
    head: 'Hat of Disguise',
    mainhand: 'Longbow',
    acAuto: true,
  },
});
busy.features[0] = { ...busy.features[0], usesScale: 'prof', combat: true };
const mutant = make(base, {
  classId: 'bloodhunter',
  subclass: 'Order of the Mutant',
  subclassClassId: 'bloodhunter',
  level: 8,
  features: [
    {
      title: 'Mutagen: Celerity',
      desc: 'x',
      fx: [
        {
          t: 'stat',
          stat: 'ab-dex',
          lv: [
            [3, 3],
            [11, 4],
          ],
        },
        { t: 'stat', stat: 'ab-wis', lv: [[3, -3]], side: true },
      ],
      toggle: true,
      on: false,
      toggleEnds: 'short',
      source: { kind: 'subclass', classId: 'bloodhunter' },
    },
  ],
});

const tab = id => ({ n: `tab ${id}`, f: p => p.click(`#tab-${id}`) });
// Short/Long Rest: the React header keeps them behind its Rest button; legacy shows them directly.
const rest = kind => ({
  n: `${kind} rest`,
  f: async p => {
    if (await p.locator('#restBtn').count()) await p.locator('#restBtn').click({ timeout: 4000 });
    await p.locator(`#${kind}RestBtn`).click({ timeout: 4000 });
  },
});
const click = (sel, i = 0) => ({ n: `click ${sel} [${i}]`, f: p => p.locator(sel).nth(i).click({ timeout: 4000 }) });
const type = (sel, v, i = 0) => ({
  n: `type ${sel} [${i}] "${v}"`,
  f: async p => {
    const l = p.locator(sel).nth(i);
    await l.click({ timeout: 4000 });
    await l.fill(v);
    await l.blur();
  },
});
const keys = k => ({ n: `press ${k}`, f: p => p.keyboard.press(k) });
/** Pick an option through the themed option sheet. */
const choose = (sel, label, i = 0) => ({
  n: `choose ${sel} [${i}] = ${label}`,
  f: async p => {
    await p.locator(sel).nth(i).click({ timeout: 4000 });
    // The labels above are English; in Hebrew any other option will do, as long as it is the same one in both apps.
    if (process.env.PARITY_LANG === 'he') await p.locator('.sel-sheet .sel-opt:not(.on)').last().click();
    else await p.locator('.sel-sheet .sel-opt', { hasText: label }).first().click({ timeout: 4000 });
  },
});

/** Press on one element and let go over another (or at an offset from its centre). */
const drag = (from, to, { i = 0, j = 0, dx = 0, dy = 0 } = {}) => ({
  n: `drag ${from} [${i}] → ${to} [${j}]`,
  f: async p => {
    const a = p.locator(from).nth(i);
    const b = p.locator(to).nth(j);
    await a.scrollIntoViewIfNeeded();
    const [m, t] = [await a.boundingBox(), await b.boundingBox()];
    await p.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    await p.mouse.down();
    await p.mouse.move(m.x + m.width / 2 + 12, m.y + m.height / 2 + 12, { steps: 3 });
    await p.mouse.move(t.x + t.width / 2 + dx, t.y + t.height / 2 + dy, { steps: 8 });
    await p.waitForTimeout(120);
    await p.mouse.up();
    await p.mouse.move(2, 2);
  },
});
const tapAt = (sel, fx, fy) => ({
  n: `tap ${sel} at ${fx},${fy}`,
  f: async p => {
    const b = await p.locator(sel).boundingBox();
    await p.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  },
});
const picture = file => ({
  n: `picture ${file}`,
  f: async p => {
    await p.locator('#mapImageFile').setInputFiles(file);
    await p.waitForTimeout(1200);
  },
});

const FLOWS = {
  'busy: every tab': [
    busy,
    ['overview', 'build', 'combat', 'skills', 'spells', 'inventory', 'features', 'character', 'notes', 'bestiary'].map(
      tab,
    ),
  ],
  'busy: features by level': [
    busy,
    [tab('features'), click('#featuresViewToggle button', 1), click('.fv-tl-badge', 0)],
  ],
  'blank sheet: every tab': [
    {},
    ['overview', 'build', 'combat', 'skills', 'spells', 'inventory', 'features', 'character', 'notes', 'bestiary'].map(
      tab,
    ),
  ],
  'mutagen station': [
    mutant,
    [
      tab('combat'),
      click('.mut-book-btn'),
      click('.mut-formula:not([disabled]):not(.on)', 0),
      {
        n: 'forget (native confirm before, themed dialog now) and cancel',
        f: async p => {
          await p.locator('.mut-formula.on').first().click();
          if (await p.locator('.ui-dlg-cancel').count()) await p.locator('.ui-dlg-cancel').click();
        },
      },
      click('.mut-btn', 0),
      click('.mut-btn.go'),
      click('.feat-switch.side', 0),
      tab('overview'),
      tab('features'),
      rest('short'),
    ],
  ],
  'hp and header': [
    base,
    [
      click('.tab-page.active .hp-btn.dmg', 2),
      click('.tab-page.active .hp-btn.heal', 1),
      type('.tab-page.active .chud-tempin', '7'),
      type('.tab-page.active .chud-customin', '11'),
      click('.tab-page.active .chud-custom .hp-btn.dmg'),
      type('#charNameHeader', 'New Name'),
      type('.subtitle input', 'Cleric 3 / Rogue 2'),
      type('.ov-id-field', 'Neutral', 4),
      type('.tab-page.active .chud-senses input', '19', 0),
      type('.tab-page.active .ckv-wide', '45 ft.', 0),
      click('.save-tile', 1),
      click('.ab-temp-btn', 0),
      click('.ab-temp-btn', 3),
      click('.ab-temp-val', 0),
      type('.ability input', '17', 2),
      click('.stress-up'),
      click('.stress-up'),
      click('#inspBtn'),
      type('.ov-xp-in', '7000'),
      type('#ovStateIn', 'frightened'),
      click('#ovStateAdd'),
      click('.ck-cond-adddur'),
      click('.ck-cond-dur button', 0),
      click('.ck-cond-name'),
      click('.ck-cond-del'),
      click('.ov-skhide'),
      choose('.ov-skills-panel select', 'hidden'),
      choose('.ov-skills-panel select', 'Religion'),
      rest('long'),
    ],
  ],
  'skills and temporary effects': [
    busy,
    [
      tab('skills'),
      click('.skill-row .dot', 4),
      click('.skill-row .dot', 4),
      click('.skill-row .dot', 4),
      click('#tmAddBtn'),
      click('.tm-pick', 2),
      click('.tm-pick.cond', 3),
      type('#tmName', 'Hexed'),
      click('.tm-seg-btn.bon'),
      type('#tmAmt', '1d6'),
      choose('#tmTo', 'Stealth'),
      choose('#tmEnds', 'On any rest'),
      click('#tmCreate'),
      type('#tmAmt', 'zzz'),
      click('#tmCreate'),
      type('#tmAmt', '3'),
      click('.tm-ab-step button', 1),
      click('.tm-sw', 0),
      click('.tm-x', 0),
      click('#classTrainBtn'),
      click('.wiz-skillchip.sel', 0),
      click('.wiz-skillchip:not(.sel)', 0),
      click('.prof-modal .close-x'),
      rest('short'),
    ],
  ],
  attacks: [
    busy,
    [
      tab('combat'),
      click('#ckAtkHead'),
      click('#ckAtkHead'),
      click('#atkLegendBtn'),
      click('.atk-mini-head', 0),
      type('.atk-card.atk-open .atk-combo', 'Longsword'),
      click('.wpn-tag-ver'),
      type('.atk-card.atk-open .atk-tiny', '2', 0),
      type('.atk-card.atk-open .atk-tiny', '1', 1),
      choose('.atk-addbuff', 'Rage'),
      choose('.atk-addbuff', "Hunter's Mark"),
      choose('.atk-addbuff', 'Fire damage'),
      type('.atk-roll input', '6', 0),
      type('.atk-buffroll', '4', 0),
      click('.buff-toggle', 0),
      type('.buff-flat', '3', 0),
      choose('.buff-type', 'Cold', 0),
      click('.rider-del', 1),
      choose('.atk-stat-sel', 'CHA'),
      type('.atk-note', 'Silvered'),
      click('.wpn-browse-btn'),
      type('#weaponModalSearch', 'whip'),
      click('#weaponModalList .item'),
      click('.atk-collapse'),
      click('.ck-atk-panel .add-btn'),
      type('.atk-card.atk-open .atk-combo', 'My thing'),
      choose('.atk-dtype-sel', 'Acid'),
      // The last one: after deleting an earlier one the original mixes up which cards are open.
      { n: 'delete last', f: p => p.locator('.ck-atk-panel .del-btn').last().click() },
      click('.ui-dlg-ok'),
    ],
  ],
  cockpit: [
    busy,
    [
      tab('combat'),
      click('#ckDeathHead'),
      click('#ckDeathHead'),
      click('#ckDeathPanel .ds-dot', 1),
      click('#ckDeathPanel .ds-dot', 4),
      type('#ckSearch', 'bow'),
      type('#ckSearch', ''),
      choose('#ckTypeDd', 'Bonus Action'),
      choose('#ckTypeDd', 'All types'),
      click('.ck-zone-chip', 0),
      click('.ck-zone-chip', 0),
      click('.ck-plan-add', 0),
      click('.ck-card-name', 0),
      click('.ck-pop .ck-typechip', 1),
      click('.ck-pop [data-ckpin]'),
      type('.ck-pop .ck-gear input', 'once per turn'),
      click('.ck-pop-close'),
      click('#ckAddCustom'),
      type('.ck-pop .ck-body > input', 'Trick'),
      type('.ck-pop textarea', 'Do a trick'),
      type('.ck-pop input[type=number]', '3'),
      keys('Escape'),
      click('.ck-card .pip', 0),
      click('.ck-plan-step .ck-ps-name', 0),
      click('.ck-plan-step .ck-typechip', 1),
      type('.ck-ps-note', 'after the buff', 0),
      type('.ck-roll input', '5', 0),
      click('[data-plandel]', 1),
      click('#ckPlanRenameBtn'),
      type('#ckPlanNameIn', 'Opening'),
      click('#ckPlanRenameBtn'),
      click('#ckPlanAddBtn'),
      choose('#ckPlanSel', 'Opening'),
      click('#ckPlanClear'),
      click('.ui-dlg-ok'),
      click('#ckPlanDelBtn'),
      click('.ui-dlg-ok'),
      click('#ckPlanCollapseBtn'),
      click('#ckPlanCollapsedTab'),
      click('#ckAddConditionBtn'),
      click('.ck-cond-btn', 2),
      type('#ckStateInDrawer', 'Wet'),
      click('#ckStateAddDrawer'),
      keys('Escape'),
      click('.ck-conc-chip button'),
      click('#hdSpend'),
      click('#hdSpend'),
      click('#hdRegain'),
      click('.ck-rsec-head', 1),
      click('#quickRefHandle'),
      click('#quickRefToggles button', 0),
      click('#quickRefToggles button', 1),
      click('#quickRefToggles button', 2),
      click('#quickRefToggles button', 3),
      click('#quickRefPanel .close-x'),
      click('#customStatsHandle'),
      click('#customStatsPanel .close-x'),
    ],
  ],
  'turn wizard': [
    busy,
    [
      tab('combat'),
      click('#ckPlanWizard'),
      type('.tw-nat-in', '20'),
      type('.tw-die-in', '5', 0),
      choose('.tw-critrow select', '18-20'),
      type('.tw-nat-in', '1'),
      type('.tw-nat-in', '14'),
      click('.tw-next'),
      click('.tw-skipbtn'),
      click('.tw-next'),
      { n: 'wait', f: p => p.waitForTimeout(1500) },
      click('.tw-next'),
    ],
  ],
  'features edit': [
    busy,
    [
      tab('features'),
      type('.feature-title', 'Renamed feature', 0),
      type('.desc-ta', 'New text', 1),
      type('.feat-lvl-in', '5', 1),
      choose('.feature-srcrow select', 'Race', 0),
      type('.feature-srcname', 'Gnome', 0),
      click('.combat-flag', 0),
      click('.tg-flag', 1),
      click('.cs-flag', 1),
      click('.fx-open-btn', 0),
      choose('#featureList .fx-addrow select:has(option[value="statformula"])', 'Stat bonus (AC'),
      {
        n: 'amount',
        f: async p => {
          const l = p.locator('#featureList .fx-amt-hint').first().locator('xpath=preceding-sibling::input[1]');
          await l.fill('2*PROF');
          await l.blur();
        },
      },
      click('#featureList .fx-addrow .add-btn', 0),
      click('.fv-group-head', 0),
      click('.fv-group-head', 0),
      type('#libSearch', 'alert'),
      { n: 'pick lib', f: p => p.locator('#libResults .item').first().click() },
      click('#libScope'),
      type('#raceSearch', 'darkvision'),
      { n: 'pick race', f: p => p.locator('#raceResults .item').first().click() },
      type('#langSearch', 'elv'),
      { n: 'pick lang', f: p => p.locator('#langResults .item').first().click() },
      type('#langSearch', 'Gobbo'),
      { n: 'custom lang', f: p => p.locator('#langResults .item').last().click() },
      type('#profSearch', 'shields'),
      { n: 'pick prof', f: p => p.locator('#profResults .item').first().click() },
      click('#profChips button', 0),
      click('#addFeatureBtn'),
      click('#featureList .del-btn', 0),
      click('.ui-dlg-ok'),
      click('#featuresLockBtn'),
    ],
  ],
  'spells edit': [
    make(caster, { spellsLocked: false }),
    [
      tab('spells'),
      type('.slot-total input', '4', 0),
      click('.spell-level .pip', 0),
      click('.spell-row .dot', 0),
      click('.tagbtn.pill-bonus', 0),
      click('.tagbtn.pill-conc', 0),
      click('.tagbtn.pill-ritual', 1),
      click('.dmg-type-btn', 3),
      type('.dmg-input', '3d6 fire', 0),
      type('.spell-stats input', '1 Reaction', 0),
      type('.spell-stats input', '90 ft', 1),
      type('.spell-desc', 'Boom', 0),
      choose('.spell-lvlsel', '3rd', 0),
      type('#spellSearch', 'fireball'),
      { n: 'pick spell', f: p => p.locator('#spellResults .item').first().click() },
      click('.spell-level .add-btn', 0),
      click('.spell-row .del-btn', 0),
      choose('.sc-input[data-bind="spellAbility"], select.sc-input', 'Wisdom'),
      click('#spellsLockBtn'),
      click('.spell-card', 0),
      click('.spell-modal .dot, .spell-modal .close-x', 0),
      keys('Escape'),
      tab('combat'),
      click('#page-combat .cslot-pips .pip', 0),
      click('.ck-card-spell:has(.pip) .ck-card-name', 0),
      click('.ck-cast', 0),
      click('.ck-pop-close'),
      click('#ckUndo button', 0),
      tab('overview'),
    ],
  ],
  inventory: [
    busy,
    [
      tab('inventory'),
      type('.coin-hud input', '55', 3),
      click('.doll-slot[data-slot="neck"]'),
      type('#eqpInput', 'Amulet of Testing'),
      click('#eqpUse'),
      click('.doll-slot[data-slot="boots"]'),
      click('#eqpList .eqp-item', 0),
      click('#dollArmBtn'),
      click('.arm-card', 5),
      type('#armorMagic', '2'),
      { n: 'shield', f: p => p.locator('#shieldChk').evaluate(e => e.click()) },
      { n: 'auto ac', f: p => p.locator('#acAutoChk').evaluate(e => e.click()) },
      type('#bagSearch', 'a'),
      click('.bag-tile', 0),
      click('.doll-slot[data-slot="cloak"]'),
      type('#bagSearch', ''),
      click('.eq-chip', 2),
      click('.eq-chip', 0),
      type('#packSearch', 'ro'),
      type('#packSearch', ''),
      click('.eq-qtystep button', 1),
      click('.eq-qtystep button', 0),
      click('.eq-card-name', 0),
      type('#eqName', 'Better thing'),
      click('.eq-catopt', 2),
      click('#eqCombatSwitch'),
      click('#eqAttuneSwitch'),
      type('#eqPrice', '99 gp'),
      click('#eqSaveBtn'),
      click('#eqNewItemBtn'),
      click('.eq-dtab', 1),
      type('#eqBulkText', '3 Torches\nRope x2\nSilk'),
      click('#eqSaveBtn'),
      click('#eqToastUndo'),
      click('#eqIndexBtn'),
      type('#itemIndexSearch', 'rope'),
      click('#itemIndexList .item', 0),
      keys('Escape'),
      click('#eqPackBtn'),
      click('#packModalList .item', 0),
      keys('Escape'),
      click('#eqSelectBtn'),
      click('.eq-card', 0),
      click('.eq-card', 1),
      click('#eqBulkDeleteBtn'),
      click('.eq-chip', 7),
      click('#invEqHead'),
      click('#invEqHead'),
      tab('overview'),
    ],
  ],
  build: [
    busy,
    [
      tab('build'),
      click('.bStep', 1),
      click('#classNextBtn'),
      click('#raceNextBtn'),
      click('.bChangeBtn', 1),
      type('#racePickFilter', 'half-elf'),
      click('#raceRail .bRailItem:not([hidden])', 0),
      click('#flexPills .bPill', 0),
      click('#flexPills .bPill:not(.active)', 1),
      click('.bChangeBtn', 0),
      click('#classRail .bRailItem', 8),
      click('.bLookBtn', 1),
      click('#subclassIn'),
      click('.sug-sheet .sel-opt:not(.sel-opt-clear)', 1),
      type('.bcIn', 'Wizard 9', 0),
      click('.bcReset', 0),
      click('.bcRow .bPill', 0),
      type('.bcSlot input', '2', 0),
      type('#levelIn', '12'),
      click('.asi-seg-btn', 0),
      choose('.asi-ab-sel', 'Wisdom', 0),
      choose('.asi-ab-sel', 'Wisdom', 1),
      click('.asi-seg-btn', 3),
      click('.asi-feat-wrap input', 0),
      click('.sug-sheet .sel-opt', 2),
      click('#asiBonusAdd'),
      click('#asiList .del-btn', 0),
      { n: 'auto grant', f: p => p.locator('#bcAutoGrant').evaluate(e => e.click()) },
      click('#buildCustomBtn'),
      tab('features'),
      tab('overview'),
    ],
  ],
  // 'level up' and 'level up to a pool' were retired with the move to the staged Level Up (Ascension):
  // the original app's one-screen dialog has no equivalent to compare against. Covered instead by
  // src/test/ascension.test.ts (stages, abandon, seal, undo, spell counts).
  'character and notes': [
    busy,
    [
      tab('character'),
      type('.fld-paper input', 'Player', 0),
      choose('#backgroundSelect', 'Sage'),
      click('#bgGrantBtn'),
      // The box gets roomier while focused; let that settle before typing grows it.
      {
        n: 'personality',
        f: async p => {
          const l = p.locator('.ledger-row textarea').first();
          await l.click();
          await p.waitForTimeout(400);
          await l.fill('Brave and loud');
          await p.waitForTimeout(100);
          await l.blur();
        },
      },
      {
        n: 'backstory',
        f: async p => {
          await p.locator('#cpBackstoryEdit').click();
          await p.keyboard.press('Control+A');
          await p.keyboard.type('Born in a storm.');
          await p.keyboard.press('Shift+Enter');
          await p.keyboard.type('Second line');
          for (let i = 0; i < 25; i++) {
            await p.keyboard.press('Shift+Enter');
            await p.keyboard.type('More');
          }
          await p.evaluate(() => document.activeElement?.blur());
        },
      },
      click('#cpExpandBtn'),
      tab('overview'),
      { n: 'the toast fades', f: p => p.waitForTimeout(5000) },
      tab('notes'),
      click('.nb-new'),
      type('.nb-title', 'The bridge'),
      type('.nb-body', 'We fought on the bridge. The bridge fell.'),
      {
        n: 'tag',
        f: async p => {
          await p.locator('.tl-tag-add').fill('Combat');
          await p.keyboard.press('Enter');
          await p.evaluate(() => document.activeElement?.blur());
        },
      },
      type('#noteSearch', 'bridge'),
      click('.nb-hit', 1),
      type('#noteSearch', ''),
      click('.tl-filter', 0),
      click('.tl-filter', 0),
      click('.nb-item', 1),
      click('.nb-page .del-btn'),
      click('.ui-dlg-ok'),
    ],
  ],
  bestiary: [
    base,
    [
      tab('bestiary'),
      click('#bsAdd'),
      type('.bs-name', 'Old Grin'),
      type('.bs-type', 'troll'),
      click('.bs-seg button', 1),
      click('.bs-row .bs-seg button', 0),
      click('.bs-defeated'),
      type('.bs-stat input', '15', 0),
      click('.bs-sure', 0),
      type('.bs-fld textarea', 'Claws', 0),
      click('.bs-done'),
      type('#bsSearch', 'grin'),
      click('#bsKinds button', 1),
      click('#bsKinds button', 2),
      click('.bs-card', 0),
      click('.bs-foot .danger'),
      click('.ui-dlg-ok'),
    ],
  ],
  'drag and drop': [
    busy,
    [
      tab('inventory'),
      drag('.bag-tile', '.doll-slot[data-slot="neck"]'),
      drag('.doll-slot[data-slot="neck"]', '.doll-slot[data-slot="cloak"]'),
      drag('.doll-slot[data-slot="cloak"]', '#dollBag'),
      drag('.bag-tile', '.doll-slot[data-slot="boots"]', { i: 1 }),
      click('#eqToastUndo'),
      tab('combat'),
      drag('.ck-card [data-ckdraghandle]', '#ckPlan'),
      drag('.ck-card [data-ckdraghandle]', '#ckPlan', { i: 1, dy: -60 }),
      drag('[data-planstep] [data-ckdraghandle]', '[data-planstep]', { j: 2, dy: 12 }),
      drag('[data-planstep] [data-ckdraghandle]', '#ckSearch', { i: 1 }),
    ],
  ],
  'map with pictures': [
    base,
    [
      click('#mapBtn'),
      picture('public/class-art/bard-hero.jpg'),
      click('.map-pintool', 0),
      tapAt('#mapStage', 0.4, 0.4),
      type('#mapSelLabel', 'Our camp'),
      type('#mapSelNote', 'By the river'),
      click('#mapPinDoneBtn'),
      click('.map-pintool', 2),
      tapAt('#mapStage', 0.6, 0.5),
      click('#mapSelType button', 1),
      drag('.map-pin', '#mapStage', { dx: 60, dy: 40 }),
      click('#mapPinsBtn'),
      click('#mapPinList button', 1),
      click('#mapZoomIn'),
      click('#mapZoomIn'),
      drag('#mapImg', '#mapImg', { dx: 90, dy: 30 }),
      click('#mapZoomOut'),
      click('#mapZoomReset'),
      click('#mapMenuBtn'),
      type('#mapNameInput', 'The valley'),
      click('#mapMenuDone'),
      click('.map-tab-add, #mapTabs button:last-child'),
      picture('public/class-art/artificer-hero.jpg'),
      click('#mapTabs .map-tab', 0),
      click('#mapClose'),
      click('#mapBtn'),
      click('#mapMenuBtn'),
      click('#mapDeleteBtn'),
      click('.ui-dlg-ok'),
      click('#mapClose'),
    ],
  ],
  'map (empty)': [base, [click('#mapBtn'), click('#mapClose')]],
  'roster and settings': [
    base,
    [
      click('#settingsBtn'),
      keys('Escape'),
      click('#charsBtn'),
      click('.cs-actions button', 0),
      click('.cs-card:not(.active) .cs-del', 0),
      click('.ui-dlg-cancel'),
      click('.cs-card:not(.cs-new):not(.active)', 0),
      click('#charsBtn'),
      click('.cs-new', 0),
      tab('overview'),
    ],
  ],
  reset: [base, [click('#settingsBtn'), click('#resetBtn'), click('.ui-dlg-ok'), tab('skills')]],
  wizard: [
    base,
    [
      click('#charsBtn'),
      click('.wiz-entry'),
      click('.wiz-sigil', 0),
      ...next(),
      click('.wiz-car-arrow', 1),
      click('.wiz-choose'),
      click('.wiz-pill', 0),
      ...next(),
      click('.wiz-car-arrow', 1),
      click('.wiz-car-arrow', 1),
      click('.wiz-car-arrow', 1),
      click('.wiz-choose'),
      ...next(),
      click('.wiz-autobtn', 2),
      click('.wiz-rune-steppers button', 1),
      type('.wiz-ab-in', '16', 2),
      click('.wiz-autobtn', 0),
      ...next(),
      click('#wizShell .wiz-skillchip', 0),
      click('#wizShell .wiz-skillchip:not(.sel)', 0),
      click('#wizShell .wiz-skillchip:not(.sel):not([disabled])', 0),
      ...next(),
      click('.wiz-optcard', 0),
      ...next(),
      {
        n: 'all gear',
        f: async p => {
          for (const g of await p.locator('.wiz-eqgroup').all()) await g.locator('.wiz-optcard').first().click();
        },
      },
      ...next(),
      type('.wiz-name-input', 'Fresh Hero'),
      ...next(),
      click('#wizFinBegin'),
      { n: 'wait', f: p => p.waitForTimeout(700) },
      // The original leaves some of the previous hero on screen until the page is loaded again.
      {
        n: 'reload',
        f: async p => {
          await p.waitForTimeout(600);
          await p.reload();
          await p.waitForTimeout(800);
        },
      },
      {
        n: 'choose',
        f: async p => (await p.locator('.cs-card.active').isVisible()) && p.locator('.cs-card.active').click(),
      },
      tab('features'),
      tab('combat'),
      tab('inventory'),
    ],
  ],
};
function next() {
  return [
    {
      n: 'continue',
      f: async p => {
        await p.locator('#wizNext').click({ timeout: 4000 });
        await p.waitForTimeout(700);
      },
    },
  ];
}

/** Every visible surface, in a stable order. */
function dumpAll() {
  const ids = s => s.replace(/\b(map|st|tm|x|b|c|id)[a-z0-9]{8,14}\b/g, 'ID');
  const out = [];
  const walk = (n, depth) => {
    if (n.nodeType === 3) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t) out.push('  '.repeat(depth) + '"' + t + '"');
      return;
    }
    if (n.nodeType !== 1) return;
    const cs = getComputedStyle(n);
    if (cs.display === 'none') return;
    if (depth && n.matches('.modal-bg')) return; // overlays are listed on their own
    if (cs.display === 'contents') {
      for (const c of n.childNodes) walk(c, depth);
      return;
    }
    let line = '  '.repeat(depth) + n.tagName.toLowerCase();
    const cls = [...n.classList]
      .filter(
        c =>
          !/^(visible|pulse|flash|settle|shake|enter|leave|pop|added|tilting|drop-flash|stuck|can-l|can-r|pending|pre-in)$/.test(
            c,
          ),
      )
      .sort()
      .join('.');
    if (cls) line += '.' + cls;
    for (const a of n.matches('.close-x') ? [] : ['placeholder', 'title', 'dir', 'aria-label']) {
      const v = n.getAttribute(a);
      // The Hebrew overlay's direction mark stays on an element React keeps; the original rebuilds the element.
      if (a === 'dir' && /^(auto|rtl)$/.test(v) && document.documentElement.dir === 'rtl') continue;
      if (v) line += ` ${a}="${v.replace(/\s+/g, ' ')}"`;
    }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) && n.type !== 'file')
      line += ` value=${JSON.stringify(n.type === 'checkbox' ? n.checked : n.value)}`;
    if (n.disabled) line += ' disabled';
    if (
      depth &&
      !n.closest(
        '.wiz-shell,.ck-customstats-panel,.ck-quickref-panel,.eq-drawer,.rest-veil,.lvlup-crest,.tw-rune-stage',
      )
    ) {
      const r = n.getBoundingClientRect();
      line += ` @${Math.round(r.width)}x${Math.round(r.height)}`;
    }
    out.push(ids(line));
    if (
      /^(TEXTAREA|SELECT|svg|CANVAS)$/.test(n.tagName) ||
      n.id === 'saveStatus' ||
      n.id === 'twSealTotal' ||
      n.classList.contains('tw-embers')
    )
      return;
    for (const c of n.childNodes) walk(c, depth + 1);
  };
  for (const sel of [
    'header',
    '.tab-page.active',
    '.modal-bg.open',
    '.ck-pop-bg.open',
    '.eq-drawer.open',
    '.ck-quickref-panel.open',
    '.ck-customstats-panel.open',
    '.char-select.open',
    '.wiz-shell.open',
    '.ui-dlg-bg',
    '.eq-toast.show',
    '.map-selected-bar.open',
  ])
    for (const el of document.querySelectorAll(sel)) {
      out.push('## ' + sel);
      walk(el, 0);
    }
  return out.filter(l => !/wiz-bd-layer|bFlash/.test(l));
}
/** The live sheet (not storage: the original only writes storage after some edits, the new build after every edit). */
function saved() {
  const r = JSON.parse(localStorage.getItem('dnd5e-binder-roster-v1'));
  const sheet = window.binder ? window.binder.S : S;
  return {
    n: r.list.length,
    char: JSON.parse(JSON.stringify(sheet)),
    beasts: JSON.parse(localStorage.getItem('dnd5e-binder-bestiary-v1') || '{"list":[]}'),
    maps: JSON.parse(localStorage.getItem('dnd5e-binder-maps-v3') || '{"maps":[]}').maps,
  };
}
// The "already migrated" marks: the original sets them on the next load, the new build at once.
const VOLATILE = new Set([
  'news', // a card saying its rule was corrected
  'libV', // the rules library's version: only the port has one
  'id',
  't',
  'buildMigrated',
  'classSkillsMigrated',
  'raceSkillsMigrated',
  'featureLevelsMigrated',
  'raceTraitSplitsMigrated',
]);
/** undefined / missing / "never touched" all count as the same. */
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v)
        // The original writes an empty pick list just by drawing the Skills tab.
        .filter(k => !(k === 'raceSkillPicks' && Object.values(v[k] || {}).every(x => !x.length)))
        .filter(k => !VOLATILE.has(k) && !(v[k] && typeof v[k] === 'object' && k === 'asi'))
        .sort()
        .map(k => [k, canon(v[k])])
        .concat(
          v.asi
            ? [
                [
                  'asi',
                  canon(
                    Object.fromEntries(
                      Object.entries(v.asi).filter(([, e]) => e && (e.choice || e.a || e.b || e.feat)),
                    ),
                  ),
                ],
              ]
            : [],
        ),
    );
  return v;
}
function jsonDiff(a, b, path = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object')
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => jsonDiff(a[k], b[k], path + '.' + k));
  return [`${path}: old=${JSON.stringify(a)?.slice(0, 90)} new=${JSON.stringify(b)?.slice(0, 90)}`];
}

/** page.evaluate has no timeout of its own: a page stuck in a loop would stall the whole run without a word. */
async function alive(page, what) {
  let timer;
  const late = new Promise((_, no) => {
    timer = setTimeout(() => no(new Error(`FROZEN: ${what}`)), 15000);
  });
  try {
    await Promise.race([page.evaluate(() => 1), late]);
  } catch (e) {
    console.log(`\n!! ${e.message.split('\n')[0]}`);
    process.exit(1);
  } finally {
    clearTimeout(timer);
  }
}

const env = await start();
let bad = 0;
let steps = 0;
for (const [i, [name, [char, list]]] of Object.entries(FLOWS).entries()) {
  if (only && !name.includes(only)) continue;
  if (i % parts !== part - 1) continue;
  const A = await openApp(env.browser, env.oldApp.url, char, { lang: process.env.PARITY_LANG || 'en' });
  const B = await openApp(env.browser, env.newApp.url, char, { lang: process.env.PARITY_LANG || 'en' });
  let shown = 0;
  const report = (what, lines) => {
    bad++;
    if (shown++ < 6) {
      console.log(`\n### [${name}] after "${what}"`);
      for (const l of lines.slice(0, Number(process.env.LINES) || 10))
        console.log('   ' + l.slice(0, process.env.TRACE ? 1200 : 220));
    }
  };
  for (const s of [{ n: 'open', f: async () => {} }, ...list]) {
    steps++;
    const res = [];
    for (const P of [A, B]) {
      P.page.setDefaultTimeout(4000);
      const t0 = Date.now();
      try {
        await s.f(P.page);
        res.push(null);
      } catch (e) {
        const lines = e.message.split('\n');
        res.push(process.env.TRACE ? lines.map(l => l.trim()).join(' ') : lines[0]);
      }
      if (process.env.TRACE) console.log(`   . ${s.n} [${P === A ? 'old' : 'new'}] ${Date.now() - t0}ms`);
      await alive(P.page, `${P === A ? 'old' : 'new'} app, [${name}] after "${s.n}"`);
    }
    if (!!res[0] !== !!res[1]) report(s.n, [`old: ${res[0] || 'ok'}`, `new: ${res[1] || 'ok'}`]);
    // Failing in both apps proves nothing: the scenario no longer exercises what it says.
    else if (res[0]) report(`${s.n} (step runs in neither app)`, [`old: ${res[0]}`, `new: ${res[1]}`]);
    await Promise.all([A, B].map(P => P.page.waitForTimeout(520)));
    // The original repaints only what an edit was known to touch; the new build is always live. Repaint it fully first.
    await A.page.evaluate(n => {
      try {
        if (n !== 'build') {
          renderFeatures();
          renderOverview();
          renderSaves();
          renderSkills();
          renderTempMods();
          renderCombatFeatures();
          renderNotes();
        }
        renderSubclassField();
        renderBestiary();
        renderMapTabs();
        // Left over in the original's settings: a group with nothing in it.
        for (const g of document.querySelectorAll('.settings-group')) if (!g.children.length) g.remove();
        recalc();
      } catch {}
    }, name);
    // Chrome can keep a dropdown as wide as its options were before they were translated.
    if (process.env.PARITY_LANG === 'he')
      for (const P of [A, B])
        await P.page.evaluate(() => {
          for (const e of document.querySelectorAll('select')) {
            const was = e.style.display;
            e.style.display = 'none';
            void e.offsetWidth;
            e.style.display = was;
          }
        });
    const [x, y] = [await A.page.evaluate(dumpAll), await B.page.evaluate(dumpAll)];
    const d = diff(x, y);
    if (d.length && !process.env.SAVED_ONLY) report(s.n, d);
    const j = jsonDiff(canon(await A.page.evaluate(saved)), canon(await B.page.evaluate(saved)));
    if (j.length) report(s.n + ' (saved)', j);
  }
  if (A.errors.length)
    console.log(`   (original app's own console errors in [${name}]:`, A.errors[0].slice(0, 120), ')');
  if (B.errors.length) {
    bad++;
    console.log(`!! [${name}] new console:`, [...new Set(B.errors)].slice(0, 4));
  }
  console.log(`${shown ? 'DIFF' : 'ok  '} ${name} (${list.length} steps)`);
  await A.ctx.close();
  await B.ctx.close();
}
console.log(`\n${steps} steps, ${bad} mismatches`);
await env.stop();
process.exit(bad ? 1 : 0);

function diff(x, y) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (same(x[i], y[j])) {
      i++;
      j++;
      continue;
    }
    let found = false;
    for (let k = 1; k < 60 && !found; k++)
      for (let q = 0; q <= k; q++)
        if (x[i + q] !== undefined && same(x[i + q], y[j + k - q])) {
          for (let z = 0; z < q; z++) out.push('- ' + x[i + z]);
          for (let z = 0; z < k - q; z++) out.push('+ ' + y[j + z]);
          i += q;
          j += k - q;
          found = true;
          break;
        }
    if (!found) {
      if (i < x.length) out.push('- ' + x[i++]);
      if (j < y.length) out.push('+ ' + y[j++]);
    }
  }
  return out;
}

function same(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const [pa, ga] = a.split(' @');
  const [pb, gb] = b.split(' @');
  if (pa !== pb || !ga || !gb) return false;
  const na = ga.split('x').map(Number);
  const nb = gb.split('x').map(Number);
  return na.every((v, i) => Math.abs(v - nb[i]) <= 1);
}
