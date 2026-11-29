import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKGROUND_LIB, BACKGROUNDS } from '../data/backgrounds';
import {
  CLASS_COLOR,
  CLASS_ICON,
  CLASS_SCENES,
  CLASSES,
  RACE_IMG,
  RACE_LOOKS,
  RACES,
  SKILLS,
} from '../data/classes-races';
import { ARMORS, WEAPONS } from '../data/equipment';
import { ITEM_DB, KITS, PACKS } from '../data/items';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { SP_DUR, SP_SCHOOL, SPELL_DB } from '../data/spells';
import { WIZ_EQUIPMENT } from '../features/wizard/data';
import { classIdFromGroupName } from '../rules/features';

const PUBLIC = path.resolve(import.meta.dirname, '../../public');
const exists = (p: string) => fs.existsSync(path.join(PUBLIC, p));
const gear = (n: string) => !!ITEM_DB[n.toLowerCase()];
const skillKeys = new Set(SKILLS.map(s => s[0]));

describe('game data hangs together', () => {
  it('every class has its colour, icon and art', () => {
    for (const id of Object.keys(CLASSES)) {
      expect(CLASS_COLOR[id], id).toBeTruthy();
      expect(exists(`icons/glyphs/${CLASS_ICON[id]}`), id).toBe(true);
      for (const kind of ['hero', 'portrait'])
        expect(exists(`class-art/${id}-${kind}.jpg`), `${id} ${kind}`).toBe(true);
    }
    for (const id of CLASS_SCENES)
      for (const s of ['a', 'b']) expect(exists(`class-art/${id}-scene-${s}.jpg`), id).toBe(true);
  });
  it('every heritage has art', () => {
    for (const id of Object.keys(RACES)) expect(exists(`race-art/${RACE_IMG[id]}.jpg`), id).toBe(true);
    for (const img of RACE_LOOKS)
      for (const s of ['male', 'female']) expect(exists(`race-art/${img}-${s}.jpg`), img).toBe(true);
  });
  it('every feature group belongs to a class or to feats', () => {
    for (const e of FEATURE_LIB) if (e.g !== 'Feats') expect(classIdFromGroupName(e.g), e.g).toBeTruthy();
  });
  it('every effect names real skills', () => {
    for (const e of [...FEATURE_LIB, ...RACE_LIB, ...BACKGROUND_LIB])
      for (const x of e.fx || []) for (const k of x.skills || []) expect(skillKeys.has(k), `${e.n}: ${k}`).toBe(true);
  });
  it('every "choose N" pool has options', () => {
    const lib = [...FEATURE_LIB, ...RACE_LIB];
    for (const e of lib.filter(x => x.pickCap))
      expect(
        lib.some(o => o.pool === e.pool && !o.pickCap),
        e.n,
      ).toBe(true);
  });
  it('backgrounds grant a feature that exists', () => {
    for (const b of Object.values(BACKGROUNDS))
      expect(
        BACKGROUND_LIB.some(e => e.g === b.name && e.n === b.featureName),
        b.name,
      ).toBe(true);
  });
  it('packs, kits and the wizard only hand out things that exist', () => {
    for (const p of PACKS) for (const [n] of p.items) expect(gear(n), `${p.n}: ${n}`).toBe(true);
    for (const [kit, items] of Object.entries(KITS))
      for (const [n] of items) expect(gear(n), `${kit}: ${n}`).toBe(true);
    for (const [cls, spec] of Object.entries(WIZ_EQUIPMENT))
      for (const b of [spec.fixed, ...spec.groups.flat().map(o => o.grant)]) {
        for (const [w] of b.weapons || []) expect(WEAPONS[w], `${cls}: ${w}`).toBeTruthy();
        if (b.armor) expect(ARMORS[b.armor], `${cls}: ${b.armor}`).toBeTruthy();
        for (const p of b.packs || [])
          expect(
            PACKS.some(x => x.n === p),
            `${cls}: ${p}`,
          ).toBe(true);
      }
  });
  it('every spell decodes', () => {
    for (const s of Object.values(SPELL_DB)) {
      expect(SP_SCHOOL[s.sc], s.n).toBeTruthy();
      expect(SP_DUR[s.du], s.n).toBeTruthy();
      expect(s.d, s.n).toBeTruthy();
    }
  });
});
