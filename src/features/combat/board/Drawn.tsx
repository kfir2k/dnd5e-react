import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LineIcon, useEscape } from '../../../components/common';
import { Area, Field } from '../../../components/fields';
import { comesFrom, endLeaving, useFlyOut, useUnfold } from '../../../components/opening';
import { spellDetailView } from '../../../components/spellDetail';
import { RULES_DB } from '../../../data/rules';
import { splitMeta } from '../../../data/spells';
import { freeLabel, spellNeedsPrep } from '../../../rules/casting';
import {
  CK_TYPES,
  ckPlan,
  ckRef,
  cockpitCards,
  type GrantedAttack,
  spellCard,
  spellIsConc,
} from '../../../rules/cockpit';
import { featHasSide, featMode, usesUnlimited } from '../../../rules/effects';
import { costSource } from '../../../rules/features';
import { PACT_SLOT, slotLevelOf, slotPool } from '../../../rules/slots';
import { ordinalLevel, spellDmgAt, toRoman } from '../../../rules/spells';
import { dmgTextColor } from '../../../rules/weapons';
import { S } from '../../../store/state';
import { ui } from '../../../store/ui';
import type { CockpitCard, Feature, Item, Spell } from '../../../types';
import { fmt, num } from '../../../util';
import { toggleSideEffect } from '../../features/FeaturesPage';
import { switchFeature } from '../../features/switches';
import { atkCondBonusView, editAttack } from '../Attacks';
import {
  castFree,
  castWithSlot,
  consumeItem,
  deleteCustomCard,
  FeatSub,
  removeStep,
  setCustomUses,
  tapUse,
  toggleCardType,
  togglePin,
} from '../cards';
import { openTurnWizard } from '../TurnWizard';
import { Mark, Seal } from './art';
import { addStep, drawnFrom, HAND, isLane, justDo, LANES, MOVE, moveStep, slotsFor, useOne, using } from './board';
import { paint } from './cast/art';
import { CAST, canCast, cutCast, playCast } from './cast/cast';
import { castLook, heals } from './cast/look';
import { RECIPES } from './cast/recipes';
import { atkParts, face, MOVE_ICON, spellDice, spellHow } from './face';
import { flipHome, flipOut, placeOf } from './flip';

// ---------- A card drawn from the board ----------
// Tap a row and it turns over into its card: what it does in large, the one thing to press, then its text. Using it burns
// the card away and takes its part of the turn. Everything that is set rather than used (where it is listed, its
// condition, a pin) waits behind "Settings".

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const TYPE = Object.fromEntries(CK_TYPES);
const rule = (name: string) => RULES_DB.flatMap(s => s.items).find(([n]) => n === name)?.[1] ?? '';

interface NumProps {
  label: string;
  children: ReactNode;
  sub?: ReactNode;
  el?: string;
  /** Words rather than a number to roll: set smaller. */
  word?: boolean;
}
const Num = ({ label, children, sub, el, word }: NumProps) => (
  <div
    className={`dc-num${word ? ' word' : ''}`}
    style={el ? { '--el-data': el } : undefined}
    data-el={el ? '' : undefined}
  >
    <span>{label}</span>
    <b>{children}</b>
    {sub ? <small>{sub}</small> : null}
  </div>
);
/** Uses that can be corrected by hand: one tap changes one. */
const Pips = observer(({ o }: { o: { usesMax?: number; usesUsed?: number } }) => {
  const max = num(o.usesMax);
  return (
    <span className="pips">
      {Array.from({ length: max }, (_, k) => (
        <button
          key={k}
          type="button"
          className={`pip${k < num(o.usesUsed) ? ' used' : ''}`}
          aria-label={k < num(o.usesUsed) ? 'Get one back' : 'Spend one'}
          onClick={() => tapUse(o, k)}
        />
      ))}
    </span>
  );
});

/** Uses the card; a spell also says at which level it is cast. */
type Do = (fn: () => void, level?: number) => void;

const AttackBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const a = S.attacks[card.i];
  const { c, dice, more } = atkParts(card.i);
  const extra = atkCondBonusView(a);
  return (
    <>
      <div className="dc-nums">
        <Num label="To hit" sub={c.breakdown}>
          {c.bonus}
        </Num>
        <Num
          label="Damage"
          el={dmgTextColor(c.dmgType)}
          sub={
            <>
              {c.dmgType ? <i>{c.dmgType}</i> : null}
              {c.dmgBreakdown ? <span>{c.dmgBreakdown}</span> : null}
            </>
          }
        >
          {dice}
        </Num>
      </div>
      {more || extra.length ? (
        <p className="dc-more">
          {more ? <b>{more}</b> : null}
          {extra}
        </p>
      ) : null}
      <div className="dc-keys">
        <button
          type="button"
          className="bkey go"
          onClick={() =>
            go(() => {
              openTurnWizard([card.i]);
            })
          }
        >
          Roll this attack
        </button>
      </div>
      {(a.buffs || []).length ? (
        <div className="dc-buffs" role="group" aria-label="Buffs">
          {a.buffs.map((b, j) => (
            <button
              key={j}
              type="button"
              className={b.on ? 'on' : ''}
              aria-pressed={!!b.on}
              title={b.on ? 'Active this turn — tap to switch off' : 'Off — tap to switch on for this turn'}
              onClick={() => {
                b.on = !b.on;
              }}
            >
              <span>{b.name || b.n || 'Buff'}</span>
              <b>{[b.dice, num(b.flat) ? fmt(num(b.flat)) : ''].filter(Boolean).join(' ')}</b>
            </button>
          ))}
        </div>
      ) : null}
      {a.note ? (
        <p className="dc-text" dir="auto">
          {a.note}
        </p>
      ) : null}
    </>
  );
});

const SpellBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const sp: Spell = ckRef(card.key);
  const [cast, range, lasts] = splitMeta(sp.meta);
  const how = spellHow(card);
  const { dice, word } = spellDice(sp);
  const slots = slotsFor(card);
  const free = sp.free;
  const freeLeft = free ? (free.per === 'will' ? Infinity : Math.max(0, num(free.n) - num(free.used))) : 0;
  const other = card.conc && S.concentration && S.concentration.name !== sp.name ? S.concentration.name : '';
  const heal = heals(sp);
  return (
    <>
      <div className="dc-nums big">
        {how.atk == null ? null : <Num label="Spell Attack">{fmt(how.atk)}</Num>}
        {how.save && how.dc != null ? (
          <Num label="Save DC" sub={`${how.save.label}${how.save.half ? ' · half on success' : ''}`}>
            {how.dc}
          </Num>
        ) : null}
        {sp.dmg ? (
          <Num
            label={heal ? 'Healing' : 'Damage'}
            el={face(card).el}
            sub={dice && !(heal && /^heal/i.test(word)) ? word : ''}
          >
            {dice || word}
          </Num>
        ) : null}
      </div>
      <div className="dc-nums">
        <Num word label="Range">
          {range || '—'}
        </Num>
        <Num word label="Duration">
          {lasts || '—'}
        </Num>
        {how.timeFlag ? (
          <Num word label="Cast">
            {cast}
          </Num>
        ) : null}
      </div>
      {other ? (
        <p className="dc-warn">
          <span>Casting this ends your concentration on</span> <b>{other}</b>
        </p>
      ) : card.conc ? (
        <p className="dc-more">Needs concentration</p>
      ) : null}
      <div className="dc-keys">
        {card.L === 0 ? (
          <button
            type="button"
            className="bkey go"
            onClick={() => go(() => justDo(sp.name, spellIsConc(sp), 'Cast'), 0)}
          >
            Cast
          </button>
        ) : null}
        {free ? (
          <button
            type="button"
            className="bkey go"
            disabled={freeLeft <= 0}
            onClick={() => go(() => castFree(card), num(free.lv) || card.L)}
          >
            <span>{freeLabel(free)}</span>
            {free.per === 'will' ? null : <small>{`${freeLeft} left`}</small>}
          </button>
        ) : null}
        {slots.map((k, i) => {
          const lv = slotLevelOf(k);
          const left = slotPool(k)!.total - slotPool(k)!.used;
          const deals = spellDmgAt(sp, lv).split(' ')[0];
          return (
            <button
              key={k}
              type="button"
              className={`bkey slot${i || free ? '' : ' go'}${k === PACT_SLOT ? ' pact' : ''}`}
              title={
                k === PACT_SLOT
                  ? `Spend one pact slot (${ordinalLevel(lv)} level)`
                  : `Spend one ${ordinalLevel(k)}-level slot`
              }
              onClick={() => go(() => castWithSlot(card, k), lv)}
            >
              <span>{i || free ? toRoman(lv) : 'Cast'}</span>
              {i || free ? null : <span className="dc-lv">{toRoman(lv)}</span>}
              {deals ? <span className="dc-deals">{deals}</span> : null}
              <small>{`${left} left`}</small>
            </button>
          );
        })}
        {card.L && !slots.length && !free ? (
          <p className="dc-more">{`No free slots of ${ordinalLevel(card.L)}+`}</p>
        ) : null}
      </div>
      {slots.length > 1 ? <p className="dc-hint">A larger numeral spends a higher slot.</p> : null}
      {sp.desc ? <p className="dc-text">{sp.desc}</p> : null}
      <div className="dc-facts">{spellDetailView(sp.name, card.L)}</div>
    </>
  );
});

const FeatureBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const i = card.gi;
  const f: Feature = ckRef(card.key);
  const mode = featMode(f);
  const max = num(f.usesMax);
  const left = Math.max(0, max - num(f.usesUsed));
  // It counts uses but names no cost: a use is simply one of them.
  const plain = !f.toggle && max > 0 && !costSource(f) && !f.slotDice && !f.slotRecover && !f.slotConvert && !f.step;
  return (
    <>
      <div className="dc-keys">
        {f.toggle ? (
          <button
            type="button"
            role="switch"
            aria-checked={!!f.on}
            className={`bkey${f.on ? '' : ' go'}`}
            onClick={() => (f.on ? switchFeature(i) : go(() => switchFeature(i)))}
          >
            {f.on ? 'Switch off' : 'Switch on'}
          </button>
        ) : null}
        {plain ? (
          <button type="button" className="bkey go" disabled={!left} onClick={() => go(() => useOne(i))}>
            <span>Use</span>
            <small>{`${left} left`}</small>
          </button>
        ) : null}
        <div className="dc-feat">
          <FeatSub f={f} gi={i} run={go} />
        </div>
      </div>
      {f.toggle && featHasSide(f) ? (
        <button
          type="button"
          role="switch"
          aria-checked={!f.sideOff}
          className="dc-side"
          onClick={e => toggleSideEffect(e, i)}
        >
          {f.sideOff ? 'Side effect ignored' : 'Side effect counts'}
        </button>
      ) : null}
      {f.desc ? <p className="dc-text">{f.desc}</p> : null}
      {mode?.d ? (
        <p className="dc-text">
          <b>{mode.n}</b> <span>{mode.d}</span>
        </p>
      ) : null}
      {max > 0 || usesUnlimited(f) ? (
        <p className="dc-more">
          {usesUnlimited(f) ? 'Unlimited uses.' : `Recharges on a ${f.usesPer === 'long' ? 'long' : 'short'} rest.`}
        </p>
      ) : null}
    </>
  );
});

const ItemBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const e: Item = ckRef(card.key);
  const tracked = String(e.qty ?? '').trim() !== '';
  const q = num(e.qty);
  return (
    <>
      <div className="dc-keys">
        <button
          type="button"
          className="bkey go"
          disabled={tracked && q <= 0}
          onClick={() => go(() => consumeItem(card.i))}
        >
          <span>Use</span>
          {tracked ? <small>{`${q} left`}</small> : null}
        </button>
      </div>
      {tracked && q <= 0 ? <p className="dc-more">None left — restock on the Inventory tab.</p> : null}
      {e.desc ? <p className="dc-text">{e.desc}</p> : null}
    </>
  );
});

const OwnBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const cc = S.customCards[card.i];
  const max = num(cc.usesMax);
  const left = Math.max(0, max - num(cc.usesUsed));
  return (
    <>
      <div className="dc-keys">
        <button
          type="button"
          className="bkey go"
          disabled={max > 0 && !left}
          onClick={() =>
            go(() => {
              if (max > 0) cc.usesUsed = num(cc.usesUsed) + 1;
              justDo(cc.title || 'Custom', false, 'Used');
            })
          }
        >
          <span>Use</span>
          {max > 0 ? <small>{`${left} left`}</small> : null}
        </button>
        {max > 0 ? <Pips o={cc} /> : null}
      </div>
      {cc.body ? (
        <p className="dc-text" dir="auto">
          {cc.body}
        </p>
      ) : null}
    </>
  );
});

const GrantedBody = observer(({ card, go }: { card: CockpitCard; go: Do }) => {
  const v: GrantedAttack | null = ckRef(card.key);
  if (!v) return null;
  return (
    <>
      <div className="dc-nums">
        <Num label="To hit">{fmt(v.hit)}</Num>
        <Num label="Damage" el={dmgTextColor(v.type)} sub={v.type}>
          {v.dmg}
        </Num>
        {v.reach ? (
          <Num word label="Range">
            {v.reach}
          </Num>
        ) : null}
      </div>
      <div className="dc-keys">
        <button type="button" className="bkey go" onClick={() => go(() => justDo(v.name, false, 'Used'))}>
          Use
        </button>
      </div>
      <p className="dc-more">
        <span>{v.form ? 'Beast form' : 'From'}</span> <b>{v.src}</b>
      </p>
      {v.note ? <p className="dc-text">{v.note}</p> : null}
    </>
  );
});

const BODY: Record<string, React.ComponentType<{ card: CockpitCard; go: Do }>> = {
  atk: AttackBody,
  sp: SpellBody,
  ft: FeatureBody,
  it: ItemBody,
  cc: OwnBody,
  va: GrantedBody,
};

/** Set once and left alone: the lanes it stands in, when it applies, and for a card of one's own, everything. */
const CardSettings = observer(({ card, box }: { card: CockpitCard; box: React.Ref<HTMLDivElement> }) => {
  const o = ckRef(card.key);
  if (!o || card.kind === 'va') return null;
  const own = card.kind === 'cc' ? S.customCards[card.i] : null;
  return (
    <div ref={box} className="dc-set">
      {own ? (
        <>
          <Field
            type="text"
            aria-label="Card name"
            placeholder="Card name"
            value={own.title}
            onText={v => {
              own.title = v;
            }}
          />
          <Area
            aria-label="What it does"
            placeholder="Anything — a maneuver, an item, a pact boon..."
            value={own.body || ''}
            onText={v => {
              own.body = v;
            }}
          />
          <label className="dc-uses">
            <span>Uses</span>
            <Field
              type="number"
              min="0"
              title="0 = not tracked"
              value={num(own.usesMax)}
              onText={v => setCustomUses(own, v)}
            />
          </label>
        </>
      ) : null}
      <div className="dc-types" role="group" aria-label="Shows under:">
        <span>Shows under:</span>
        {CK_TYPES.map(([v, l]) => (
          <button
            key={v}
            type="button"
            className={`ln-${v}${card.types.includes(v) ? ' on' : ''}`}
            aria-pressed={card.types.includes(v)}
            onClick={() => toggleCardType(card, v)}
          >
            {l}
          </button>
        ))}
      </div>
      <Field
        type="text"
        aria-label="Condition"
        placeholder="Condition — e.g. first turn of combat, once per turn"
        value={o.cond || ''}
        onText={v => {
          o.cond = v;
        }}
      />
      {own ? (
        <button type="button" className="bkey dc-del" onClick={() => deleteCustomCard(card.i)}>
          Delete card
        </button>
      ) : null}
    </div>
  );
});

/** The card is a step of the plan: what this step is, a note to oneself, what was rolled, and its place. */
const StepPart = observer(({ at, card, close }: { at: number; card?: CockpitCard; close: () => void }) => {
  const steps = ckPlan().steps;
  const p = steps[at];
  if (!p) return null;
  const type = p.type || card?.type;
  const a = card?.kind === 'atk' ? S.attacks[card.i] : null;
  const total = a ? atkParts(card!.i).c.finalDamage : null;
  const go = (to: number) => {
    moveStep(at, to);
    HAND.step = to;
  };
  return (
    <section className="dc-step">
      <h3>{`Step ${at + 1} of ${steps.length}`}</h3>
      <div className="dc-types" role="group" aria-label="This step is">
        <span>This step is</span>
        {CK_TYPES.map(([v, l]) => (
          <button
            key={v}
            type="button"
            className={`ln-${v}${type === v ? ' on' : ''}`}
            aria-pressed={type === v}
            onClick={() => {
              p.type = v;
              HAND.as = v;
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <Field
        type="text"
        aria-label="Quick note…"
        placeholder="Quick note…"
        value={p.note || ''}
        onText={v => {
          p.note = v;
        }}
      />
      {a ? (
        <label className="dc-uses">
          <span>Roll</span>
          <Field
            type="number"
            placeholder={atkParts(card!.i).c.die || 'roll'}
            title="What the damage dice showed — total adds your modifiers and active buffs"
            value={a.rolled}
            onText={v => {
              a.rolled = v;
            }}
          />
          <b>{total == null ? '—' : `= ${total}`}</b>
        </label>
      ) : null}
      <div className="dc-foot">
        <button type="button" disabled={at < 1} onClick={() => go(at - 1)}>
          Move earlier
        </button>
        <button type="button" disabled={at >= steps.length - 1} onClick={() => go(at + 1)}>
          Move later
        </button>
        <button
          type="button"
          onClick={() => {
            close();
            removeStep(at);
          }}
        >
          Remove step
        </button>
      </div>
    </section>
  );
});

const Kind = ({ card }: { card: CockpitCard }) => {
  if (card.kind === 'sp') return <span>{card.L ? `${ordinalLevel(card.L)} Level` : 'Cantrip'}</span>;
  if (card.kind === 'atk' || card.kind === 'va') return <span>Weapon</span>;
  if (card.kind === 'ft') return <span>{card.isFeat ? 'Feat' : 'Feature'}</span>;
  return <span>{card.kind === 'it' ? 'Item' : 'Custom card'}</span>;
};

/** Combat leaves out what isn't prepared; the deck on the Spells tab shows it too. */
function unprepared(key: string) {
  const [, L, i] = /^sp:(\d+)\.(\d+)$/.exec(key) ?? [];
  return ui.tab === 'spells' && L && S.spellLevels[+L]?.spells[+i] ? spellCard(+L, +i) : undefined;
}

export const DrawnCard = observer(() => {
  const key = ui.ckOpenKey;
  const step = HAND.step;
  const move = key?.startsWith(MOVE) ? key.slice(MOVE.length) : '';
  const card = key && !move ? (cockpitCards().find(x => x.key === key) ?? unprepared(key)) : undefined;
  const gone = key && step != null && !card && !move ? ckPlan().steps[step]?.name : '';
  const open = !!(card || move || gone);
  // It flies out below, by its key: one card can follow another.
  const box = useFlyOut<HTMLDivElement>(open, el => {
    if (drawnFrom) comesFrom(el, drawnFrom);
  });
  /** Used: it burns away, or the stage turns it into its spell. */
  const [burning, setBurning] = useState<'' | 'burn' | 'cast'>('');
  /** Where on the screen it was last pressed: a spell starts there. */
  const tap = useRef({ x: 0, y: 0 });
  const [set, setSet] = useState(false);
  const [setBox, setHere] = useUnfold<HTMLDivElement>(set);
  const back = useRef<Element | null>(null);
  /** A card of the spell deck: this is its back, painted like its front (flip.ts). */
  const painted = card?.kind === 'sp' && ui.tab === 'spells';
  const gold = painted && !!card.L && !!S.spellLevels[card.L].spells[card.i]?.prep && spellNeedsPrep(ckRef(card.key));
  const going = useRef(false);
  const shut = () => {
    // It lies in the hand again at once: it doesn't also fly there.
    if (painted && box.current) box.current.inert = true;
    going.current = false;
    ui.ckOpenKey = null;
    HAND.step = null;
  };
  /** A card of the deck turns back and goes to its place first. */
  const close = () => {
    const place = painted && key ? placeOf(key) : null;
    if (going.current) return;
    if (!place || !box.current || burning || calm()) return shut();
    going.current = true;
    flipHome(box.current, place, () => ui.ckOpenKey === key && shut());
  };
  /** It was cast: the same card is in the hand again. */
  const used = () => {
    const place = painted && key ? placeOf(key) : null;
    shut();
    place?.animate([{ opacity: 0, translate: '0 30px' }, {}], {
      duration: 420,
      delay: 500,
      easing: 'ease-out',
      fill: 'backwards',
    });
  };
  useEscape(open, shut);

  // Out of its own row, turning over as it comes.
  useLayoutEffect(() => {
    setBurning('');
    const el = box.current;
    if (!open || !el) return;
    cutCast();
    endLeaving();
    back.current = document.activeElement;
    el.focus({ preventScroll: true });
    going.current = false;
    const from = drawnFrom;
    const place = painted && key ? placeOf(key) : null;
    if (place && !calm()) flipOut(el, place);
    else if (from && !calm()) {
      const to = el.getBoundingClientRect();
      const x = from.left + from.width / 2 - (to.left + to.width / 2);
      const y = from.top + from.height / 2 - (to.top + to.height / 2);
      const s = Math.max(0.2, Math.min(0.7, from.width / to.width));
      el.animate(
        [
          { transform: `perspective(1400px) translate(${x}px,${y}px) scale(${s}) rotateY(-82deg)`, opacity: 0.4 },
          { transform: 'perspective(1400px) translate(0,0) scale(1.02) rotateY(9deg)', opacity: 1, offset: 0.75 },
          { transform: 'perspective(1400px)', opacity: 1 },
        ],
        { duration: 430, easing: 'cubic-bezier(.2,.75,.25,1)' },
      );
    }
    return () => {
      if (back.current instanceof HTMLElement && back.current.isConnected) back.current.focus({ preventScroll: true });
    };
  }, [open, key]);
  // A new card starts with its settings closed, unless it is still blank.
  useEffect(() => {
    setSet(card?.kind === 'cc' && !S.customCards[card.i]?.title && !S.customCards[card.i]?.body);
  }, [key]);
  useEffect(() => {
    if (!burning) return;
    // The stage closes it itself, sooner: this is for a page that was hidden meanwhile.
    const t = setTimeout(used, burning === 'cast' ? 1400 : 640);
    return () => clearTimeout(t);
  }, [burning]);

  if (!open) return null;
  const lanes = card ? card.types.filter(isLane) : [];
  const as = move ? HAND.as : lanes.includes(HAND.as as never) || step != null ? HAND.as : (card?.type ?? '');
  const f = card ? face(card) : null;
  const go: Do = (fn, level) => {
    if (burning) return;
    const look = card?.kind === 'sp' && level != null && canCast() ? castLook(ckRef(card.key), level) : null;
    const fresh = !ui.spentTurn.has(as);
    CAST.staged = !!look;
    try {
      using(as, fn);
    } finally {
      CAST.staged = false;
    }
    // A question or another window took over: this card makes room for it at once.
    if (calm() || ui.turnWiz || ui.spendPick || ui.modePick != null || ui.formPick != null) shut();
    else if (look && box.current) {
      setBurning('cast');
      if (fresh) HAND.aloft = as;
      playCast({
        look: RECIPES[look.kind],
        level: look.level,
        card: box.current,
        tap: tap.current,
        gone: () => {
          if (ui.ckOpenKey === key) used();
        },
        over: () => {
          if (HAND.aloft === as) HAND.aloft = '';
        },
      });
    } else setBurning('burn');
  };
  const Body = card ? BODY[card.kind] : null;
  const name = card?.name || move || gone || '';
  return createPortal(
    <div className={`dc-veil${burning ? ' burning' : ''}`} onClick={e => e.target === e.currentTarget && close()}>
      <div
        ref={box}
        className={`dcard ln-${as || 'other'}${burning ? ` ${burning}` : ''}${painted ? ` painted${gold ? ' ready' : ''}` : ''}`}
        id="drawnCard"
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        inert={!!burning}
        onClickCapture={e => {
          // Pressed with a key it has no place of its own: the middle of the button, then.
          const b = (e.target as Element).getBoundingClientRect();
          tap.current = e.detail
            ? { x: e.clientX, y: e.clientY }
            : { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        }}
        style={painted ? paint(castLook(ckRef(card.key), card.L)) : f?.el ? { '--el-data': f.el } : undefined}
        data-el={f?.el ? '' : undefined}
      >
        <button type="button" className="dc-x" onClick={close} aria-label="Close">
          ✕
        </button>
        <div className="dc-in">
          <header>
            <div className="dc-art" aria-hidden="true">
              <Seal name={name} level={card?.kind === 'sp' ? card.L : 0} />
              <span className="dc-ic">{f?.icon ?? <LineIcon d={MOVE_ICON} />}</span>
            </div>
            <h2>{name}</h2>
            <p className="dc-kind">
              {card ? (
                <Kind card={card} />
              ) : (
                <span>{move ? 'Anyone can do this' : 'Its card was removed from the sheet.'}</span>
              )}
              {lanes.length < 2 && as ? (
                <span className="dc-as">
                  <Mark kind={as} />
                  {TYPE[as] || 'Other'}
                </span>
              ) : null}
            </p>
            {/* It fits more than one part of the turn: say which one it takes now. */}
            {lanes.length > 1 && step == null ? (
              <div className="dc-pick" role="group" aria-label="Use it as">
                {LANES.filter(l => lanes.includes(l)).map(l => (
                  <button
                    key={l}
                    type="button"
                    className={`ln-${l}${as === l ? ' on' : ''}`}
                    aria-pressed={as === l}
                    onClick={() => {
                      HAND.as = l;
                    }}
                  >
                    <Mark kind={l} />
                    <span>{TYPE[l]}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </header>
          {card?.cond ? (
            <p className="dc-when">
              <span>When</span> <b>{card.cond}</b>
            </p>
          ) : null}
          {Body && card ? <Body card={card} go={go} /> : null}
          {move ? (
            <>
              <div className="dc-keys">
                <button type="button" className="bkey go" onClick={() => go(() => justDo(move, false, 'Done'))}>
                  Do it
                </button>
              </div>
              <p className="dc-text">{rule(move)}</p>
            </>
          ) : null}
          {step != null ? <StepPart at={step} card={card} close={close} /> : null}
          {card && step == null ? (
            <div className="dc-foot">
              <button
                type="button"
                onClick={() => {
                  addStep(card, as);
                  close();
                }}
              >
                Add to the plan
              </button>
              <button
                type="button"
                aria-pressed={card.pin}
                className={card.pin ? 'on' : ''}
                onClick={() => togglePin(card.key)}
              >
                {card.pin ? 'Unpin' : 'Pin to top'}
              </button>
              {card.kind === 'atk' ? (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    editAttack(card.i);
                  }}
                >
                  Edit weapon
                </button>
              ) : null}
              {card.kind === 'va' ? null : (
                <button type="button" aria-expanded={set} className={set ? 'on' : ''} onClick={() => setSet(!set)}>
                  Settings
                </button>
              )}
            </div>
          ) : null}
          {card && setHere && step == null ? <CardSettings card={card} box={setBox} /> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
});
