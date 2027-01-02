import { observer } from 'mobx-react-lite';
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scale } from '../../app/size';
import { KindBadge } from '../../components/badges';
import { slideMark } from '../../components/opening';
import { SPELLCASTING } from '../../data/classes-races';
import { spellClassOf, spellNeedsPrep } from '../../rules/casting';
import { spellCard } from '../../rules/cockpit';
import type { Kind } from '../../rules/describe';
import { ordinalLevel, toRoman } from '../../rules/spells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Spell } from '../../types';
import { num } from '../../util';
import { draw, isDry } from '../combat/board/board';
import { paint } from '../combat/board/cast/art';
import { warmUp } from '../combat/board/cast/cast';
import { castLook } from '../combat/board/cast/look';
import { face, spellDice, spellHow } from '../combat/board/face';
import { useUsedToast } from '../combat/usedToast';

// ---------- The spells as a deck of cards (new design) ----------
// A pile for every level, with its slots on it. The pile that was tapped is fanned out like a hand: slide along it and the
// card under the finger rises. A card is tapped to take it out and turn it over (flip.ts): its back is the card Combat draws (Drawn.tsx), and it is cast
// from there. What isn't prepared lies under the hand, and goes up and down by its mark or by dragging. Only for reading and
// preparing: Edit shows the book.

const EASE = 'cubic-bezier(.2,.75,.25,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rtl = () => document.documentElement.dir === 'rtl';
/** Closer together than this the cards of a fan can't be told apart: they lie in a row that is swiped. */
const TIGHT = 24;
/** Cards this far apart (of a card's width) are spread enough. */
const LOOSE = 0.9;

interface Held {
  sp: Spell;
  L: number;
  i: number;
  key: string;
}
const keyOf = (L: number, i: number) => `sp:${L}.${i}`;
/** Whether being prepared means anything for it. A Sorcerer's or Bard's spells are all in hand, unless the player ticks them. */
function prepares({ sp, L }: Pick<Held, 'sp' | 'L'>) {
  if (!L || !spellNeedsPrep(sp)) return false;
  const id = spellClassOf(sp);
  return !!(id && SPELLCASTING[id]?.prep) || S.spellLevels.some((lv, k) => k > 0 && lv.spells.some(x => x.prep));
}
/** The slots a level has and still has, pact slots of that level among them. */
function slotsAt(L: number) {
  const lv = S.spellLevels[L];
  const pact = S.pact && num(S.pact.total) && num(S.pact.lv) === L ? S.pact : null;
  const total = lv.total + num(pact?.total);
  return { total, left: Math.max(0, total - lv.used - num(pact?.used)) };
}

// ----- A card -----
const MARK = 'M7 4h10v16l-5-3.6L7 20z';
const Card = observer(
  ({ it, style, up, onMark }: { it: Held; style?: CSSProperties; up?: boolean; onMark: (it: Held) => void }) => {
    const { sp, L, i, key } = it;
    const card = spellCard(L, i);
    const f = face(card);
    const how = spellHow(card);
    const { dice, word } = spellDice(sp);
    const lands: ReactNode = how.save ? (
      <span>{`${how.save.label}${how.dc == null ? '' : ` DC ${how.dc}`}`}</span>
    ) : how.atk == null ? null : (
      <span>{`Attack ${how.atk < 0 ? '−' : '+'}${Math.abs(how.atk)}`}</span>
    );
    const held = !!sp.name && S.concentration?.name === sp.name;
    const can = prepares(it);
    const ready = !can || sp.prep;
    return (
      <div
        className={`dk-card${up ? ' up' : ''}${ready ? ' ready' : ''}${isDry(card) ? ' dry' : ''}${held ? ' held' : ''}${ui.ckOpenKey === key ? ' out' : ''}`}
        data-card={key}
        data-drag={can ? '' : undefined}
        style={{ ...style, ...paint(castLook(sp, L)) }}
      >
        <button type="button" className="dk-open" onClick={e => draw(key, card.type, e.currentTarget.parentElement)}>
          <span className="dk-art" aria-hidden="true" />
          <span className="dk-lv" aria-hidden="true">
            {L ? toRoman(L) : '✦'}
          </span>
          <span className="dk-ic" aria-hidden="true">
            {f.icon}
          </span>
          <span className="dk-plate">
            <span className="dk-name">{sp.name || 'Unnamed spell'}</span>
            <span className="dk-line">
              {dice || word ? <b>{dice || word}</b> : null}
              {lands}
            </span>
            <span className="dk-tags">
              {['action', 'bonus', 'reaction'].includes(card.type) ? <KindBadge kind={card.type as Kind} /> : null}
              {held ? (
                <span className="dk-tag on">Concentrating</span>
              ) : card.conc ? (
                <span className="dk-tag">Concentration</span>
              ) : null}
              {sp.ritual ? <span className="dk-tag">Ritual</span> : null}
            </span>
          </span>
        </button>
        {can ? (
          <button
            type="button"
            className="dk-mark"
            aria-pressed={!!sp.prep}
            aria-label={sp.prep ? 'Prepared' : 'Prepare'}
            title={sp.prep ? 'Prepared' : 'Prepare'}
            onClick={() => onMark(it)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={MARK} />
            </svg>
          </button>
        ) : null}
      </div>
    );
  },
);

// ----- Movement -----
const boxOf = (key: string) => document.querySelector<HTMLElement>(`.dk-card[data-card="${key}"]`);
/** From where it was to where it now lies: `translate` and `scale`, since a card in a fan is turned by its transform. */
function travel(el: HTMLElement, from: DOMRect, delay = 0) {
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate([{ translate: `${x}px ${y}px`, scale: `${Math.min(1.2, from.height / to.height)}`, zIndex: 40 }, {}], {
    duration: 420,
    delay,
    easing: EASE,
    fill: 'backwards',
  });
}
/** Prepared or not: the card goes to where it now belongs, and the others close up around it. */
function toggle(it: Held, from?: DOMRect) {
  const was = new Map(
    [...document.querySelectorAll<HTMLElement>('.dk-card[data-card]')].map(c => [
      c.dataset.card!,
      c.getBoundingClientRect(),
    ]),
  );
  if (from) was.set(it.key, from);
  it.sp.prep = !it.sp.prep;
  if (calm()) return;
  requestAnimationFrame(() => {
    for (const [key, box] of was) {
      const el = boxOf(key);
      if (el) travel(el, box);
    }
  });
}
/** A pile is dealt out from where it stands. */
function deal(pile: HTMLElement) {
  if (calm()) return;
  const from = pile.getBoundingClientRect();
  requestAnimationFrame(() => {
    for (const [i, c] of document.querySelectorAll<HTMLElement>('.dk-zone .dk-card').entries())
      travel(c, from, Math.min(i, 14) * 32);
  });
}

/** True while a card is carried: the page may not scroll under it. */
let carrying = false;
/**
 * A card that can be prepared is carried between the hand and the book. A mouse takes it at once; a finger holds it for a
 * moment first, since a swipe slides along the fan or scrolls the page.
 */
function carry(e: React.PointerEvent<HTMLElement>, find: (key: string) => Held | undefined) {
  const card = (e.target as Element).closest<HTMLElement>('.dk-card[data-drag]');
  if (!card || e.button || !e.isPrimary || (e.target as Element).closest('.dk-mark')) return;
  const id = e.pointerId;
  const [x0, y0] = [e.clientX, e.clientY];
  const touch = e.pointerType !== 'mouse';
  let ghost: HTMLElement | null = null;
  let over: HTMLElement | null = null;
  const home = card.closest<HTMLElement>('.dk-zone');
  const box = card.getBoundingClientRect();
  const [w, h] = [card.offsetWidth, card.offsetHeight];
  const place = (x: number, y: number) => {
    ghost!.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${Math.max(-8, Math.min(8, (x - x0) / 24))}deg) scale(1.06)`;
    const at = document.elementFromPoint(x, y)?.closest<HTMLElement>('.dk-zone') ?? null;
    if (at === over) return;
    over?.classList.remove('over');
    over = at && at !== home ? at : null;
    over?.classList.add('over');
  };
  const lift = (x: number, y: number) => {
    carrying = true;
    ghost = card.cloneNode(true) as HTMLElement;
    ghost.inert = true;
    ghost.removeAttribute('data-card');
    ghost.classList.add('dk-ghost');
    ghost.style.cssText += `;left:0;top:0;width:${w}px;height:${h}px`;
    document.body.append(ghost);
    card.classList.add('away');
    place(x, y);
  };
  const hold = touch ? setTimeout(() => lift(x0, y0), 260) : 0;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    if (ghost) return place(ev.clientX, ev.clientY);
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
    if (touch) done();
    else lift(ev.clientX, ev.clientY);
  };
  const done = () => {
    clearTimeout(hold);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', drop);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', key, true);
    carrying = false;
    card.classList.remove('away');
    over?.classList.remove('over');
    ghost?.remove();
  };
  const finish = (keep: boolean) => {
    const was = ghost?.getBoundingClientRect();
    const to = over;
    done();
    if (!was) return;
    // The click that ends a drag would turn the card over.
    const eat = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true), 0);
    const it = find(card.dataset.card!);
    if (keep && to && it) toggle(it, was);
    else if (!calm() && box.width) travel(card, was);
  };
  const drop = (ev: PointerEvent) => ev.pointerId === id && finish(true);
  const cancel = (ev: PointerEvent) => ev.pointerId === id && finish(false);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !ghost) return;
    ev.stopPropagation();
    finish(false);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
}

// ----- The hand -----
const Fan = observer(({ cards, onMark }: { cards: Held[]; onMark: (it: Held) => void }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [up, setUp] = useState(-1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    setWidth(el.clientWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = cards.length;
  useEffect(() => setUp(-1), [cards[0]?.L, n]);
  const by = scale();
  const room = width / by;
  const w = (room < 480 ? 126 : room < 800 ? 158 : 176) * by;
  const step = Math.min(w * LOOSE, (width - w * 1.5 - 20) / Math.max(1, n - 1));
  const row = step < TIGHT * by;
  const mid = (n - 1) / 2;
  const turn = Math.min(5, 30 / n);
  const dir = rtl() ? -1 : 1;
  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const x = (clientX - r.left - r.width / 2) * dir + mid * step + w / 2;
    return x < 0 || x > (n - 1) * step + w ? -1 : Math.min(n - 1, Math.floor(x / step));
  };
  const slide = (e: React.PointerEvent) => {
    if (!row && !carrying) setUp(at(e.clientX));
  };
  return (
    <div
      ref={box}
      className={`dk-fan${row ? ' row' : ''}`}
      style={{ '--w': `${w}px` } as CSSProperties}
      onPointerMove={slide}
      onPointerDown={slide}
      onPointerLeave={e => e.pointerType === 'mouse' && setUp(-1)}
    >
      {width
        ? cards.map((it, i) => {
            const k = (i - mid) * dir;
            // Its neighbours make room for the card that is raised.
            const aside =
              up < 0 || i === up ? 0 : Math.sign(i - up) * dir * Math.max(0, (w * 0.62 - step) / Math.abs(i - up));
            return (
              <Card
                key={it.key}
                it={it}
                onMark={onMark}
                up={i === up}
                style={
                  row
                    ? undefined
                    : {
                        zIndex: i === up ? 30 : i,
                        transform:
                          i === up
                            ? `translate(${k * step}px, -14px) scale(1.1)`
                            : `translate(${k * step + aside}px, ${Math.min(46, k * k * turn * 0.55)}px) rotate(${k * turn}deg)`,
                      }
                }
              />
            );
          })
        : null}
    </div>
  );
});

// ----- The piles -----
const Pile = observer(({ L, n, on }: { L: number; n: number; on: boolean }) => {
  const { total, left } = slotsAt(L);
  return (
    <button
      type="button"
      className={`dk-pile${on ? ' on' : ''}${total && !left ? ' dry' : ''}`}
      aria-pressed={on}
      data-pile={L}
      onClick={e => {
        if (ui.deckAt === L) return;
        ui.deckAt = L;
        deal(e.currentTarget.querySelector('.dk-back') ?? e.currentTarget);
      }}
    >
      <span className={`dk-back n${Math.min(3, n)}`} aria-hidden="true">
        <b>{L ? toRoman(L) : '✦'}</b>
      </span>
      <span className="dk-pname">{L ? `${ordinalLevel(L)} Level` : 'Cantrips'}</span>
      {total ? (
        <span className="dk-gems" role="img" aria-label={`${left}/${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <i key={i} className={i < left ? 'on' : undefined} />
          ))}
        </span>
      ) : null}
    </button>
  );
});

/** `shows` = the class whose spells are shown; `counts` = "Prepared 7/9" for each class that prepares. */
export const Deck = observer(({ shows, counts }: { shows: (sp: Spell) => boolean; counts: string[] }) => {
  useUsedToast();
  useEffect(warmUp, []);
  const table = useRef<HTMLDivElement>(null);
  // Safari decides on the first move whether the page scrolls, and only listens to what was there before the touch.
  useEffect(() => {
    const el = table.current;
    const still = (e: TouchEvent) => carrying && e.preventDefault();
    el?.addEventListener('touchmove', still, { passive: false });
    return () => el?.removeEventListener('touchmove', still);
  }, []);
  const levels = S.spellLevels.map((lv, L) =>
    lv.spells.flatMap((sp, i): Held[] => (shows(sp) ? [{ sp, L, i, key: keyOf(L, i) }] : [])),
  );
  const piles = levels.flatMap((list, L) => (list.length || slotsAt(L).total ? [L] : []));
  if (!levels.some(l => l.length))
    return <p className="spell-empty dk-none">Your spellbook is empty — unlock to add spells and set slot totals.</p>;
  // The pile on the table: the one chosen, while it is there; else the first with cards that take a slot.
  const at =
    ui.deckAt != null && piles.includes(ui.deckAt)
      ? ui.deckAt
      : (piles.find(L => L > 0 && levels[L].length) ?? piles.find(L => levels[L].length) ?? 0);
  const cards = levels[at];
  const can = cards.some(prepares);
  const hand = cards.filter(it => !prepares(it) || it.sp.prep);
  const book = cards.filter(it => prepares(it) && !it.sp.prep);
  const mark = (it: Held) => toggle(it);
  return (
    <div
      className="dk"
      ref={table}
      onPointerDown={e => carry(e, key => cards.find(it => it.key === key))}
      onContextMenu={e => carrying && e.preventDefault()}
      onDragStart={e => e.preventDefault()}
    >
      <div className="dk-piles" role="group" aria-label="Spell levels">
        {piles.map(L => (
          <Pile key={L} L={L} n={levels[L].length} on={L === at} />
        ))}
      </div>
      <section className="dk-zone dk-hand" aria-label="In hand">
        {hand.length ? (
          <Fan cards={hand} onMark={mark} />
        ) : (
          <p className="dk-empty">
            {cards.length
              ? 'Nothing of this level is prepared. Bring a card up from your book.'
              : 'No spells of this level. Its slots can cast lower spells stronger.'}
          </p>
        )}
      </section>
      {can ? (
        <section className="dk-zone dk-book" aria-label="In your book">
          <header>
            <h3>In your book</h3>
            {counts.map(c => (
              <span key={c}>{c}</span>
            ))}
          </header>
          {book.length ? (
            <div className="dk-rest">
              {book.map(it => (
                <Card key={it.key} it={it} onMark={mark} />
              ))}
            </div>
          ) : (
            <p className="dk-empty">All of them are prepared. Drag a card here to put it away.</p>
          )}
        </section>
      ) : null}
    </div>
  );
});

// ----- Book or deck -----
export const asDeck = () => S.spellsView === 'deck' && S.spellsLocked;
export const SpellsViewSwitch = observer(() => (
  <div className="fv-toggle" id="spellsViewToggle" role="group" aria-label="Show as">
    {(
      [
        ['book', 'Book'],
        ['deck', 'Deck'],
      ] as const
    ).map(([id, label]) => {
      const on = asDeck() === (id === 'deck');
      return (
        <button
          key={id}
          type="button"
          className={on ? 'on' : ''}
          aria-pressed={on}
          onClick={e => {
            slideMark(e.currentTarget.parentElement?.querySelector<HTMLElement>('.on'), e.currentTarget);
            if (on) return;
            S.spellsView = id;
            // The deck is for reading: editing is done in the book.
            if (id === 'deck') S.spellsLocked = true;
            requestAnimationFrame(() => {
              const pile = document.querySelector<HTMLElement>('.dk-pile.on .dk-back');
              if (pile) deal(pile);
            });
          }}
        >
          {label}
        </button>
      );
    })}
  </div>
));
