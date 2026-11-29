import { observer } from 'mobx-react-lite';
import {
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { I18N } from '../i18n/i18n';
import { bovClaim, buildField } from '../rules/build';
import { S } from '../store/state';
import { getPath, num, setPath } from '../util';

// Every text control on the sheet is one of these. They are uncontrolled: the DOM keeps what the player
// is typing (so a cleared number box stays empty instead of snapping to 0) and the sheet's value is
// written back only when it changes from somewhere else, or when the field is left.

export function autoGrow(el: HTMLElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

/** A box that becomes narrower or wider (cards reflowing, a tablet being turned) wraps its text differently. */
const widths = new WeakMap<Element, number>();
const widthWatch =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(entries => {
        const turned = entries.filter(({ target }) => {
          const w = (target as HTMLElement).offsetWidth;
          const changed = w > 0 && widths.get(target) !== w;
          if (changed) widths.set(target, w);
          return changed;
        });
        // Next frame: growing the box inside its own resize notification would be reported as a loop.
        if (turned.length) requestAnimationFrame(() => turned.forEach(e => autoGrow(e.target as HTMLElement)));
      });

const str = (v: unknown) => String(v ?? '');

function useFieldValue(ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>, value: unknown) {
  const v = str(value);
  const last = useRef(v);
  const typed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || last.current === v) return;
    last.current = v;
    // The change came from this box: leave exactly what was typed.
    if (typed.current !== null && typed.current === el.value && document.activeElement === el) return;
    typed.current = null;
    if (el.value !== v) {
      el.value = v;
      I18N.field(el);
    }
  });
  return {
    onTyped: (el: HTMLInputElement | HTMLTextAreaElement) => {
      typed.current = el.value;
    },
    /** On leaving the box, show what was actually stored. */
    settle: (el: HTMLInputElement | HTMLTextAreaElement) => {
      if (typed.current === null) return;
      typed.current = null;
      if (el.value !== last.current) el.value = last.current;
    },
  };
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'defaultValue'> & {
  value?: unknown;
  /** Every keystroke. */
  onText?: (v: string, el: HTMLInputElement) => void;
  /** Native "change": Enter, or leaving the box after editing. */
  onCommit?: (v: string, el: HTMLInputElement) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
};
export function Field({ value, onText, onCommit, inputRef, onBlur, ...rest }: FieldProps) {
  const own = useRef<HTMLInputElement>(null);
  const ref = inputRef || own;
  const { onTyped, settle } = useFieldValue(ref, value);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  // React's onChange is really "input"; the native change event has to be listened to directly.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = () => commit.current?.(el.value, el);
    el.addEventListener('change', h);
    return () => el.removeEventListener('change', h);
  }, [ref]);
  return (
    <input
      ref={ref}
      {...rest}
      defaultValue={str(value)}
      onInput={e => {
        onTyped(e.currentTarget);
        onText?.(e.currentTarget.value, e.currentTarget);
      }}
      onBlur={e => {
        if (onText || onCommit) settle(e.currentTarget);
        onBlur?.(e);
      }}
    />
  );
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'defaultValue'> & {
  value?: unknown;
  onText?: (v: string, el: HTMLTextAreaElement) => void;
  areaRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** Fixed-height boxes opt out of growing with their text. */
  grow?: boolean;
};
export function Area({ value, onText, areaRef, grow = true, ...rest }: AreaProps) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = areaRef || own;
  const { onTyped } = useFieldValue(ref, value);
  // Re-measured whenever the text changes and each time its tab becomes visible (effects re-run then).
  useLayoutEffect(() => {
    if (grow) autoGrow(ref.current);
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !grow || !widthWatch) return;
    widths.set(el, el.offsetWidth);
    widthWatch.observe(el);
    return () => widthWatch.unobserve(el);
  }, [ref, grow]);
  return (
    <textarea
      ref={ref}
      {...rest}
      defaultValue={str(value)}
      onInput={e => {
        onTyped(e.currentTarget);
        if (grow) autoGrow(e.currentTarget);
        onText?.(e.currentTarget.value, e.currentTarget);
      }}
    />
  );
}

type PickProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'defaultValue'> & {
  value?: unknown;
  onPick?: (v: string) => void;
};
/** A select. With no `value` it is a one-shot menu that always returns to its first option. */
export function Pick({ value, onPick, ...rest }: PickProps) {
  const ref = useRef<HTMLSelectElement>(null);
  const v = str(value);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.value !== v) el.value = v;
  });
  return (
    <select
      ref={ref}
      {...rest}
      onChange={e => {
        const el = e.currentTarget;
        onPick?.(el.value);
        if (value === undefined) el.value = '';
      }}
    />
  );
}

// ---------- Binding to a path of the sheet ----------
export function bindSet(path: string, val: string | number) {
  // Typing directly into AC is the player taking hand control of it, so Auto AC lets go (first, or it would
  // stamp its own total straight back).
  if (path === 'ac' && S.equip.acAuto) S.equip.acAuto = false;
  setPath(S, path, val);
  // Editing a build-derived field in its natural home — the header's Class & Level and Race, the Overview
  // vitals' Speed / Prof / Vision — takes it over from the class or heritage default (see BUILD_FIELDS).
  if (buildField(path)) bovClaim(path);
}

type BindProps<T> = { path: string } & T;

export const BindInput = observer(({ path, ...rest }: BindProps<FieldProps>) => (
  <Field {...rest} value={getPath(S, path)} onText={v => bindSet(path, rest.type === 'number' ? num(v) : v)} />
));
export const BindArea = observer(({ path, ...rest }: BindProps<AreaProps>) => (
  <Area {...rest} value={getPath(S, path)} onText={v => bindSet(path, v)} />
));
export const BindSelect = observer(({ path, ...rest }: BindProps<PickProps>) => (
  <Pick {...rest} value={getPath(S, path)} onPick={v => bindSet(path, v)} />
));
