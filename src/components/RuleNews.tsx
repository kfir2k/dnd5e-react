import { observer } from 'mobx-react-lite';
import { newsKind, takeRule, undoRule } from '../rules/ruleNews';
import type { Feature } from '../types';

/** On a card whose rule was corrected. The player's own card is never changed: one button offers the correction, and
 *  the same button takes it back. */
export const RuleNews = observer(({ f }: { f: Feature }) => {
  const kind = newsKind(f);
  if (!kind) return null;
  const offer = kind === 'offer';
  return (
    <div className={`rn ${kind}`} role="status">
      <span className="rn-mark" aria-hidden={true} />
      <span className="rn-say">{offer ? 'This feature has a correction' : 'Updated to the corrected rule'}</span>
      <button type="button" className="rn-key" onClick={() => (offer ? takeRule(f) : undoRule(f))}>
        {offer ? 'Replace?' : 'Undo'}
      </button>
    </div>
  );
});
