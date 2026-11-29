import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// ---------- Themed dialogs ----------
// Promise-based replacements for alert()/confirm() in the binder's own chrome; callers .then().
interface DialogOptions {
  title?: string;
  msg?: string;
  ok?: string;
  cancel?: string;
  danger?: boolean;
}
interface OpenDialog extends DialogOptions {
  id: number;
  done: (v: boolean) => void;
}
const open = observable.array<OpenDialog>([], { deep: false });
let seq = 0;

export function uiDialog(o: DialogOptions): Promise<boolean> {
  return new Promise(res => {
    const id = ++seq;
    const done = (v: boolean) => {
      const i = open.findIndex(d => d.id === id);
      if (i < 0) return;
      runInAction(() => open.splice(i, 1));
      res(v);
    };
    runInAction(() => open.push({ ...o, id, done }));
  });
}
export const uiAlert = (msg: string, title = 'Heads up') => uiDialog({ title, msg, ok: 'OK' });
export const uiConfirm = (msg: string, o: DialogOptions = {}) =>
  uiDialog({ title: 'Are you sure?', ok: 'Yes', cancel: 'Cancel', ...o, msg });
export const dialogOpen = () => open.length > 0;

function Dialog({ d }: { d: OpenDialog }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') d.done(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [d]);
  return (
    <div className="ui-dlg-bg open" onClick={e => e.target === e.currentTarget && d.done(false)}>
      <div className="ui-dlg" role="dialog" aria-modal="true">
        <h3>{d.title || 'Are you sure?'}</h3>
        <p>{d.msg || ''}</p>
        <div className="ui-dlg-btns">
          {d.cancel ? (
            <button className="ui-dlg-cancel" onClick={() => d.done(false)}>
              {d.cancel}
            </button>
          ) : null}
          <button ref={okRef} className={`ui-dlg-ok ${d.danger ? 'danger' : ''}`} onClick={() => d.done(true)}>
            {d.ok || 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}

export const Dialogs = observer(() =>
  createPortal(
    open.map(d => <Dialog key={d.id} d={d} />),
    document.body,
  ),
);
