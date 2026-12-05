import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { CloseX, Modal, useFocusOnOpen } from '../components/common';
import { dialogOpen } from '../components/dialogs';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { inviteLink, type PartyCard, showCode } from './card';
import { joinTable, leaveTable, openTable, PARTY, partyAvailable, partyOrder } from './party';

// ---------- Party Table panel ----------
// Not at a table: open one, or join with a code / invite link. At a table: the ways in (link, code, QR) and one
// read-only card per member, updated live. Member names are the players' own text, so they sit in <bdi>.

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

const Pips = ({ left, total }: { left: number; total: number }) => (
  <span className="pt-pips" aria-hidden="true">
    {Array.from({ length: total }, (_, i) => (
      <i key={i} className={i < left ? 'on' : ''} />
    ))}
  </span>
);

function CardView({ card, pic, me }: { card: PartyCard; pic?: string; me: boolean }) {
  const hpPct = card.hpMax > 0 ? Math.max(0, Math.min(100, (card.hp / card.hpMax) * 100)) : 0;
  const down = card.hp <= 0 && card.hpMax > 0;
  return (
    <article className={`pt-card${me ? ' me' : ''}${down ? ' down' : ''}`}>
      <div className="pt-head">
        <span className="pt-pic" style={pic ? { backgroundImage: `url("${pic}")` } : undefined} aria-hidden="true">
          {pic ? null : (card.name[0] || '?').toUpperCase()}
        </span>
        <span className="pt-who">
          <b>
            <bdi>{card.name}</bdi>
          </b>
          <small>
            <bdi>{[card.cls, card.race].filter(Boolean).join(' · ')}</bdi>
          </small>
        </span>
        {card.insp ? (
          <span className="pt-insp" title="Inspiration">
            ★
          </span>
        ) : null}
        {card.enc ? <span className="pt-init" title="Initiative this encounter">{`⚔ ${card.enc.init}`}</span> : null}
      </div>
      <div className="pt-hp" title="Hit points">
        <span className="pt-hpbar">
          <span style={{ inlineSize: `${hpPct}%` }} />
        </span>
        <span className="pt-hpnum">
          {`${card.hp} / ${card.hpMax}`}
          {card.hpTemp ? <em>{` +${card.hpTemp}`}</em> : null}
        </span>
      </div>
      {card.form ? <div className="pt-form">{`🐾 ${card.form.n}: ${card.form.hp} / ${card.form.max} HP`}</div> : null}
      {down ? <div className="pt-death">{`Death saves: ${card.death[0]} ✓ · ${card.death[1]} ✗`}</div> : null}
      <dl className="pt-stats">
        <div>
          <dt>AC</dt>
          <dd>{card.ac}</dd>
        </div>
        <div>
          <dt>Init</dt>
          <dd>{card.init}</dd>
        </div>
        <div>
          <dt>Speed</dt>
          <dd>{card.speed.replace(/\s*ft\.?$/i, '') || '—'}</dd>
        </div>
        <div>
          <dt>Perc.</dt>
          <dd>{card.pp}</dd>
        </div>
        <div>
          <dt>Insight</dt>
          <dd>{card.pi}</dd>
        </div>
        <div>
          <dt>Invest.</dt>
          <dd>{card.pv}</dd>
        </div>
        {card.dc ? (
          <div>
            <dt>Spell DC</dt>
            <dd>{card.dc}</dd>
          </div>
        ) : null}
      </dl>
      {card.slots.length ? (
        <div className="pt-slots">
          {card.slots.map(([L, left, total]) => (
            <span key={L} className="pt-slot" title={`${ORD[L]} level: ${left} of ${total} left`}>
              <b>{ORD[L]}</b>
              <Pips left={left} total={total} />
            </span>
          ))}
        </div>
      ) : null}
      {card.conc || card.conds.length || card.active.length ? (
        <div className="pt-chips">
          {card.conc ? <span className="pt-chip conc">{`◎ ${card.conc}`}</span> : null}
          {card.active.map(a => (
            <span key={`a-${a}`} className="pt-chip on">
              {a}
            </span>
          ))}
          {card.conds.map(c => (
            <span key={`c-${c}`} className="pt-chip bad">
              {c}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}

const NotAtTable = observer(() => {
  const [code, setCode] = useState('');
  const inp = useFocusOnOpen<HTMLInputElement>(ui.party && !PARTY.pending);
  const name = (S.name || '').trim() || 'this character';
  if (PARTY.pending)
    return (
      <div className="pt-invite">
        <p>{`You were invited to table ${showCode(PARTY.pending)}.`}</p>
        <button type="button" className="icon-btn pt-primary" onClick={() => joinTable(PARTY.pending)}>
          {'⚔ Join as '}
          <bdi>{name}</bdi>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            PARTY.pending = '';
          }}
        >
          Not now
        </button>
        <p className="pt-hint">To bring a different hero, pick them in Characters first, then open the link again.</p>
      </div>
    );
  return (
    <div className="pt-start">
      <section>
        <h3>Start a table</h3>
        <p>Open a table for tonight’s session and send the others the link or the code.</p>
        <button type="button" className="icon-btn pt-primary" id="ptOpen" onClick={openTable}>
          ⚔ Open a table
        </button>
      </section>
      <section>
        <h3>Join a table</h3>
        <p>Type the code you were given, or paste the invite link.</p>
        <form
          className="pt-join"
          onSubmit={e => {
            e.preventDefault();
            if (joinTable(code)) setCode('');
          }}
        >
          <input
            ref={inp}
            id="ptCode"
            value={code}
            onChange={e => setCode(e.target.value)}
            placeholder="K7F-Q2M"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-label="Table code"
          />
          <button type="submit" className="icon-btn" id="ptJoin">
            Join
          </button>
        </form>
        <p className="pt-hint">
          On an iPhone or iPad with the binder on the home screen, type the code here: a scanned link opens Safari,
          which doesn’t have your characters.
        </p>
      </section>
    </div>
  );
});

const AtTable = observer(() => {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(PARTY.code);
  const list = partyOrder();
  const copy = () => {
    navigator.clipboard?.writeText(link).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      },
      () => {},
    );
  };
  return (
    <>
      <div className="pt-bar">
        <span className="pt-code" translate="no" title="Table code">
          {showCode(PARTY.code)}
        </span>
        <button type="button" className="icon-btn sm" id="ptCopy" onClick={copy}>
          {copied ? '✓ Copied' : '🔗 Copy invite link'}
        </button>
        {typeof navigator.share === 'function' ? (
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => navigator.share({ title: 'Join our table', url: link }).catch(() => {})}
          >
            ↗ Share
          </button>
        ) : null}
        <button type="button" className="icon-btn sm danger" id="ptLeave" onClick={leaveTable}>
          Leave table
        </button>
      </div>
      {list.length ? (
        <div className="pt-grid" id="ptGrid">
          {list.map(([id, m]) => (
            <CardView key={id} card={m.card} pic={m.pic} me={id === PARTY.me} />
          ))}
        </div>
      ) : (
        <p className="pt-hint">Waiting for the table…</p>
      )}
      {list.length === 1 ? <p className="pt-hint">Nobody else is here yet. Send them the link or the code.</p> : null}
    </>
  );
});

export const PartyPanel = observer(() => {
  const close = () => {
    ui.party = false;
  };
  if (!partyAvailable() && !PARTY.pending) return null;
  return (
    <Modal
      open={ui.party}
      onClose={() => {
        if (!dialogOpen()) close();
      }}
      className="modal party-modal"
      bgId="partyModal"
      labelledBy="partyTitle"
    >
      <CloseX onClick={close} label="Close the party table" />
      <h2 id="partyTitle">Party Table</h2>
      {!partyAvailable() ? (
        <p>The Party Table is not set up on this site yet.</p>
      ) : PARTY.status === 'on' ? (
        <AtTable />
      ) : PARTY.status === 'connecting' ? (
        <p className="pt-hint">{`Connecting to ${showCode(PARTY.code)}…`}</p>
      ) : (
        <NotAtTable />
      )}
      {PARTY.error ? (
        <p className="pt-error" role="alert">
          {PARTY.error}
        </p>
      ) : null}
    </Modal>
  );
});

/** The header's Table button: hidden on a build without a table service. */
export const PartyButton = observer(() => {
  if (!partyAvailable()) return null;
  const on = PARTY.status === 'on';
  const n = Object.keys(PARTY.members).length;
  return (
    <button
      className={`icon-btn${on ? ' pt-live' : ''}`}
      id="partyBtn"
      onClick={() => {
        ui.party = true;
      }}
      aria-label="Party table"
      title={on ? `At table ${showCode(PARTY.code)}` : 'Open or join a party table'}
    >
      {'⚔ '}
      <span className="btn-lbl">Table</span>
      {on ? <span className="pt-count">{n}</span> : null}
    </button>
  );
});
