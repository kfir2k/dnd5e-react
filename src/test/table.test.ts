import { expect, test } from 'vitest';
import { inOrder, openWithout } from '../components/table';
import { priceInCopper } from '../rules/inventory';

test('a price is compared by what it is worth, however it is written', () => {
  expect(['15 gp', '1,500gp', '5 SP', '0.5 gp', '3'].map(p => priceInCopper(p))).toEqual([1500, 150000, 50, 50, 300]);
  expect(['', undefined, 'priceless'].map(p => priceInCopper(p))).toEqual([null, null, null]);
});
test('a table keeps what has nothing to say at the end, whichever way it is sorted', () => {
  const rows = [3, null, 1, 2, null].map((it, i) => ({ it, i }));
  const order = (down: boolean) => inOrder(rows, { by: 'n', down }, it => it).map(r => r.i);
  expect(order(false)).toEqual([2, 3, 0, 1, 4]);
  expect(order(true)).toEqual([0, 3, 2, 1, 4]);
});
test('a deleted line closes itself and no other', () => {
  expect([...openWithout(new Set([1, 3, 5]), 3)]).toEqual([1, 4]);
});
