import { describe, expect, it } from 'vitest';
import { installHebrew } from '../i18n/engine';
import { I18N } from '../i18n/i18n';

// The multiclass casting lines on the Spells tab, Level Up and the printed sheet, through the real Hebrew
// engine (every dictionary and pattern, in their real order): each comes out whole, never half-translated.
describe('Hebrew: multiclass casting lines', () => {
  installHebrew();
  const t = (I18N as unknown as { t: (s: string) => string }).t;
  const plain = (s: string) => t(s).replace(/[⁦-⁩]/g, '');

  it.each([
    [
      'Spell slots: multiclass caster level 10 = Cleric 5 + Sorcerer 5',
      'משבצות כישוף: רמת מטיל רב-מקצועית 10 = כוהן 5 + מכשף 5',
    ],
    [
      'Spell slots: multiclass caster level 4 = half of Paladin 2 + Sorcerer 3 · Pact slots: 2 of 3rd level, from Warlock 5',
      'משבצות כישוף: רמת מטיל רב-מקצועית 4 = חצי מפלדין 2 + מכשף 3 · משבצות ברית: 2 ברמה 3, מוורלוק 5',
    ],
    ['Spells up to 3rd level', 'כישופים עד רמה 3'],
    ['Spellcasting from Paladin 2', 'הטלת כישופים החל מפלדין 2'],
    ['⚠ Too high for Cleric 5', '⚠ גבוה מדי עבור כוהן 5'],
    ['Above what Sorcerer 5 can learn', 'מעל מה שמכשף 5 יכול ללמוד'],
    [
      '4th-level slots and up: only for casting your lower-level spells at a higher level',
      'משבצות ברמה 4 ומעלה: רק להטלת הכישופים שלך מרמה נמוכה יותר ברמה גבוהה יותר',
    ],
    [
      'Sorcerer 1 learns spells up to 1st level — higher slots cast lower spells at a higher level',
      'מכשף 1 לומד כישופים עד רמה 1 — משבצות גבוהות יותר מטילות כישופים מרמה נמוכה יותר ברמה גבוהה יותר',
    ],
    ['Mystic Arcanum: 6th, 7th (1/LR each, no slot)', 'ארקנום מיסטי: רמה 6, 7 (פעם אחת לכל מנוחה ארוכה, בלי משבצת)'],
    ['(Sorcerer, C, 1/LR)', '(מכשף, C, 1/מנוחה ארוכה)'],
  ])('%s', (en, he) => {
    expect(plain(en)).toBe(he);
  });
});
