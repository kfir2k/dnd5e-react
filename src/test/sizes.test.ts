import { readdirSync, readFileSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { sizes } from '../../tools/css-sizes';
import { scaled } from '../app/size';

const out = (css: string, from = 'src/styles/x.css') => postcss([sizes()]).process(css, { from }).css;

describe('lengths that follow Settings → Display', () => {
  it('px become rem, and words have a factor of their own', () => {
    expect(out('a{padding:8px -4px}')).toBe('a{padding:0.5rem -0.25rem}');
    expect(out('a{font-size:1.2rem}')).toBe('a{font-size:calc(1.2rem * var(--words, 1))}');
    expect(out('a{font:700 1rem/24px var(--f-ui)}')).toBe(
      'a{font:700 calc(1rem * var(--words, 1))/1.5rem var(--f-ui)}',
    );
    expect(out('a{font-size:34px}'), 'an icon').toBe('a{font-size:2.125rem}');
    expect(out('@container page (min-width: 800px){a{top:0}}')).toContain('(min-width: 50rem)');
  });
  it('and some things are left alone', () => {
    for (const css of [
      'a{border:1px solid}',
      'a{background:url("a-44px.png")}',
      'a{color:var(--b-44px)}',
      '@media (max-width:640px){a{top:0}}',
      '@property --x{syntax:"<length>";initial-value:20px}',
    ])
      expect(out(css)).toBe(css);
    expect(out('a{width:20px}', 'src/styles/print.css')).toBe('a{width:20px}');
  });
  it('no stylesheet has words it cannot size', () => {
    for (const dir of ['src/styles', 'src/styles/classic'])
      for (const f of readdirSync(dir).filter(f => f.endsWith('.css') && f !== 'print.css' && f !== 'scenery.css')) {
        postcss.parse(out(readFileSync(`${dir}/${f}`, 'utf8'), `${dir}/${f}`)).walkDecls(/^font(-size)?$/, d => {
          if (d.value.includes('rem') && d.parent?.type === 'rule' && !d.value.includes('--words'))
            // (only an icon: px in the source, so no words)
            expect(d.prop, `${f}: ${d.value}`).toBe('font-size');
        });
      }
  });
  it('a width query is rewritten for the size', () => {
    expect(scaled('(min-width: 1000px) and (orientation: landscape)', 0.8)).toBe(
      '(min-width: 800px) and (orientation: landscape)',
    );
    expect(scaled('(max-width:160mm)', 0.8)).toBe('(max-width:160mm)');
  });
});
