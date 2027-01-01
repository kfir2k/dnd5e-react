import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CAST } from '../features/combat/board/cast/cast';
import { ROSTER } from '../store/roster';
import { S } from '../store/state';
import { num } from '../util';
import { HIT } from './ambience';

// ---------- Moments ----------
// What a blow, a cure and a spell look like. Each is a few elements that animate themselves with transform and opacity and
// are gone within a second or so; nothing here can be tapped, read out or waited for. With "reduce motion" none are drawn:
// the toast and the numbers already say it all.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The first of these that is on screen. */
const seen = (...sel: string[]) => {
  for (const s of sel) {
    const el = document.querySelector<HTMLElement>(s);
    if (el?.offsetParent) return el;
  }
  return null;
};

/** Three claw marks and the number, over the portrait; or green motes rising from it. */
const Blow = observer(() => {
  const hit = HIT.get();
  const box = useRef<HTMLDivElement>(null);
  const id = hit?.id;
  const kind = hit?.kind;
  useLayoutEffect(() => {
    const el = box.current;
    const pic = seen('.hero .hero-pic');
    if (!el || !pic || !id) return;
    const r = pic.getBoundingClientRect();
    const side = Math.max(96, Math.min(r.width, r.height));
    el.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${side}px;height:${side}px`;
    if (kind === 'hit')
      pic.animate(
        [0, -7, 6, -4, 3, 0].map(x => ({ transform: `translateX(${x}px)` })),
        { duration: 340, easing: 'ease-out' },
      );
  }, [id, kind]);
  if (!hit || calm()) return null;
  return (
    <div className={`fx-blow ${hit.kind}`} key={hit.id} ref={box} aria-hidden="true">
      {hit.kind === 'hit' ? (
        <svg viewBox="0 0 100 100">
          <path d="M20 6Q42 48 34 96" />
          <path d="M46 0Q66 46 56 100" />
          <path d="M72 6Q90 46 80 94" />
        </svg>
      ) : (
        Array.from({ length: 9 }, (_, i) => (
          <i key={i} style={{ insetInlineStart: `${6 + i * 11}%`, animationDelay: `${((i * 37) % 9) * 38}ms` }} />
        ))
      )}
      {hit.n ? <b translate="no">{`${hit.kind === 'hit' ? '−' : '+'}${hit.n}`}</b> : null}
    </div>
  );
});

/** A seal opens behind the page when a slot is spent: one ring and one more point of its star for every spell level. */
function Seal({ level }: { level: number }) {
  const points = level + 2;
  const skip = points > 4 ? 2 : 1;
  const pt = (i: number, r: number) => {
    const a = (i * 2 * Math.PI) / points - Math.PI / 2;
    return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  };
  const lines = Array.from({ length: points }, (_, i) => `M${pt(i, 148)}L${pt((i + skip) % points, 148)}`).join('');
  return (
    <svg className="fx-seal" viewBox="-200 -200 400 400" aria-hidden="true">
      <g className="turn">
        {Array.from({ length: Math.min(level, 5) }, (_, i) => (
          <circle key={i} r={150 + i * 9} />
        ))}
        <circle className="runes" r="170" />
        <path d={lines} />
      </g>
      <g className="turn back">
        <circle className="runes" r="92" />
        <circle r="72" />
        <path d={Array.from({ length: points }, (_, i) => `M${pt(i, 72)}L${pt(i, 92)}`).join('')} />
      </g>
    </svg>
  );
}
const Casting = () => {
  const [cast, setCast] = useState({ id: 0, level: 0 });
  useEffect(
    () =>
      reaction(
        () => ({ hero: ROSTER.active, used: [...S.spellLevels.map(l => num(l.used)), num(S.pact?.used)] }),
        (now, was) => {
          if (!was || now.hero !== was.hero || now.used.length !== was.used.length) return;
          const up = now.used.flatMap((u, i) => (u === was.used[i] ? [] : [[i, u - was.used[i]]]));
          // One slot of one level: a cast. Anything else is a rest, an undo or another sheet.
          // A spell the stage is drawing has its seal there.
          if (up.length !== 1 || up[0][1] !== 1 || calm() || CAST.staged) return;
          const i = up[0][0];
          setCast(c => ({ id: c.id + 1, level: i === now.used.length - 1 ? num(S.pact?.lv) || 1 : Math.max(1, i) }));
        },
        { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
      ),
    [],
  );
  return cast.id ? <Seal key={cast.id} level={cast.level} /> : null;
};

/** Under a quarter of the hit points the portrait beats like a heart (shell of the hero panel: [data-wound]). */
const Wound = observer(() => {
  const max = num(S.hpMax);
  const hp = num(S.hpCurrent);
  const low = max > 0 && hp > 0 && hp <= max / 4;
  useEffect(() => {
    document.documentElement.toggleAttribute('data-wound', low);
  }, [low]);
  return null;
});

export const Spectacle = () => (
  <>
    <Blow />
    <Casting />
    <Wound />
  </>
);
