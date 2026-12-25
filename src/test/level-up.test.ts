// What Level Up says a level brings, against the class tables of the site (wikidot-cache/classes).
import fs from 'node:fs';
import { configure, runInAction } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import { CLASSES } from '../data/classes-races';
import {
  ASC,
  arcanaInfo,
  ascCancel,
  ascSeal,
  asksNow,
  giftPlan,
  openLevelUp,
  setAscClass,
  stillOpen,
} from '../features/levelup/ascension';
import { applyBuild, editAsi } from '../rules/build';
import { characterImproves, improvements, newSubclassSpells, stepsNamed, twiceNotes } from '../rules/improves';
import { migrateAll } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character } from '../types';

configure({ enforceActions: 'never' });
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(
      Object.assign(
        defaultState(),
        { autoGrant: true, buildMigrated: true },
        JSON.parse(JSON.stringify(over)),
      ) as Character,
    );
    migrateAll();
    applyBuild();
  });
}
beforeEach(() => localStorage.clear());

/** A class's level table: one record per level, by column name. */
function table(id: string): Record<string, string>[] {
  const file = `wikidot-cache/classes/${id === 'bloodhunter' ? 'blood-hunter' : id}.md`;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex(l => /^\| Level \| Proficiency Bonus/.test(l));
  const cells = (l: string) =>
    l
      .split('|')
      .slice(1, -1)
      .map(x => x.trim());
  const head = cells(lines[at]);
  return lines
    .slice(at + 1)
    .filter(l => /^\| \d+(?:st|nd|rd|th) \|/.test(l))
    .slice(0, 20)
    .map(l => Object.fromEntries(cells(l).map((v, i) => [head[i], v])));
}
/** Columns whose value has to be the very number shown, and the feature it stands for. */
const SAME: Record<string, string> = {
  'Hemocraft Die': 'Crimson Rite',
  Rages: 'Rage',
  'Martial Arts': 'Martial Arts',
  'Ki Points': 'Ki',
  'Sneak Attack': 'Sneak Attack',
  'Sorcery Points': 'Sorcery Points',
};
/** Shown on the Arcana stage, or the character's own (proficiency bonus). */
const ELSEWHERE = /^(?:Level|Proficiency Bonus|Cantrips Known|Spells Known|Spell Slots|Slot Level|\d\w\w)$/;

describe('every class, every level', () => {
  for (const [id, c] of Object.entries(CLASSES))
    it(c.name, () => {
      const rows = table(id);
      expect(rows.length).toBe(20);
      for (let L = 2; L <= 20; L++) {
        use({ classId: id, level: L - 1, profBonus: Math.floor((L - 2) / 4) + 2 });
        openLevelUp();
        const gifts = giftPlan().map(p => p.ent);
        const better = improvements(id, '', L - 1, L);
        const was = rows[L - 2],
          now = rows[L - 1];
        for (const col of Object.keys(now)) {
          if (ELSEWHERE.test(col) || was[col] === now[col]) continue;
          const where = `${c.name} ${L}: ${col} ${was[col]} → ${now[col]}`;
          if (col === 'Features') {
            // Named features only: an ability score increase and "Path feature" have stages or cards of their own.
            const named = now[col]
              .split(', ')
              .filter(
                x =>
                  !/^(?:-|—|–|)$|Ability Score|\(Optional\)|feature$|Feature$/.test(x) &&
                  !(ASC.stages as string[]).includes('path'),
              );
            if (named.length) expect(gifts.length + better.length, where).toBeGreaterThan(0);
          } else if (SAME[col]) {
            const row = better.find(x => x.title === SAME[col] && x.now);
            const begins = gifts.some(e => e.n === SAME[col]);
            if (!begins)
              expect(
                better.filter(x => x.title === SAME[col]).map(x => x.now.toLowerCase()),
                where,
              ).toContain(now[col].toLowerCase().replace(/^1(?=d\d+$)/, col === 'Sneak Attack' ? '1' : ''));
            else expect(row, where).toBeUndefined();
          } else expect(gifts.some(e => e.n === col || e.pickCap?.[L] != null) || better.length > 0, where).toBe(true);
        }
        ascCancel();
      }
    });
});

describe('what a text names as a step', () => {
  it('level steps count, spell levels do not', () => {
    expect(stepsNamed('more at 6th, 11th and 17th')).toEqual([6, 11, 17]);
    expect(stepsNamed('Attack twice (3× at lvl 11, 4× at lvl 20)')).toEqual([11, 20]);
    expect(stepsNamed('6d8 with a 5th-level slot; a slot of up to 5th level; none above 5th')).toEqual([]);
    expect(stepsNamed('cast it at 2nd level or higher')).toEqual([]);
    expect(stepsNamed('30 ft. at 18th level')).toEqual([18]);
  });
});

describe('the rest of a level', () => {
  it('a domain names its new spells, and Arcana the spell level that opens', () => {
    use({ classId: 'cleric', subclass: 'Life Domain', subclassClassId: 'cleric', level: 4 });
    expect(newSubclassSpells('cleric', 'Life Domain', 5)).toEqual(['Beacon of Hope', 'Revivify']);
    openLevelUp();
    expect(arcanaInfo().opens).toBe(3);
    ascCancel();
  });
  it('the proficiency bonus grows with the character, not the class', () => {
    use({ classId: 'fighter', level: 4 });
    expect(characterImproves(4, 5).map(x => [x.title, x.was, x.now])).toEqual([['Proficiency bonus', '+2', '+3']]);
    expect(characterImproves(5, 6)).toEqual([]);
  });
  it('says what is still open, and lets you ascend anyway', () => {
    use({ classId: 'fighter', subclass: 'Champion', subclassClassId: 'fighter', level: 3 });
    openLevelUp();
    expect(stillOpen()).toEqual(['Ability Score Improvement or feat']);
    editAsi({ L: 4, cls: 'fighter' }).choice = 'asi';
    Object.assign(editAsi({ L: 4, cls: 'fighter' }), { a: 'str', b: 'str' });
    expect(stillOpen()).toEqual([]);
    ascSeal();
    expect(S.level).toBe(4);
  });
  it('asks after the Seal what the new cards want to know', () => {
    use({ classId: 'rogue', level: 5 });
    openLevelUp();
    ascSeal();
    expect(asksNow().map(f => f.title)).toEqual(['Expertise (Rogue, 6th)']);
  });
  it('two classes with Extra Attack: the note, not a block', () => {
    use({ classId: 'fighter', level: 9, multiclass: [{ classId: 'paladin', level: 4, subclass: '' }] });
    openLevelUp();
    setAscClass('paladin');
    const gifts = giftPlan().map(p => p.ent.n);
    expect(gifts).toContain('Extra Attack (Paladin)');
    expect(twiceNotes('paladin', gifts)).toHaveLength(1);
    expect(twiceNotes('fighter', ['Second Wind'])).toEqual([]);
    ascCancel();
  });
});
