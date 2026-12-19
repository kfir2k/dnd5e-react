import { runInAction, toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useRef, useState } from 'react';
import { Area, Field } from '../../components/fields';
import { EffectsOf } from './EffectViews';
import {
  byId,
  type Combatant,
  damage,
  type Fight,
  giveTemp,
  heal,
  isPlayer,
  kin,
  moveCombatant,
  type NumField,
  parseNum,
  removeCombatant,
  rename,
  SIDES,
  setDeath,
  setGrouped,
  setHidden,
  setInit,
  setNotes,
  setNum,
  setOut,
  setPic,
  setSide,
} from './fight';
import { blankMonster } from './library';
import { isLive, unlink } from './link';
import { PlayerCard } from './Party';
import { DmWindow, focusSoon, HpBar, HpText, LogText, Menu, Name, Portrait, pickPortrait, view } from './parts';
import { StatBlock } from './StatBlock';

// ---------- One combatant's details ----------
// Beside the order on a wide screen, a sheet from the bottom on a narrow one. Being shown here is only a matter of
// where the DM is looking: nothing in this file changes whose turn it is (except removing whoever has it).

/** The last thing done to this combatant, read out to screen readers as it happens. */
const LastChange = observer(({ f, c }: { f: Fight; c: Combatant }) => {
  const step = f.undo.at(-1);
  const e = step && c.id in step.fields ? f.log.find(x => x.id === step.logs[0]) : null;
  return (
    <p className="dm-last dm-entry" role="status">
      {e ? <LogText e={e} /> : null}
    </p>
  );
});

const HitPoints = observer(({ f, c }: { f: Fight; c: Combatant }) => {
  const [amount, setAmount] = useState('');
  const n = parseNum(amount);
  const ok = n != null && n > 0;
  const run = (fn: (id: string, n: number) => void) => () => {
    if (!ok) return;
    fn(c.id, n);
    setAmount('');
    // Ready for the next number, except where that would bring the on-screen keyboard back over the result.
    if (matchMedia('(pointer:fine)').matches) focusSoon('#dmAmount');
  };
  return (
    <form
      className="dm-hpbox"
      onSubmit={e => {
        e.preventDefault();
        run(damage)();
      }}
    >
      <div className="dm-bighp" id="dmHpNow">
        <small>HP</small>
        <HpText c={c} />
      </div>
      <HpBar c={c} />
      <div className="dm-amount">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          id="dmAmount"
          aria-label="Amount"
          placeholder="Amount"
          value={amount}
          onChange={e => setAmount(e.target.value)}
        />
        <button type="submit" className="dm-btn hurt" id="dmDamage" disabled={!ok}>
          Damage
        </button>
        <button type="button" className="dm-btn heal" id="dmHeal" disabled={!ok} onClick={run(heal)}>
          Heal
        </button>
        <button
          type="button"
          className="dm-btn"
          id="dmTemp"
          disabled={!ok || n <= c.temp}
          title="Temporary HP don’t add up: the higher amount stays"
          onClick={run(giveTemp)}
        >
          Temp HP
        </button>
      </div>
      <div className="dm-quick" role="group" aria-label="Quick HP changes">
        {[-10, -5, -1, 1, 5, 10].map(by => (
          <button
            key={by}
            type="button"
            aria-label={by < 0 ? `${-by} damage` : `${by} healing`}
            onClick={() => (by < 0 ? damage(c.id, -by) : heal(c.id, by))}
          >
            {by < 0 ? `−${-by}` : `+${by}`}
          </button>
        ))}
      </div>
      <LastChange f={f} c={c} />
    </form>
  );
});

/** Death saves of a character tracked here. The marks can be corrected by tapping them. */
const DeathSaves = observer(({ c }: { c: Combatant }) => {
  const row = (which: 0 | 1, l: string) => (
    <span className="dm-death-row" role="group" aria-label={l}>
      <span>{l}</span>
      {[1, 2, 3].map(n => (
        <button
          key={n}
          type="button"
          className={which ? 'bad' : 'ok'}
          aria-pressed={c.death[which] >= n}
          aria-label={`${l} ${n}`}
          onClick={() => setDeath(c.id, which, n)}
        />
      ))}
    </span>
  );
  return (
    <div className="dm-death" id="dmDeath">
      <b>Death saves</b>
      {row(0, 'Successes')}
      {row(1, 'Failures')}
      {c.death[0] >= 3 ? <span className="dm-flag">Stable</span> : null}
    </div>
  );
});
/** A linked player's HP: only to read. */
const TheirHp = observer(({ c }: { c: Combatant }) => (
  <div className="dm-hpbox" id="dmTheirHp">
    <div className="dm-bighp" id="dmHpNow">
      <small>HP</small>
      <HpText c={c} />
    </div>
    <HpBar c={c} />
    <p className="dm-hint">
      {isLive(c)
        ? 'Their HP is theirs: they change it on their own sheet, and it shows here at once.'
        : 'Not connected right now. These are the last numbers they shared.'}
    </p>
  </div>
));

const Details = observer(({ c }: { c: Combatant }) => {
  const box = (l: string, v: number | null, set: (n: number | null) => void, ph = '?') => (
    <label className="dm-fld">
      <span>{l}</span>
      <Field
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={ph}
        value={v ?? ''}
        onCommit={t => {
          const n = parseNum(t);
          if (n != null || !t.trim()) set(n);
        }}
      />
    </label>
  );
  const set = (k: NumField) => (n: number | null) => setNum(c.id, k, n);
  return (
    <div className="dm-grid" id="dmDetails">
      {box('Initiative', c.init, n => setInit(c.id, n), '–')}
      {box('Modifier', c.mod, set('mod'), '+0')}
      {c.member ? null : (
        <>
          {box('AC', c.ac, set('ac'))}
          {box('Current HP', c.hp, set('hp'))}
          {box('Max HP', c.hpMax, set('hpMax'))}
          {box('Temp HP', c.temp || null, set('temp'), '0')}
        </>
      )}
    </div>
  );
});

export const Inspector = observer(({ f, c }: { f: Fight; c: Combatant }) => {
  const file = useRef<HTMLInputElement>(null);
  const acting = byId(f.active);
  const i = f.list.findIndex(x => x.id === c.id);
  const picLabel = c.pic ? 'Change the portrait' : 'Add a portrait';
  const open = view.details ?? !f.started;
  return (
    <div className="dm-insp" id="dmInspector" data-side={c.side}>
      <div className="dm-insp-head">
        <button
          type="button"
          className="dm-picbtn"
          aria-label={picLabel}
          title={picLabel}
          onClick={() => file.current?.click()}
        >
          <Portrait c={c} />
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          id="dmPicFile"
          onChange={e => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            pickPortrait(c, picked);
          }}
        />
        <div className="dm-insp-id">
          <span className="dm-namerow">
            <Field
              type="text"
              className="dm-nameinput"
              id="dmInspName"
              aria-label="Name"
              dir="auto"
              maxLength={60}
              value={c.name}
              readOnly={!!c.member}
              onCommit={v => rename(c.id, v)}
            />
            {c.tag ? (
              <b className="dm-tag" translate="no">
                {c.tag}
              </b>
            ) : null}
          </span>
          {f.started ? (
            acting?.id === c.id ? (
              <span className="dm-flag now">Acting now</span>
            ) : (
              <span className="dm-sub" id="dmNotActing">
                <span>Not their turn</span>
                {acting ? (
                  <button type="button" className="dm-link" onClick={() => (view.sel = null)}>
                    <span>Show</span> <Name c={acting} />
                  </button>
                ) : null}
              </span>
            )
          ) : null}
        </div>
        <Menu
          id="dmInspMenu"
          label="More actions"
          items={[
            { label: 'Move earlier', disabled: i <= 0, onPick: () => moveCombatant(c.id, -1) },
            { label: 'Move later', disabled: i >= f.list.length - 1, onPick: () => moveCombatant(c.id, 1) },
            (kin(f, c).length > 1 || !!c.group) && {
              id: 'dmGroup',
              label: c.group ? 'Give them their own initiative' : 'Share one initiative with the others of this name',
              onPick: () => setGrouped(c.id, !c.group),
            },
            !isPlayer(c) && {
              id: 'dmEditStat',
              label: f.stats[c.stat] ? 'Change stat block' : 'Add a stat block',
              onPick: () => {
                const m = f.stats[c.stat];
                view.edit = {
                  m: m
                    ? toJS(m)
                    : { ...blankMonster(), id: 'own', n: c.name, ac: c.ac ?? 10, hp: c.hpMax ?? c.hp ?? 10 },
                  forId: c.id,
                };
              },
            },
            { label: picLabel, onPick: () => file.current?.click() },
            c.pic && { label: 'Remove portrait', onPick: () => setPic(c.id, false) },
            // Only once their device is gone: while they are connected, their HP is theirs alone.
            !!c.member &&
              !isLive(c) && { id: 'dmUnlink', label: 'Track them here instead', onPick: () => unlink(c.id) },
          ]}
        />
      </div>
      {c.member ? <TheirHp c={c} /> : <HitPoints f={f} c={c} />}
      {isPlayer(c) && !c.member && c.hp === 0 ? <DeathSaves c={c} /> : null}
      {c.card ? <PlayerCard c={c} /> : null}
      {f.stats[c.stat] ? (
        <StatBlock m={f.stats[c.stat]} f={f} c={c}>
          <EffectsOf f={f} c={c} />
        </StatBlock>
      ) : (
        <EffectsOf f={f} c={c} />
      )}
      <label className="dm-fld dm-notes">
        <span>Private notes</span>
        <Area
          id="dmNotes"
          rows={2}
          dir={c.notes ? 'auto' : undefined}
          placeholder="Tactics, conditions, what they want…"
          value={c.notes}
          onText={v => setNotes(c.id, v)}
        />
      </label>
      <section className="dm-fold">
        <button
          type="button"
          className="dm-foldbtn"
          id="dmDetailsBtn"
          aria-expanded={open}
          onClick={() => {
            view.details = !open;
          }}
        >
          <span>Numbers and side</span>
          <small className="dm-ltr">
            {[c.init != null ? `Init ${c.init}` : '', c.ac != null ? `AC ${c.ac}` : ''].filter(Boolean).join(' · ')}
          </small>
        </button>
        {open ? (
          <div className="dm-fold-in">
            <Details c={c} />
            <fieldset className="dm-sides">
              <legend className="dm-sr">Side</legend>
              {SIDES.map(([sd, l]) => (
                <label key={sd} data-side={sd}>
                  <input type="radio" name="dmInspSide" checked={c.side === sd} onChange={() => setSide(c.id, sd)} />
                  <span>{l}</span>
                </label>
              ))}
            </fieldset>
          </div>
        ) : null}
      </section>
      <div className="dm-insp-foot">
        <button type="button" className="dm-btn sm" id="dmOut" onClick={() => setOut(c.id, !c.out)}>
          {c.out ? 'Bring back' : isPlayer(c) ? 'Take out of the order' : 'Mark defeated'}
        </button>
        {isPlayer(c) ? null : (
          <button type="button" className="dm-btn sm" id="dmHide" onClick={() => setHidden(c.id, !c.hidden)}>
            {c.hidden ? 'Reveal' : 'Hide from players'}
          </button>
        )}
        <button
          type="button"
          className="dm-btn sm danger"
          id="dmRemove"
          onClick={() => {
            removeCombatant(c.id);
            runInAction(() => {
              view.sel = null;
              view.sheet = false;
            });
            focusSoon('#dmUndo');
          }}
        >
          Remove
        </button>
      </div>
    </div>
  );
});

/** Narrow screens: the same details as a sheet. */
export const InspectorSheet = observer(({ f, c }: { f: Fight; c: Combatant | null }) => (
  <DmWindow
    open={!!c}
    onClose={() => {
      view.sheet = false;
    }}
    id="dmSheet"
    title={c ? <Name c={c} /> : null}
    quiet
    under
    back={c ? `[data-open="${c.id}"]` : undefined}
  >
    {c ? <Inspector key={c.id} f={f} c={c} /> : null}
  </DmWindow>
));
