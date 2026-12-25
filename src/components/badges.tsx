import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { CLASSIC } from '../app/look';
import { KIND_WORD, type Kind, kindsOf, limitsOf } from '../rules/describe';
import { usesUnlimited } from '../rules/effects';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';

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
export function RuleText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (text.length <= LONG) return <div className="locked-desc">{text}</div>;
  return (
    <>
      <div className={`locked-desc${open ? '' : ' cut'}`}>{text}</div>
      <button type="button" className="kb-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : 'Full rule'}
      </button>
    </>
  );
}
