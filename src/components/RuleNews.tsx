import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { I18N } from '../i18n/i18n';
import {
  keepMine,
  type NewsPart,
  newsKind,
  newsParts,
  takeRule,
  tookTyped,
  undoRule,
  type Words,
  wordChanges,
} from '../rules/ruleNews';
import { eqToast } from '../store/ui';
import type { Feature } from '../types';
import { CloseX, Modal } from './common';

/** Replaced: said once, with Undo beside it. After that Undo waits in the card's editor. */
function replace(f: Feature) {
  takeRule(f);
  eqToast(
    tookTyped(f)
      ? 'Replaced. The same bonus typed on your weapon was taken off, so it counts once'
      : 'Replaced with the corrected rule',
    () => {
      if (newsKind(f) === 'taken') undoRule(f);
    },
  );
}

/** The words the other side doesn't have are marked. In Hebrew a text is translated whole, so it stays in one piece. */
function marked({ text, mine, rule }: NewsPart): [Words, Words] | null {
  return text && mine[0] && rule[0] && I18N.lang !== 'he' ? wordChanges(mine[0], rule[0]) : null;
}
function Side({ says, words }: { says: string[]; words?: Words }) {
  return (
    <div className="rn-side">
      {words ? (
        <p>{words.map(([w, changed], i) => (changed ? <mark key={i}>{w}</mark> : <span key={i}>{w}</span>))}</p>
      ) : says.length ? (
        says.map((x, i) => <p key={i}>{x}</p>)
      ) : (
        <p className="rn-none">Nothing written</p>
      )}
    </div>
  );
}
/** The card and the corrected rule in two columns, and the decision. */
const Compare = observer(({ f, onClose }: { f: Feature; onClose: () => void }) => {
  const answer = (fn: (f: Feature) => void) => {
    onClose();
    fn(f);
  };
  return (
    <Modal open onClose={onClose} className="modal rn-modal" labelledBy="rnTitle">
      <CloseX onClick={onClose} />
      <h2 id="rnTitle">{f.title}</h2>
      <div className="rn-sides rn-heads">
        <b>On your card</b>
        <b>Corrected rule</b>
      </div>
      <div className="rn-parts">
        {newsParts(f).map(p => {
          const w = marked(p);
          return (
            <section key={p.label}>
              <h3>{p.label}</h3>
              <div className="rn-sides">
                <Side says={p.mine} words={w?.[0]} />
                <Side says={p.rule} words={w?.[1]} />
              </div>
            </section>
          );
        })}
      </div>
      <div className="rn-sides rn-keys">
        <button type="button" className="rn-key" onClick={() => answer(keepMine)}>
          Keep mine
        </button>
        <button type="button" className="rn-key go" onClick={() => answer(replace)}>
          Replace
        </button>
      </div>
    </Modal>
  );
});

/** One quiet line on a card whose rule was corrected. Nothing on the card changes by itself: the line opens what it
 *  says beside the corrected rule, and the player replaces it or keeps their own. Once replaced, a card being read says
 *  nothing more about it: Undo is in the editor (`editing`), until "Keep it" or the sheet is next opened. */
export const RuleNews = observer(({ f, editing }: { f: Feature; editing?: boolean }) => {
  const [open, setOpen] = useState(false);
  const kind = newsKind(f);
  const offer = kind === 'offer';
  if (!kind || !(offer || editing)) return null;
  return (
    // What is pressed in the window isn't a press on the card under it.
    <div className={`rn ${kind}`} onClick={e => e.stopPropagation()}>
      <span className="rn-mark" aria-hidden={true} />
      <span role="status">{offer ? 'This feature has a correction' : 'Replaced with the corrected rule'}</span>
      <button type="button" className="rn-link" onClick={() => (offer ? setOpen(true) : undoRule(f))}>
        {offer ? 'See the change' : 'Undo'}
      </button>
      {offer ? null : (
        <button type="button" className="rn-link rn-keep" onClick={() => keepMine(f)}>
          Keep it
        </button>
      )}
      {offer && open ? <Compare f={f} onClose={() => setOpen(false)} /> : null}
    </div>
  );
});
