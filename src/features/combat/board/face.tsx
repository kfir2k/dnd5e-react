import type { ReactNode } from 'react';
import { gi, LineIcon } from '../../../components/common';
import { dmgTypeIconView, eqIcon } from '../../../components/glyphs';
import { CLASS_ICON } from '../../../data/classes-races';
import { SPELL_DB } from '../../../data/spells';
import { atkSummary } from '../../../rules/attacks';
import { featureClassId } from '../../../rules/classes';
import { ckRef, type GrantedAttack, spellDCAtk } from '../../../rules/cockpit';
import { featMode, usesUnlimited } from '../../../rules/effects';
import { costLabel, costSource, stepValue, usesLeft } from '../../../rules/features';
import { dieNow } from '../../../rules/slots';
import { SPELL_DMG_COLOR, SPELL_DMG_ICON, spellDmgNow, spellLanding } from '../../../rules/spells';
import { dmgTextColor } from '../../../rules/weapons';
import { S } from '../../../store/state';
import type { CockpitCard, CustomCard, Feature, Item, Spell } from '../../../types';
import { fmt, num } from '../../../util';
import { atkCondBonusView } from '../Attacks';
import { ckSpellMetaParts } from '../cards';

// ---------- What a row says ----------
// Every row answers the same three questions in the same three places, whatever it is: its name, how it lands (to hit, a
// save, a cost), and what it does (the dice, or how many are left). So a column of them can be read down, not one by one.

export interface Face {
  icon: ReactNode;
  /** Its element's colour, from the data; '' = the lane's own. */
  el: string;
  how: ReactNode;
  does: ReactNode;
}

/** The schools of magic, for a spell that deals no damage. */
const SCHOOL: Record<string, string> = {
  A: 'M12 3l7 2.5v5.6c0 4.3-2.9 7.7-7 9.9-4.1-2.2-7-5.6-7-9.9V5.500zM12 7.500v8',
  C: 'M12 4a8 8 0 108 8M12 8.500a3.500 3.500 0 103.500 3.500M20 4l-6 6M14 5.500V10h4.500',
  D: 'M2.500 12S6 5.800 12 5.800 21.500 12 21.500 12 18 18.200 12 18.200 2.500 12 2.500 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  E: 'M12 20.500s-8-4.800-8-10.700A4.300 4.300 0 0112 7.600a4.300 4.300 0 018 2.200c0 5.900-8 10.700-8 10.700zM12 11.500v3.500M10.200 13.200h3.600',
  V: 'M12 2.500v4.500M12 17v4.500M2.500 12H7M17 12h4.500M5.300 5.300l3.200 3.200M15.500 15.500l3.200 3.200M5.300 18.700l3.200-3.200M15.500 8.500l3.200-3.200',
  I: 'M4 6c5 1.600 11 1.600 16 0 .8 7-2.200 13-8 14.500C6.200 19 3.200 13 4 6zM7.500 11.200c1-1 2.300-1 3.200 0M13.300 11.200c.9-1 2.200-1 3.200 0M9.300 15.200c1.600 1.200 3.800 1.200 5.400 0',
  N: 'M12 3.500a7.200 7.200 0 00-7.200 7.200c0 2.600 1.200 4.300 2.700 5.300v3.500h9V16c1.500-1 2.700-2.700 2.700-5.300A7.200 7.200 0 0012 3.500zM9.200 12.200v.01M14.800 12.200v.01M10.500 19.500V17M13.500 19.500V17',
  T: 'M12 3l8.500 15h-17zM12 9.500a3.900 3.900 0 100 7.800 3.900 3.900 0 000-7.800z',
};
const STAR = 'M12 3.500l2.300 6.200 6.200 2.300-6.200 2.300-2.300 6.200-2.300-6.200L3.500 12l6.200-2.300z';
const QUILL = 'M5 19c2-7 6-12 14-14-1 8-5 12-11 12M5 19l6-7M5 21v-2';
export const RINGS = 'M12 20a8 8 0 100-16 8 8 0 000 16zM12 15.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7z';
export const MOVE_ICON = 'M4 12h12M11 6l6 6-6 6M20 5v14';

/** "1d6+4 piercing +1d6 cold" → the dice you roll, and the rest. */
export function atkParts(i: number) {
  const c = atkSummary(S.attacks[i]);
  const dice = `${c.die}${c.dmgMod ? fmt(c.dmgMod) : ''}`;
  const rest = c.dmg.slice(dice.length).trim();
  return { c, dice, more: c.dmgType && rest.startsWith(c.dmgType) ? rest.slice(c.dmgType.length).trim() : rest };
}
/** "3d6 Psychic" → the dice, and the word when it is a kind of damage. */
export function spellDice(sp: Spell) {
  const dmg = spellDmgNow(sp);
  const m = /^((?:\d+×)?\d+d\d+(?:\s*\+\s*\d+(?:d\d+)?)?)\s*(.*)$/i.exec(dmg);
  return m ? { dice: m[1].replace(/\s+/g, ''), word: m[2] } : { dice: '', word: dmg };
}
/** Old saves mark some healing spells only in words ("1d8 Healing"). */
const heals = (sp: Spell) => sp.dmgType === 'heal' || /\bheal/i.test(sp.dmg || '');
const spellKind = (sp: Spell) => (heals(sp) ? 'heal' : sp.dmgType || 'force');
export function spellColor(sp: Spell) {
  return sp.dmg ? SPELL_DMG_COLOR[spellKind(sp)] || '' : '';
}
/** How a spell lands and from where. Nothing is said of one whose text doesn't: Magic Missile rolls no attack. */
export function spellHow(card: CockpitCard) {
  const sp: Spell = ckRef(card.key);
  const { timeFlag, range } = ckSpellMetaParts(card);
  const { save, attack } = spellLanding(sp);
  const { dc, atk } = spellDCAtk(sp);
  return { timeFlag, range, save, dc, atk: attack ? atk : null };
}

/** Uses left: lit pips up to five, a count beyond that. For the eye only; the open card is where they are changed. */
export const Left = ({ max, used, short }: { max: number; used: number; short?: boolean }) =>
  max <= (short ? 2 : 5) ? (
    <span className="bpips" role="img" aria-label={`${max - used}/${max}`}>
      {Array.from({ length: max }, (_, k) => (
        <i key={k} className={k < used ? 'used' : ''} />
      ))}
    </span>
  ) : (
    <b className="bcount">{`${max - used}/${max}`}</b>
  );

/** Concentration, and what it means right now: this is what is being held, or casting it would drop what is. */
const Conc = ({ name }: { name: string }) => {
  const now = S.concentration?.name;
  const say = !now ? 'Concentration' : now === name ? 'Concentrating on it now' : `Ends your concentration on ${now}`;
  return (
    <span className={`bconc${!now ? '' : now === name ? ' held' : ' ends'}`} role="img" title={say} aria-label={say}>
      <LineIcon d={RINGS} size={14} />
      {!now ? null : <i aria-hidden="true">{now === name ? 'Holding' : `Ends ${now}`}</i>}
    </span>
  );
};

const dot = (...parts: ReactNode[]) =>
  parts.filter(Boolean).map((x, i) => (
    <span key={i} className="bh">
      {x}
    </span>
  ));

export function face(card: CockpitCard): Face {
  if (card.kind === 'atk') {
    const a = S.attacks[card.i];
    const { c, dice, more } = atkParts(card.i);
    return {
      icon: gi(c.w?.rng ? 'class-ranger.svg' : 'class-fighter.svg'),
      el: dmgTextColor(c.dmgType),
      how: dot(
        <>
          <b>{c.bonus}</b> <span>to hit</span>
        </>,
        c.dmgType,
        more,
        ...atkCondBonusView(a),
      ),
      does: <b>{dice}</b>,
    };
  }
  if (card.kind === 'va') {
    const v: GrantedAttack = ckRef(card.key);
    return {
      icon: dmgTypeIconView(v.type) || gi('sp-attack.svg'),
      el: dmgTextColor(v.type),
      how: dot(
        <>
          <b>{fmt(v.hit)}</b> <span>to hit</span>
        </>,
        v.type,
        v.src,
      ),
      does: <b>{v.dmg}</b>,
    };
  }
  if (card.kind === 'sp') {
    const sp: Spell = ckRef(card.key);
    const p = spellHow(card);
    const { dice, word } = spellDice(sp);
    const school = SPELL_DB[(sp.name || '').trim().toLowerCase()]?.sc;
    return {
      icon: sp.dmg ? (
        gi(SPELL_DMG_ICON[spellKind(sp)] || SPELL_DMG_ICON.force)
      ) : (
        <LineIcon d={(school && SCHOOL[school]) || STAR} />
      ),
      el: spellColor(sp),
      how: dot(
        p.atk == null ? null : <b>{`Attack ${fmt(p.atk)}`}</b>,
        p.save ? <b>{`${p.save.label}${p.dc == null ? '' : ` DC ${p.dc}`}`}</b> : null,
        p.timeFlag,
        p.range,
        dice ? null : word,
        card.conc ? <Conc name={sp.name} /> : null,
      ),
      does: dice ? <b>{dice}</b> : null,
    };
  }
  if (card.kind === 'ft') {
    const f: Feature = ckRef(card.key);
    const cls = CLASS_ICON[featureClassId(f)];
    const src = costSource(f);
    const max = num(f.usesMax);
    const die = dieNow(f);
    const mode = f.toggle && f.on ? featMode(f)?.n : '';
    return {
      icon: cls ? gi(cls) : <LineIcon d={STAR} />,
      el: '',
      how: dot(
        mode,
        card.cond,
        src && src !== f
          ? `Costs ${costLabel(f)} ${src.title} · ${usesUnlimited(src) ? '∞' : usesLeft(src)} left`
          : null,
        f.step ? `${f.step.label} ${stepValue(f)}` : null,
        !card.cond && !(src && src !== f) && !f.step ? f.desc || null : null,
      ),
      does: (
        <>
          {die ? <b>{die}</b> : null}
          {f.toggle ? <span className={`bstate${f.on ? ' on' : ''}`}>{f.on ? 'On' : 'Off'}</span> : null}
          {usesUnlimited(f) ? (
            <b>∞</b>
          ) : max > 0 ? (
            <Left max={max} used={Math.min(num(f.usesUsed), max)} short={!!(die || f.toggle)} />
          ) : null}
        </>
      ),
    };
  }
  if (card.kind === 'it') {
    const e: Item = ckRef(card.key);
    const tracked = String(e.qty ?? '').trim() !== '';
    return {
      icon: eqIcon(e.type),
      el: '',
      how: dot(card.cond, (e.desc || '').split('\n')[0]),
      does: tracked ? <b>{`×${num(e.qty)}`}</b> : null,
    };
  }
  const cc: CustomCard = ckRef(card.key);
  const max = num(cc.usesMax);
  return {
    icon: <LineIcon d={QUILL} />,
    el: '',
    how: dot(card.cond, (cc.body || '').split('\n')[0]),
    does: max > 0 ? <Left max={max} used={Math.min(num(cc.usesUsed), max)} /> : null,
  };
}
