import { observable, Reaction, runInAction } from 'mobx';
import { uiAlert, uiConfirm } from '../components/dialogs';
import { STORE_KEY } from '../data/classes-races';
import type { Character } from '../types';
import { dateStamp } from '../util';
import { migrateAll } from './migrate';
import { defaultState, replaceState, S } from './state';
import { ui } from './ui';

// ---------- Persistence (multi-character roster) ----------
// One character per localStorage key, plus a tiny index: {list:[ids], active:id, meta:{id:{t}}}.
// meta.t = last-edited timestamp, so the select screen can sort by recency. The pre-roster single
// save (STORE_KEY) is adopted as the first roster entry on first boot — it is left in place untouched
// as a one-time backup, and never read again once the roster exists.
const ROSTER_KEY = 'dnd5e-binder-roster-v1';
const CHAR_PREFIX = 'dnd5e-binder-char-';

interface Roster {
  list: string[];
  active: string;
  meta: Record<string, { t: number }>;
}
export const ROSTER: Roster = observable({ list: [], active: '', meta: {} });

export const charKey = (id: string) => CHAR_PREFIX + id;
export const newCharId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function saveRoster() {
  try {
    localStorage.setItem(ROSTER_KEY, JSON.stringify(ROSTER));
  } catch {}
}

export function initRoster() {
  let saved: Partial<Roster> = {};
  try {
    const raw = localStorage.getItem(ROSTER_KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch {}
  let list = (saved.list || []).filter(id => localStorage.getItem(charKey(id)) != null);
  if (!list.length) {
    // First boot on the roster system: adopt the legacy single save if there is one.
    const id = newCharId();
    const legacy = localStorage.getItem(STORE_KEY);
    try {
      localStorage.setItem(charKey(id), legacy || JSON.stringify(defaultState()));
    } catch {}
    list = [id];
  }
  runInAction(() => {
    ROSTER.list = list;
    ROSTER.meta = saved.meta || {};
    ROSTER.active = saved.active && list.includes(saved.active) ? saved.active : list[0];
  });
  saveRoster();
}

// ---------- Autosave ----------
// Nothing calls save(): a Reaction reads the whole sheet once (by serialising it), so the first change
// to any field invalidates it. That shows "saving…" right away and writes 350 ms later.
const SAVE_DELAY = 350;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let flashTimer: ReturnType<typeof setTimeout> | undefined;
let lastJson = '';

const watcher = new Reaction('autosave', () => {
  runInAction(() => {
    ui.saveStatus = 'saving…';
    ui.saveFlash = false;
  });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY);
});

function snapshot(): string {
  let json = '';
  watcher.track(() => {
    json = JSON.stringify(S);
  });
  return json;
}

/** Start (or restart) watching the sheet that was just loaded, without counting the load as an edit. */
export function watchSheet() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  lastJson = snapshot();
  ui.saveStatus = 'saved';
}

export function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const json = snapshot();
  runInAction(() => {
    try {
      if (json !== lastJson) {
        localStorage.setItem(charKey(ROSTER.active), json);
        lastJson = json;
        ROSTER.meta[ROSTER.active] = { t: Date.now() };
        saveRoster();
      }
      ui.saveStatus = 'saved';
      ui.saveFlash = true;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => {
        ui.saveFlash = false;
      }, 600);
    } catch {
      ui.saveStatus = 'save failed';
      ui.saveFlash = false;
    }
  });
}

/** Keep what loading itself changed (corrected cards), which otherwise waits for the first edit. */
export function saveLoaded() {
  lastJson = '';
  saveNow();
}

/** Any pending debounced save must land in the OLD character's slot before S is refilled. */
export function flushSave() {
  if (saveTimer !== undefined) saveNow();
}

// ---------- Loading ----------
const RESCUE_PREFIX = 'dnd5e-binder-rescue-';

export function load() {
  let raw: string | null = null;
  let next: Character = defaultState();
  try {
    raw = localStorage.getItem(charKey(ROSTER.active));
    if (raw) next = Object.assign(defaultState(), JSON.parse(raw));
  } catch {
    // Corrupt save: park the raw text first, then start a blank sheet, so the next autosave can't
    // overwrite the only copy of the damaged one.
    if (raw != null) {
      const damaged = raw;
      let kept = false;
      try {
        localStorage.setItem(`${RESCUE_PREFIX}${ROSTER.active}-${Date.now()}`, damaged);
        kept = true;
      } catch {}
      setTimeout(() => showRescue(damaged, kept), 0);
    }
  }
  runInAction(() => {
    replaceState(next);
    migrateAll();
    resetView();
  });
  watchSheet();
}

/** Open cards, selections and drafts point into the previous sheet by index. */
export function resetView() {
  ui.ckUndo = null;
  ui.ckOpenKey = null;
  ui.spentTurn.clear();
  ui.featKind = '';
  ui.featOpen.clear();
  ui.laneAt = {};
  ui.ckPlanRename = false;
  ui.ckPlanOpen.clear();
  ui.ckStateOpen.clear();
  ui.atkOpen.clear();
  ui.wpnModal = null;
  ui.spellModal = null;
  ui.eqDrawer = null;
  ui.eqSelectMode = false;
  ui.eqSelected.clear();
  ui.eqOpen.clear();
  ui.bagSel = null;
  ui.fxDraft = {};
  ui.noteSel = null;
  ui.ovAb = '';
  ui.ovLevel = 0;
  ui.noteReading = false;
  ui.classPicker = !S.classId;
  ui.racePicker = !S.raceId;
}

/** A save that won't parse is never silently replaced: offer the parked text as a download for repair. */
function showRescue(raw: string, kept: boolean) {
  uiConfirm(
    `A saved character couldn't be read, so a blank sheet was opened in its place.${kept ? ' The damaged save has been kept aside, untouched.' : ''} Download it so it can be repaired — or restore your latest backup with Import.`,
    { title: 'Save could not be read', ok: 'Download damaged save', cancel: 'Not now' },
  ).then(ok => {
    if (ok) downloadBlob(new Blob([raw], { type: 'application/json' }), `damaged save ${dateStamp()}.json`);
  });
}

// ---------- Roster actions ----------
export function showTab(id: string) {
  ui.tab = id;
}

function open(id: string) {
  ROSTER.active = id;
  ROSTER.meta[id] = { t: Date.now() };
  saveRoster();
  load();
}

export function switchChar(id: string) {
  if (id !== ROSTER.active) {
    flushSave();
    open(id);
    showTab('overview');
  }
  ui.charSelect = false;
}

/** Returns false (and changes nothing) when browser storage is full. */
export function createChar(data?: Character): boolean {
  flushSave();
  const id = newCharId();
  try {
    localStorage.setItem(charKey(id), JSON.stringify(data || defaultState()));
  } catch {
    uiAlert('Could not save a new character — browser storage may be full.', 'Storage problem');
    return false;
  }
  ROSTER.list.push(id);
  open(id);
  showTab(data ? 'overview' : 'build'); // fresh hero → Build tab; imported hero is complete → Overview
  ui.charSelect = false;
  return true;
}

export function duplicateChar(id: string) {
  const raw = localStorage.getItem(charKey(id));
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    d.name = (d.name || 'Unnamed hero') + ' (copy)';
    const copy = newCharId();
    localStorage.setItem(charKey(copy), JSON.stringify(d));
    ROSTER.list.push(copy);
    saveRoster();
  } catch {
    uiAlert('This save appears corrupted — could not duplicate it.', 'Duplicate failed');
  }
}

export function deleteChar(id: string, name: string) {
  uiConfirm(`Delete ${name}? This cannot be undone — export a backup first if unsure.`, {
    title: 'Delete character',
    ok: 'Delete forever',
    danger: true,
  }).then(ok => {
    if (!ok) return;
    const wasActive = ROSTER.active === id;
    if (wasActive) clearTimeout(saveTimer); // a pending save must not resurrect the deleted slot
    localStorage.removeItem(charKey(id));
    ROSTER.list = ROSTER.list.filter(x => x !== id);
    delete ROSTER.meta[id];
    if (wasActive) {
      // The character being played was deleted: fall back to another, or a fresh blank one.
      if (!ROSTER.list.length) {
        const nid = newCharId();
        try {
          localStorage.setItem(charKey(nid), JSON.stringify(defaultState()));
        } catch {}
        ROSTER.list = [nid];
      }
      ROSTER.active = ROSTER.list[0];
      saveRoster();
      load();
      showTab('overview');
    } else saveRoster();
  });
}

export function resetChar() {
  const who = (S.name || '').trim() || 'this character';
  uiConfirm(
    `Erase ${who}'s sheet and start it blank? Other characters are untouched. Export a backup first if unsure.`,
    {
      title: 'Reset character',
      ok: 'Erase sheet',
      danger: true,
    },
  ).then(ok => {
    if (!ok) return;
    runInAction(() => {
      replaceState(defaultState());
      migrateAll();
      resetView();
    });
    saveNow();
    ui.settings = false;
  });
}

// ---------- Backups & storage safety ----------
// Every hero lives only in this browser's localStorage, which the browser is allowed to clear:
// Safari (not installed to the Home Screen) after about a week away, Chrome under disk pressure.
// So: ask for persistent storage, remember when each hero was last exported, and nudge when a hero
// has changed and has no recent backup. The bookkeeping lives in its OWN key — nothing here ever goes
// into S or into an exported character file.
const BACKUP_KEY = 'dnd5e-binder-backup-v1'; // {chars:{id:{t:lastBackup,seen:firstSeen}}, snooze, iosTip}
export const BUNDLE_FORMAT = 'dnd5e-binder-bundle'; // "Back up all": {format,version,exported,chars:[plain character files]}
const DAY_MS = 86400000;
const BACKUP_STALE_MS = 14 * DAY_MS; // backed-up hero changed and backup older than this → nudge
const NEW_CHAR_GRACE_MS = 2 * DAY_MS; // never-backed-up hero: give it a couple of days first

interface BackupStore {
  chars: Record<string, { t: number; seen: number }>;
  snooze?: number;
  iosTip?: number;
}
export function backupStore(): BackupStore {
  let b: any = null;
  try {
    b = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
  } catch {}
  if (!b || typeof b !== 'object' || Array.isArray(b)) b = {};
  if (!b.chars || typeof b.chars !== 'object') b.chars = {};
  return b;
}
export function saveBackupStore(b: BackupStore) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(b));
  } catch {}
  ui.rosterTick++;
}
/** First sight of each hero starts its grace period; heroes no longer on the roster are forgotten. */
export function initBackupStore() {
  const b = backupStore();
  const now = Date.now();
  for (const id of ROSTER.list) if (!b.chars[id]) b.chars[id] = { t: 0, seen: now };
  for (const id of Object.keys(b.chars)) if (!ROSTER.list.includes(id)) delete b.chars[id];
  saveBackupStore(b);
}
export function markBackedUp(ids: string[]) {
  const b = backupStore();
  const now = Date.now();
  for (const id of ids) b.chars[id] = { ...(b.chars[id] || { seen: now }), t: now };
  saveBackupStore(b);
}
export function lastBackupAt(id: string) {
  return (backupStore().chars[id] || {}).t || 0;
}
export function backupDue(id: string) {
  const e: Partial<{ t: number; seen: number }> = backupStore().chars[id] || {};
  const now = Date.now();
  const edited = (ROSTER.meta[id] || {}).t || 0;
  if (e.t && edited <= e.t) return false; // nothing has changed since the last backup
  return e.t ? now - e.t >= BACKUP_STALE_MS : now - (e.seen || now) >= NEW_CHAR_GRACE_MS;
}
export function snoozeBackup() {
  saveBackupStore({ ...backupStore(), snooze: Date.now() + 3 * DAY_MS });
}
export function dismissIosTip() {
  saveBackupStore({ ...backupStore(), iosTip: 1 });
}
export function relTime(ts: number) {
  const d = Math.floor((Date.now() - ts) / DAY_MS);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return d + ' days ago';
  if (d < 60) return Math.floor(d / 7) + ' weeks ago';
  return Math.floor(d / 30) + ' months ago';
}
export function requestPersistentStorage() {
  const st = navigator.storage;
  if (!st?.persist || !st.persisted) return;
  st.persisted()
    .then(p => p || st.persist())
    .then(p => {
      ui.storagePersisted = !!p;
    })
    .catch(() => {});
}
export function isIOS() {
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}
export function isInstalledApp() {
  return (navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

// ---------- Files ----------
// Keeps Hebrew letters (U+0590–05FF) so a Hebrew hero's backup is named after them, not just "character".
const safeFileName = (s: unknown) =>
  String(s || '')
    .replace(/[^\w\- ֐-׿]/g, '')
    .trim();
const charFileName = (name: unknown) => `${safeFileName(name) || 'character'} ${dateStamp()}.json`;

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/**
 * Hands a backup file to the player. On a tablet/phone, the OS share sheet ("Save to Files", Drive, a
 * chat with yourself) is far easier than a download that opens as a preview; on desktop, a plain
 * download. Resolves false only when the player closed the share sheet.
 */
export function deliverFile(text: string, filename: string): Promise<boolean> {
  const blob = new Blob([text], { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.share) {
    let file: File | null = null;
    let ok = false;
    try {
      file = new File([blob], filename, { type: 'application/json' });
      ok = navigator.canShare({ files: [file] });
    } catch {}
    if (ok && file)
      return navigator.share({ files: [file], title: filename }).then(
        () => true,
        err => {
          if (err?.name === 'AbortError') return false;
          downloadBlob(blob, filename);
          return true;
        },
      );
  }
  downloadBlob(blob, filename);
  return Promise.resolve(true);
}

/** The active sheet, pretty-printed: the single-character export format is exactly S as JSON. */
export function exportActive() {
  const id = ROSTER.active;
  deliverFile(JSON.stringify(S, null, 2), charFileName(S.name)).then(ok => {
    if (ok) markBackedUp([id]);
  });
}
export function exportChar(id: string) {
  if (id === ROSTER.active) flushSave(); // a pending debounced edit belongs in the file too
  const raw = localStorage.getItem(charKey(id));
  if (!raw) return;
  let name = '';
  try {
    name = JSON.parse(raw).name;
  } catch {}
  deliverFile(raw, charFileName(name)).then(ok => {
    if (ok) markBackedUp([id]);
  });
}
export function exportAllChars() {
  flushSave();
  const chars: unknown[] = [];
  const ids: string[] = [];
  const bad: string[] = [];
  for (const id of ROSTER.list) {
    try {
      const d = JSON.parse(localStorage.getItem(charKey(id)) as string);
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        chars.push(d);
        ids.push(id);
      } else bad.push(id);
    } catch {
      bad.push(id);
    }
  }
  if (!chars.length) {
    uiAlert('There are no readable characters to back up.', 'Nothing to back up');
    return;
  }
  const bundle = { format: BUNDLE_FORMAT, version: 1, exported: new Date().toISOString(), chars };
  deliverFile(JSON.stringify(bundle), `All characters ${dateStamp()}.json`).then(ok => {
    if (ok) markBackedUp(ids);
    if (bad.length)
      uiAlert(
        `${bad.length} save${bad.length > 1 ? 's' : ''} could not be read and ${bad.length > 1 ? 'were' : 'was'} left out of the backup.`,
        'Partly backed up',
      );
  });
}

/**
 * Accepts both file shapes: a plain character export and the "Back up all" bundle, recognised only by
 * its explicit format marker — a character sheet has no top-level `format` field, so an old export can
 * never be mistaken for a bundle.
 */
export function parseImport(text: string): { bundle: boolean; chars: any[] } {
  const d = JSON.parse(text);
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('not a character');
  if (d.format === BUNDLE_FORMAT && Array.isArray(d.chars)) {
    const chars = d.chars.filter((c: any) => c && typeof c === 'object' && !Array.isArray(c));
    if (!chars.length) throw new Error('empty bundle');
    return { bundle: true, chars };
  }
  return { bundle: false, chars: [d] };
}

/**
 * Import never overwrites: a single hero lands as a new roster entry (and opens), a bundle adds every
 * hero in it as new entries alongside the existing ones.
 */
export async function importCharFile(file: File | undefined, onDone?: () => void) {
  if (!file) return;
  let parsed: { bundle: boolean; chars: any[] };
  try {
    parsed = parseImport(await file.text());
  } catch {
    uiAlert('That file is not a valid character JSON.', 'Import failed');
    return;
  }
  if (!parsed.bundle) {
    if (createChar(Object.assign(defaultState(), parsed.chars[0]))) markBackedUp([ROSTER.active]); // it already exists as a file
    onDone?.();
    return;
  }
  const names = parsed.chars.map(c => (c.name || '').trim() || 'Unnamed hero');
  const ok = await uiConfirm(
    `This backup holds ${names.length} character${names.length > 1 ? 's' : ''}: ${names.join(', ')}. They will be added as new heroes — the ones already here stay untouched.`,
    { title: 'Restore backup', ok: `Add ${names.length} hero${names.length > 1 ? 'es' : ''}` },
  );
  if (!ok) return;
  flushSave();
  const added: string[] = [];
  for (const c of parsed.chars) {
    const id = newCharId();
    try {
      localStorage.setItem(charKey(id), JSON.stringify(Object.assign(defaultState(), c)));
    } catch {
      break;
    }
    ROSTER.list.push(id);
    ROSTER.meta[id] = { t: Date.now() };
    added.push(id);
  }
  saveRoster();
  if (added.length) markBackedUp(added);
  onDone?.();
  ui.charSelect = true;
  if (added.length < parsed.chars.length)
    uiAlert(`Only ${added.length} of ${parsed.chars.length} heroes fit — browser storage is full.`, 'Storage problem');
}
