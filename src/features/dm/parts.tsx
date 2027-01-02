import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { dialogOpen, uiAlert } from '../../components/dialogs';
import { MEDIA, readImage } from '../../store/media';
import type { Monster, MonsterAction } from '../../types';
import { asset, cssUrl } from '../../util';
import { type Combatant, dmPicKey, type LogEntry, label, type Side, setPic } from './fight';
import { DM } from './store';

// ---------- Pieces shared by the order and the details ----------

/** Where the DM is looking, and which parts are open. View state: never stored with the fight. */
export const view = observable({
  /** The combatant being looked at; null follows whoever is acting. */
  sel: null as string | null,
  /** Narrow screens: the details are raised as a sheet. */
  sheet: false,
  /** Past the first question (load one, or make a new one): putting a fight together. */
  building: false,
  adding: false,
  more: false,
  reorder: false,
  log: true,
  side: 'enemy' as Side,
  /** The Add box: typing a name, or picking from the monsters. */
  finder: false,
  mq: '',
  mtype: '',
  mcr: '',
  /** Which monsters are listed: all of them, the starred ones, or the DM's own. */
  mtab: 'all' as 'all' | 'fav' | 'own',
  hidden: false,
  /** The monster being read before it is added. */
  preview: null as Monster | null,
  /** The session window: the table's code, link and QR. The players themselves are on the page. */
  party: false,
  encounters: false,
  /** Search everything. */
  search: false,
  /** The numbers and the side of whoever is shown, unfolded. Null: open before the fight, folded during it. */
  details: null as boolean | null,
  /** The effect / reminder form, and who it starts with. */
  fx: null as { kind: 'effect' | 'reminder'; who: string } | null,
  /** The stat block editor: a creature for the library, or one combatant's own copy. */
  edit: null as { m: Monster; forId: string } | null,
  roll: null as RollState | null,
});
/** An attack being worked out. Every number can be typed over: the dice may be on the table. */
export interface RollState {
  from: string;
  act: MonsterAction;
  die: number | null;
  dmg: string;
  type: string;
  target: string;
}

/** Something smaller is open on top (a question, a list of options): Escape belongs to it. */
const covered = () => dialogOpen() || !!document.querySelector('.sel-sheet,.dm-menu-pop');
/**
 * A window of the DM Screen: centred on a wide screen, a sheet from the bottom on a narrow one. Focus moves in, stays in,
 * and goes back to where it was (or to `back`, when that has been redrawn).
 */
export function DmWindow({
  open,
  onClose,
  id,
  title,
  quiet,
  back,
  under,
  children,
}: {
  open: boolean;
  onClose: () => void;
  id: string;
  title: ReactNode;
  /** The title is for screen readers only: the content has its own. */
  quiet?: boolean;
  back?: string;
  /** Another window may be open above this one. */
  under?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const home = useRef(back);
  home.current = back ?? home.current;
  useEffect(() => {
    if (!open) return;
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      setTimeout(() => {
        const at = document.activeElement;
        if (at && at !== document.body) return;
        if (was?.isConnected && was !== document.body) was.focus();
        else if (home.current) document.querySelector<HTMLElement>(home.current)?.focus();
      }, 0);
    };
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!covered() && !(under && (view.fx || view.edit))) onClose();
      }}
      className="modal dm-sheet"
      bgClass={`dm dm-sheet-bg${under ? '' : ' over'}`}
      bgId={id}
      labelledBy={`${id}H`}
    >
      <div
        ref={box}
        tabIndex={-1}
        className="dm-sheet-in"
        onKeyDown={e => {
          if (e.key !== 'Tab') return;
          const all = [
            ...e.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input:not([hidden]):not(:disabled),textarea,select,a[href]',
            ),
          ].filter(x => x.checkVisibility());
          const at = document.activeElement;
          const leaving = e.shiftKey ? at === all[0] || at === e.currentTarget : at === all.at(-1);
          if (!leaving) return;
          e.preventDefault();
          (e.shiftKey ? all.at(-1) : all[0])?.focus();
        }}
      >
        <h2 id={`${id}H`} className={quiet ? 'dm-sr' : 'dm-win-h'}>
          {title}
        </h2>
        <CloseX onClick={onClose} label="Close" />
        {children}
      </div>
    </Modal>
  );
}

// ---------- A menu of the things done less often ----------
export interface MenuItem {
  id?: string;
  label: string;
  onPick: () => void;
  danger?: boolean;
  /** A setting that is on. */
  on?: boolean;
  disabled?: boolean;
}
/**
 * A button that opens a short list under itself. What is needed in the middle of a turn stays a button of its own; the
 * rest goes here, one tap away without being in the way.
 */
export function Menu({
  id,
  label,
  items,
  className = 'dm-btn sm sq',
  children,
}: {
  id?: string;
  /** Read out, and the tooltip. */
  label: string;
  items: (MenuItem | null | false | undefined)[];
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = items.filter((x): x is MenuItem => !!x);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus();
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!list.length) return null;
  return (
    <span className="dm-menu" ref={wrap}>
      <button
        ref={btn}
        type="button"
        id={id}
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={children ? undefined : label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {children ?? (
          <svg viewBox="0 0 20 20" width="1.125rem" height="1.125rem" fill="currentColor" aria-hidden="true">
            <circle cx="4" cy="10" r="1.7" />
            <circle cx="10" cy="10" r="1.7" />
            <circle cx="16" cy="10" r="1.7" />
          </svg>
        )}
      </button>
      {open ? (
        <div
          className="dm-menu-pop"
          role="menu"
          aria-label={label}
          onKeyDown={e => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Tab') return;
            const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')];
            const at = all.indexOf(document.activeElement as HTMLElement);
            e.preventDefault();
            if (e.key === 'Tab') {
              setOpen(false);
              btn.current?.focus();
            } else all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
          }}
        >
          {list.map(it => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              id={it.id}
              className={`${it.danger ? 'danger' : ''}${it.on ? ' on' : ''}`.trim() || undefined}
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                btn.current?.focus();
                it.onPick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

/** After the change has been drawn: the element may have moved, or only just appeared. */
export const focusSoon = (...selectors: string[]) =>
  setTimeout(() => {
    for (const s of selectors) {
      const el = document.querySelector<HTMLElement>(s);
      if (el && !(el as HTMLButtonElement).disabled) return el.focus();
    }
  }, 0);

/** Names are the DM's own words: isolated from the text around them and never touched by the Hebrew overlay. */
export const Nm = ({ children }: { children: string }) => (
  <bdi className="dm-nm" translate="no">
    {children}
  </bdi>
);
export const Name = ({ c }: { c: Combatant }) => <Nm>{label(c)}</Nm>;

// ---------- Portraits ----------
/** Read from IndexedDB so far. */
const pics = observable.map<string, string>();
export const Portrait = observer(({ c }: { c: Combatant }) => {
  useEffect(() => {
    if (c.pic && !pics.has(c.id)) MEDIA.get(dmPicKey(c.id)).then(u => u && runInAction(() => pics.set(c.id, u)));
  }, [c.id, c.pic]);
  const url = c.pic ? pics.get(c.id) : '';
  // The DM's own picture first, then the monster's, then the first letter of the name.
  if (!c.pic) return <Face art={DM.fight?.stats[c.stat]?.art} name={c.name} />;
  return (
    <span className="dm-pic" style={url ? { backgroundImage: cssUrl(url) } : undefined} aria-hidden="true">
      {url ? null : <Initial name={c.name} />}
    </span>
  );
});
const Initial = ({ name }: { name: string }) => <span translate="no">{[...name][0]?.toUpperCase()}</span>;
/** A monster's face, or its initial where there is none (one's own creatures, or a picture that can't be loaded). */
export function Face({ art, name }: { art?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="dm-pic" aria-hidden="true">
      {art && !failed ? (
        <img src={asset(`monster-art/${art}-face.webp`)} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <Initial name={name} />
      )}
    </span>
  );
}
/**
 * The whole picture. In a fight it stays folded away, so the attacks keep their place; `banner` shows a strip of it at once.
 * Either opens to the full square, to turn the screen around and say "this is what you see".
 */
export function MonsterArt({ m, banner }: { m: Monster; banner?: boolean }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className="dm-art">
      {open || banner ? (
        <img
          className={open ? 'open' : ''}
          src={asset(`monster-art/${m.art}.webp`)}
          alt={m.n}
          translate="no"
          style={{ objectPosition: `50% ${m.artY ?? 0}%` }}
          width={512}
          height={512}
          onError={() => setFailed(true)}
        />
      ) : null}
      <button type="button" className="dm-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fold the picture' : banner ? 'Show the whole picture' : 'Show the picture'}
      </button>
    </div>
  );
}
export async function pickPortrait(c: Combatant, file: File | undefined) {
  if (!file) return;
  let url: string;
  try {
    url = (await readImage(file, 256, 0.82)).url;
  } catch {
    uiAlert('Could not load that image file.');
    return;
  }
  if (!(await MEDIA.set(dmPicKey(c.id), url))) {
    uiAlert("Could not save the picture — this device's storage is full.");
    return;
  }
  runInAction(() => {
    pics.set(c.id, url);
    setPic(c.id, true);
  });
}
export function dropPics(ids: string[]) {
  for (const id of ids) {
    MEDIA.del(dmPicKey(id));
    pics.delete(id);
  }
}

// ---------- Hit points ----------
export const HpBar = observer(({ c }: { c: Combatant }) => {
  if (c.hp == null || !c.hpMax) return null;
  const pct = Math.min(100, (c.hp / c.hpMax) * 100);
  return (
    <span className={`hp-bar${pct <= 25 ? ' critical' : pct <= 50 ? ' low' : ''}`} aria-hidden="true">
      <div style={{ width: `${pct}%` }} />
    </span>
  );
});
export const HpText = observer(({ c }: { c: Combatant }) => (
  <span className="dm-hpt">
    {c.hp != null ? (
      <span className="dm-ltr">{c.hpMax != null ? `${c.hp} / ${c.hpMax}` : `${c.hp}`}</span>
    ) : c.taken ? (
      <span>{`${c.taken} damage taken`}</span>
    ) : (
      <span className="dm-unk" title="HP not set">
        ?
      </span>
    )}
    {c.temp ? <em>{`+${c.temp} temp`}</em> : null}
  </span>
));

// ---------- One line of the log ----------
const val = (v: LogEntry['from']) => (v == null || v === '' ? '–' : String(v));
const Step = ({ from, to }: { from: LogEntry['from']; to: LogEntry['to'] }) => (
  <span className="dm-step">{`${val(from)} → ${val(to)}`}</span>
);

export const LogText = observer(({ e }: { e: LogEntry }) => {
  const who = <Nm>{e.who}</Nm>;
  const temp =
    e.tempFrom !== e.tempTo ? (
      <>
        <span>Temp HP</span>
        <Step from={e.tempFrom} to={e.tempTo} />
      </>
    ) : null;
  switch (e.kind) {
    case 'start':
      return <span>The fight begins</span>;
    case 'damage':
    case 'heal': {
      // Damage to someone whose HP isn't known is a running count, stored below zero: there is no "HP 37 → 19" to show.
      const known = Number(e.from) >= 0 && Number(e.to) >= 0 && e.from !== e.to;
      return (
        <>
          {who}
          <span className={e.kind === 'heal' ? 'dm-good' : 'dm-bad'}>
            {e.kind === 'heal' ? `${e.n} healing` : `${e.n} damage`}
          </span>
          {e.what ? (
            <span>
              <span>from</span> <Nm>{e.what}</Nm>
            </span>
          ) : null}
          {known ? (
            <>
              <span>HP</span>
              <Step from={e.from} to={e.to} />
            </>
          ) : null}
          {temp}
        </>
      );
    }
    case 'fx':
      return (
        <>
          {e.who ? who : null}
          <span>{e.field}</span>
          {e.what ? <Nm>{e.what}</Nm> : null}
        </>
      );
    case 'attack':
      return (
        <>
          {who}
          <Nm>{e.what ?? ''}</Nm>
          {e.die != null ? (
            <span className="dm-step">{`d20: ${e.die} ${(e.mod ?? 0) < 0 ? '−' : '+'} ${Math.abs(e.mod ?? 0)} = ${e.to}`}</span>
          ) : null}
          {e.n != null ? <span>{`rolled ${e.n} damage`}</span> : null}
        </>
      );
    case 'temp':
      return (
        <>
          {who}
          {temp}
        </>
      );
    case 'roll':
      return (
        <>
          {who}
          <span>rolled initiative</span>
          <span className="dm-step">{`${e.die} ${(e.mod ?? 0) < 0 ? '−' : '+'} ${Math.abs(e.mod ?? 0)} = ${e.to}`}</span>
        </>
      );
    case 'init':
    case 'move':
      return (
        <>
          {who}
          <span>{e.kind === 'init' ? 'Initiative' : 'Place in the order'}</span>
          <Step from={e.from} to={e.to} />
        </>
      );
    case 'add':
      return (
        <>
          {who}
          {(e.n ?? 1) > 1 ? <span className="dm-step">{`×${e.n}`}</span> : null}
          <span>joined</span>
          {e.to != null ? <span>{`Initiative ${e.to}`}</span> : null}
        </>
      );
    case 'edit':
      return (
        <>
          {who}
          <span>{e.field}</span>
          {e.from === undefined && e.to === undefined ? null : typeof e.from === 'string' ||
            typeof e.to === 'string' ? (
            <span translate={e.field === 'Name' ? 'no' : undefined}>
              <bdi>{val(e.from)}</bdi> <span className="dm-to">→</span> <bdi>{val(e.to)}</bdi>
            </span>
          ) : (
            <Step from={e.from} to={e.to} />
          )}
        </>
      );
    default:
      return (
        <>
          {who}
          <span>
            {e.kind === 'remove' ? 'left the fight' : e.kind === 'out' ? 'is out of the fight' : 'is back in the fight'}
          </span>
        </>
      );
  }
});
