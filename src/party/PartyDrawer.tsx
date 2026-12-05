import { observer } from 'mobx-react-lite';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../components/common';
import { ui } from '../store/ui';
import { type PartyCard, showCode } from './card';
import { CardView } from './PartyPanel';
import { openTable, PARTY, partyAvailable, partyOrder } from './party';

// ---------- Party drawer (bottom of Combat) ----------
// The party at a glance while you fight: a slim bar along the bottom with every player as a token — portrait in an
// HP ring, name, HP — always in view. Tap it or swipe it up and it rises into the full cards; swipe down, tap the
// grip or press Escape to lower it. Not at a table yet: the bar offers to open or join one. Lives under <body>
// (a fixed element inside an animated tab page would be positioned against that page).

/** How much of the drawer shows while lowered (grip + token row), in px — kept in step with --pdr-peek in CSS. */
const PEEK = 124;

function hpTone(c: PartyCard) {
  if (c.hpMax <= 0) return 'none';
  if (c.hp <= 0) return 'down';
  const r = c.hp / c.hpMax;
  return r > 0.5 ? 'ok' : r > 0.25 ? 'hurt' : 'low';
}

function Token({ card, pic, me }: { card: PartyCard; pic?: string; me: boolean }) {
  const pct = card.hpMax > 0 ? Math.max(0, Math.min(100, (card.hp / card.hpMax) * 100)) : 0;
  const tone = hpTone(card);
  const flags = card.conds.length + (card.conc ? 1 : 0);
  return (
    <div
      className={`pdr-token ${tone}${me ? ' me' : ''}`}
      title={[card.name, card.conc ? `◎ ${card.conc}` : '', ...card.conds].filter(Boolean).join(' · ')}
    >
      <span className="pdr-ring" style={{ '--pct': `${pct}%` } as CSSProperties}>
        <span className="pdr-pic" style={pic ? { backgroundImage: `url("${pic}")` } : undefined}>
          {pic ? null : (card.name[0] || '?').toUpperCase()}
        </span>
        {card.enc ? <span className="pdr-badge init">{card.enc.init}</span> : null}
        {flags ? <span className="pdr-badge flag">{card.conc && !card.conds.length ? '◎' : flags}</span> : null}
      </span>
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

const Peek = observer(({ list }: { list: ReturnType<typeof partyOrder> }) => {
  if (PARTY.status === 'connecting') return <p className="pdr-msg">{`Connecting to ${showCode(PARTY.code)}…`}</p>;
  if (PARTY.status !== 'on')
    return (
      <div className="pdr-off">
        <span className="pdr-msg">⚔ See your party’s HP and conditions here, live.</span>
        <button
          type="button"
          className="ck-tbtn"
          id="pdrOpen"
          onClick={e => {
            e.stopPropagation();
            openTable();
          }}
        >
          Open a table
        </button>
        <button
          type="button"
          className="ck-tbtn"
          id="pdrJoin"
          onClick={e => {
            e.stopPropagation();
            ui.party = true;
          }}
        >
          Join with a code
        </button>
      </div>
    );
  return (
    <div className="pdr-tokens" id="pdrTokens">
      {list.map(([id, m]) => (
        <Token key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
      ))}
      <button
        type="button"
        className="pdr-invite"
        onClick={e => {
          e.stopPropagation();
          ui.party = true;
        }}
        title="Invite link, code and QR"
      >
        <span>＋</span>
        <small>Invite</small>
      </button>
    </div>
  );
});

export const PartyDrawer = observer(() => {
  const show = ui.tab === 'combat' && partyAvailable();
  const open = show && ui.partyDrawer && PARTY.status === 'on';
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; moved: boolean } | null>(null);
  useEscape(open, () => {
    ui.partyDrawer = false;
  });
  // Leave room under the Combat page for the lowered drawer, so nothing hides behind it.
  useEffect(() => {
    document.body.classList.toggle('pdr-on', show);
    return () => document.body.classList.remove('pdr-on');
  }, [show]);
  useEffect(() => {
    document.body.classList.toggle('pdr-raised', open);
    return () => document.body.classList.remove('pdr-raised');
  }, [open]);
  if (!show) return null;
  const list = partyOrder(true);
  const at = PARTY.status === 'on';

  const onDown = (e: React.PointerEvent) => {
    // The cards scroll; only the grip and the token row move the drawer.
    const t = e.target as HTMLElement;
    if (!at || t.closest('.pdr-body') || t.closest('button:not(.pdr-grip)')) return;
    start.current = { y: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 6) s.moved = true;
    // Follow the finger, but never past fully open or fully lowered.
    if (s.moved) setDrag(open ? Math.max(0, dy) : Math.min(0, dy));
  };
  const onUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s) return;
    const dy = e.clientY - s.y;
    if (!s.moved) ui.partyDrawer = !open;
    else if (dy < -40) ui.partyDrawer = true;
    else if (dy > 40) ui.partyDrawer = false;
  };
  const style: CSSProperties | undefined =
    drag == null
      ? undefined
      : {
          transform: open ? `translateY(${drag}px)` : `translateY(calc(100% - ${PEEK}px + ${drag}px))`,
          transition: 'none',
        };

  return createPortal(
    <>
      {open ? (
        <div
          className="pdr-scrim"
          onClick={() => {
            ui.partyDrawer = false;
          }}
        />
      ) : null}
      <section
        className={`pdr${open ? ' open' : ''}${at ? ' at' : ''}`}
        id="partyDrawer"
        style={style}
        aria-label="Party"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          start.current = null;
          setDrag(null);
        }}
      >
        <button
          type="button"
          className="pdr-grip"
          aria-expanded={open}
          aria-label={open ? 'Lower the party drawer' : 'Raise the party drawer'}
          tabIndex={at ? 0 : -1}
          onClick={e => e.preventDefault()}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              ui.partyDrawer = !open;
            }
          }}
        >
          <span className="pdr-bar" />
          {at ? (
            <span className="pdr-title">
              {`Party · ${showCode(PARTY.code)}`}
              <small>{list.length === 1 ? '1 player' : `${list.length} players`}</small>
            </span>
          ) : null}
        </button>
        <Peek list={list} />
        {at ? (
          <div className="pdr-body">
            <div className="pt-grid">
              {list.map(([id, m]) => (
                <CardView key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </>,
    document.body,
  );
});
