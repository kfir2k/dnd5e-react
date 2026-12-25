import { observer } from 'mobx-react-lite';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LineIcon } from '../components/common';
import { maxHp } from '../features/combat/CombatHud';
import { fxImmunes, fxResists } from '../rules/effects';
import { inForm } from '../rules/forms';
import { S } from '../store/state';
import { eqToast, ui } from '../store/ui';
import { clamp, num } from '../util';
import { changeHp } from './Header';
import { ICON } from './tools';

// ---------- The damage pad ----------
// The number a hit did, on keys big enough for a thumb, with the result shown before it is applied. No text field, so a
// tablet never raises its own keyboard; on a laptop the number keys, Backspace and Enter do the same.

type Mode = 'dmg' | 'heal' | 'temp';
const MODES: [Mode, string][] = [
  ['dmg', 'Damage'],
  ['heal', 'Heal'],
  ['temp', 'Temporary'],
];

/** What this hero resists or shrugs off, where the damage is typed. */
const Defences = observer(() => {
  const resist = [...new Set(fxResists().flatMap(r => r.types))];
  const immune = fxImmunes();
  if (!resist.length && !immune.length) return null;
  const line = (label: string, list: string[]) =>
    list.length ? (
      <p>
        <b>{label}</b> <span>{list.map(t => t.replace('all-but:', 'all but ')).join(', ')}</span>
      </p>
    ) : null;
  return (
    <div className="pad-def">
      {line('Resistant', resist)}
      {line('Immune', immune)}
    </div>
  );
});
const Pad = observer(({ mode }: { mode: Mode }) => {
  const [typed, setTyped] = useState('');
  const [half, setHalf] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = () => {
    ui.keypad = null;
  };
  const resisting = mode === 'dmg' && fxResists().length > 0;
  const n = half && resisting ? Math.floor(num(typed) / 2) : num(typed);
  const press = (k: string) =>
    setTyped(t => (k === 'back' ? t.slice(0, -1) : `${t}${k}`.replace(/^0+(?=\d)/, '').slice(0, 3)));
  const apply = () => {
    if (mode === 'temp') {
      if (!typed) return;
      const was = S.hpTemp;
      S.hpTemp = n;
      eqToast(`${n} temporary HP`, () => {
        S.hpTemp = was;
      });
    } else if (n) changeHp(mode === 'dmg' ? -n : n);
    else return;
    close();
  };
  // Where the hit points land. A beast form takes the hit first, so nothing is promised there.
  const now = num(S.hpCurrent);
  const after =
    mode === 'dmg' ? Math.max(0, now - Math.max(0, n - num(S.hpTemp))) : Math.max(now, clamp(now + n, 0, maxHp()));

  const keys = useRef({ press, apply, close });
  keys.current = { press, apply, close };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) keys.current.press(e.key);
      else if (e.key === 'Backspace') keys.current.press('back');
      else if (e.key === 'Escape') keys.current.close();
      // Enter on a focused key or mode presses that; anywhere else it applies.
      else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') keys.current.apply();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', h);
    return () => {
      document.removeEventListener('keydown', h);
      back?.focus?.();
    };
  }, []);
  return (
    <div className="pad-bg" onClick={e => e.target === e.currentTarget && close()}>
      <div
        className={`pad ${mode}`}
        id="hpPad"
        role="dialog"
        aria-modal="true"
        aria-label="Hit Points"
        ref={box}
        tabIndex={-1}
      >
        <div className="pad-modes">
          {MODES.map(([m, l]) => (
            <button
              key={m}
              type="button"
              className={`pad-mode${m === mode ? ' on' : ''}`}
              aria-pressed={m === mode}
              onClick={() => {
                ui.keypad = m;
                box.current?.focus();
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <output className="pad-out" id="padOut">
          <b className={typed ? '' : 'none'}>{typed || '0'}</b>
          <span className="pad-after">
            {mode === 'temp' ? (
              <span>{`${num(S.hpTemp)} → ${typed ? n : num(S.hpTemp)}`}</span>
            ) : inForm() ? null : (
              <span>{`${now} → ${n ? after : now}`}</span>
            )}
          </span>
        </output>
        {resisting ? (
          <button
            type="button"
            className={`pad-half${half ? ' on' : ''}`}
            aria-pressed={half}
            onClick={() => setHalf(!half)}
          >
            Half damage: resisted
          </button>
        ) : null}
        {mode === 'dmg' ? <Defences /> : null}
        <div className="pad-keys">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => (
            <button key={k} type="button" onClick={() => press(k)}>
              {k}
            </button>
          ))}
          <button type="button" aria-label="Close" onClick={close}>
            ✕
          </button>
          <button type="button" onClick={() => press('0')}>
            0
          </button>
          <button type="button" aria-label="Delete the last digit" onClick={() => press('back')}>
            <LineIcon d={ICON.back} size={24} />
          </button>
        </div>
        <button type="button" className="pad-go" id="padGo" disabled={mode === 'temp' ? !typed : !n} onClick={apply}>
          {mode === 'dmg' ? `Take ${n} damage` : mode === 'heal' ? `Heal ${n}` : `Set ${n} temporary HP`}
        </button>
      </div>
    </div>
  );
});

export const Keypad = observer(() => (ui.keypad ? createPortal(<Pad mode={ui.keypad} />, document.body) : null));
