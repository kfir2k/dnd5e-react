import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I18N } from '../i18n/i18n';
import type { AsiRef } from '../rules/build';
import { applyBuild, asiEntry, asiLinkedFeat, editAsi, syncAsiFeat } from '../rules/build';
import { subclassNamesForClass } from '../rules/buildSub';
import { extraEntry } from '../rules/classes';
import { FEAT_SUGGESTIONS } from '../rules/features';
import { S } from '../store/state';
import { srch } from '../util';
import { useEscape } from './common';
import { FeatChoices } from './FeatChoices';
import { Field } from './fields';

// Subclass and feat pickers: a themed, always-centered sheet with a live search that also takes free text. (A
// popover under the field ran off the bottom of the screen on a tall page.)
export interface SuggestOptions {
  label: string;
  items: { n: string; d?: string }[];
  value: string;
  /** What clearing the field does, when it isn't obvious. */
  clearNote?: string;
  /** More than the first list holds, behind a button (spells outside the class's list). */
  wide?: { label: string; items: { n: string; d?: string }[] };
  onCommit: (v: string) => void;
}
const state = observable.box<SuggestOptions | null>(null, { deep: false });
export const openSuggest = (o: SuggestOptions) => runInAction(() => state.set(o));
export const suggestOpen = () => state.get() != null;
const close = () => runInAction(() => state.set(null));

const Sheet = ({ o }: { o: SuggestOptions }) => {
  const [q, setQ] = useState(o.value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  useEscape(true, close);
  const commit = (v: string) => {
    close();
    o.onCommit(v);
  };
  const text = q.trim();
  const ql = text.toLowerCase();
  const [wide, setWide] = useState(false);
  const pool = wide && o.wide ? o.wide.items : o.items;
  const items = pool.filter(x => !ql || srch(x.n).includes(ql));
  const exact = (o.wide?.items || o.items).some(
    x => x.n.toLowerCase() === ql || (I18N.lang === 'he' && I18N.t(x.n).toLowerCase() === ql),
  );
  return (
    <div className="ui-dlg-bg sel-sheet-bg open" onClick={e => e.target === e.currentTarget && close()}>
      <div className="sel-sheet sug-sheet" role="dialog" aria-label={o.label}>
        <h3>{o.label}</h3>
        <Field
          type="text"
          className="sug-sheet-search"
          placeholder="Search — or type your own"
          autoComplete="off"
          value={q}
          onText={setQ}
          inputRef={ref}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit(q);
            }
          }}
        />
        <div className="sel-opts sug-sheet-opts">
          {o.value.trim() ? (
            <button type="button" className="sel-opt sel-opt-clear" onClick={() => commit('')}>
              <span>None</span>
              <small>{`Clear this field${o.clearNote || ''}`}</small>
            </button>
          ) : null}
          {text && !exact ? (
            <button type="button" className="sel-opt sel-opt-custom" onClick={() => commit(text)}>
              <span>{`Use "${text}"`}</span>
              <small>Not in the list — free text works too</small>
            </button>
          ) : null}
          {items.length ? (
            items.slice(0, 80).map(x => (
              <button key={x.n} type="button" className="sel-opt" onClick={() => commit(x.n)}>
                <span>{x.n}</span>
                {x.d ? <small>{x.d}</small> : null}
              </button>
            ))
          ) : text ? null : (
            <div className="empty">Start typing to search…</div>
          )}
          {o.wide && !wide ? (
            <button type="button" className="sel-opt sel-opt-wide" onClick={() => setWide(true)}>
              <span>{o.wide.label}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
export const SuggestSheet = observer(() => {
  const o = state.get();
  return o ? createPortal(<Sheet key={o.label + o.value} o={o} />, document.body) : null;
});

/** A read-only field that opens the sheet instead of taking text directly. */
export function SuggestField({
  options,
  ...rest
}: Omit<React.ComponentProps<typeof Field>, 'onText' | 'onCommit'> & { options: () => SuggestOptions }) {
  const open = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!suggestOpen()) openSuggest(options());
  };
  return (
    <Field
      {...rest}
      type="text"
      readOnly
      autoComplete="off"
      onMouseDown={open}
      onTouchEnd={open}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') open(e);
      }}
    />
  );
}
// classId = another class's row (multiclass); absent = the first class.
export const SubclassField = observer(
  ({ classId, ...p }: { id: string; className?: string; placeholder: string; size?: number; classId?: string }) => {
    const row = classId && classId !== S.classId ? extraEntry(classId) : undefined;
    const cls = row ? row.classId : S.classId;
    const value = row ? row.subclass || '' : S.subclass;
    return (
      <SuggestField
        {...p}
        value={value}
        options={() => ({
          label: 'Choose a Subclass',
          items: subclassNamesForClass(cls).map(n => ({ n })),
          value: value || '',
          clearNote: ' — its granted features go with it',
          onCommit: v => {
            if (row) row.subclass = v.trim();
            else {
              S.subclass = v.trim();
              S.subclassClassId = S.subclass ? S.classId : '';
            }
            applyBuild();
          },
        })}
      />
    );
  },
);
export const FeatField = observer(({ at }: { at: AsiRef }) => {
  const linked = asiLinkedFeat(at);
  const name = linked ? linked.title || '' : asiEntry(at).feat || '';
  return (
    <>
      <span className="sug-wrap asi-feat-wrap">
        <SuggestField
          value={name}
          placeholder="Tap to choose a feat…"
          options={() => ({
            label: 'Choose a Feat',
            items: FEAT_SUGGESTIONS,
            value: name,
            onCommit: v => {
              const feat = asiLinkedFeat(at);
              // Once linked, this field just renames the real entry in place.
              if (feat) feat.title = v;
              else editAsi(at).feat = v;
              if (feat && !v.trim()) {
                delete feat.source!.asiLevel; // cleared — unlink, keep the entry itself
                delete feat.source!.asiExtraId;
              } else syncAsiFeat(at);
            },
          })}
        />
      </span>
      {linked ? <FeatChoices f={linked} /> : null}
    </>
  );
});
