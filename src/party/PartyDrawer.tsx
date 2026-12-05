import { observer } from 'mobx-react-lite';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../components/common';
import { ui } from '../store/ui';
import { type PartyCard, showCode } from './card';
import { CardView } from './PartyPanel';
import { PARTY, partyAvailable, partyOrder } from './party';

// ---------- Party drawer (bottom of Combat) ----------
// Lowered, the party is a small floating pill in the bottom corner of Combat (where a line starts): each player a little portrait in an HP ring
// with their HP beside it, so it costs almost no screen. Tap the pill or swipe it up and a sheet slides up with
// every player's full card; swipe the sheet down, tap outside it or press Escape to lower it again. Not at a table,
// the pill just reads "⚔ Party" and opens the Party Table panel. Lives under <body> (a fixed element inside an
// animated tab page would be positioned against that page).

function hpTone(c: PartyCard) {
  if (c.hpMax <= 0) return 'none';
  if (c.hp <= 0) return 'down';
  const r = c.hp / c.hpMax;
  return r > 0.5 ? 'ok' : r > 0.25 ? 'hurt' : 'low';
}
const hpPct = (c: PartyCard) => (c.hpMax > 0 ? Math.max(0, Math.min(100, (c.hp / c.hpMax) * 100)) : 0);

/** A portrait in a ring that empties as HP falls; `badges` adds initiative and a concentration/condition mark. */
function Ring({ card, pic, size, badges }: { card: PartyCard; pic?: string; size: 'sm' | 'lg'; badges?: boolean }) {
  const flags = card.conds.length + (card.conc ? 1 : 0);
  return (
    <span className={`pdr-ring ${size}`} style={{ '--pct': `${hpPct(card)}%` } as CSSProperties}>
      <span className="pdr-pic" style={pic ? { backgroundImage: `url("${pic}")` } : undefined}>
        {pic ? null : (card.name[0] || '?').toUpperCase()}
      </span>
      {badges && card.enc ? <span className="pdr-badge init">{card.enc.init}</span> : null}
      {badges && flags ? <span className="pdr-badge flag">{card.conc && !card.conds.length ? '◎' : flags}</span> : null}
    </span>
  );
}

const tip = (c: PartyCard) =>
  [c.name, `${c.hp}/${c.hpMax}`, c.conc ? `◎ ${c.conc}` : '', ...c.conds].filter(Boolean).join(' · ');

/** One player in the lowered pill: a small ring and the HP number. */
function Chip({ card, pic, me }: { card: PartyCard; pic?: string; me: boolean }) {
  const flagged = !!card.conc || card.conds.length > 0;
  return (
    <span className={`pdr-chip ${hpTone(card)}${me ? ' me' : ''}`} title={tip(card)}>
      <Ring card={card} pic={pic} size="sm" />
      <span className="pdr-chip-hp">{`${card.hp}`}</span>
      {flagged ? <i className="pdr-dot" aria-hidden="true" /> : null}
    </span>
  );
}

/** One player in the raised sheet's top row: a bigger ring, name and HP. */
function Token({ card, pic, me }: { card: PartyCard; pic?: string; me: boolean }) {
  return (
    <div className={`pdr-token ${hpTone(card)}${me ? ' me' : ''}`} title={tip(card)}>
      <Ring card={card} pic={pic} size="lg" badges />
      <span className="pdr-name">
        <bdi>{card.name}</bdi>
      </span>
      <span className="pdr-hp">
        {`${card.hp}/${card.hpMax}`}
        {card.hpTemp ? <em>{`+${card.hpTemp}`}</em> : null}
      </span>
    </div>
  );
}

/** Follows a vertical swipe on an element: `onEnd(dy)` with the distance, or null for a tap. */
function useSwipe(onEnd: (dy: number | null) => void, clamp: (dy: number) => number) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; moved: boolean } | null>(null);
  return {
    drag,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        start.current = { y: e.clientY, moved: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (!s) return;
        const dy = e.clientY - s.y;
        if (Math.abs(dy) > 6) s.moved = true;
        if (s.moved) setDrag(clamp(dy));
      },
      onPointerUp: (e: React.PointerEvent) => {
        const s = start.current;
        start.current = null;
        setDrag(null);
        if (s) onEnd(s.moved ? e.clientY - s.y : null);
      },
      onPointerCancel: () => {
        start.current = null;
        setDrag(null);
      },
    },
  };
}

export const PartyDrawer = observer(() => {
  const show = ui.tab === 'combat' && partyAvailable();
  const at = PARTY.status === 'on';
  const open = show && at && ui.partyDrawer;
  const raise = (v: boolean) => {
    ui.partyDrawer = v;
  };
  useEscape(open, () => raise(false));
  // The pill floats over the page: leave a little room under Combat so the last row can scroll clear of it.
  useEffect(() => {
    document.body.classList.toggle('pdr-on', show);
    return () => document.body.classList.remove('pdr-on');
  }, [show]);
  useEffect(() => {
    document.body.classList.toggle('pdr-raised', open);
    return () => document.body.classList.remove('pdr-raised');
  }, [open]);
  // The pill: a tap or a swipe up raises the sheet (or, off a table, opens the Party Table panel).
  const pill = useSwipe(
    dy => {
      if (!at) ui.party = true;
      else if (dy == null || dy < -20) raise(true);
    },
    dy => Math.min(0, Math.max(-60, dy)),
  );
  // The sheet's grip: a tap or a swipe down lowers it; the sheet follows the finger on the way.
  const sheet = useSwipe(
    dy => {
      if (dy == null || dy > 70) raise(false);
    },
    dy => Math.max(0, dy),
  );
  if (!show) return null;
  const list = partyOrder(true);

  return createPortal(
    <>
      {!open ? (
        <div
          className={`pdr-pill${at ? ' at' : ''}`}
          id="partyPill"
          role="button"
          tabIndex={0}
          aria-label={at ? 'Show the party' : 'Party table'}
          style={pill.drag ? { transform: `translateY(${pill.drag}px)` } : undefined}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (at) raise(true);
              else ui.party = true;
            }
          }}
          {...pill.handlers}
        >
          {at ? (
            <>
              {list.map(([id, m]) => (
                <Chip key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
              ))}
              <span className="pdr-pill-up" aria-hidden="true">
                ⌃
              </span>
            </>
          ) : PARTY.status === 'connecting' ? (
            <span className="pdr-pill-txt">{`Connecting to ${showCode(PARTY.code)}…`}</span>
          ) : (
            <span className="pdr-pill-txt">⚔ Party</span>
          )}
        </div>
      ) : null}
      {at ? (
        <>
          {open ? <div className="pdr-scrim" onClick={() => raise(false)} /> : null}
          <section
            className={`pdr${open ? ' open' : ''}`}
            id="partyDrawer"
            aria-label="Party"
            aria-hidden={!open}
            style={sheet.drag ? { transform: `translateY(${sheet.drag}px)`, transition: 'none' } : undefined}
          >
            <div className="pdr-grip" {...sheet.handlers}>
              <span className="pdr-bar" />
              <span className="pdr-title">
                {`Party · ${showCode(PARTY.code)}`}
                <small>{list.length === 1 ? '1 player' : `${list.length} players`}</small>
              </span>
              <button
                type="button"
                className="ck-tbtn pdr-invite-btn"
                onPointerDown={e => e.stopPropagation()}
                onClick={() => {
                  ui.party = true;
                }}
                title="Invite link, code and QR"
              >
                ＋ Invite
              </button>
              <button
                type="button"
                className="close-x"
                aria-label="Lower the party drawer"
                onPointerDown={e => e.stopPropagation()}
                onClick={() => raise(false)}
              >
                ✕
              </button>
            </div>
            <div className="pdr-tokens" id="pdrTokens">
              {list.map(([id, m]) => (
                <Token key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
              ))}
            </div>
            <div className="pdr-body">
              <div className="pt-grid">
                {list.map(([id, m]) => (
                  <CardView key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
                ))}
              </div>
            </div>
          </section>
        </>
      ) : null}
    </>,
    document.body,
  );
});
