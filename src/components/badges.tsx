import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef, useState } from 'react';
import { CLASSIC } from '../app/look';
import { KIND_WORD, type Kind, kindsOf, limitsOf } from '../rules/describe';
import { usesUnlimited } from '../rules/effects';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { LineIcon } from './common';
import { freeColumns, holdColumns, resize } from './opening';

const PILL: Record<Kind, string> = {
  action: 'pill-action',
  bonus: 'pill-bonus',
  reaction: 'pill-react',
  free: 'pill-free',
  passive: 'pill-passive',
};
/** Action, Bonus Action, Reaction, No action, Passive: always a shape and a word, never colour alone. */
export const KindBadge = ({ kind }: { kind: Kind }) => (
  <span className={`sp-pill kb ${PILL[kind]}`}>{KIND_WORD[kind]}</span>
);
export const KindBadges = ({ f }: { f: Feature | LibEntry }) => (
  <>
    {kindsOf(f).map(k => (
      <KindBadge key={k} kind={k} />
    ))}
  </>
);
/** A feature's uses, wherever they are shown: pips up to six, a counter beyond that. One tap changes one. */
export const UsePips = observer(({ f }: { f: Feature }) => {
  const max = num(f.usesMax);
  const used = Math.min(num(f.usesUsed), max);
  return max <= 6 ? (
    <span className="pips">
      {Array.from({ length: max }, (_, k) => (
        <button
          key={k}
          type="button"
          className={`pip${k < used ? ' used' : ''}`}
          aria-label={k < used ? 'Get one back' : 'Spend one'}
          onClick={() => {
            f.usesUsed = used + (k < used ? -1 : 1);
          }}
        />
      ))}
    </span>
  ) : (
    <span className="hero-count">
      <button type="button" onClick={() => (f.usesUsed = Math.min(max, used + 1))} aria-label="Spend one">
        −
      </button>
      <b>{`${max - used}/${max}`}</b>
      <button type="button" onClick={() => (f.usesUsed = Math.max(0, used - 1))} aria-label="Get one back">
        +
      </button>
    </span>
  );
});
/** The line under a feature's name: what it takes, how much is left, when it comes back, what it costs. */
export const FeatureFacts = observer(({ f }: { f: Feature }) => {
  const kinds = kindsOf(f);
  const pips = !CLASSIC && num(f.usesMax) > 0 && !usesUnlimited(f);
  const limits = limitsOf(f, !pips);
  if (!kinds.length && !limits.length && !pips) return null;
  return (
    <div className="kb-row">
      {kinds.map(k => (
        <KindBadge key={k} kind={k} />
      ))}
      {pips ? <UsePips f={f} /> : null}
      {limits.map(t => (
        <span key={t} className="kb-fact">
          {t}
        </span>
      ))}
    </div>
  );
});
/** A long rule shows its beginning; the rest is a tap away. */
const LONG = 230;
/** How many lines of it are shown; the stylesheet cuts at the same (`.rt`). */
const LINES = 3;
const DOWN = 'M6 9.5l6 6 6-6';
/** The new design: the text itself is what is tapped. It fades out over a small arrow, and unrolls where it stands. */
function Unrolling({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  // On a wide card a long rule may fit after all: then nothing promises more.
  const [more, setMore] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const cards = () => ref.current?.closest<HTMLElement>('.fv-group-cards,.fv-tl-cards') ?? null;
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => {
      if (el.offsetWidth) setMore(el.scrollHeight > (LINES + 0.6) * Number.parseFloat(getComputedStyle(el).lineHeight));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const list = cards();
    return () => {
      ro.disconnect();
      freeColumns(list);
    };
  }, []);
  const turn = () => {
    // Marking words to copy them is not a tap.
    if (!more || getSelection()?.toString()) return;
    const list = cards();
    holdColumns(list);
    const settle = resize(ref.current);
    setOpen(!open);
    requestAnimationFrame(() => {
      const moving = settle();
      const done = () => {
        if (!list?.querySelector('.rt.open')) freeColumns(list);
      };
      if (moving) moving.onfinish = done;
      else done();
    });
  };
  return (
    <div className={`rt${more ? ' more' : ''}${open ? ' open' : ''}`} onClick={turn}>
      <div ref={ref} className="locked-desc">
        {text}
      </div>
      {more ? (
        <button type="button" className="rt-key" aria-expanded={open} aria-label={open ? 'Show less' : 'Full rule'}>
          <LineIcon d={DOWN} size={18} />
        </button>
      ) : null}
    </div>
  );
}
export function RuleText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (text.length <= LONG) return <div className="locked-desc">{text}</div>;
  if (!CLASSIC) return <Unrolling text={text} />;
  return (
    <>
      <div className={`locked-desc${open ? '' : ' cut'}`}>{text}</div>
      <button type="button" className="kb-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : 'Full rule'}
      </button>
    </>
  );
}
