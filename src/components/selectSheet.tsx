import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from './common';

// Every <select> opens as a big-rowed option sheet instead of the OS dropdown. The real <select> stays in the DOM and
// receives value + input/change events, so it behaves like any other. Only taps are intercepted — opening with the
// keyboard keeps the native, accessible control.
const open = observable.box<HTMLSelectElement | null>(null, { deep: false });
const close = () => runInAction(() => open.set(null));

/** The sheet's heading: the select's own title, or the field label it sits inside. */
function heading(sel: HTMLSelectElement) {
  return sel.title || sel.closest('label.fld')?.querySelector('span')?.textContent?.trim() || 'Choose an option';
}
function Sheet({ sel }: { sel: HTMLSelectElement }) {
  const onRef = useRef<HTMLButtonElement>(null);
  useEscape(true, close);
  useEffect(() => {
    onRef.current?.scrollIntoView({ block: 'center' });
  }, []);
  const pick = (v: string) => {
    sel.value = v;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  };
  const opt = (o: HTMLOptionElement, i: number) => {
    const on = o.value === sel.value;
    return (
      <button
        key={`${i}:${o.value}`}
        ref={on ? onRef : undefined}
        className={`sel-opt ${on ? 'on' : ''}`}
        disabled={o.disabled}
        onClick={() => pick(o.value)}
      >
        <span>{o.textContent?.trim() || '—'}</span>
        {on ? <i>✦</i> : null}
      </button>
    );
  };
  return (
    <div className="ui-dlg-bg sel-sheet-bg open" onClick={e => e.target === e.currentTarget && close()}>
      <div className="sel-sheet" role="listbox" aria-label={heading(sel)}>
        <h3>{heading(sel)}</h3>
        <div className="sel-opts">
          {[...sel.children].map((ch, i) =>
            ch instanceof HTMLOptGroupElement ? (
              <Fragment key={ch.label}>
                <div className="sel-group">{ch.label}</div>
                {[...ch.children].map((o, j) => opt(o as HTMLOptionElement, j))}
              </Fragment>
            ) : ch instanceof HTMLOptionElement ? (
              opt(ch, i)
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
export const SelectSheet = observer(() => {
  useEffect(() => {
    // Preventing the compat 'mousedown' is the one reliable way to stop the OS dropdown for both mouse and touch;
    // 'touchend' is also intercepted for browsers that open the picker earlier.
    const handler = (e: Event) => {
      const sel = (e.target as Element).closest?.('select');
      if (!sel || sel.disabled) return;
      e.preventDefault();
      if (!open.get()) runInAction(() => open.set(sel));
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchend', handler, { passive: false });
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchend', handler);
    };
  }, []);
  const sel = open.get();
  return sel ? createPortal(<Sheet sel={sel} />, document.body) : null;
});
/** ★ badge and weapon-tag tooltips open on TAP, not hover; a tap anywhere else closes them. */
export function useTapTips() {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      for (const sel of ['.sk-fx', '.wpn-tag[data-wtip]']) {
        const hit = (e.target as Element).closest(sel);
        for (const o of document.querySelectorAll(`${sel}.open`)) if (o !== hit) o.classList.remove('open');
        hit?.classList.toggle('open');
      }
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);
}
