import { observer } from 'mobx-react-lite';
import { showCode } from '../../party/card';
import { Invite, TableStart } from '../../party/PartyPanel';
import { joinTable, PARTY, partyAvailable, retryTable } from '../../party/party';
import { S } from '../../store/state';
import { fmt } from '../../util';
import { type Combatant, removeCombatant } from './fight';
import { addMember, isLive, memberMore, setAbsent, waiting } from './link';
import { DmWindow, Nm, view } from './parts';
import { DM } from './store';

// ---------- The party, as the DM sees it ----------

const AB = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
/** Everything a player shares, with "?" for what they don't. Only to read. */
export const PlayerCard = observer(({ c }: { c: Combatant }) => {
  const card = c.card;
  if (!card) return null;
  const more = memberMore(c);
  const stat = (l: string, v: string | number | null) => (
    <div>
      <dt>{l}</dt>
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
        {stat('AC', card.ac || null)}
        {stat('Initiative', card.init)}
        {stat('Speed', card.speed)}
        {stat('Perception', card.pp || null)}
        {stat('Insight', card.pi || null)}
        {stat('Investigation', card.pv || null)}
        {stat('Darkvision', more ? more.dv || '—' : null)}
        {card.dc ? stat('Spell DC', card.dc) : null}
        {more?.stress ? stat('Stress', more.stress) : null}
      </dl>
      <p className="dm-checks">
        <b>Saves</b>
        {more?.saves.length ? (
          AB.map((a, i) => <span key={a}>{`${a} ${fmt(more.saves[i])}`}</span>)
        ) : (
          <span className="dm-unk">not shared</span>
        )}
      </p>
      {more?.resist ? (
        <p className="dm-checks">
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

const Members = observer(() => {
  const all = Object.entries(PARTY.members).filter(([, m]) => m?.card);
  const free = waiting();
  if (!all.length) return <p className="dm-hint">Nobody has joined yet. Send the players the link or the code.</p>;
  return (
    <>
      <ul className="dm-members" id="dmMembers">
        {all.map(([id, m]) => {
          const row = DM.fight?.list.find(c => c.member === id);
          return (
            <li key={id}>
              <span className="dm-who">
                <Nm>{m.card.name}</Nm>
                <span className="dm-sub">
                  <bdi translate="no">{m.card.cls || '—'}</bdi>
                  <span className="dm-ltr">{`AC ${m.card.ac || '?'}`}</span>
                  <span className="dm-ltr">{`HP ${m.card.hpMax ? `${m.card.hp} / ${m.card.hpMax}` : '?'}`}</span>
                </span>
              </span>
              <label className="dm-check">
                <input
                  type="checkbox"
                  checked={!!row}
                  onChange={e => {
                    if (e.target.checked) addMember(id, m);
                    else if (row) removeCombatant(row.id);
                  }}
                />
                <span>In the fight</span>
              </label>
              <label className="dm-check">
                <input
                  type="checkbox"
                  checked={DM.absent.includes(id)}
                  onChange={e => setAbsent(id, e.target.checked)}
                />
                <span>Absent</span>
              </label>
            </li>
          );
        })}
      </ul>
      {free.length ? (
        <button
          type="button"
          className="dm-btn gold"
          id="dmAddParty"
          onClick={() => {
            for (const [id, m] of free) addMember(id, m);
          }}
        >
          {free.length === 1 ? 'Add 1 player to the fight' : `Add ${free.length} players to the fight`}
        </button>
      ) : null}
    </>
  );
});

export const PartyWindow = observer(() => {
  const hero = (S.name || '').trim();
  return (
    <DmWindow
      open={view.party}
      onClose={() => {
        view.party = false;
      }}
      id="dmParty"
      title="The party"
      back="#dmPartyBtn"
    >
      <div className="party-modal dm-party">
        {!partyAvailable() ? (
          <p>The Party Table is not set up on this site yet.</p>
        ) : PARTY.status === 'on' ? (
          <>
            {PARTY.watch ? (
              <>
                <p className="dm-hint">
                  You are connected as the DM: you see the players, and no character of yours is shared.
                </p>
                {PARTY.lead ? (
                  <label className="dm-check">
                    <input
                      type="checkbox"
                      id="dmShare"
                      checked={DM.share}
                      onChange={e => {
                        DM.share = e.target.checked;
                      }}
                    />
                    <span>Show the players the round and the effects on them</span>
                  </label>
                ) : (
                  <p className="dm-hint" id="dmNoShare">
                    The players can’t see the round or their effects from this table. For that, open the table from this
                    screen; the table’s database rules also have to be up to date.
                  </p>
                )}
              </>
            ) : (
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
            <Members />
            <Invite />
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
          Your notes, monsters and hidden creatures never leave this device. Anyone who can use this device, or see its
          screen, can still read them.
        </p>
      </div>
    </DmWindow>
  );
});

/** In the top line: the connection at a glance, and the way to the window. */
export const PartyStatus = observer(() => {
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
          : 'Connect players';
  return (
    <button
      type="button"
      className={`dm-btn dm-pstat ${PARTY.status}`}
      id="dmPartyBtn"
      title="The party"
      onClick={() => {
        view.party = true;
      }}
    >
      <span>{text}</span>
      {free ? <span className="dm-flag now">{`${free} to add`}</span> : null}
    </button>
  );
});
