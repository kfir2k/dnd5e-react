import { observer } from 'mobx-react-lite';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASS_COLOR, RACE_IMG } from '../../data/classes-races';
import { ui } from '../../store/ui';
import { WIZ_STEP_META } from './data';
import { wizStartEmbers, wizWireParallax } from './fx';
import { carouselKey, flashVeil, setVeil, WizardScene, wizGo } from './scenes';
import { WIZ, wizCanContinue, wizCarItems, wizFreshState, wizTint } from './state';

// ---------- Character Wizard: guided, step-by-step creation ----------
export function openWizard() {
  Object.assign(WIZ, wizFreshState());
  ui.wizard = true;
}
function exit() {
  ui.wizard = false;
  ui.charSelect = true;
}
/** The focused class/race art bleeds into the whole stage: two layers, crossfaded once loaded. */
function Backdrop({ url }: { url: string }) {
  const [st, setSt] = useState({ a: '', b: '', front: '' });
  useEffect(() => {
    if (!url) {
      setSt(s => ({ ...s, front: '' }));
      return;
    }
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (live) setSt(s => (s.front === 'a' ? { ...s, b: url, front: 'b' } : { ...s, a: url, front: 'a' }));
    };
    img.onerror = () => {
      if (live) setSt(s => ({ ...s, front: '' }));
    };
    img.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <div className="wiz-backdrop" id="wizBackdrop">
      {(['a', 'b'] as const).map(k => (
        <div
          key={k}
          className={`wiz-bd-layer${st.front === k ? ' on' : ''}`}
          style={st[k] ? { backgroundImage: `url('${st[k]}')` } : undefined}
        />
      ))}
    </div>
  );
}
function backdropUrl() {
  if (WIZ.finished || WIZ.step >= 3) return WIZ.classId ? `class-art/${WIZ.classId}-hero.jpg` : '';
  if (WIZ.step === 1) {
    const id = wizCarItems('race')[WIZ.focus.race];
    return `race-art/${RACE_IMG[id] || id}.jpg`;
  }
  return WIZ.step === 2 ? `class-art/${wizCarItems('class')[WIZ.focus.class]}-hero.jpg` : '';
}
const Rail = observer(() => {
  const last = WIZ_STEP_META.length - 1;
  const goto = (i: number) => {
    if (!WIZ.animating && (i <= WIZ.step || WIZ.finished)) wizGo(i, false);
  };
  const back = () => {
    if (WIZ.animating) return;
    if (WIZ.finished) wizGo(7, false);
    else if (WIZ.step > 0) wizGo(WIZ.step - 1);
  };
  const next = () => {
    if (WIZ.animating || !wizCanContinue()) return;
    if (WIZ.step === last) wizGo(WIZ.step, true);
    else wizGo(WIZ.step + 1);
  };
  return (
    <div className="wiz-rail-fixed">
      <button
        className="wiz-rail-nav"
        id="wizBack"
        type="button"
        disabled={WIZ.step === 0 && !WIZ.finished}
        onClick={back}
      >
        ‹ Back
      </button>
      <div className="wiz-rail-track" id="wizRailTrack">
        <div className="wiz-rail-fill" style={{ width: `${WIZ.finished ? 100 : (WIZ.step / last) * 100}%` }} />
        {WIZ_STEP_META.map((m, i) => {
          const done = WIZ.finished || i < WIZ.step;
          const current = !WIZ.finished && i === WIZ.step;
          return (
            <div
              key={m.key}
              className={`wiz-rail-node ${done ? 'done' : ''} ${current ? 'current' : ''}`}
              onClick={() => goto(i)}
            >
              {done && !current ? '✓' : m.icon}
              <span className="rn-lbl">{m.label}</span>
            </div>
          );
        })}
      </div>
      <button
        className="wiz-rail-nav primary"
        id="wizNext"
        type="button"
        style={WIZ.finished ? { visibility: 'hidden' } : undefined}
        disabled={!wizCanContinue()}
        onClick={next}
      >
        {WIZ.step === last ? '⚜ Forge This Hero' : 'Continue ›'}
      </button>
    </div>
  );
});
export const Wizard = observer(() => {
  const open = ui.wizard;
  useEffect(() => {
    if (!open) return;
    wizWireParallax();
    wizStartEmbers();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exit();
        return;
      }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element)?.tagName || '')) return;
      if (carouselKey(e.key) && e.key !== 'Enter') e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const chosen = WIZ.raceId + WIZ.classId;
  useEffect(() => {
    if (chosen) flashVeil();
  }, [chosen]);
  const tint =
    WIZ.step === 2 && !WIZ.finished ? CLASS_COLOR[wizCarItems('class')[WIZ.focus.class]] || wizTint() : wizTint();
  const meta = WIZ.finished ? { roman: 'IX', label: 'Forged' } : WIZ_STEP_META[WIZ.step];
  return createPortal(
    <div className={`wiz-shell${open ? ' open' : ''}`} id="wizShell" style={{ '--wiz-tint': tint }}>
      <Backdrop url={open ? backdropUrl() : ''} />
      <canvas id="wizEmbers" />
      <div className="wiz-tint-layer" />
      <div className="wiz-vignette" />
      <div className="wiz-veil" id="wizVeil" ref={setVeil} />
      <div className="wiz-topbar">
        <div className="wiz-tag">
          <span id="wizTopRoman">{meta.roman}</span>
          {' · '}
          <b id="wizTopLabel">{meta.label}</b>
        </div>
        <button className="wiz-exit" id="wizExitBtn" type="button" onClick={exit}>
          Exit to manual Build
        </button>
      </div>
      <div className="wiz-scenewrap" id="wizSceneWrap">
        {open ? <WizardScene key={WIZ.finished ? 'finale' : WIZ.step} /> : null}
      </div>
      <Rail />
    </div>,
    document.body,
  );
});
