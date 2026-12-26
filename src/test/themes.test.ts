import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { THEMES } from '../app/themes';
import { I18N_HE } from '../i18n/he/ui';

// A theme lives in several files; one of them forgotten shows only as the wrong mountains, or an English word in Hebrew.
const css = readFileSync('src/styles/themes.css', 'utf8');
const scenes = ['scenery', 'sceneryStyles', 'sceneryLuxe']
  .map(f => readFileSync(`src/components/${f}.tsx`, 'utf8'))
  .join('\n');

test.each(THEMES.map(t => [t.id, t] as const))('%s has its colours, its place and its Hebrew', (id, t) => {
  if (id !== 'slate') expect(css).toContain(`[data-theme='${id}'] {`);
  expect(scenes).toMatch(new RegExp(`^  ${id}: (r|\\(\\)) => (\\{|NOWHERE,)`, 'm'));
  expect(I18N_HE[t.name]).toBeTruthy();
  expect(I18N_HE[t.note]).toBeTruthy();
  const block = css.split(`[data-theme='${id}'] {`)[1]?.split('\n}')[0] ?? '';
  expect(/color-scheme: light/.test(block)).toBe(!!t.light);
});
