import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { KIND_WORD, type Kind, kindsOf, limitsOf } from '../rules/describe';
import type { Feature, LibEntry } from '../types';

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
/** The line under a feature's name: what it takes, how much is left, when it comes back, what it costs. */
export const FeatureFacts = observer(({ f }: { f: Feature }) => {
  const kinds = kindsOf(f);
  const limits = limitsOf(f);
  if (!kinds.length && !limits.length) return null;
  return (
    <div className="kb-row">
      {kinds.map(k => (
        <KindBadge key={k} kind={k} />
      ))}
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
