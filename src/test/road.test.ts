import { beforeEach, expect, test } from 'vitest';
import { roadMark, roadStep } from '../rules/road';
import { defaultState, replaceState, type S } from '../store/state';

const hero = (over: Record<string, unknown>) => replaceState({ ...defaultState(), ...over } as typeof S);
beforeEach(() => localStorage.clear());

test('a level brings its class features, its subclass and the spells that open', () => {
  hero({ classId: 'wizard', level: 4, subclass: '' });
  expect(roadMark(2)).toEqual({ asi: false, prof: 0, sub: true });
  expect(roadMark(4).asi).toBe(true);
  expect(roadMark(5).prof).toBe(3);
  expect(roadStep(5).spells).toBe(3);
  expect(roadStep(6).spells).toBe(0);
});
test('a subclass brings its own features, a class its score increases at its own levels', () => {
  hero({ classId: 'fighter', level: 3, subclass: 'Champion' });
  expect(roadStep(7).gains).toContain('Remarkable Athlete');
  expect(roadStep(2).gains).toContain('Action Surge');
  expect(roadMark(6).asi).toBe(true);
});
test('the feat taken at a level is named there; one ahead is not', () => {
  hero({
    classId: 'bard',
    level: 5,
    asi: { 4: { choice: 'feat', a: '', b: '', feat: 'Lucky' }, 8: { choice: 'feat', a: '', b: '', feat: 'Tough' } },
  });
  expect(roadStep(4).took).toBe('Lucky');
  expect(roadStep(8).took).toBe('');
});
test('several classes: ahead goes on with the first, behind says only what the hero as a whole gained', () => {
  hero({ classId: 'fighter', level: 8, multiclass: [{ classId: 'wizard', level: 3, subclass: '' }] });
  // Fighter 5 now, so hero level 9 is Fighter 6.
  expect(roadMark(9)).toEqual({ asi: true, prof: 4, sub: false });
  expect(roadStep(4)).toMatchObject({ gains: [], asi: false, spells: 0 });
  expect(roadMark(5).prof).toBe(3);
});
test('without a class the road still stands', () => {
  hero({ classId: '', level: 1 });
  for (let L = 1; L <= 20; L++) expect(roadStep(L).gains).toEqual([]);
});
