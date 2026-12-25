import { observable, runInAction, toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, pick } from '../../app/look';
import { LineIcon, useEscape } from '../../components/common';
import { dialogOpen, uiAlert, uiConfirm } from '../../components/dialogs';
import { Area, Field } from '../../components/fields';
import { useFlyOut } from '../../components/opening';
import { MEDIA, readImage } from '../../store/media';
import { deliverFile } from '../../store/roster';
import { cssUrl, dateStamp, genId } from '../../util';

// ---------- Bestiary: the creatures and people the party has met ----------
// The party's own field notes, not a rules reference: every number is a guess until the players mark it confirmed, so
// each stat carries a "sure" flag and shows "≈" while it is a guess. Like the maps, it belongs to the device rather than
// to one character, so it is not part of S or of a character export; it has its own export/import file instead.
//
// Storage: the entries (text only) are in localStorage under BEAST_KEY; each picture is in MEDIA under 'beast:<id>'.
const BEAST_KEY = 'dnd5e-binder-bestiary-v1';
const BEAST_FORMAT = 'dnd5e-binder-bestiary';
const BEAST_STATS = [
  ['ac', 'Armor Class'],
  ['hp', 'Hit Points'],
  ['speed', 'Speed'],
  ['hit', 'To hit'],
  ['dmg', 'Damage'],
  ['dc', 'Save DC'],
];
const BEAST_KINDS = [
  ['monster', 'Monster'],
  ['person', 'Person'],
];
const BEAST_ATT = [
  ['hostile', 'Hostile'],
  ['neutral', 'Neutral'],
  ['friendly', 'Friendly'],
];

interface Beast {
  id: string;
  name: string;
  kind: string;
  type: string;
  where: string;
  attitude: string;
  defeated: boolean;
  stats: Record<string, string>;
  sure: Record<string, boolean>;
  resist: string;
  weak: string;
  abilities: string;
  notes: string;
  img: boolean;
  t: number;
}
function normalize(b: Partial<Beast> = {}): Beast {
  const out: Beast = {
    id: genId('b'),
    name: '',
    kind: 'monster',
    type: '',
    where: '',
    attitude: '',
    defeated: false,
    stats: {},
    sure: {},
    resist: '',
    weak: '',
    abilities: '',
    notes: '',
    img: false,
    t: Date.now(),
    ...b,
  };
  if (!out.stats || typeof out.stats !== 'object') out.stats = {};
  if (!out.sure || typeof out.sure !== 'object') out.sure = {};
  if (out.kind !== 'person') out.kind = 'monster';
  return out;
}
function loadBeasts(): Beast[] {
  try {
    const d = JSON.parse(localStorage.getItem(BEAST_KEY) || 'null');
    return d && Array.isArray(d.list) ? d.list.map(normalize) : [];
  } catch {
    return [];
  }
}
const db = observable({ list: loadBeasts(), img: {} as Record<string, string> });
const view = observable({ q: '', kind: '', open: null as string | null });
let saveTimer: ReturnType<typeof setTimeout>;
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(BEAST_KEY, JSON.stringify({ list: db.list }));
  } catch {
    uiAlert("Could not save the bestiary — this browser's storage is full.");
  }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
const getBeast = (id: string | null) => db.list.find(b => b.id === id) || null;
/** Reads a picture once; later calls answer from memory. */
async function loadImage(id: string) {
  if (db.img[id]) return db.img[id];
  const url = await MEDIA.get(`beast:${id}`);
  if (url)
    runInAction(() => {
      db.img[id] = url;
    });
  return url || '';
}
/** The stored picture of an entry, fetched when it first comes on screen. */
function useBeastImage(b: Beast): string {
  useEffect(() => {
    if (b.img) loadImage(b.id);
  }, [b.id, b.img]);
  return b.img ? db.img[b.id] || '' : '';
}

// ---- The gallery ----
// A clawed print and a head-and-shoulders, for entries without a picture.
const KIND_ICON = {
  monster:
    'M12 11c-3 0-5.5 2.6-5.5 5.4 0 2 1.4 3.1 3 3.1 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.6 0 3-1.1 3-3.1C17.5 13.6 15 11 12 11zM5.5 12.5C4 11.5 3.5 9.5 4 7.5c1.5 1 2.3 3 1.5 5zM9 9C7.8 7.5 7.8 5 9 3c1.3 2 1.4 4.5 0 6zM15 9c1.2-1.5 1.2-4 0-6-1.3 2-1.4 4.5 0 6zM18.5 12.5c1.5-1 2-3 1.5-5-1.5 1-2.3 3-1.5 5z',
  person: 'M12 12a4.2 4.2 0 100-8.4 4.2 4.2 0 000 8.4zM4 21c0-4.2 3.8-6.3 8-6.3s8 2.1 8 6.3',
};
const statText = (b: Beast, k: string) => {
  const v = String(b.stats[k] || '').trim();
  return v ? (b.sure[k] ? '' : '≈') + v : '';
};
const Card = observer(({ b }: { b: Beast }) => {
  const url = useBeastImage(b);
  const ac = statText(b, 'ac');
  const hp = statText(b, 'hp');
  const sub = [b.type, b.where]
    .map(x => (x || '').trim())
    .filter(Boolean)
    .join(' · ');
  return (
    <button
      type="button"
      className={`bs-card kind-${b.kind}${b.defeated ? ' defeated' : ''}${b.attitude ? ` att-${b.attitude}` : ''}`}
      onClick={() => {
        view.open = b.id;
      }}
    >
      <span
        className={`bs-card-art${url ? ' has-img' : ''}`}
        style={url ? { backgroundImage: cssUrl(url) } : undefined}
      >
        <span className="bs-card-glyph" aria-hidden="true">
          {pick(
            <LineIcon size={72} d={KIND_ICON[b.kind === 'person' ? 'person' : 'monster']} />,
            b.kind === 'person' ? '👤' : '🐉',
          )}
        </span>
      </span>
      {b.defeated ? <span className="bs-card-flag">Defeated</span> : null}
      <span className="bs-card-body">
        <span className="bs-card-name" dir="auto">
          {(b.name || '').trim() ? b.name : <i>Unnamed</i>}
        </span>
        {sub ? (
          <span className="bs-card-sub" dir="auto">
            {sub}
          </span>
        ) : null}
        {ac || hp ? (
          <span className="bs-card-stats">
            {ac ? (
              <span>
                <i>AC</i>
                {` ${ac}`}
              </span>
            ) : null}
            {hp ? (
              <span>
                <i>HP</i>
                {` ${hp}`}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </button>
  );
});
/** Search, and under it what the list is: one panel. The old design keeps them apart. */
const Bar = ({ children }: { children: ReactNode }) => (CLASSIC ? children : <div className="bs-bar">{children}</div>);
export const BestiaryPage = observer(() => {
  const fileRef = useRef<HTMLInputElement>(null);
  const terms = view.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const n = db.list.length;
  const rows = db.list
    .filter(
      b =>
        (!view.kind || b.kind === view.kind) &&
        terms.every(t =>
          [b.name, b.type, b.where, b.resist, b.weak, b.abilities, b.notes].join('\n').toLowerCase().includes(t),
        ),
    )
    .sort((a, b) => (a.name || '').localeCompare(b.name || '') || a.t - b.t);
  const add = () => {
    const b = normalize(view.kind ? { kind: view.kind } : {});
    db.list.push(b);
    saveNow();
    view.open = b.id;
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#bsPanel .bs-name')?.focus());
  };
  return (
    <div className="bs" id="bestiary">
      <Bar>
        <div className="bs-top">
          <Field
            type="text"
            id="bsSearch"
            className="bs-search"
            placeholder="Search creatures and people…"
            autoComplete="off"
            value={view.q}
            onText={v => {
              view.q = v;
            }}
          />
          <div className="bs-kinds" id="bsKinds">
            {[
              ['', 'All'],
              ['monster', 'Monsters'],
              ['person', 'People'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                className={view.kind === v ? 'on' : ''}
                onClick={() => {
                  view.kind = v;
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <button type="button" className="add-btn bs-add" id="bsAdd" onClick={add}>
            + New entry
          </button>
        </div>
        <div className="bs-sub">
          <span className="bs-count" id="bsCount">
            {!n ? '' : rows.length === n ? `${n} entr${n === 1 ? 'y' : 'ies'}` : `${rows.length} of ${n} entries`}
          </span>
          <span className="bs-sub-note">Shared by every character on this device.</span>
          <span className="bs-sub-btns">
            <button
              type="button"
              className="icon-btn sm"
              id="bsExport"
              title="Save the whole bestiary, pictures included, to a file"
              onClick={exportBestiary}
            >
              ⬇ Export
            </button>
            <button
              type="button"
              className="icon-btn sm"
              id="bsImport"
              title="Add the entries from a bestiary file"
              onClick={() => fileRef.current?.click()}
            >
              ⬆ Import
            </button>
          </span>
          <input
            type="file"
            id="bsImportFile"
            accept=".json,application/json"
            style={{ display: 'none' }}
            ref={fileRef}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) importBestiary(f);
            }}
          />
        </div>
      </Bar>
      <div className="bs-grid" id="bsGrid">
        {rows.length ? (
          rows.map(b => <Card key={b.id} b={b} />)
        ) : (
          <div className="bs-none">
            <span className="bs-none-mark">
              {pick(
                <LineIcon
                  size={48}
                  d={n ? 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20.5 20.5' : KIND_ICON.monster}
                />,
                n ? '🔍' : '🐉',
              )}
            </span>
            <p>
              {n
                ? 'Nothing here matches your search.'
                : 'Nothing recorded yet. Add the first creature or person your party meets.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
});

// ---- The dossier (one entry, opened from its card) ----
// One sheet in two halves: the picture fills the left side with the name written across its foot, and everything the
// party has learned scrolls on the right. On a narrow screen the picture becomes a banner on top.
function close() {
  if (!view.open) return;
  view.open = null;
  saveNow();
}
const Dossier = observer(({ b }: { b: Beast }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const url = useBeastImage(b);
  const pick = () => fileRef.current?.click();
  const text = (k: 'name' | 'type' | 'where' | 'resist' | 'weak' | 'abilities' | 'notes') => ({
    value: b[k],
    onText: (v: string) => {
      b[k] = v;
      save();
    },
  });
  const seg = (field: 'kind' | 'attitude', opts: string[][]) => (
    <div className="bs-seg">
      {opts.map(([v, l]) => (
        // The attitude can be switched back off by tapping it again; the kind is always one or the other.
        <button
          key={v}
          type="button"
          className={b[field] === v ? 'on' : ''}
          onClick={() => {
            b[field] = field === 'attitude' && b[field] === v ? '' : v;
            save();
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
  const setPicture = async (file: File | undefined) => {
    if (!file) return;
    let pic: { url: string };
    try {
      pic = await readImage(file, 900, 0.82);
    } catch {
      uiAlert('Could not load that image file.');
      return;
    }
    if (!(await MEDIA.set(`beast:${b.id}`, pic.url))) {
      uiAlert("Could not save the picture — this device's storage is full.");
      return;
    }
    runInAction(() => {
      db.img[b.id] = pic.url;
      b.img = true;
    });
    saveNow();
  };
  const removePicture = () => {
    b.img = false;
    delete db.img[b.id];
    MEDIA.del(`beast:${b.id}`);
    saveNow();
  };
  const remove = () => {
    uiConfirm(`Delete "${(b.name || '').trim() || 'this entry'}" from the bestiary? This can't be undone.`, {
      title: 'Delete?',
      ok: 'Delete',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      db.list = db.list.filter(x => x.id !== b.id);
      delete db.img[b.id];
      MEDIA.del(`beast:${b.id}`);
      close();
    });
  };
  return (
    <div className="bs-sheet" id="bsSheet" data-kind={b.kind} data-att={b.attitude}>
      <div
        className={`bs-art${url ? ' has-img' : ''}`}
        id="bsPortrait"
        style={url ? { backgroundImage: cssUrl(url) } : undefined}
      >
        <button type="button" className="bs-art-empty" onClick={pick}>
          <b>＋</b>
          <span>Add a picture</span>
        </button>
        <div className="bs-art-tools">
          <button
            type="button"
            className="bs-art-btn"
            title="Add or change the picture"
            aria-label="Add or change the picture"
            onClick={pick}
          >
            🖼
          </button>
          <button
            type="button"
            className="bs-art-btn"
            id="bsImgDel"
            title="Remove picture"
            aria-label="Remove picture"
            style={b.img ? undefined : { display: 'none' }}
            onClick={removePicture}
          >
            🗑
          </button>
        </div>
        <div className="bs-art-foot">
          {seg('kind', BEAST_KINDS)}
          <Field
            type="text"
            className="bs-name"
            placeholder="Name — or what you call it for now"
            dir="auto"
            maxLength={80}
            {...text('name')}
          />
          <Field
            type="text"
            className="bs-type"
            placeholder="e.g. undead, beast, noble, merchant"
            dir="auto"
            maxLength={80}
            aria-label="Type"
            {...text('type')}
          />
        </div>
        <input
          type="file"
          id="bsImageFile"
          accept="image/*"
          style={{ display: 'none' }}
          ref={fileRef}
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            setPicture(f);
          }}
        />
      </div>
      <div className="bs-body">
        <button className="close-x bs-close" type="button" aria-label="Close" onClick={close}>
          ✕
        </button>
        <div className="bs-row">
          {seg('attitude', BEAST_ATT)}
          <button
            type="button"
            className={`bs-defeated${b.defeated ? ' on' : ''}`}
            onClick={() => {
              b.defeated = !b.defeated;
              save();
            }}
          >
            {'☠ '}
            <span>Defeated</span>
          </button>
        </div>
        <label className="bs-fld">
          <span>Where we met</span>
          <Field type="text" placeholder="Place, session…" dir="auto" {...text('where')} />
        </label>
        <div className="bs-sec-h">
          <span>What we think we know</span>
          <small>Each number is a guess (≈) until you tap its mark to confirm it (✓)</small>
        </div>
        <div className="bs-stats">
          {BEAST_STATS.map(([k, l]) => (
            <div key={k} className={`bs-stat${b.sure[k] ? ' sure' : ''}`}>
              <span className="bs-stat-l">{l}</span>
              <Field
                type="text"
                placeholder="?"
                inputMode="text"
                autoComplete="off"
                value={b.stats[k] || ''}
                onText={v => {
                  b.stats[k] = v;
                  save();
                }}
              />
              <button
                type="button"
                className="bs-sure"
                title="Guess or confirmed"
                aria-label="Guess or confirmed"
                onClick={() => {
                  b.sure[k] = !b.sure[k];
                  save();
                }}
              >
                {b.sure[k] ? '✓' : '≈'}
              </button>
            </div>
          ))}
        </div>
        <div className="bs-two">
          <label className="bs-fld bs-fld-resist">
            <span>
              {'🛡 '}
              <i>Resists or is immune to</i>
            </span>
            <Field type="text" placeholder="e.g. fire, non-magical weapons" dir="auto" {...text('resist')} />
          </label>
          <label className="bs-fld bs-fld-weak">
            <span>
              {'🎯 '}
              <i>Weak to</i>
            </span>
            <Field type="text" placeholder="e.g. radiant, low Wisdom saves" dir="auto" {...text('weak')} />
          </label>
        </div>
        <label className="bs-fld">
          <span>Attacks and abilities we have seen</span>
          <Area
            grow={false}
            rows={4}
            placeholder="Bite, a breath weapon about 30 ft., turns invisible…"
            dir="auto"
            {...text('abilities')}
          />
        </label>
        <label className="bs-fld">
          <span>Notes and lore</span>
          <Area
            grow={false}
            rows={4}
            placeholder="What it wants, who it serves, what happened when we met…"
            dir="auto"
            {...text('notes')}
          />
        </label>
        <div className="bs-foot">
          <button type="button" className="icon-btn sm danger" onClick={remove}>
            Delete entry
          </button>
          <button type="button" className="icon-btn bs-done" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
});
export const BestiaryModal = observer(() => {
  const b = getBeast(view.open);
  const box = useFlyOut<HTMLDivElement>(!!b);
  useEscape(!!b, () => {
    if (!dialogOpen()) close();
  });
  return createPortal(
    <div
      className={`modal-bg bs-modal-bg${b ? ' open' : ''}`}
      id="bsModal"
      onClick={e => e.target === e.currentTarget && close()}
    >
      {b ? (
        <div ref={box} className="modal bs-modal" id="bsPanel">
          <Dossier key={b.id} b={b} />
        </div>
      ) : null}
    </div>,
    document.body,
  );
});

// ---- Export / import (a file that carries the pictures too) ----
async function exportBestiary() {
  if (!db.list.length) {
    uiAlert('The bestiary is empty — there is nothing to export yet.');
    return;
  }
  const entries = [];
  for (const b of db.list) entries.push({ ...toJS(b), image: b.img ? (await loadImage(b.id)) || '' : '' });
  deliverFile(
    JSON.stringify({ format: BEAST_FORMAT, version: 1, exported: new Date().toISOString(), entries }),
    `Bestiary ${dateStamp()}.json`,
  );
}
// Import only ever adds: an entry already here (same id) is left alone, so importing a friend's file, or the same file
// twice, cannot overwrite what this player wrote.
async function importBestiary(file: File) {
  let d: any;
  try {
    d = JSON.parse(await file.text());
  } catch {
    uiAlert('That file could not be read as a bestiary.');
    return;
  }
  if (!d || d.format !== BEAST_FORMAT || !Array.isArray(d.entries)) {
    uiAlert('That file is not a bestiary export.');
    return;
  }
  let added = 0;
  for (const raw of d.entries) {
    if (!raw || typeof raw !== 'object' || (raw.id && getBeast(raw.id))) continue;
    const { image: rawImage, ...rest } = raw;
    const image = typeof rawImage === 'string' && rawImage.startsWith('data:image/') ? rawImage : '';
    const b = normalize(rest);
    b.img = !!image && (await MEDIA.set(`beast:${b.id}`, image));
    runInAction(() => {
      if (b.img) db.img[b.id] = image;
      db.list.push(b);
    });
    added++;
  }
  saveNow();
  uiAlert(
    added
      ? `Added ${added} entr${added === 1 ? 'y' : 'ies'} to the bestiary.`
      : 'Everything in that file is already in your bestiary.',
  );
}
