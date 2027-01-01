import type { CSSProperties } from 'react';
import type { CastLook } from './look';
import { RECIPES } from './recipes';

/** Painted from the very shader that casts them: tools/spell-art.mjs. */
const ART = import.meta.glob<string>('../../../../assets/spell-art/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** What paints a card: its look's own colour, its light and its picture. */
export const paint = (look: CastLook) => {
  const [a, b] = RECIPES[look.kind].colors;
  const url = ART[`../../../../assets/spell-art/spell-${look.kind}.webp`];
  return { '--a': a, '--b': b, '--art': `url("${url}")` } as CSSProperties;
};
