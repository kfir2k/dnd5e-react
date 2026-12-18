import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Pick } from '../../components/fields';
import type { Monster, MonsterAction } from '../../types';
import { fmt, mod } from '../../util';
import { average, d20, roll } from './dice';
import { byId, type Combatant, damage, type Fight, isPlayer, label, logRoll, parseNum } from './fight';
import { crText } from './library';
import { focusSoon, MonsterArt, type RollState, view } from './parts';

// ---------- A stat block ----------
// Attacks first, because that is what a DM needs mid-sentence. The same view reads a monster before it is added (no
// rolls) and runs it in a fight. The rules text is the SRD's own and stays in English.

export const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const AB_NAME = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/** The damage of one swing: the first dice and whatever comes with it, without alternatives or saved-for damage. */
const main = (a: MonsterAction) => (a.dmg ?? []).filter((d, i) => i === 0 || (!d.alt && !d.save));
const typesOf = (a: MonsterAction) =>
  main(a)
    .map(d => d.t)
    .join(' + ');
const rollDmg = (a: MonsterAction, crit: boolean) => main(a).reduce((n, d) => n + roll(d.d, crit), 0);

function begin(f: Fight, c: Combatant, a: MonsterAction, dice: boolean) {
  const die = dice && a.hit != null ? d20() : null;
  const dmg = dice && a.dmg?.length ? rollDmg(a, die === 20) : null;
  // Whoever was being attacked before, else the first opponent still standing.
  const kept = view.roll && view.roll.from === c.id ? byId(view.roll.target) : null;
  const foe = f.list.find(x => x.id !== c.id && !x.out && (isPlayer(x) || x.side === 'ally') === (c.side === 'enemy'));
  view.roll = {
    from: c.id,
    act: a,
    die,
    dmg: dmg == null ? '' : String(dmg),
    type: typesOf(a),
    target: (kept ?? foe)?.id ?? '',
  };
  if (dice)
    logRoll({
      kind: 'attack',
      who: label(c),
      what: a.n,
      ...(die != null ? { die, mod: a.hit, to: die + (a.hit ?? 0) } : {}),
      ...(dmg != null ? { n: dmg } : {}),
    });
  focusSoon('#dmRollDmg');
}

const RollPanel = observer(({ f, r }: { f: Fight; r: RollState }) => {
  const t = byId(r.target);
  const n = parseNum(r.dmg);
  const total = r.die == null ? null : r.die + (r.act.hit ?? 0);
  const ok = n != null && n > 0 && !!t;
  const apply = (amount: number) => {
    if (!t) return;
    damage(t.id, amount, r.act.n);
    view.roll = null;
    focusSoon(`[data-act="${CSS.escape(r.act.n)}"]`);
  };
  return (
    <div className="dm-rollbox" id="dmRoll" role="group" aria-label="Attack">
      <div className="dm-rollline">
        <b translate="no">{r.act.n}</b>
        {total != null ? (
          <span className={r.die === 20 ? 'dm-crit' : ''} id="dmRollHit">
            <span className="dm-step">{`${r.die} ${fmt(r.act.hit ?? 0)} = ${total}`}</span>
            {r.die === 20 ? <em>Critical hit</em> : r.die === 1 ? <em>Natural 1: misses</em> : null}
          </span>
        ) : null}
        {r.act.dc ? <span>{`DC ${r.act.dc[0]} ${r.act.dc[1].toUpperCase()}`}</span> : null}
        {t && total != null && t.ac != null && r.die !== 1 && r.die !== 20 ? (
          <span>{total >= t.ac ? `Hits AC ${t.ac}` : `Misses AC ${t.ac}`}</span>
        ) : null}
        <button
          type="button"
          className="dm-x"
          aria-label="Close the roll"
          onClick={() => {
            view.roll = null;
          }}
        >
          ✕
        </button>
      </div>
      <div className="dm-rollgrid">
        <label className="dm-fld fld">
          <span>Target</span>
          <Pick
            id="dmRollTarget"
            value={r.target}
            onPick={v => {
              r.target = v;
            }}
          >
            <option value="">Nobody yet</option>
            {f.list
              .filter(x => x.id !== r.from)
              .map(x => (
                <option key={x.id} value={x.id} translate="no">
                  {label(x)}
                </option>
              ))}
          </Pick>
        </label>
        <label className="dm-fld">
          <span>Damage</span>
          <input
            id="dmRollDmg"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={r.dmg}
            placeholder="From your dice"
            onChange={e => {
              r.dmg = e.target.value;
            }}
          />
        </label>
      </div>
      {t?.member ? (
        <p className="dm-hint">Their HP is on their own sheet: tell them the damage and they take it off.</p>
      ) : (
        <div className="dm-rollbtns">
          <button
            type="button"
            className="dm-btn hurt"
            id="dmRollApply"
            disabled={!ok}
            onClick={() => apply(n as number)}
          >
            {ok ? `Apply ${n} damage` : 'Apply damage'}
          </button>
          <button
            type="button"
            className="dm-btn"
            id="dmRollHalf"
            disabled={!ok || (n as number) < 2}
            title="After a successful save, or with resistance"
            onClick={() => apply(Math.floor((n as number) / 2))}
          >
            {ok ? `Half: ${Math.floor((n as number) / 2)}` : 'Half'}
          </button>
        </div>
      )}
    </div>
  );
});

const Action = observer(({ a, f, c }: { a: MonsterAction; f?: Fight; c?: Combatant }) => {
  const rolls = a.hit != null || !!a.dmg?.length;
  return (
    <li className="dm-act">
      <div className="dm-act-h">
        <b translate="no">{a.n}</b>
        {a.use ? (
          <span className="dm-flag" translate="no">
            {a.use}
          </span>
        ) : null}
        {/\bbonus action\b/i.test(a.d) ? <span className="dm-flag">Bonus action</span> : null}
        {a.hit != null ? <span className="dm-tohit">{`${fmt(a.hit)} to hit`}</span> : null}
        {a.dc ? <span>{`DC ${a.dc[0]} ${a.dc[1].toUpperCase()}`}</span> : null}
        {(a.dmg ?? []).map((d, i) => (
          <span key={i} className="dm-dice" translate="no">
            {`${d.alt ? 'or ' : ''}${average(d.d)} (${d.d}) ${d.t}${d.save ? ' after a save' : typeof d.alt === 'string' ? `, ${d.alt}` : ''}`}
          </span>
        ))}
        {f && c && rolls ? (
          <span className="dm-act-btns">
            <button type="button" className="dm-btn sm" data-act={a.n} onClick={() => begin(f, c, a, true)}>
              Roll
            </button>
            <button
              type="button"
              className="dm-btn sm"
              title="Type what your own dice show"
              onClick={() => begin(f, c, a, false)}
            >
              My dice
            </button>
          </span>
        ) : null}
      </div>
      <p translate="no" lang="en" dir="ltr">
        {a.d}
      </p>
    </li>
  );
});
const Section = ({ h, list, f, c }: { h: string; list?: MonsterAction[]; f?: Fight; c?: Combatant }) =>
  list?.length ? (
    <section className="dm-sb-sec">
      <h3>{h}</h3>
      <ul>
        {list.map((a, i) => (
          <Action key={i} a={a} f={f} c={c} />
        ))}
      </ul>
    </section>
  ) : null;

/** A d20 check or save, rolled on tap when the creature is in a fight. */
function Check({ l, n, c }: { l: string; n: number; c?: Combatant }) {
  if (!c) return <span>{`${l} ${fmt(n)}`}</span>;
  return (
    <button
      type="button"
      className="dm-chk"
      title="Roll it: the result goes in the log"
      onClick={() => {
        const die = d20();
        logRoll({ kind: 'attack', who: label(c), what: l, die, mod: n, to: die + n });
      }}
    >
      {`${l} ${fmt(n)}`}
    </button>
  );
}

/** `children` go right under what it can do this turn, above the numbers. */
export const StatBlock = observer(
  ({ m, f, c, children }: { m: Monster; f?: Fight; c?: Combatant; children?: ReactNode }) => {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const line = (l: string, v?: string) =>
      v ? (
        <p>
          <b>{l}</b>{' '}
          <span translate="no" lang="en">
            {v}
          </span>
        </p>
      ) : null;
    const r = view.roll;
    const fighting = f?.started ? c : undefined;
    return (
      <div className="dm-sb" id="dmStat">
        <p className="dm-sb-sub" translate="no" lang="en">
          {[`${m.size} ${m.type}${m.sub ? ` (${m.sub})` : ''}`, m.align, `CR ${crText(m.cr)}`]
            .filter(Boolean)
            .join(', ')}
        </p>
        {c && m.art ? <MonsterArt m={m} /> : null}
        {r && f && c && r.from === c.id ? <RollPanel f={f} r={r} /> : null}
        <Section h="Actions" list={m.actions} f={f} c={fighting} />
        <Section h="Reactions" list={m.reactions} f={f} c={fighting} />
        <Section h="Legendary actions" list={m.legendary} f={f} c={fighting} />
        {children}
        <div className="dm-ab">
          {m.ab.map((v, i) => (
            <div key={AB[i]}>
              <small>{AB_NAME[i]}</small>
              <b>{v}</b>
              <span className="dm-ltr">{fmt(mod(v))}</span>
            </div>
          ))}
        </div>
        <p className="dm-checks">
          <b>Saves</b>
          {AB.map((a, i) => (
            <Check key={a} l={AB_NAME[i]} n={m.saves?.[a] ?? mod(m.ab[i])} c={fighting} />
          ))}
        </p>
        {m.skills ? (
          <p className="dm-checks">
            <b>Skills</b>
            {Object.entries(m.skills).map(([k, v]) => (
              <Check key={k} l={cap(k.replace(/-/g, ' '))} n={v} c={fighting} />
            ))}
          </p>
        ) : null}
        {line('Armor Class', `${m.ac}${m.acNote ? ` (${m.acNote})` : ''}`)}
        {line('Hit Points', `${m.hp}${m.hpDice ? ` (${m.hpDice})` : ''}`)}
        {line('Speed', m.speed)}
        {line('Weak to', m.vuln)}
        {line('Resists', m.resist)}
        {line('Immune to', m.immune)}
        {line('Immune to conditions', m.condImmune)}
        {line('Senses', m.senses)}
        {line('Languages', m.lang)}
        <Section h="Traits" list={m.traits} />
      </div>
    );
  },
);
