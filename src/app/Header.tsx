import { runInAction, toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { longRest, shortRest } from '../components/ambience';
import { UsePips } from '../components/badges';
import { gi, LineIcon, useEscape } from '../components/common';
import { BindInput } from '../components/fields';
import { CLASS_ICON, CLASSES } from '../data/classes-races';
import { RINGS } from '../features/combat/board/face';
import { applyHpDelta, DeathDots, HpBar, HudFormula, HudMod, maxHp } from '../features/combat/CombatHud';
import { nextTurn, undoTurn } from '../features/combat/encounter';
import { CustomStats, hasCustomStats, QuickView, StatesList, TempAbilities } from '../features/combat/extras';
import { dmRuns, myTurn } from '../features/combat/follow';
import { openLevelUp } from '../features/levelup/LevelUp';
import { openLiveMap } from '../features/map/PlayerMap';
import { isLiveNow } from '../features/map/seen';
import { SlotTracker } from '../features/spells/SpellsPage';
import { classArtSrc } from '../rules/build';
import { usesUnlimited } from '../rules/effects';
import { inForm } from '../rules/forms';
import { calc, speedNow } from '../rules/hud';
import { saveTotal } from '../rules/tempMods';
import { S } from '../store/state';
import { eqToast, ui } from '../store/ui';
import type { Feature } from '../types';
import { asset, fmt, num } from '../util';
import { useDocked } from './layout';
import { useWater } from './portrait/useWater';
import { ICON, Tools } from './tools';
import { useFold } from './useFold';

// ---------- The hero panel ----------
// The one part of the sheet that is always on screen: who this is, their hit points, the four numbers people are asked
// for, and whatever can run out (slots, uses, conditions). Docked it is a column; on a narrower screen a bar whose
// chevron opens the rest. The portrait is the health gauge: it loses its colour from the top down as hit points go.

/** Short and Long Rest behind one button, in a portal so nothing clips it; it opens to whichever side has room. */
function RestMenu() {
  const [at, setAt] = useState<DOMRect | null>(null);
  const close = () => setAt(null);
  useEscape(!!at, close);
  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !at) return;
    const up = at.bottom + el.offsetHeight + 14 > window.innerHeight;
    el.style.top = `${up ? Math.max(8, at.top - el.offsetHeight - 6) : at.bottom + 6}px`;
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    const start = rtl ? window.innerWidth - at.right : at.left;
    el.style.insetInlineStart = `${Math.max(8, Math.min(start, window.innerWidth - el.offsetWidth - 8))}px`;
  }, [at]);
  const run = (fn: () => void) => () => {
    close();
    ui.heroOpen = false;
    fn();
  };
  return (
    <>
      <button
        type="button"
        className={`hero-act rest-btn${at ? ' on' : ''}`}
        id="restBtn"
        onClick={e => setAt(at ? null : e.currentTarget.getBoundingClientRect())}
        aria-label="Rest"
        aria-haspopup="menu"
        aria-expanded={!!at}
        title="Take a short or long rest"
      >
        <LineIcon d={ICON.moon} />
        <span className="btn-lbl">Rest</span>
      </button>
      {at
        ? createPortal(
            <>
              <div className="rest-pop-bg" onClick={close} />
              <div ref={pop} className="rest-pop" role="menu">
                <button id="shortRestBtn" role="menuitem" onClick={run(shortRest)} aria-label="Short rest">
                  <LineIcon d={ICON.moon} />
                  <span className="rp-name">Short Rest</span>
                  <span className="rp-hint">Spend hit dice to heal; Warlock pact slots return.</span>
                </button>
                <button id="longRestBtn" role="menuitem" onClick={run(longRest)} aria-label="Long rest">
                  <LineIcon d={ICON.sun} />
                  <span className="rp-name">Long Rest</span>
                  <span className="rp-hint">Full HP, all slots, half your hit dice back.</span>
                </button>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}

/** The share of the portrait still in colour. */
const lifePct = () => {
  const max = maxHp();
  return max > 0 ? Math.max(0, Math.min(100, (Math.max(0, num(S.hpCurrent)) / max) * 100)) : 100;
};

const Portrait = observer(({ large }: { large: boolean }) => {
  const box = useRef<HTMLSpanElement>(null);
  const icon = CLASS_ICON[S.classId];
  const art = S.classId && CLASSES[S.classId] ? asset(classArtSrc(S.classId)) : '';
  const src = S.portrait || art;
  const life = lifePct();
  // Only the large one: the strip's and the bar's are too small to see water in. (The heights are those of .hero-pic i.)
  useWater(box, large ? src : '', S.portrait ? 0.03 : 0.5, lifePct);
  const bg = src ? { backgroundImage: `url("${src}")` } : undefined;
  return (
    <span
      ref={box}
      className={`hero-pic${src ? '' : ' empty'}${S.portrait ? '' : ' art'}${life < 100 ? ' hurt' : ''}`}
      id="hdrSigil"
      aria-hidden="true"
      style={{ '--life': `${life}%` }}
    >
      <i className="hero-pic-gone" style={bg} />
      <i className="hero-pic-live" style={bg} />
      {src ? null : gi(icon)}
    </span>
  );
});

/** Applies a change to the hit points and offers to take it back. */
export function changeHp(d: number) {
  if (!d) return;
  // In a beast form a hit can end the form too, which one number cannot put back: no Undo is offered there.
  const was = inForm()
    ? null
    : { hp: S.hpCurrent, temp: S.hpTemp, conc: S.concentration ? toJS(S.concentration) : null };
  applyHpDelta(d);
  eqToast(
    d < 0 ? `Took ${-d} damage` : `Healed ${d}`,
    was
      ? () =>
          runInAction(() => {
            S.hpCurrent = was.hp;
            S.hpTemp = was.temp;
            S.concentration = was.conc;
          })
      : undefined,
  );
}

/** The usual small changes, one tap each; any other number is typed on the damage pad. */
const HpSteps = () => (
  <div className="hp-steps" role="group" aria-label="Quick damage and healing">
    {[-10, -5, -1, 1, 5, 10].map(d => (
      <button
        key={d}
        type="button"
        className={`hp-key step ${d < 0 ? 'dmg' : 'heal'}`}
        onClick={() => changeHp(d)}
        aria-label={d < 0 ? `Take ${-d} damage` : `Heal ${d}`}
      >
        {d < 0 ? `−${-d}` : `+${d}`}
      </button>
    ))}
  </div>
);

const Vitals = observer(({ steps }: { steps: boolean }) => (
  <section className="hero-hp" aria-label="Hit Points">
    <div className="hero-hp-line">
      <span className="hero-hp-lbl">Hit Points</span>
      <span className="chud-nums">
        <BindInput path="hpCurrent" type="number" className="chud-in hero-hp-now" title="Current HP" />
        <span className="chud-slash">/</span>
        <BindInput path="hpMax" type="number" className="chud-in hero-hp-max" title="Hit point maximum" />
      </span>
      {num(S.hpTemp) > 0 ? (
        <button
          type="button"
          className="hero-temp"
          onClick={() => {
            ui.keypad = 'temp';
          }}
          title="Temporary HP — soaked before real HP"
        >
          {`+${num(S.hpTemp)} temp`}
        </button>
      ) : null}
    </div>
    <HpBar />
    {maxHp() === num(S.hpMax) ? null : (
      <div className="hero-hp-more">
        <HudFormula k="hpmax" />
        <span>{`= ${maxHp()}`}</span>
      </div>
    )}
    <div className="hero-hp-keys">
      <button
        type="button"
        className="hp-key dmg"
        id="heroDmg"
        onClick={() => {
          ui.keypad = 'dmg';
        }}
      >
        Damage
      </button>
      <button
        type="button"
        className="hp-key heal"
        id="heroHeal"
        onClick={() => {
          ui.keypad = 'heal';
        }}
      >
        Heal
      </button>
    </div>
    {steps ? <HpSteps /> : null}
  </section>
));

const STATS: [string, string, () => React.ReactNode][] = [
  ['ac', 'AC', () => num(S.ac)],
  ['init', 'Initiative', () => calc('initiative')],
  ['speed', 'Speed', () => speedNow() || S.speed || '—'],
  ['passive', 'Perception', () => calc('passive')],
];
/** Tap a number to see what it is made of. */
const Stats = observer(() => {
  const open = ui.heroStat;
  return (
    <section className="hero-stats" aria-label="Numbers">
      <div className="hero-stat-row">
        {STATS.map(([k, label, value]) => (
          <button
            key={k}
            type="button"
            className={`hero-stat hs-${k}${open === k ? ' on' : ''}`}
            aria-expanded={open === k}
            title={k === 'passive' ? 'Passive Perception' : undefined}
            onClick={() => {
              ui.heroStat = open === k ? '' : k;
            }}
          >
            <b>{value()}</b>
            <HudMod k={k} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      {open ? (
        <div className="hero-why">
          {/* AC and speed are the player's to overrule; the other two are worked out. */}
          {open === 'ac' || open === 'speed' ? (
            <label className="hero-set">
              <span>{open === 'ac' ? 'Armor Class' : 'Speed'}</span>
              <BindInput path={open} type={open === 'ac' ? 'number' : 'text'} />
            </label>
          ) : null}
          <HudFormula k={open} />
        </div>
      ) : null}
    </section>
  );
});

const Uses = observer(({ f }: { f: Feature }) => (
  <div className="hero-use">
    <span className="hero-use-n">{f.title}</span>
    <UsePips f={f} />
  </div>
));

const Turn = observer(() => {
  const enc = S.encounter;
  if (!enc) return null;
  const go = () => {
    const r = nextTurn();
    if (!r) return;
    ui.spentTurn.clear();
    const round = num(S.encounter?.round);
    eqToast(r.ended.length ? `Ended: ${r.ended.join(', ')}` : `Your turn — round ${round}.`, () => undoTurn(r.undo));
  };
  return (
    <section className="hero-sec hero-turn">
      <span>{num(enc.round) ? `Round ${num(enc.round)}` : 'Waiting for your first turn'}</span>
      {dmRuns() ? (
        myTurn() ? (
          <b className="hero-now">Your turn</b>
        ) : null
      ) : (
        <button type="button" className="hero-go" onClick={go} title="Tap as your turn starts">
          My turn
        </button>
      )}
    </section>
  );
});

/** The spell being concentrated on, and the save that keeps it, with this hero's own bonus. */
const Held = observer(() => (
  <div className="hero-held">
    <span className="hero-held-seal" aria-hidden="true">
      <LineIcon d={RINGS} size={20} />
    </span>
    <span className="hero-held-what">
      <small>Concentrating</small>
      <b>{S.concentration?.name}</b>
    </span>
    <button
      type="button"
      className="hero-x"
      onClick={() => {
        S.concentration = null;
      }}
      title="Drop concentration"
      aria-label="Drop concentration"
    >
      ✕
    </button>
    <p>
      <span className="hero-held-save">
        <span>Constitution save</span> <b>{fmt(saveTotal('con'))}</b>
      </span>
      <span>When hurt: DC 10, or half the damage if higher</span>
    </p>
  </div>
));

const More = observer(({ docked = false }: { docked?: boolean }) => {
  const down = maxHp() > 0 && num(S.hpCurrent) <= 0;
  const uses = S.features.filter(f => f.combat && num(f.usesMax) > 0 && !usesUnlimited(f) && (f.title || '').trim());
  const slots = S.spellLevels.some((lv, L) => L > 0 && lv.total > 0) || num(S.pact?.total) > 0;
  return (
    <div className="hero-more">
      {down && docked ? (
        <section className="hero-sec hero-death" aria-label="Death Saves">
          <h2>Death Saves</h2>
          <DeathDots />
        </section>
      ) : null}
      <Turn />
      <section className="hero-sec">
        <div className="hero-sec-h">
          <h2>Conditions</h2>
          <button
            type="button"
            className="hero-add"
            aria-label="Add a condition"
            title="Add a condition"
            onClick={() => {
              ui.conditions = true;
            }}
          >
            +
          </button>
        </div>
        <div className="hero-conds">
          {S.concentration ? <Held /> : null}
          <StatesList />
          <TempAbilities />
        </div>
      </section>
      {S.spellAbility || slots ? (
        <section className="hero-sec">
          <div className="hero-sec-h">
            <h2>Spell Slots</h2>
            {S.spellAbility ? (
              <span className="hero-dc">
                <span>{`DC ${calc('spellDC')}`}</span>
                <span>{`Attack ${calc('spellAtk')}`}</span>
              </span>
            ) : null}
          </div>
          {slots ? <SlotTracker /> : null}
        </section>
      ) : null}
      {uses.length ? (
        <section className="hero-sec">
          <h2>Limited uses</h2>
          {uses.map(f => (
            <Uses key={S.features.indexOf(f)} f={f} />
          ))}
        </section>
      ) : null}
      <section className="hero-sec hero-quick">
        <h2>Quick View</h2>
        <QuickView />
      </section>
      {hasCustomStats() ? (
        <section className="hero-sec hero-custom">
          <h2>Custom Stats</h2>
          <CustomStats />
        </section>
      ) : null}
      {/* Whatever room is left, the theme draws in it. */}
      {docked ? <div className="hero-art" aria-hidden="true" /> : null}
    </div>
  );
});

const SaveDot = observer(() => (
  <span
    id="saveStatus"
    className={`save-status${ui.saveStatus === 'saving…' ? ' pending' : ''}${ui.saveFlash ? ' flash' : ''}`}
    role="status"
    aria-live="polite"
    title={ui.saveStatus}
  >
    {ui.saveStatus}
  </span>
));

const Actions = observer(() => (
  <div className="hero-acts">
    <button
      type="button"
      className={`hero-act${S.inspiration ? ' lit' : ''}`}
      id="heroInsp"
      aria-pressed={!!S.inspiration}
      onClick={() => {
        S.inspiration = !S.inspiration;
      }}
      title="Inspiration: spend it for advantage on one roll"
    >
      <LineIcon d={ICON.star} />
      <span className="btn-lbl">{S.inspiration ? 'Inspired' : 'Inspire'}</span>
    </button>
    <RestMenu />
    <button
      type="button"
      className="hero-act lvlup-btn"
      id="levelUpBtn"
      onClick={() => {
        ui.heroOpen = false;
        openLevelUp();
      }}
      aria-label="Level up"
      title="Walk through this level's HP, ASI/Feat and a reminder of what's new"
    >
      <LineIcon d={ICON.up} />
      <span className="btn-lbl">Level Up</span>
    </button>
  </div>
));

/** True for as long as `open`, and a moment longer: what rolls up needs its contents until it has. */
function useLinger(open: boolean) {
  const [here, setHere] = useState(open);
  useEffect(() => {
    const wait = setTimeout(() => setHere(open), open ? 0 : 260);
    return () => clearTimeout(wait);
  }, [open]);
  return open || here;
}

export const Header = observer(() => {
  const docked = useDocked();
  const bar = useRef<HTMLElement>(null);
  const { slim, leaving, toggle } = useFold(bar, docked);
  const open = !docked && ui.heroOpen;
  const unrolled = useLinger(open);
  useEscape(open, () => {
    ui.heroOpen = false;
  });
  // What sticks to the top of a page parks under the bar; docked, nothing is above it.
  useEffect(() => {
    const root = document.documentElement.style;
    if (docked) {
      ui.heroOpen = false;
      root.setProperty('--nav-h', '0px');
      return;
    }
    const ro = new ResizeObserver(() => root.setProperty('--nav-h', `${bar.current?.offsetHeight ?? 0}px`));
    ro.observe(bar.current!);
    return () => ro.disconnect();
  }, [docked]);
  const down = maxHp() > 0 && num(S.hpCurrent) <= 0;
  const flags = S.states.length + (S.concentration ? 1 : 0);
  const line = [S.classLevel, S.race].map(x => String(x || '').trim()).filter(Boolean);
  return (
    <>
      {open ? (
        <div
          className="hero-veil"
          onClick={() => {
            ui.heroOpen = false;
          }}
        />
      ) : null}
      <header
        ref={bar}
        id="hero"
        className={`hero ${docked ? 'docked' : 'bar'}${slim ? ' slim' : ''}${open ? ' open' : ''}${down ? ' down' : ''}`}
        style={leaving ? { width: leaving } : undefined}
      >
        <div className="hero-top">
          <Portrait large={docked && !slim} />
          <div className="hero-id">
            <BindInput path="name" id="charNameHeader" placeholder="Character Name" autoComplete="off" />
            <span className="hero-line">
              {line.map((x, i) => (
                <span key={i}>{x}</span>
              ))}
            </span>
          </div>
          <SaveDot />
          {docked ? (
            <button
              type="button"
              className="hero-fold"
              aria-label="Toggle wide layout"
              aria-pressed={ui.wide}
              title={ui.wide ? 'Show the whole hero panel' : 'Narrow this panel to give the page more room'}
              onClick={toggle}
            >
              <LineIcon d={slim ? ICON.unfold : ICON.fold} />
            </button>
          ) : null}
        </div>
        <Vitals steps={docked && !slim} />
        <Stats />
        {!docked && down ? (
          <section className="hero-sec hero-death hero-bar-death" aria-label="Death Saves">
            <DeathDots />
          </section>
        ) : null}
        {docked ? (
          <>
            <More docked />
            <Actions />
          </>
        ) : (
          <>
            <div className="hero-barbtns">
              {isLiveNow() ? (
                <button
                  type="button"
                  className="hero-tool lm-live"
                  id="heroMap"
                  aria-label="DM’s map"
                  onClick={openLiveMap}
                >
                  <LineIcon d={ICON.map} />
                </button>
              ) : null}
              <button
                type="button"
                className="hero-tool"
                id="findBtn"
                aria-label="Search"
                onClick={() => {
                  ui.finder = true;
                }}
              >
                <LineIcon d={ICON.search} />
              </button>
              <button
                type="button"
                className={`hero-tool${open ? ' on' : ''}`}
                id="heroMore"
                aria-label="More about this hero"
                aria-expanded={open}
                onClick={() => {
                  ui.heroOpen = !ui.heroOpen;
                }}
              >
                <LineIcon d={ICON.caret} />
                {flags && !open ? <span className="hero-flag">{flags}</span> : null}
              </button>
            </div>
            <div className="hero-drop" inert={!open}>
              <HpSteps />
              {unrolled ? <More /> : null}
              <div className="hero-foot">
                <Actions />
                <Tools />
              </div>
            </div>
          </>
        )}
      </header>
    </>
  );
});
