import type { Plugin } from 'postcss';

// Settings → Display can make the whole interface, or only its words, smaller or larger (src/app/size.ts). The
// stylesheets are written in plain px and rem; this turns them, while building, into lengths that can follow:
//   44px              → 2.75rem                          the root's font size is the size of the interface
//   font-size: 1rem   → calc(1rem * var(--words, 1))     and the words have a factor of their own on top
// At 100% every length comes out exactly as written (px / 16 has no rounding). Left alone: hairlines (1px), the printed
// sheet, the drawn places (inside an SVG a px is the drawing's own unit), and @media (size.ts rewrites those in the page:
// a rem there never follows the root).
const LEAVE = /node_modules|[/\\](print|scenery)\.css/;
const PX = /url\([^)]*\)|"[^"]*"|'[^']*'|(?<![\w#-])([+-]?\d*\.?\d+)px\b/g;
const toRem = (v: string) =>
  v.replace(PX, (all, n) => (n === undefined || Math.abs(+n) <= 1 ? all : `${+(+n / 16).toFixed(6)}rem`));
const words = (size: string) => `calc(${size} * var(--words, 1))`;
/** The size in a `font` shorthand: what stands before the line height or the family. */
const IN_FONT = /(clamp\([^)]*\)|(?<![\w.(-])\d*\.?\d+rem)(?=\s*\/|\s)/;

export const sizes = (): Plugin => ({
  postcssPlugin: 'sizes',
  Once(root) {
    root.walkAtRules('container', at => {
      if (!LEAVE.test(at.source?.input.file ?? '')) at.params = toRem(at.params);
    });
    root.walkDecls(d => {
      if (LEAVE.test(d.source?.input.file ?? '')) return;
      const inside = d.parent?.type === 'atrule' ? (d.parent as { name?: string }).name : '';
      if (inside === 'font-face' || inside === 'property' || inside === 'page') return;
      // A size in rem is words; one in px is a picture (an icon is a glyph with a font size).
      if (d.prop === 'font-size' && d.value.includes('rem')) d.value = words(d.value);
      else if (d.prop === 'font' && d.value.includes('rem')) {
        if (!IN_FONT.test(d.value)) throw d.error('tools/css-sizes.ts finds no size in this font');
        d.value = d.value.replace(IN_FONT, size => words(size));
      }
      d.value = toRem(d.value);
    });
  },
});
