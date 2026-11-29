import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { replay, useEscape } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { atkSummary } from '../../rules/attacks';
import { ckPlan } from '../../rules/cockpit';
import { S } from '../../store/state';
import type { TurnStep } from '../../store/ui';
import { ui } from '../../store/ui';
import type { Attack, Buff } from '../../types';
import { num } from '../../util';

// ---------- Turn Wizard: "The Reckoning Table" ----------
// Guided physical-dice resolution for a whole planned turn. It asks what the player rolled on the d20 (it never rolls
// anything itself) and on the damage dice, doubling every die on a crit. Entirely self-contained: it reads the attacks
// and plans but never writes back, so closing it discards its state. There is no target AC: a player rarely knows a
// monster's, so it only ever calls a nat 1 / nat-in-crit-range — anything else is "here's your total".
interface Result {
  nat: string;
  critRange: number;
  skipped: boolean;
  dmgRolls: Record<string, string[]>;
}
interface Resolved {
  missing?: boolean;
  a: Attack;
  c: ReturnType<typeof atkSummary>;
  nat: number | null;
  isNum: boolean;
  critRange: number;
  hit: boolean | null;
  crit: boolean;
  total: number | null;
  label: string;
  cls: string;
}
const TURN_WIZ = observable({ steps: [] as TurnStep[], cur: 0, results: [] as Result[], enter: false, leave: false });
let runeEl: HTMLDivElement | null = null;
const natRef: React.RefObject<HTMLInputElement | null> = { current: null };
const dice = (res: Result, key: string, count: number) =>
  Array.from({ length: count }, (_, i) => res.dmgRolls[key]?.[i] ?? '');
function setDie(res: Result, key: string, k: number, v: string) {
  const arr = (res.dmgRolls[key] || []).slice();
  while (arr.length <= k) arr.push('');
  arr[k] = v;
  res.dmgRolls[key] = arr;
}

// "1d8" -> {count:1,size:8}. Notation the app can't parse (custom text) returns null — those
// fall back to a single "type the total" box since there's no way to know how many dice to split.
export function parseDice(dieStr: string) {
  const m = /^(\d+)d(\d+)$/i.exec(String(dieStr || '').trim());
  return m
    ? {
        count: +m[1],
        size: +m[2],
      }
    : null;
}

export function sumDice(arr: string[] | undefined) {
  return Array.isArray(arr) ? arr.reduce((n: number, v) => n + num(v), 0) : 0;
}
// Everything the current step needs to know, derived fresh from S.attacks each time — never
// cached across renders, so an edited buff or magic bonus mid-wizard is picked up immediately.
function turnWizResolve(idx: number): Resolved {
  const st = TURN_WIZ.steps[idx],
    res = TURN_WIZ.results[idx];
  const a = S.attacks[st.atkIdx];
  if (!a) return { missing: true } as Resolved;
  const c = atkSummary(a);
  const nat = res.nat === '' || res.nat == null ? null : Number(res.nat);
  const isNum = nat != null && !Number.isNaN(nat);
  const critRange = num(res.critRange) || 20;
  let hit: boolean | null = null;
  let crit = false;
  let total: number | null = null;
  let label = '';
  let cls = 'tw-neutral';
  if (isNum) {
    total = nat + c.toHit;
    if (nat <= 1) {
      hit = false;
      label = 'Fate turns aside — a critical miss.';
      cls = 'tw-miss';
    } else if (nat >= critRange) {
      hit = true;
      crit = true;
      label = 'A masterstroke — critical hit!';
      cls = 'tw-crit';
    } else {
      label = `The die shows ${total}, all told.`;
      cls = 'tw-neutral';
    }
  }
  return {
    a,
    c,
    nat,
    isNum,
    critRange,
    hit,
    crit,
    total,
    label,
    cls,
  };
}
export function turnWizDamage(idx: number) {
  const r = turnWizResolve(idx);
  if (r.missing || !r.isNum || r.hit === false) return null;
  const res = TURN_WIZ.results[idx];
  const buffs = (r.a.buffs || []).filter((b: Buff) => b.on && (b.dice || '').trim());
  let sum = sumDice(res.dmgRolls.base);
  buffs.forEach((_: Buff, j: number) => {
    sum += sumDice(res.dmgRolls['b' + j]);
  });
  return sum + r.c.dmgMod;
}
// One dice source (the weapon's own die, or one buff's die) as a row of small per-die boxes —
// "2d8" on a crit means two physical d8s, so it's two boxes to add, not mental math the player
// has to do before typing one number. Notation the app can't parse (free-text custom dice) falls
// back to a single wide "total" box, since there's no die count to split it into.
export function diceRowView(res: Result, key: string, label: ReactNode, dieStr: string, crit: boolean) {
  const p = parseDice(dieStr);
  if (!p) {
    const arr = dice(res, key, 1);
    return (
      <div key={key} className="tw-dmg-row">
        <span className="tw-dmg-label">
          {label}
          <i>{`${dieStr}${crit ? ' ×2' : ''}`}</i>
        </span>
        <div className="tw-dice-inputs">
          <Field
            type="number"
            className="tw-die-in tw-die-wide"
            onText={v => {
              setDie(res, key, 0, v);
            }}
            placeholder="total"
            value={arr[0] || ''}
          />
        </div>
      </div>
    );
  }
  const count = crit ? p.count * 2 : p.count;
  const arr = dice(res, key, count);
  const inputs = Array.from(
    {
      length: count,
    },
    (_, k) => (
      <Field
        key={k}
        type="number"
        className="tw-die-in"
        onText={v => {
          setDie(res, key, k, v);
        }}
        placeholder={`d${p.size}`}
        value={arr[k] || ''}
      />
    ),
  );
  return (
    <div key={key} className="tw-dmg-row">
      <span className="tw-dmg-label">
        {label}
        <i>{`${count}d${p.size}${crit ? ' crit' : ''}`}</i>
      </span>
      <div className="tw-dice-inputs">{inputs}</div>
    </div>
  );
}
export function twDmgBoxView(idx: number, r: Resolved) {
  const res = TURN_WIZ.results[idx],
    a = r.a,
    c = r.c;
  const buffs = (a.buffs || []).filter((b: Buff) => b.on && (b.dice || '').trim());
  const d = turnWizDamage(idx);
  return (
    <div className="tw-dmgbox">
      {diceRowView(res, 'base', c.dmgType ? c.dmgType : 'Weapon', c.die, r.crit)}
      {buffs.map((b: Buff, j: number) =>
        diceRowView(res, 'b' + j, `+ ${b.name || 'buff'}${b.type ? ' ' + b.type : ''}`, b.dice, r.crit),
      )}
      <div className="tw-dmg-total">
        {'Damage: '}
        <b id="twDmgTotal">{d != null ? d : '—'}</b>
      </div>
    </div>
  );
}
// Every attack's current status, purely derived (never stored) — cheap enough to recompute for
// the whole plan on every keystroke, and what drives both the medallion chain and the closing
// report, so the player never has to wait for the final screen to see where the turn stands.
export function turnWizStepStatus(i: number) {
  const res = TURN_WIZ.results[i];
  if (res.skipped)
    return {
      icon: '—',
      cls: 'tw-skip',
      dmg: null,
    };
  const r = turnWizResolve(i);
  if (r.missing || !r.isNum)
    return {
      icon: '·',
      cls: '',
      dmg: null,
    };
  if (r.hit === false)
    return {
      icon: '✕',
      cls: 'tw-miss',
      dmg: null,
    };
  return {
    icon: r.crit ? '✸' : '✓',
    cls: r.crit ? 'tw-crit' : 'tw-hit',
    dmg: turnWizDamage(i),
  };
}
export function turnWizRunningTotal() {
  return TURN_WIZ.steps.reduce((n, _, i) => n + (turnWizStepStatus(i).dmg || 0), 0);
}
// The medallion chain above the card — progress marker and live per-attack summary in one,
// so the player never needs the final report just to see how the turn is going so far.
export function twMedallionsView() {
  const N = TURN_WIZ.steps.length,
    bits: ReactNode[] = [];
  TURN_WIZ.steps.forEach((st, i) => {
    if (i > 0) bits.push(<span key={`l${i}`} className="tw-medal-link" />);
    const s = turnWizStepStatus(i),
      isCur = i === TURN_WIZ.cur && TURN_WIZ.cur < N;
    bits.push(
      <span key={i} className={`tw-medal ${s.cls} ${isCur ? 'cur' : ''}`} id={`twMedal${i}`} title={st.name}>
        {s.dmg != null ? s.dmg : s.icon}
      </span>,
    );
  });
  return bits;
}
export function twStepView(idx: number) {
  const st = TURN_WIZ.steps[idx],
    res = TURN_WIZ.results[idx],
    N = TURN_WIZ.steps.length;
  if (res.skipped) {
    return (
      <>
        <div className="tw-eyebrow">{`Attack ${idx + 1} of ${N} · opponent blocked`}</div>
        <h2
          className="tw-name"
          style={{
            opacity: '.55',
          }}
        >
          {st.name}
        </h2>
        <p className="tw-skip-note">The opponent blocked this attack — no roll needed.</p>
        <button type="button" className="tw-skipbtn" onClick={toggleSkip}>
          ↺ Undo — it wasn't blocked
        </button>
        <div className="tw-nav">
          <button type="button" className="tw-back" onClick={back} disabled={idx === 0}>
            ← Back
          </button>
          <button type="button" className="tw-next" onClick={next}>
            {idx === N - 1 ? 'See the Reckoning →' : 'Next Strike →'}
          </button>
        </div>
      </>
    );
  }
  const r = turnWizResolve(idx);
  if (r.missing) {
    return (
      <>
        <p className="prep-note">This attack was removed from your character sheet.</p>
        <button type="button" className="tw-skipbtn" onClick={toggleSkip}>
          Skip
        </button>
      </>
    );
  }
  const { c } = r;
  const showDmg = r.isNum && r.hit !== false;
  return (
    <>
      <div className="tw-eyebrow">{`Attack ${idx + 1} of ${N}`}</div>
      <h2 className="tw-name">{st.name}</h2>
      <div className="tw-flourish">
        <span />
      </div>
      <p className="tw-ref">
        {'Strikes true on '}
        <b>{c.bonus}</b>
        {' · deals '}
        <b>{c.dmg}</b>
      </p>
      <div className="tw-critrow">
        <span>Crits on natural</span>
        <Pick
          onPick={v => {
            res.critRange = +v;
          }}
          value={res.critRange}
        >
          <option value="20">20</option>
          <option value="19">19-20</option>
          <option value="18">18-20</option>
        </Pick>
      </div>
      <div className="tw-rune-label">Cast the die, then speak its number</div>
      <div className="tw-rune-stage">
        <div
          className={`tw-rune ${r.isNum ? 'filled' : ''} ${r.crit ? 'tw-crit' : ''} ${r.hit === false ? 'tw-miss' : ''}`}
          id="twRune"
          ref={el => {
            runeEl = el;
          }}
        >
          <Field
            type="number"
            min="1"
            max="20"
            className="tw-nat-in"
            inputRef={natRef}
            onText={v => typeNat(v)}
            placeholder="1–20"
            autoComplete="off"
            value={res.nat}
          />
        </div>
      </div>
      <div className="tw-verdict-wrap">
        <div className={`tw-verdict ${r.isNum ? 'show ' + r.cls : ''}`} id="twVerdict">
          {r.isNum ? r.label : ''}
        </div>
      </div>
      <div id="twDmgSlot">{showDmg ? twDmgBoxView(idx, r) : null}</div>
      <button type="button" className="tw-skipbtn" onClick={toggleSkip}>
        Opponent blocked this attack
      </button>
      <div className="tw-nav">
        <button type="button" className="tw-back" onClick={back} disabled={idx === 0}>
          ← Back
        </button>
        <button type="button" className="tw-next" onClick={next}>
          {idx === N - 1 ? 'See the Reckoning →' : 'Next Strike →'}
        </button>
      </div>
    </>
  );
}
export function twReportView() {
  const rows = TURN_WIZ.steps.map((st, i) => {
    const s = turnWizStepStatus(i);
    const label =
      s.cls === 'tw-skip'
        ? 'Opponent blocked'
        : s.cls === 'tw-crit'
          ? 'Critical hit'
          : s.cls === 'tw-hit'
            ? 'Struck true'
            : s.cls === 'tw-miss'
              ? 'Missed'
              : 'Not cast';
    return (
      <div key={i} className="tw-srow">
        <span className="tw-sname">{st.name}</span>
        <span className={`tw-sverdict ${s.cls}`}>{label}</span>
        <span className="tw-sdmg">{s.dmg != null ? s.dmg : '—'}</span>
      </div>
    );
  });
  const hits = TURN_WIZ.steps.filter((_, i) => ['tw-hit', 'tw-crit'].includes(turnWizStepStatus(i).cls)).length;
  const crits = TURN_WIZ.steps.filter((_, i) => turnWizStepStatus(i).cls === 'tw-crit').length;
  const misses = TURN_WIZ.steps.filter((_, i) => turnWizStepStatus(i).cls === 'tw-miss').length;
  return (
    <>
      <div className="tw-eyebrow">The turn is spent</div>
      <h2 className="tw-name">The Reckoning</h2>
      <div className="tw-flourish">
        <span />
      </div>
      <div className="tw-summary">{rows}</div>
      <div className="tw-seal-wrap">
        <div className="tw-seal stamp" id="twSeal">
          <b id="twSealTotal">
            <CountUp to={turnWizRunningTotal()} />
          </b>
          <i>Damage</i>
        </div>
        <p className="tw-seal-caption">{`${hits} strike${hits === 1 ? '' : 's'} landed${crits ? `, ${crits} of them critical` : ''}${misses ? `, ${misses} missed` : ''}.`}</p>
      </div>
      <div className="tw-nav">
        <button type="button" className="tw-back" onClick={back}>
          ← Revisit
        </button>
        <button type="button" className="tw-next" onClick={close}>
          Close
        </button>
      </div>
    </>
  );
}

// Three ways in: one attack's own 🎲 button (only=[index]), the plan's attack steps, or — when the plan holds no
// attack — every named weapon on the sheet, each of which can be skipped.
export function openTurnWizard(only?: number[]) {
  let steps: TurnStep[];
  if (only) steps = only.filter(i => S.attacks[i]).map(i => ({ stepIdx: -1, atkIdx: i, name: S.attacks[i].name }));
  else {
    steps = ckPlan()
      .steps.map((p, i) => ({ p, i }))
      .filter(({ p }) => p.key.startsWith('atk:'))
      .map(({ p, i }) => ({ stepIdx: i, atkIdx: +p.key.split(':')[1], name: p.name }));
    if (!steps.length)
      steps = S.attacks.map((a, i) => ({ stepIdx: -1, atkIdx: i, name: a.name })).filter(s => (s.name || '').trim());
  }
  if (!steps.length) return;
  TURN_WIZ.steps = steps;
  TURN_WIZ.cur = 0;
  TURN_WIZ.enter = false;
  TURN_WIZ.leave = false;
  TURN_WIZ.results = steps.map(() => ({ nat: '', critRange: 20, skipped: false, dmgRolls: {} }));
  ui.turnWiz = steps;
}
const close = () => {
  ui.turnWiz = null;
};
function goTo(next: number) {
  TURN_WIZ.leave = true;
  setTimeout(() => {
    runInAction(() => {
      TURN_WIZ.cur = next;
      TURN_WIZ.leave = false;
      TURN_WIZ.enter = true;
    });
  }, 280);
}
const back = () => {
  if (TURN_WIZ.cur > 0) goTo(TURN_WIZ.cur - 1);
};
const next = () => {
  if (TURN_WIZ.cur < TURN_WIZ.steps.length) goTo(TURN_WIZ.cur + 1);
};
function toggleSkip() {
  const r = TURN_WIZ.results[TURN_WIZ.cur];
  r.skipped = !r.skipped;
}
// Scatters a handful of embers from a crit's rune stone, once, right when a roll first turns out to be a crit.
function emberBurst() {
  if (!runeEl) return;
  const wrap = document.createElement('div');
  wrap.className = 'tw-embers';
  for (let k = 0; k < 10; k++) {
    const b = document.createElement('span');
    b.className = 'tw-ember-bit';
    const angle = Math.random() * Math.PI * 2;
    const dist = 36 + Math.random() * 40;
    b.style.setProperty('--ex', `${Math.cos(angle) * dist}px`);
    b.style.setProperty('--ey', `${Math.sin(angle) * dist}px`);
    b.style.animationDelay = `${Math.random() * 0.12}s`;
    wrap.appendChild(b);
  }
  runeEl.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1100);
}
function typeNat(v: string) {
  const wasCrit = turnWizResolve(TURN_WIZ.cur).crit;
  TURN_WIZ.results[TURN_WIZ.cur].nat = v;
  const r = turnWizResolve(TURN_WIZ.cur);
  if (!r.isNum) return;
  requestAnimationFrame(() => {
    replay(runeEl, 'settle');
    if (!r.crit || wasCrit) return;
    emberBurst();
    const card = runeEl?.closest('.tw-card');
    card?.classList.add('shake');
    setTimeout(() => card?.classList.remove('shake'), 400);
  });
}
function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const step = Math.max(1, Math.round(to / 16));
    let raf = 0;
    let shown = 0;
    const tick = () => {
      shown = Math.min(to, shown + step);
      setN(shown);
      if (shown < to) raf = requestAnimationFrame(tick);
    };
    const t = setTimeout(() => {
      raf = requestAnimationFrame(tick);
    }, 300);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return <>{n}</>;
}
const Table = observer(() => {
  useEscape(true, close);
  const cur = TURN_WIZ.cur;
  const summary = cur >= TURN_WIZ.steps.length;
  useEffect(() => {
    if (summary) return;
    natRef.current?.focus();
    if (turnWizResolve(cur).crit) emberBurst();
  }, [cur, summary]);
  return (
    <div className="ui-dlg-bg turn-wiz-bg open" onClick={e => e.target === e.currentTarget && close()}>
      <div className="ui-dlg turn-wiz" role="dialog" aria-modal="true">
        <span className="tw-corner tl">◆</span>
        <span className="tw-corner tr">◆</span>
        <span className="tw-corner bl">◆</span>
        <span className="tw-corner br">◆</span>
        <button type="button" className="tw-close" title="Close" onClick={close}>
          ✕
        </button>
        <h2 className="tw-title">🕯 Roll This Turn</h2>
        <div className="tw-medallions" id="twMedallions">
          {twMedallionsView()}
        </div>
        <div className="tw-cardwrap">
          <div
            key={cur}
            className={`tw-card${TURN_WIZ.enter ? ' enter' : ''}${TURN_WIZ.leave ? ' leave' : ''}`}
            id="twCard"
          >
            {summary ? twReportView() : twStepView(cur)}
          </div>
        </div>
      </div>
    </div>
  );
});
export const TurnWizard = observer(() => (ui.turnWiz ? createPortal(<Table />, document.body) : null));
