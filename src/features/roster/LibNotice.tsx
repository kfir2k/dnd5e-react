import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { pick } from '../../app/look';
import { canPutBack, clearLibNote, LIB_NOTE, putBackLibraryCards } from '../../rules/libUpdate';
import { saveLoaded } from '../../store/roster';

/** Said once, after the rules library was corrected: which cards have a correction to look at. No card was changed. */
export const LibNotice = observer(() => {
  const [open, setOpen] = useState(false);
  const { offers, added } = LIB_NOTE;
  if (!offers.length && !added.length) return null;
  const done = () => {
    clearLibNote();
    saveLoaded();
  };
  const list = (label: string, names: string[]) =>
    names.length ? (
      <p className="sb-list">
        <b>{label}</b>{' '}
        {[...new Set(names)].map((t, i) => (
          <span key={i} className="sb-item">
            {t}
          </span>
        ))}
      </p>
    ) : null;
  return (
    <div className="safety-bar" id="libNotice" role="status">
      <span className="sb-ico">📖</span>
      <span className="sb-msg">
        {offers.length
          ? pick(
              'Some rules were corrected. Your cards were not changed.',
              'Some rules were corrected. Your cards were not changed: on Features, each one shows you the change and you decide.',
            )
          : 'The rules library has something new for this hero, and it was added. Your cards were not changed.'}
      </span>
      <button className="sb-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the list' : 'Which ones'}
      </button>
      {canPutBack() ? (
        <button className="sb-btn" onClick={putBackLibraryCards}>
          Take out what was added
        </button>
      ) : null}
      <button className="sb-btn primary" onClick={done}>
        Got it
      </button>
      {open ? (
        <div className="sb-more">
          {offers.length
            ? pick(<p className="sb-list">On Features, each one shows you the change and you decide.</p>, null)
            : null}
          {list('With a correction:', offers)}
          {list('Added:', added)}
        </div>
      ) : null}
    </div>
  );
});
