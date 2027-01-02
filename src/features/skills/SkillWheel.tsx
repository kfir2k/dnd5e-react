import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { scale } from '../../app/size';
import { gi } from '../../components/common';
import { AB_ICON } from '../../components/glyphs';
import { SKILLS } from '../../data/classes-races';
import { effSkill } from '../../rules/effects';
import { skillTotal } from '../../rules/tempMods';
import { fmt } from '../../util';
import { Seal } from '../combat/board/art';
import { abilityName, Medal, SkillDetail, Tags, Trained } from './SkillViews';

// ---------- The wheel: every skill stands on one ring, and the one chosen fills the stage in its middle ----------
// The ring is as wide as the page allows and as tall as eighteen places need: flat on a wide screen, upright on a phone.
// It is squarer than an ellipse, which leaves the stage its corners. The places are equally far apart along it, and a
// name stands on its outer side (above in the upper half, below in the lower), so nothing is written across the ring.

const ORDER = ['str', 'dex', 'int', 'wis', 'cha'].map(ab => ({
  ab,
  skills: SKILLS.filter(s => s[2] === ab).map(s => s[0]),
}));
/** Between two abilities, in places. */
const GAP = 0.3;
const PLACES = SKILLS.length + ORDER.length * GAP;
const STEPS = 720;
/** 1 is an ellipse, 0 a box. */
const ROUND = 0.62;
const bow = (v: number) => Math.sign(v) * Math.abs(v) ** ROUND;
const angle = (i: number) => (i / STEPS) * 2 * Math.PI - Math.PI / 2;
/** How far along a ring of half-width a and half-height b each step is: clockwise from the top. */
function along(a: number, b: number) {
  const sum = [0];
  for (let i = 1; i <= STEPS; i++) {
    const [t, u] = [angle(i), angle(i - 1)];
    sum.push(
      sum[i - 1] + Math.hypot(a * (bow(Math.cos(t)) - bow(Math.cos(u))), b * (bow(Math.sin(t)) - bow(Math.sin(u)))),
    );
  }
  return sum;
}

function lay(width: number) {
  const phone = width < 480;
  // How far apart they stand, and how much of the ring's middle belongs to them.
  const pitch = phone ? 93 : width < 820 ? 105 : 118;
  const inset = phone ? 36 : 54;
  const a = width / 2 - (phone ? 42 : 58);
  let b = phone ? 250 : 236;
  let sum = along(a, b);
  while (sum[STEPS] < PLACES * pitch && b < 520) {
    b += 6;
    sum = along(a, b);
  }
  const edge = phone ? 62 : 72;
  const height = 2 * (edge + b);
  const [cx, cy] = [width / 2, edge + b];
  const at = (place: number) => {
    const want = (((place / PLACES) % 1) + 1) % 1;
    return angle(sum.findIndex(s => s >= want * sum[STEPS]));
  };
  const on = (t: number, in_ = 0) => [cx + (a - in_) * bow(Math.cos(t)), cy + (b - in_) * bow(Math.sin(t))] as const;
  let n = GAP / 2 - 0.5;
  const nodes: Record<string, readonly [number, number]> = {};
  const arcs = ORDER.map(({ ab, skills }) => {
    const from = n;
    for (const k of skills) nodes[k] = on(at(n++ + 0.5));
    const to = n;
    n += GAP;
    const pts = Array.from({ length: 41 }, (_, i) => on(at(from + 0.08 + ((to - from - 0.16) * i) / 40), inset));
    return {
      ab,
      d: `M${pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}`,
      // Its sign opens it: there it has no medallion over it.
      sign: on(at(from + 0.08), inset),
    };
  });
  return {
    width,
    height,
    cx,
    cy,
    nodes,
    arcs,
    stage: [2 * (a - inset) - (phone ? 26 : 60), 2 * (b - inset) - 24] as const,
  };
}
const best = () => SKILLS.map(s => s[0]).reduce((a, b) => (skillTotal(b) > skillTotal(a) ? b : a));

export const SkillWheel = observer(() => {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Something always stands on the stage: what the hero does best, until another is chosen.
  const [at, setAt] = useState(best);
  useLayoutEffect(() => {
    const el = box.current!;
    // (Nothing wide is a page that isn't shown.)
    const measure = () => el.clientWidth && setWidth(Math.round(el.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const by = scale();
  // (Laid out in px of the design, then drawn at the size of the interface.)
  const g = useMemo(() => (width ? lay(width / by) : null), [width, by]);
  const choose = (k: string) => {
    if (k === at) return;
    setAt(k);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      stage.current?.animate(
        [
          { opacity: 0, scale: 0.94 },
          { opacity: 1, scale: 1 },
        ],
        {
          duration: 260,
          easing: 'cubic-bezier(.2,.75,.25,1)',
        },
      );
  };
  const ab = SKILLS.find(s => s[0] === at)![2];
  const spot = g?.nodes[at];
  return (
    <div ref={box} className={`sk-view sk-wheel sk-ab-${ab}`} style={g ? { height: g.height * by } : undefined}>
      {g && spot ? (
        <>
          <div className="skw-back" aria-hidden="true">
            <span className="skw-seal">
              <Seal name={at} level={2} />
            </span>
            <svg viewBox={`0 0 ${g.width} ${g.height}`} width={g.width * by} height={g.height * by}>
              <defs>
                <linearGradient
                  id="skwRay"
                  gradientUnits="userSpaceOnUse"
                  x1={g.cx}
                  y1={g.cy}
                  x2={spot[0]}
                  y2={spot[1]}
                >
                  <stop offset="0.45" stopColor="var(--accent)" stopOpacity="0" />
                  <stop offset="1" stopColor="var(--accent)" stopOpacity="0.6" />
                </linearGradient>
              </defs>
              <Ray from={[g.cx, g.cy]} to={spot} />
              {g.arcs.map(arc => (
                <path key={arc.ab} className={`skw-arc sk-ab-${arc.ab}${arc.ab === ab ? ' on' : ''}`} d={arc.d} />
              ))}
            </svg>
          </div>
          {ORDER.map(({ ab: a, skills }, i) => (
            <div key={a} role="group" aria-label={abilityName(a)} className={`sk-ab-${a}`}>
              <span
                className={`skw-sign${a === ab ? ' on' : ''}`}
                style={{ insetInlineStart: g.arcs[i].sign[0] * by, top: g.arcs[i].sign[1] * by }}
                title={abilityName(a)}
              >
                {gi(AB_ICON[a])}
              </span>
              {skills.map(k => (
                <button
                  key={k}
                  type="button"
                  className={`skw-node p${effSkill(k)}${at === k ? ' open' : ''}${g.nodes[k][1] < g.cy - 1 ? ' up' : ''}${g.nodes[k][0] < g.cx - 1 ? ' before' : ''}`}
                  data-skill={k}
                  aria-pressed={at === k}
                  style={{ insetInlineStart: g.nodes[k][0] * by, top: g.nodes[k][1] * by }}
                  onClick={() => choose(k)}
                >
                  <Medal k={k} />
                  <Tags k={k} />
                  <span className="sk-num">{fmt(skillTotal(k))}</span>{' '}
                  <span className="sk-nm">{SKILLS.find(s => s[0] === k)![1]}</span>
                  <Trained k={k} />
                </button>
              ))}
            </div>
          ))}
          <div
            ref={stage}
            className="skw-stage sk-detail"
            style={{ insetInlineStart: g.cx * by, top: g.cy * by, width: g.stage[0] * by, maxHeight: g.stage[1] * by }}
          >
            <SkillDetail k={at} />
          </div>
        </>
      ) : null}
    </div>
  );
});
/** A beam from the stage to the one that stands on it. */
function Ray({ from: [x, y], to: [u, v] }: { from: readonly [number, number]; to: readonly [number, number] }) {
  const len = Math.hypot(u - x, v - y) || 1;
  const [nx, ny] = [(-(v - y) / len) * 34, ((u - x) / len) * 34];
  return <path fill="url(#skwRay)" d={`M${x} ${y}L${u + nx} ${v + ny}L${u - nx} ${v - ny}Z`} />;
}
