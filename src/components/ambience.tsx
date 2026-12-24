import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, theme } from '../app/look';
import { CLASS_COLOR, CLASSES } from '../data/classes-races';
import { maxHp } from '../features/combat/CombatHud';
import { endEncounter } from '../features/combat/encounter';
import { classArtSrc, hdLongRest, hdLongRestBack, STRESS_MAX } from '../rules/build';
import { pactFor } from '../rules/casting';
import { fxStat } from '../rules/effects';
import { restEndsToggles } from '../rules/features';
import { shapeAfterRest } from '../rules/forms';
import { tmRest } from '../rules/tempMods';
import { S } from '../store/state';
import { asset, num } from '../util';
import { replay } from './common';

// ---------- Immersion: class ambience, hit/heal flashes, rest ceremonies ----------

/** Tints the page, header and browser chrome with the hero's class colour. */
export const ClassAmbience = observer(() => {
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  const look = theme().id;
  const src = S.classId && CLASSES[S.classId] ? classArtSrc(S.classId) : '';
  const dying = maxHp() > 0 && Math.max(0, num(S.hpCurrent)) <= 0;
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--class', accent);
    root.setProperty('--class-dim', `${accent}30`);
    // theme-color wants a flat colour: the page background's own mix (see --bg).
    const h = accent.replace('#', '');
    const [k, base] = CLASSIC ? [0.22, [0x14, 0x10, 0x0b]] : [0.07, [0x12, 0x17, 0x1b]];
    const mix = (i: number) =>
      Math.round(parseInt(h.slice(i * 2, i * 2 + 2), 16) * k + base[i] * (1 - k))
        .toString(16)
        .padStart(2, '0');
    // A theme has a background of its own; the browser has already mixed it.
    const own =
      CLASSIC || look === 'slate'
        ? ''
        : getComputedStyle(document.getElementById('scene') || document.body).backgroundColor;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', own || `#${mix(0)}${mix(1)}${mix(2)}`);
  }, [accent, look]);
  useEffect(() => {
    // At 0 HP the whole binder dims under a slow red vignette, on every tab.
    document.body.classList.toggle('hp-zero', dying);
  }, [dying]);
  const title = `${S.name ? `${S.name} — ` : ''}Hero's Codex`;
  useEffect(() => {
    document.title = title;
  }, [title]);
  return <Scene src={src ? asset(src) : ''} />;
});
/** The backdrop: the hero's class art, two layers so a change crossfades once the new picture has loaded. */
function Scene({ src }: { src: string }) {
  const [st, setSt] = useState({ a: '', b: '', front: '' });
  useEffect(() => {
    if (!src) {
      setSt(s => ({ ...s, front: '' }));
      return;
    }
    let live = true;
    const img = new Image();
    img.onload = img.onerror = () => {
      if (live) setSt(s => (s.front === 'a' ? { ...s, b: src, front: 'b' } : { ...s, a: src, front: 'a' }));
    };
    img.src = src;
    return () => {
      live = false;
    };
  }, [src]);
  const layer = (k: 'a' | 'b') => (
    <div
      className={`scene-art${st.front === k ? ' on' : ''}`}
      id={`sceneArt${k.toUpperCase()}`}
      style={st[k] ? { backgroundImage: `url("${st[k]}")` } : undefined}
    />
  );
  return (
    <div className={`scene${st.front ? ' has-art' : ''}`} id="scene" aria-hidden="true">
      {layer('a')}
      {layer('b')}
      <div className="scene-shade" />
    </div>
  );
}
// One fixed, pointer-transparent vignette: a red edge flash on damage, a soft green one on healing. The dying state
// (body.hp-zero) reuses it.
let vignette: HTMLDivElement | null = null;
let flashTimer: ReturnType<typeof setTimeout>;
export const Vignette = () =>
  createPortal(
    <div
      id="fxVignette"
      className="fx-vignette"
      aria-hidden="true"
      ref={el => {
        vignette = el;
      }}
    />,
    document.body,
  );
/** The last blow or cure, for the design that draws them (spectacle.tsx). */
export const HIT = observable.box<{ id: number; kind: 'hit' | 'heal'; n: number } | null>(null, { deep: false });
let hits = 0;
export function screenFlash(kind: 'hit' | 'heal', n = 0) {
  HIT.set({ id: ++hits, kind, n });
  vignette?.classList.remove('hit', 'heal');
  replay(vignette, kind);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => vignette?.classList.remove('hit', 'heal'), 420);
}

// ---------- Rests ----------
const veil = observable.box<{ id: number; kind: 'short' | 'long'; back: number; pact: boolean; eased: boolean } | null>(
  null,
);
function ceremony(kind: 'short' | 'long', eased = false) {
  const id = Date.now();
  veil.set({
    id,
    kind,
    back: hdLongRestBack(),
    pact: !!pactFor() || num(S.pact?.total) > 0,
    eased,
  });
  setTimeout(() => {
    if (veil.get()?.id === id) runInAction(() => veil.set(null));
  }, 3000); // belt and braces if animations are off
}
/** A moon-blue or dawn-gold veil sweeps the screen with a one-line caption of what came back. */
export const RestVeil = observer(() => {
  const v = veil.get();
  if (!v) return null;
  return createPortal(
    <div
      key={v.id}
      className={`rest-veil ${v.kind}`}
      role="status"
      aria-live="polite"
      onAnimationEnd={e => {
        if (e.target === e.currentTarget) veil.set(null);
      }}
    >
      <div className="rest-veil-card">
        {v.kind === 'long' ? (
          <>
            <b>☀ Long Rest</b>
            <span>{`Dawn breaks. Hit points, spell slots and ${v.back} hit ${v.back === 1 ? 'die' : 'dice'} restored.`}</span>
            {v.eased ? <span>Stress eased by 1.</span> : null}
          </>
        ) : (
          <>
            <b>🌙 Short Rest</b>
            <span>{`An hour passes. Short-rest features${v.pact ? ' and pact slots' : ''} return.`}</span>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
});
// Spells cast without a slot (racial, feat or item magic) that come back on this rest.
function freeCastsBack(kind: 'short' | 'long') {
  for (const lv of S.spellLevels)
    for (const sp of lv.spells) if (sp.free && (kind === 'long' || sp.free.per === 'short')) sp.free.used = 0;
}
export function shortRest() {
  // Pact Magic comes back on a short rest — the pact pool only, never the Spellcasting slots beside it.
  // (A Warlock sheet whose slots are a hand-set table, with no pact pool, refills that table as before.)
  if (S.pact) S.pact.used = 0;
  else if (pactFor()) for (const lv of S.spellLevels) lv.used = 0;
  freeCastsBack('short');
  for (const f of S.features) if (f.combat && num(f.usesMax) > 0 && f.usesPer !== 'long') f.usesUsed = 0;
  endEncounter();
  restEndsToggles('short');
  shapeAfterRest();
  tmRest('short');
  ceremony('short');
}
export function longRest() {
  S.hpCurrent = num(S.hpMax) + fxStat('hpmax');
  S.hpTemp = 0;
  for (const lv of S.spellLevels) lv.used = 0;
  if (S.pact) S.pact.used = 0;
  freeCastsBack('long');
  hdLongRest();
  S.deathS = [false, false, false];
  S.deathF = [false, false, false];
  for (const f of S.features) if (f.combat && num(f.usesMax) > 0) f.usesUsed = 0; // long rest recharges everything
  endEncounter();
  restEndsToggles('long');
  shapeAfterRest();
  tmRest('long');
  // Homebrew stress eases by one step per long rest (never below 0).
  const stress = Math.max(0, Math.min(STRESS_MAX, num(S.stress)));
  S.stress = Math.max(0, stress - 1);
  ceremony('long', stress > 0);
}
