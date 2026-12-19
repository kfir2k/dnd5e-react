import { observer } from 'mobx-react-lite';
import { gi } from '../../components/common';
import { type PartyCard, showCode } from '../../party/card';
import { Invite, TableStart } from '../../party/PartyPanel';
import { joinTable, PARTY, partyAvailable, retryTable } from '../../party/party';
import { S } from '../../store/state';
import { type Combatant, removeCombatant } from './fight';
import { addMember, isLive, memberMore, setAbsent, waiting } from './link';
import { DmWindow, Menu, Nm, view } from './parts';
import { Ic, Mod, type StatIcon } from './StatBlock';
import { DM } from './store';

// ---------- The party, as the DM sees it ----------

const AB = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
/** Everything a player shares, with "?" for what they don't. Only to read. */
export const PlayerCard = observer(({ c }: { c: Combatant }) => {
  const card = c.card;
  if (!card) return null;
  const more = memberMore(c);
  const stat = (l: string, v: string | number | null, k?: StatIcon) => (
    <div>
      <dt>
        {k ? <Ic k={k} /> : null}
        <span>{l}</span>
      </dt>
      <dd className={v === '' || v == null ? 'dm-unk' : 'dm-ltr'}>{v === '' || v == null ? '?' : v}</dd>
    </div>
  );
  return (
    <div className="dm-card" id="dmCard">
      <p className="dm-sub">
        <bdi translate="no">{[card.cls, card.race].filter(Boolean).join(' · ') || '—'}</bdi>
        {c.member && !isLive(c) ? <span className="dm-flag bad">Out of date</span> : null}
      </p>
      <dl>
        {stat('AC', card.ac || null, 'ac')}
        {stat('Initiative', card.init)}
        {stat('Speed', card.speed, 'speed')}
        {stat('Perception', card.pp || null, 'senses')}
        {stat('Insight', card.pi || null)}
        {stat('Investigation', card.pv || null)}
        {stat('Darkvision', more ? more.dv || '—' : null)}
        {card.dc ? stat('Spell DC', card.dc) : null}
        {more?.stress ? stat('Stress', more.stress) : null}
      </dl>
      <p className="dm-checks">
        <b>
          {gi('sp-save.svg', 'dm-hic')}
          <span>Saves</span>
        </b>
        {more?.saves.length ? (
          AB.map((a, i) => (
            <span key={a} className="dm-chk still">
              <span>{a}</span> <Mod n={more.saves[i]} />
            </span>
          ))
        ) : (
          <span className="dm-unk">not shared</span>
        )}
      </p>
      {more?.resist ? (
        <p className="dm-checks dm-stline resist">
          <Ic k="resist" />
          <b>Resists</b>
          <span translate="no">{more.resist}</span>
        </p>
      ) : null}
      {card.form ? <p>{`🐾 ${card.form.n}: ${card.form.hp} / ${card.form.max} HP`}</p> : null}
      {card.hpMax > 0 && card.hp <= 0 ? (
        <p className="dm-bad">{`Death saves: ${card.death[0]} ✓ · ${card.death[1]} ✗`}</p>
      ) : null}
      {card.conc || card.conds.length || card.active.length ? (
        <div className="pt-chips">
          {card.conc ? <span className="pt-chip conc">{`◎ ${card.conc}`}</span> : null}
          {card.conds.map(x => (
            <span key={`c-${x}`} className="pt-chip bad">
              {x}
            </span>
          ))}
          {card.active.map(x => (
            <span key={`a-${x}`} className="pt-chip on">
              {x}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
});

/** Green: their device is at the table. Grey: it is not, and the numbers are the last ones it sent. */
const Dot = ({ live }: { live: boolean }) => (
  <span className={`dm-dot${live ? ' live' : ''}`} title={live ? 'Connected' : 'Not connected'} aria-hidden="true" />
);
const hpOf = (card: PartyCard) => (card.hpMax > 0 ? `${card.hp} / ${card.hpMax}` : '?');

/**
 * Who is at the table tonight, on the page itself: connected or not, their HP as they change it, and one button to put
 * them in the fight. Inviting people is a different job and has its own window.
 */
export const Roster = observer(({ narrow }: { narrow: boolean }) => {
  if (!partyAvailable() || PARTY.status === 'off') return null;
  const f = DM.fight;
  const here = Object.entries(PARTY.members).filter(([, m]) => m?.card);
  // In the fight, but their device has gone: still part of tonight's party.
  const away = PARTY.status === 'on' ? (f?.list.filter(c => c.member && c.card && !PARTY.members[c.member]) ?? []) : [];
  const free = PARTY.status === 'on' ? waiting() : [];
  const look = (id: string) => {
    view.sel = id;
    view.preview = null;
    if (narrow) view.sheet = true;
  };
  const tile = (card: PartyCard, live: boolean) => (
    <>
      <Dot live={live} />
      <span className="dm-who">
        <Nm>{card.name}</Nm>
        <span className="dm-sub">
          <bdi translate="no">{card.cls || '—'}</bdi>
          <span className="dm-ltr">{`AC ${card.ac || '?'}`}</span>
          <span className="dm-ltr">{`HP ${hpOf(card)}`}</span>
          {live ? null : <span className="dm-sr">Not connected</span>}
        </span>
        {card.hpMax > 0 ? (
          <span
            className={`hp-bar${card.hp / card.hpMax <= 0.25 ? ' critical' : card.hp / card.hpMax <= 0.5 ? ' low' : ''}`}
            aria-hidden="true"
          >
            <div style={{ width: `${Math.max(0, Math.min(100, (card.hp / card.hpMax) * 100))}%` }} />
          </span>
        ) : null}
      </span>
    </>
  );
  return (
    <section className="panel dm-roster" id="dmRoster" aria-labelledby="dmRosterH">
      <div className="dm-h">
        <h2 id="dmRosterH">The party</h2>
        {free.length ? (
          <button
            type="button"
            className="dm-btn sm gold"
            id="dmAddParty"
            onClick={() => {
              for (const [id, m] of free) addMember(id, m);
            }}
          >
            {free.length === 1 ? 'Add 1 player to the fight' : `Add ${free.length} players to the fight`}
          </button>
        ) : null}
        <button
          type="button"
          className="dm-btn sm"
          id="dmInvite"
          onClick={() => {
            view.party = true;
          }}
        >
          Invite
        </button>
      </div>
      {PARTY.status === 'connecting' ? (
        <p className="dm-hint">{`Connecting to ${showCode(PARTY.code)}…`}</p>
      ) : PARTY.status === 'error' ? (
        <p className="dm-hint" role="alert">
          <span>Not connected to the table.</span>{' '}
          {PARTY.code && PARTY.watch ? (
            <button type="button" className="dm-btn sm" onClick={retryTable}>
              Try again
            </button>
          ) : null}
        </p>
      ) : !here.length && !away.length ? (
        <p className="dm-hint" id="dmNoPlayers">
          Nobody has joined yet. Send the players the link or the code.
        </p>
      ) : (
        <ul className="dm-members" id="dmMembers">
          {here.map(([id, m]) => {
            const row = f?.list.find(c => c.member === id);
            const absent = DM.absent.includes(id);
            return (
              <li key={id} data-member={id} className={row ? 'in' : absent ? 'absent' : ''}>
                {row ? (
                  <button type="button" className="dm-pl" title="Show their details" onClick={() => look(row.id)}>
                    {tile(m.card, true)}
                  </button>
                ) : (
                  <span className="dm-pl">{tile(m.card, true)}</span>
                )}
                {row ? (
                  <span className="dm-flag in">In the fight</span>
                ) : absent ? (
                  <span className="dm-flag">Absent</span>
                ) : (
                  <button
                    type="button"
                    className="dm-btn sm"
                    data-join={id}
                    title="Add to the fight"
                    onClick={() => addMember(id, m)}
                  >
                    Add
                  </button>
                )}
                <Menu
                  label={`More for ${m.card.name}`}
                  className="dm-btn sm sq quiet"
                  items={[
                    row && { label: 'Take out of the fight', onPick: () => removeCombatant(row.id) },
                    absent
                      ? { label: 'Back tonight', onPick: () => setAbsent(id, false) }
                      : { label: 'Absent tonight', onPick: () => setAbsent(id, true) },
                  ]}
                />
              </li>
            );
          })}
          {away.map(c =>
            c.card ? (
              <li key={c.id} className="in away">
                <button type="button" className="dm-pl" title="Show their details" onClick={() => look(c.id)}>
                  {tile(c.card, false)}
                </button>
                <span className="dm-flag bad">Out of date</span>
              </li>
            ) : null,
          )}
        </ul>
      )}
    </section>
  );
});

/** The session: how the players get in, and what they are shown. Who they are is on the page (Roster). */
export const PartyWindow = observer(() => {
  const hero = (S.name || '').trim();
  return (
    <DmWindow
      open={view.party}
      onClose={() => {
        view.party = false;
      }}
      id="dmParty"
      title="Invite the players"
      back="#dmPartyBtn"
    >
      <div className="party-modal dm-party">
        {!partyAvailable() ? (
          <p>The Party Table is not set up on this site yet.</p>
        ) : PARTY.status === 'on' ? (
          <>
            {PARTY.watch ? null : (
              <div className="dm-alert">
                <span>
                  <span>This device is at the table as a player and shares its character.</span>{' '}
                  {hero ? <Nm>{hero}</Nm> : null}
                </span>
                <button type="button" className="dm-btn sm" id="dmWatch" onClick={() => joinTable(PARTY.code, true)}>
                  Connect as the DM instead
                </button>
              </div>
            )}
            <Invite />
            {PARTY.watch ? (
              <section className="dm-setting">
                <h3>What the players see</h3>
                {PARTY.lead ? (
                  <div>
                    <p id="dmShareNow">
                      {DM.share
                        ? 'They see the round and the effects on them, on their Combat tab.'
                        : 'They don’t see the round or their effects.'}
                    </p>
                    <button
                      type="button"
                      className="dm-btn sm"
                      id="dmShare"
                      onClick={() => {
                        DM.share = !DM.share;
                      }}
                    >
                      {DM.share ? 'Stop showing them' : 'Show the players'}
                    </button>
                  </div>
                ) : (
                  <p className="dm-hint" id="dmNoShare">
                    The players can’t see the round or their effects from this table. For that, open the table from this
                    screen; the table’s database rules also have to be up to date.
                  </p>
                )}
              </section>
            ) : null}
          </>
        ) : PARTY.status === 'connecting' ? (
          <p className="dm-hint">{`Connecting to ${showCode(PARTY.code)}…`}</p>
        ) : (
          <>
            {PARTY.status === 'error' && PARTY.code && PARTY.watch ? (
              <button type="button" className="dm-btn gold" id="dmRetry" onClick={retryTable}>
                {`Try table ${showCode(PARTY.code)} again`}
              </button>
            ) : null}
            <TableStart watch />
          </>
        )}
        {PARTY.error ? (
          <p className="pt-error" role="alert">
            {PARTY.error}
          </p>
        ) : null}
        <p className="dm-hint">
          You are here as the DM: no character of yours is shared. Your notes, monsters and hidden creatures never leave
          this device. Anyone who can use this device, or see its screen, can still read them.
        </p>
      </div>
    </DmWindow>
  );
});

/** In the top line: the connection at a glance, and the way to the session window. */
export const PartyStatus = observer(() => {
  if (!partyAvailable()) return null;
  const n = Object.keys(PARTY.members).length;
  const free = PARTY.status === 'on' ? waiting().length : 0;
  const text =
    PARTY.status === 'on'
      ? n === 1
        ? '1 player'
        : `${n} players`
      : PARTY.status === 'connecting'
        ? 'Connecting…'
        : PARTY.status === 'error'
          ? 'Not connected'
          : 'Invite players';
  return (
    <button
      type="button"
      className={`dm-btn dm-pstat ${PARTY.status}`}
      id="dmPartyBtn"
      title={
        PARTY.status === 'on' ? `Table ${showCode(PARTY.code)}: code, link and QR` : 'Open a table for the players'
      }
      onClick={() => {
        view.party = true;
      }}
    >
      <span>{text}</span>
      {free ? <span className="dm-flag now">{`${free} to add`}</span> : null}
    </button>
  );
});
