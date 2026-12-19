import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { Pick } from '../../components/fields';
import { STATE_PRESETS } from '../../rules/conditions';
import { average, readDice, roll } from './dice';
import {
  type Anchor,
  type Ask,
  addFx,
  answerConc,
  answerDamage,
  answerDeath,
  answerNote,
  answerSave,
  dismissAsk,
  effectsOn,
  endFx,
  type Fx,
  laterAsk,
  left,
  openAsks,
  running,
} from './effects';
import { byId, type Combatant, type Fight, isPlayer, label, parseNum } from './fight';
import { DmWindow, focusSoon, Name, Nm, view } from './parts';
import { DM } from './store';

// ---------- What needs the DM now ----------
// A question never blocks the turn, and nothing happens until it is answered. Left alone, it waits, through reloads too.

const DamageAsk = observer(({ a, c }: { a: Ask; c: Combatant }) => {
  const [v, setV] = useState('');
  const n = parseNum(v);
  const fixed = readDice(a.dice)?.dice.length === 0;
  return (
    <form
      className="dm-ask-btns"
      onSubmit={e => {
        e.preventDefault();
        if (n != null && n >= 0) answerDamage(a.id, n);
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label="Damage"
        placeholder={a.dice || '?'}
        value={v}
        onChange={e => setV(e.target.value)}
      />
      {readDice(a.dice) ? (
        <button type="button" className="dm-btn sm" onClick={() => setV(String(roll(a.dice)))}>
          {fixed ? `Use ${average(a.dice)}` : `Roll ${a.dice}`}
        </button>
      ) : null}
      <button type="submit" className="dm-btn sm hurt" disabled={n == null || n < 0}>
        {c.member ? 'Told them' : 'Take the damage'}
      </button>
    </form>
  );
});

const AskCard = observer(({ f, a }: { f: Fight; a: Ask }) => {
  const c = byId(a.who);
  const e = f.fx.find(x => x.id === a.fx);
  const btn = (l: string, fn: () => void, cls = '') => (
    <button type="button" className={`dm-btn sm ${cls}`.trim()} onClick={fn}>
      {l}
    </button>
  );
  const save = [a.dc != null ? `DC ${a.dc}` : '', a.ab.toUpperCase()].filter(Boolean).join(' ');
  return (
    <li className="dm-ask" data-kind={a.kind}>
      <div className="dm-entry">
        {c ? <Name c={c} /> : null}
        {a.kind === 'conc' ? (
          <>
            <span>{`Constitution save, DC ${a.dc}, to keep concentrating on`}</span>
            <Nm>{a.text}</Nm>
            <span className="dm-ask-why">
              {c?.member ? `HP went down by ${a.n}: if that was damage` : `after ${a.n} damage`}
            </span>
          </>
        ) : a.kind === 'save' ? (
          <>
            <span>{save ? `${save} save against` : 'Save against'}</span>
            <Nm>{e?.name ?? ''}</Nm>
          </>
        ) : a.kind === 'damage' ? (
          <>
            <span>takes damage from</span>
            <Nm>{e?.name ?? ''}</Nm>
            {a.type ? <span translate="no">{a.type}</span> : null}
          </>
        ) : a.kind === 'death' ? (
          <span>{c?.member ? 'is down: a death save, on their own sheet' : 'is down: roll a death save'}</span>
        ) : (
          <>
            <span>Reminder</span>
            <Nm>{a.text}</Nm>
          </>
        )}
      </div>
      {e?.note && a.kind !== 'conc' ? (
        <p className="dm-ask-note" dir="auto" translate="no">
          {e.note}
        </p>
      ) : null}
      {a.kind === 'damage' && c ? <DamageAsk a={a} c={c} /> : null}
      <div className="dm-ask-btns">
        {a.kind === 'conc' ? (
          <>
            {btn('Kept it', () => answerConc(a.id, true), 'heal')}
            {btn('Lost it', () => answerConc(a.id, false), 'hurt')}
          </>
        ) : a.kind === 'save' ? (
          <>
            {btn('Saved', () => answerSave(a.id, true), 'heal')}
            {btn('Failed', () => answerSave(a.id, false), 'hurt')}
          </>
        ) : a.kind === 'death' && !c?.member ? (
          <>
            {btn('Success', () => answerDeath(a.id, 'ok'), 'heal')}
            {btn('Failure', () => answerDeath(a.id, 'bad'), 'hurt')}
            {btn('Natural 20', () => answerDeath(a.id, '20'))}
            {btn('Natural 1', () => answerDeath(a.id, '1'))}
          </>
        ) : a.kind === 'death' ? (
          btn('Done', () => answerDeath(a.id, 'ok'), 'gold')
        ) : a.kind === 'note' ? (
          btn('Done', () => answerNote(a.id), 'gold')
        ) : null}
        {btn('Ask next turn', () => laterAsk(a.id), 'quiet')}
        {btn('Dismiss', () => dismissAsk(a.id), 'quiet')}
      </div>
    </li>
  );
});

export const Asks = observer(({ f }: { f: Fight }) => {
  const list = openAsks(f);
  const later = f.asks.filter(a => a.state === 'later').length;
  if (!list.length && !later) return null;
  return (
    <section className="dm-asks" id="dmAsks" aria-labelledby="dmAsksH">
      <h2 id="dmAsksH" className="dm-sr">
        Waiting for you
      </h2>
      <ul aria-live="polite">
        {list.map(a => (
          <AskCard key={a.id} f={f} a={a} />
        ))}
      </ul>
      {later ? (
        <p className="dm-hint">
          {later === 1 ? '1 question comes back next turn' : `${later} questions come back next turn`}
        </p>
      ) : null}
    </section>
  );
});

// ---------- What is running ----------
const Until = observer(({ e }: { e: Fx }) => {
  const n = left(e);
  const w = byId(e.end.who);
  const who = w ? <Name c={w} /> : null;
  if (e.kind === 'reminder' && e.tick)
    return (
      <span className="dm-until">
        {e.tick.at === 'round' ? (
          <span>Every round</span>
        ) : e.tick.at === 'init' ? (
          <span>{`Every round, at initiative ${e.tick.init}`}</span>
        ) : (
          <>
            <span>{e.tick.at === 'start' ? 'At the start of every turn of' : 'At the end of every turn of'}</span>{' '}
            {byId(e.tick.who) ? <Name c={byId(e.tick.who) as Combatant} /> : null}
          </>
        )}
      </span>
    );
  return (
    <span className="dm-until">
      {e.end.at === 'hand' ? (
        <span>Until you end it</span>
      ) : e.end.at === 'round' ? (
        <span>{n === 1 ? 'Until the next round' : `${n} more rounds`}</span>
      ) : e.end.at === 'init' ? (
        <span>{n === 1 ? `Until initiative ${e.end.init}` : `Until initiative ${e.end.init}, ${n} more rounds`}</span>
      ) : (
        <>
          <span>
            {n > 1
              ? `${n} more turns of`
              : e.end.at === 'start'
                ? 'Until the start of the next turn of'
                : 'Until the end of the next turn of'}
          </span>{' '}
          {who}
        </>
      )}
    </span>
  );
});

const FxLine = observer(({ e, showWho }: { e: Fx; showWho?: boolean }) => {
  const src = byId(e.source);
  const who = e.targets.map(id => byId(id)).filter(c => !!c);
  return (
    <li className="dm-fx" data-fx={e.name}>
      <div>
        <span className="dm-line">
          <Nm>{e.name}</Nm>
          {e.kind === 'reminder' ? <span className="dm-flag">Reminder</span> : null}
          {e.conc ? <span className="dm-flag">Concentration</span> : null}
          {e.kind === 'effect' && !e.shared && who.some(isPlayer) ? (
            <span className="dm-flag hid" title="The player doesn’t see it">
              Secret
            </span>
          ) : null}
        </span>
        <span className="dm-sub">
          {showWho && who.length ? (
            <span>
              <span>on</span>{' '}
              {who.map((c, i) => (
                <span key={c.id}>
                  {i ? ', ' : ''}
                  <Name c={c} />
                </span>
              ))}
            </span>
          ) : null}
          {src ? (
            <span>
              <span>from</span> <Name c={src} />
            </span>
          ) : null}
          <Until e={e} />
          {e.tick && e.tick.what !== 'note' ? (
            <span>{e.tick.what === 'save' ? 'Repeats the save' : 'Deals damage each turn'}</span>
          ) : null}
        </span>
        {e.note ? (
          <span className="dm-ask-note" dir="auto" translate="no">
            {e.note}
          </span>
        ) : null}
      </div>
      <button type="button" className="dm-btn sm" aria-label={`End the effect ${e.name}`} onClick={() => endFx(e.id)}>
        End
      </button>
    </li>
  );
});

export const AddFxButtons = ({ who }: { who: string }) => (
  <span className="dm-act-btns">
    <button
      type="button"
      className="dm-btn sm"
      data-addfx="effect"
      onClick={() => {
        view.fx = { kind: 'effect', who };
      }}
    >
      + Effect
    </button>
    <button
      type="button"
      className="dm-btn sm"
      data-addfx="reminder"
      onClick={() => {
        view.fx = { kind: 'reminder', who };
      }}
    >
      + Reminder
    </button>
  </span>
);

/** In the details: what is on them, and what they keep going on others. */
export const EffectsOf = observer(({ f, c }: { f: Fight; c: Combatant }) => {
  const list = f.fx.filter(
    e =>
      running(e) &&
      (e.targets.includes(c.id) || e.source === c.id || (e.kind === 'reminder' && (e.tick ?? e.end).who === c.id)),
  );
  return (
    <section className="dm-fxs" id="dmEffects">
      <div className="dm-act-h">
        <h3>Effects</h3>
        <AddFxButtons who={c.id} />
      </div>
      {list.length ? (
        <ul>
          {list.map(e => (
            <FxLine key={e.id} e={e} showWho={!e.targets.includes(c.id) || e.targets.length > 1} />
          ))}
        </ul>
      ) : null}
    </section>
  );
});
/** Beside the order: everything running, whoever it is on. */
export const AllEffects = observer(({ f }: { f: Fight }) => {
  const list = f.fx.filter(running);
  if (!list.length) return null;
  return (
    <section className="panel dm-allfx" id="dmAllFx" aria-labelledby="dmAllFxH">
      <div className="dm-h">
        <h2 id="dmAllFxH">Effects and reminders</h2>
      </div>
      <ul>
        {list.map(e => (
          <FxLine key={e.id} e={e} showWho />
        ))}
      </ul>
    </section>
  );
});
/** On a row of the order: just the names. */
export const FxChips = observer(({ f, c }: { f: Fight; c: Combatant }) => {
  const names = [...effectsOn(f, c.id).map(e => e.name), ...(c.card?.conds ?? [])];
  const conc = c.card?.conc || f.fx.find(e => running(e) && e.conc && e.source === c.id)?.name;
  if (!names.length && !conc) return null;
  return (
    <span className="dm-chips">
      {conc ? <span className="dm-chip conc">{`◎ ${conc}`}</span> : null}
      {names.map((n, i) => (
        <span key={`${n}${i}`} className="dm-chip">
          {n}
        </span>
      ))}
    </span>
  );
});

// ---------- The form ----------
const DMG = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
];

const FxForm = observer(({ f, kind, who }: { f: Fight; kind: 'effect' | 'reminder'; who: string }) => {
  const rem = kind === 'reminder';
  const first = who || f.active || f.list[0]?.id || '';
  const [v, setV] = useState({
    name: '',
    note: '',
    source: f.started && f.active && f.active !== who ? f.active : '',
    targets: first ? [first] : [],
    conc: false,
    at: (rem ? 'start' : 'end') as Anchor,
    who: first,
    n: '1',
    init: '20',
    every: false,
    tick: '' as '' | 'save' | 'damage',
    tickAt: 'end' as 'start' | 'end',
    ab: 'con',
    dc: '',
    dice: '',
    type: 'fire',
    shared: true,
  });
  const onPlayer = v.targets.some(id => f.list.some(c => c.id === id && isPlayer(c)));
  const put = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const [bad, setBad] = useState('');
  const close = () => {
    view.fx = null;
  };
  const people = f.list.map(c => (
    <option key={c.id} value={c.id} translate="no">
      {label(c)}
    </option>
  ));
  const submit = () => {
    if (!v.name.trim()) return setBad(rem ? 'Write what to be reminded of.' : 'Give the effect a name.');
    if (!rem && !v.targets.length) return setBad('Choose who it is on.');
    if (v.tick === 'damage' && v.dice.trim() && !readDice(v.dice)) return setBad('Write damage like 2d6 or 5.');
    const n = Math.max(1, parseNum(v.n) ?? 1);
    const when = {
      at: v.at,
      who: v.at === 'start' || v.at === 'end' ? v.who : '',
      init: v.at === 'init' ? (parseNum(v.init) ?? 20) : 0,
    };
    const blank = { ab: '', dc: null, dice: '', type: '' };
    addFx({
      kind,
      name: v.name,
      note: v.note.trim(),
      source: rem ? '' : v.source,
      targets: rem ? [] : v.targets,
      conc: !rem && v.conc && !!v.source,
      shared: !rem && v.shared,
      end: rem && v.every ? { at: 'hand', who: '', init: 0, n: 1 } : { ...when, n },
      tick: rem
        ? v.every
          ? { ...when, what: 'note', ...blank }
          : null
        : v.tick === 'save'
          ? { at: v.tickAt, who: 'target', init: 0, what: 'save', ...blank, ab: v.ab, dc: parseNum(v.dc) }
          : v.tick === 'damage'
            ? { at: v.tickAt, who: 'target', init: 0, what: 'damage', ...blank, dice: v.dice.trim(), type: v.type }
            : null,
    });
    close();
  };
  const whose = v.at === 'start' || v.at === 'end';
  const own = v.at === 'end' && f.started && v.who === f.active;
  return (
    <form
      className="dm-form"
      id="dmFxForm"
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="dm-fld">
        <span>{rem ? 'Remind me to' : 'Effect'}</span>
        <input
          type="text"
          id="dmFxName"
          autoComplete="off"
          dir="auto"
          maxLength={80}
          value={v.name}
          onChange={e => {
            setBad('');
            put({ name: e.target.value });
          }}
        />
      </label>
      {rem ? null : (
        <div className="dm-presets" role="group" aria-label="Conditions">
          {STATE_PRESETS.filter(x => x.bad).map(x => (
            <button
              key={x.key}
              type="button"
              aria-pressed={v.name === x.name}
              onClick={() => {
                setBad('');
                put({ name: x.name });
              }}
            >
              {x.name}
            </button>
          ))}
        </div>
      )}
      {rem ? null : (
        <>
          <fieldset className="dm-pickwho">
            <legend>On</legend>
            {f.list.map(c => (
              <label key={c.id} className="dm-check">
                <input
                  type="checkbox"
                  checked={v.targets.includes(c.id)}
                  onChange={e =>
                    put({ targets: e.target.checked ? [...v.targets, c.id] : v.targets.filter(x => x !== c.id) })
                  }
                />
                <Name c={c} />
              </label>
            ))}
          </fieldset>
          <div className="dm-two">
            <label className="dm-fld fld">
              <span>From</span>
              <Pick id="dmFxSource" value={v.source} onPick={x => put({ source: x })}>
                <option value="">Nobody in the fight</option>
                {people}
              </Pick>
            </label>
            <label className="dm-check">
              <input
                type="checkbox"
                id="dmFxConc"
                disabled={!v.source}
                checked={v.conc && !!v.source}
                onChange={e => put({ conc: e.target.checked })}
              />
              <span>They are concentrating on it</span>
            </label>
          </div>
        </>
      )}
      <div className="dm-two">
        <label className="dm-fld fld">
          <span>{rem ? 'When' : 'Lasts until'}</span>
          <Pick id="dmFxAt" value={v.at} onPick={x => put({ at: x as Anchor })}>
            <option value="end">The end of a turn</option>
            <option value="start">The start of a turn</option>
            <option value="round">A new round</option>
            <option value="init">An initiative count</option>
            {rem ? null : <option value="hand">I end it</option>}
          </Pick>
        </label>
        {whose ? (
          <label className="dm-fld fld">
            <span>Whose turn</span>
            <Pick id="dmFxWho" value={v.who} onPick={x => put({ who: x })}>
              {people}
            </Pick>
          </label>
        ) : null}
        {v.at === 'init' ? (
          <label className="dm-fld">
            <span>Initiative count</span>
            <input type="text" inputMode="numeric" value={v.init} onChange={e => put({ init: e.target.value })} />
          </label>
        ) : null}
        {v.at !== 'hand' && !v.every ? (
          <label className="dm-fld">
            <span>{whose ? 'After how many of their turns' : 'After how many rounds'}</span>
            <input type="text" inputMode="numeric" id="dmFxN" value={v.n} onChange={e => put({ n: e.target.value })} />
          </label>
        ) : null}
      </div>
      {rem ? (
        <label className="dm-check">
          <input type="checkbox" id="dmFxEvery" checked={v.every} onChange={e => put({ every: e.target.checked })} />
          <span>Every time, until I remove it</span>
        </label>
      ) : null}
      {own && !v.every ? (
        <p className="dm-hint">1 means the end of their next turn. The turn they are taking now doesn’t count.</p>
      ) : null}
      {rem ? null : (
        <div className="dm-two">
          <label className="dm-fld fld">
            <span>On each of their turns</span>
            <Pick
              id="dmFxTick"
              value={v.tick}
              onPick={x =>
                put({
                  tick: x as typeof v.tick,
                  tickAt: x === 'damage' ? 'start' : 'end',
                  // Something saved against turn after turn lasts until a save ends it, unless the DM said otherwise.
                  ...(x && v.at === 'end' && v.n === '1' ? { at: 'hand' as const } : {}),
                })
              }
            >
              <option value="">Nothing to do</option>
              <option value="save">They repeat a save</option>
              <option value="damage">They take damage</option>
            </Pick>
          </label>
          {v.tick ? (
            <label className="dm-fld fld">
              <span>At</span>
              <Pick value={v.tickAt} onPick={x => put({ tickAt: x as 'start' | 'end' })}>
                <option value="start">The start of the turn</option>
                <option value="end">The end of the turn</option>
              </Pick>
            </label>
          ) : null}
          {v.tick === 'save' ? (
            <>
              <label className="dm-fld fld">
                <span>Save</span>
                <Pick value={v.ab} onPick={x => put({ ab: x })}>
                  {['str', 'dex', 'con', 'int', 'wis', 'cha'].map(a => (
                    <option key={a} value={a}>
                      {a.toUpperCase()}
                    </option>
                  ))}
                </Pick>
              </label>
              <label className="dm-fld">
                <span>DC</span>
                <input
                  type="text"
                  inputMode="numeric"
                  id="dmFxDc"
                  placeholder="?"
                  value={v.dc}
                  onChange={e => put({ dc: e.target.value })}
                />
              </label>
            </>
          ) : null}
          {v.tick === 'damage' ? (
            <>
              <label className="dm-fld">
                <span>Damage</span>
                <input
                  type="text"
                  id="dmFxDice"
                  placeholder="2d6"
                  value={v.dice}
                  onChange={e => put({ dice: e.target.value })}
                />
              </label>
              <label className="dm-fld fld">
                <span>Type</span>
                <Pick value={v.type} onPick={x => put({ type: x })}>
                  {DMG.map(d => (
                    <option key={d} value={d} translate="no">
                      {d}
                    </option>
                  ))}
                </Pick>
              </label>
            </>
          ) : null}
        </div>
      )}
      <label className="dm-fld">
        <span>Note (optional)</span>
        <input
          type="text"
          id="dmFxNote"
          autoComplete="off"
          dir="auto"
          value={v.note}
          onChange={e => put({ note: e.target.value })}
        />
      </label>
      {!rem && onPlayer ? (
        <label className="dm-check">
          <input type="checkbox" id="dmFxShared" checked={v.shared} onChange={e => put({ shared: e.target.checked })} />
          <span>The player can see its name on their sheet</span>
        </label>
      ) : null}
      {bad ? (
        <p className="dm-bad" role="alert">
          {bad}
        </p>
      ) : null}
      <div className="dm-formfoot">
        <button type="button" className="dm-btn quiet" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="dm-btn gold" id="dmFxSave">
          {rem ? 'Set the reminder' : 'Add the effect'}
        </button>
      </div>
    </form>
  );
});

export const FxWindow = observer(() => {
  const o = view.fx;
  const f = DM.fight;
  return (
    <DmWindow
      open={!!o && !!f}
      onClose={() => {
        view.fx = null;
        focusSoon('#dmNext');
      }}
      id="dmFx"
      title={o?.kind === 'reminder' ? 'New reminder' : 'New effect'}
    >
      {o && f ? <FxForm f={f} kind={o.kind} who={o.who} /> : null}
    </DmWindow>
  );
});
