import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { canPutBack, clearLibNote, LIB_NOTE, putBackLibraryCards } from '../../rules/libUpdate';
import { saveLoaded } from '../../store/roster';

/** Said once after a rules correction reached this sheet's cards: what changed, and the way back. */
export const LibNotice = observer(() => {
  const [open, setOpen] = useState(false);
  const { updated, added, removed, kept } = LIB_NOTE;
  const n = updated.length + added.length + removed.length;
  if (!n && !kept.length) return null;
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
        {n
          ? 'The rules on some of this hero’s cards were corrected. Cards you had changed yourself were left alone.'
          : 'Some rules were corrected. You had changed those cards, so they were left as they are.'}
      </span>
      <button className="sb-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the list' : 'What changed'}
      </button>
      {canPutBack() ? (
        <button className="sb-btn" onClick={putBackLibraryCards}>
          Put the old ones back
        </button>
      ) : null}
      <button className="sb-btn primary" onClick={done}>
        Got it
      </button>
      {open ? (
        <div className="sb-more">
          {list('Corrected:', updated)}
          {list('Added:', added)}
          {list('Removed:', removed)}
          {list('Yours, left alone:', kept)}
        </div>
      ) : null}
    </div>
  );
});
