import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, LOOK, themeOf } from '../../app/look';
import { setSize, UI_SIZES, WORD_SIZES } from '../../app/size';
import { CloseX, gi, Modal, useEscape } from '../../components/common';
import { dialogOpen } from '../../components/dialogs';
import { Backdrop } from '../../components/scenery';
import { CLASS_COLOR, CLASS_ICON, CLASSES, RACE_IMG, RACE_LOOKS } from '../../data/classes-races';
import { I18N } from '../../i18n/i18n';
import { raceArtSrc } from '../../rules/build';
import {
  backupDue,
  backupStore,
  charKey,
  createChar,
  deleteChar,
  dismissIosTip,
  duplicateChar,
  exportActive,
  exportAllChars,
  exportChar,
  flushSave,
  importCharFile,
  isInstalledApp,
  isIOS,
  lastBackupAt,
  ROSTER,
  relTime,
  resetChar,
  snoozeBackup,
  switchChar,
} from '../../store/roster';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { num } from '../../util';
import { DmEntry } from '../dm/open';
import { printSheet } from '../print/PrintSheet';
import { openWizard } from '../wizard/Wizard';
// ---------- Character select screen ----------
// A full-screen "party roster" rather than a dropdown: each character is a class-flavored card
// (same elemental icon + color language as the Build panel), tap to play. Duplicate / export /
// delete live on each card; New and Import are cards of the same size so the empty roster
// still looks like a roster, not a form. Shown at boot only when there's actually a choice to
// make (2+ characters) — a single-character player goes straight to their sheet.
export function charSummary(id: string) {
  try {
    const d = JSON.parse(localStorage.getItem(charKey(id)) || '{}');
    const cls = CLASSES[d.classId];
    return {
      name: (d.name || '').trim() || 'Unnamed hero',
      cls: cls ? cls.name : (d.classLevel || '').trim(),
      lvl: cls ? num(d.level) || 1 : 0,
      race: (d.race || '').trim(),
      hp: num(d.hpCurrent),
      hpMax: num(d.hpMax),
      icon: gi(CLASS_ICON[d.classId] || CLASS_ICON.fighter),
      color: CLASS_COLOR[d.classId] || '#c9a227',
      // Own photo first, then a heritage figure the player picked, then the class portrait.
      art:
        d.portrait ||
        (d.art && d.art.race && RACE_LOOKS.includes(RACE_IMG[d.raceId]) ? raceArtSrc(d.raceId, d.art.race) : '') ||
        (cls ? 'class-art/' + d.classId + '-portrait.jpg' : ''),
    };
  } catch {
    return {
      name: 'Corrupted save',
      cls: '',
      lvl: 0,
      race: '',
      hp: 0,
      hpMax: 0,
      icon: '⚠',
      color: '#c05046',
      art: '',
    };
  }
}
/** A hero with a (dark) theme of their own wears it on their card too. */
const worn = (id: string) => {
  const t = CLASSIC ? undefined : LOOK.heroes[id];
  return t && !themeOf(t).light ? t : undefined;
};
/** The card leans to the pointer, and its foil catches the light there. */
function tilt(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  el.style.setProperty('--mx', `${x * 100}%`);
  el.style.setProperty('--my', `${y * 100}%`);
  el.style.setProperty('--ry', `${(x - 0.5) * 9}deg`);
  el.style.setProperty('--rx', `${(0.5 - y) * 7}deg`);
}
export const CharSelect = observer(() => {
  const fileRef = useRef<HTMLInputElement>(null);
  const isOpen = ui.charSelect;
  useEscape(isOpen, () => {
    if (!dialogOpen()) ui.charSelect = false;
  });
  ui.rosterTick; // backup times live in localStorage
  const t = (id: string) => (ROSTER.meta[id] || {}).t || 0;
  const ids = [...ROSTER.list].sort((a, b) => +(b === ROSTER.active) - +(a === ROSTER.active) || t(b) - t(a));

  const pickFile = () => fileRef.current?.click();
  const startWizard = () => {
    ui.charSelect = false;
    openWizard();
  };
  const acts = (
    <>
      <button className="cs-card cs-new" onClick={() => createChar()}>
        <span className="cs-icon">+</span>
        <span className="cs-name">New Character</span>
        <span className="cs-line">Start a blank sheet</span>
      </button>
      <button className="cs-card cs-new wiz-entry" onClick={startWizard}>
        <span className="cs-icon">🧙</span>
        <span className="cs-name">Smart Wizard</span>
        <span className="cs-line">Guided creation, step by step</span>
      </button>
      <button className="cs-card cs-new" onClick={pickFile}>
        <span className="cs-icon">⬆</span>
        <span className="cs-name">Import</span>
        <span className="cs-line">A character or a full backup file</span>
      </button>
      <button className="cs-card cs-new" onClick={exportAllChars}>
        <span className="cs-icon">⬇</span>
        <span className="cs-name">Back Up All</span>
        <span className="cs-line">Every hero here in one file</span>
      </button>
    </>
  );
  return createPortal(
    <div className={`char-select${isOpen ? ' open' : ''}`} id="charSelect">
      {isOpen && !CLASSIC ? <Backdrop /> : null}
      <LangSwitch className="cs-lang" from="chars" />
      <div className="cs-inner">
        <h1 className="cs-title">Choose Your Adventurer</h1>
        <p className="cs-sub">Tap a character to open their sheet. Everything saves automatically as you play.</p>
        {isOpen ? <DmEntry /> : null}
        <div className="cs-grid" id="csGrid">
          {isOpen ? (
            <>
              {ids.map((id, i) => {
                const c = charSummary(id),
                  active = id === ROSTER.active;
                const hpPct = c.hpMax > 0 ? Math.max(0, Math.min(100, Math.round((c.hp / c.hpMax) * 100))) : 0;
                const line = [c.cls ? (c.lvl ? `Level ${c.lvl} ${c.cls}` : c.cls) : '', c.race]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div
                    key={id}
                    className={`cs-card ${active ? 'active' : ''} ${c.art ? 'has-art' : ''}`}
                    onClick={() => switchChar(id)}
                    data-theme={worn(id)}
                    onPointerMove={CLASSIC ? undefined : tilt}
                    style={{
                      '--cs-accent': c.color,
                      ...(CLASSIC ? null : { '--i': i }),
                    }}
                  >
                    {c.art ? (
                      <div
                        className="cs-art"
                        style={{
                          backgroundImage: `url('${c.art.replace(/'/g, '%27')}')`,
                        }}
                      />
                    ) : null}
                    {active ? <span className="cs-badge">now playing</span> : null}
                    <div className="cs-icon">{c.icon}</div>
                    <div className="cs-name">{c.name}</div>
                    <div className="cs-line">{line || 'A blank sheet'}</div>
                    {c.hpMax > 0 ? (
                      <>
                        <div className={`cs-hp ${hpPct <= 25 ? 'low' : ''}`}>
                          <div
                            style={{
                              width: `${hpPct}%`,
                            }}
                          />
                        </div>
                        <div className="cs-hpnum">{`${c.hp} / ${c.hpMax} HP`}</div>
                      </>
                    ) : null}
                    {(() => {
                      const bt = lastBackupAt(id);
                      return (
                        <div className={`cs-backup ${backupDue(id) ? 'due' : ''}`}>
                          {bt ? 'Backed up ' + relTime(bt) : 'Never backed up'}
                        </div>
                      );
                    })()}
                    <div className="cs-actions">
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          duplicateChar(id);
                        }}
                        title="Duplicate this character"
                      >
                        ⧉ Copy
                      </button>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          exportChar(id);
                        }}
                        title="Save this hero as a dated .json backup"
                      >
                        ⬇ Back up
                      </button>
                      <button
                        className="cs-del"
                        onClick={e => {
                          e.stopPropagation();
                          deleteChar(id, c.name);
                        }}
                        title="Delete this character"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
              {CLASSIC ? acts : null}
            </>
          ) : null}
        </div>
        {isOpen && !CLASSIC ? <div className="cs-acts">{acts}</div> : null}
        <button
          className="cs-back"
          id="csBack"
          onClick={() => {
            ui.charSelect = false;
          }}
        >
          ↩ Back to the current sheet
        </button>
        <input
          type="file"
          id="csImportFile"
          accept=".json,application/json"
          style={{ display: 'none' }}
          ref={fileRef}
          onChange={e => {
            importCharFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </div>,
    document.body,
  );
});
// One thin bar under the header, one message at a time: a backup nudge for the hero on screen,
// otherwise (once) the iOS "Add to Home Screen" tip. Dismissing the nudge snoozes it 3 days.
export const SafetyBar = observer(() => {
  ui.rosterTick;
  const b = backupStore(),
    id = ROSTER.active,
    now = Date.now();
  const real = !!((S.name || '').trim() || S.classId);
  let html: ReactNode = null;
  if (real && !((b.snooze || 0) > now) && backupDue(id)) {
    const t = lastBackupAt(id),
      who = (S.name || '').trim() || 'This hero';
    html = (
      <>
        <span className="sb-ico">⚠</span>
        <span className="sb-msg">
          {t ? (
            <>
              <b>{who}</b>
              {` was last backed up ${relTime(t)} and has changed since.`}
            </>
          ) : (
            <>
              <b>{who}</b>
              {' has never been backed up.'}
            </>
          )}
          {' Saves live only in this browser, which can clear them.'}
        </span>
        <button className="sb-btn primary" onClick={() => exportChar(id)}>
          ⬇ Back up now
        </button>
        <button className="sb-btn" onClick={snoozeBackup}>
          Later
        </button>
      </>
    );
  } else if (isIOS() && !isInstalledApp() && !b.iosTip) {
    html = (
      <>
        <span className="sb-ico">📱</span>
        <span className="sb-msg">
          {"Safari can clear this site's saved characters if it isn't opened for about a week. Tap "}
          <b>Share → Add to Home Screen</b>
          {' and open the binder from there to keep them safe.'}
        </span>
        <button className="sb-btn" onClick={dismissIosTip}>
          Got it
        </button>
      </>
    );
  }

  return (
    <div className="safety-bar" id="safetyBar" role="status" aria-live="polite" hidden={!html}>
      {html}
    </div>
  );
});
const BackupInfo = observer(() => {
  ui.rosterTick;
  const t = lastBackupAt(ROSTER.active),
    who = (S.name || '').trim() || 'This hero';
  const store =
    ui.storagePersisted === true ? (
      <span className="bi-ok">✓ protected from automatic clearing</span>
    ) : ui.storagePersisted === false ? (
      <span className="bi-warn">may be cleared by the browser — keep backups</span>
    ) : null;
  return (
    <>
      <span>
        {`${who}: ${t ? 'last backed up ' : ''}`}
        {t ? (
          <>
            <b>{relTime(t)}</b>
          </>
        ) : (
          <b className="bi-warn">never backed up</b>
        )}
      </span>
      {store ? (
        <span>
          {'Browser storage: '}
          {store}
        </span>
      ) : null}
    </>
  );
});

/** Bilingual and translate="no", so it reads the same in either language and the Hebrew overlay never touches it. */
export function LangSwitch({ className = '', from }: { className?: string; from: string }) {
  const opt = (lang: string, label: string) => (
    <button
      type="button"
      className={`lang-opt${I18N.lang === lang ? ' on' : ''}`}
      data-lang={lang}
      lang={lang}
      aria-pressed={I18N.lang === lang}
      onClick={() => {
        if (I18N.lang === lang) return;
        flushSave();
        I18N.setLang(lang, from);
      }}
    >
      {label}
    </button>
  );
  return (
    <span className={`lang-seg ${className}`.trim()} role="group" aria-label="Language / שפה" translate="no">
      {opt('en', 'English')}
      {opt('he', 'עברית')}
    </span>
  );
}
/** Told apart at a glance from a player's own: the higher build is the newer binder. */
const VERSION = `Version ${__BUILD__.version}${__BUILD__.build ? ` · build ${__BUILD__.build}` : ''}`;
/** Display sizes: the number answers at once, the page a moment later (app/size.ts). */
const SizeRow = observer(
  ({ of, icon, name, note }: { of: 'ui' | 'text'; icon: string; name: string; note: string }) => {
    const { min, max, step } = of === 'ui' ? UI_SIZES : WORD_SIZES;
    const now = LOOK[of];
    const key = (by: number, label: string, sign: string) => (
      <button
        type="button"
        className="size-key"
        aria-label={label}
        aria-disabled={by < 0 ? now <= min : now >= max}
        onClick={() => setSize(of, now + by)}
      >
        {sign}
      </button>
    );
    return (
      <div className="settings-row size-row" id={`size-${of}`} role="group" aria-label={name}>
        <span className="settings-ico" aria-hidden="true">
          {icon}
        </span>
        <span className="settings-txt">
          <b>{name}</b>
          <small>{note}</small>
        </span>
        <span className="size-set">
          {key(-step, 'Smaller', '−')}
          <output aria-live="polite">{`${now}%`}</output>
          {key(step, 'Larger', '+')}
        </span>
      </div>
    );
  },
);
export const Settings = observer(() => {
  const fileRef = useRef<HTMLInputElement>(null);
  const close = () => {
    ui.settings = false;
  };
  return (
    <Modal
      open={ui.settings}
      onClose={() => {
        if (!dialogOpen()) close();
      }}
      className="modal settings-modal"
      bgId="settingsModal"
      labelledBy="settingsTitle"
    >
      <CloseX onClick={close} label="Close settings" />
      <h2 id="settingsTitle">Settings</h2>
      <p>
        Your characters auto-save in this browser only, and the browser can clear that storage. Back up now and then to
        keep them safe, or to move them to another device.
      </p>
      <p className="backup-info" id="backupInfo">
        <BackupInfo />
      </p>
      <div className="settings-group lang-group" translate="no">
        <div className="settings-row lang-row">
          <span className="settings-ico">🌐</span>
          <span className="settings-txt">
            <b>Language · שפה</b>
          </span>
          <LangSwitch from="settings" />
        </div>
      </div>
      <div className="settings-group">
        <button
          className="icon-btn settings-row"
          id="openLookBtn"
          onClick={() => {
            close();
            ui.look = true;
          }}
        >
          <span className="settings-ico">◐</span>
          <span className="settings-txt">
            <b>Appearance</b>
            <small>Themes, and the switch between the new design and the old one</small>
          </span>
        </button>
        <SizeRow of="ui" icon="⤢" name="Interface size" note="Everything on the screen, words included" />
        <SizeRow of="text" icon="A" name="Text size" note="Only the words" />
        {LOOK.ui !== 100 || LOOK.text !== 100 ? (
          <button
            type="button"
            className="size-reset"
            onClick={() => {
              setSize('ui', 100);
              setSize('text', 100);
            }}
          >
            Back to the usual sizes
          </button>
        ) : null}
      </div>
      <div className="settings-group">
        <button className="icon-btn settings-row" id="exportBtn" onClick={exportActive}>
          <span className="settings-ico">⇩</span>
          <span className="settings-txt">
            <b>Back up this character</b>
            <small>Save this sheet as a dated .json file</small>
          </span>
        </button>
        <button className="icon-btn settings-row" id="exportAllBtn" onClick={exportAllChars}>
          <span className="settings-ico">⇊</span>
          <span className="settings-txt">
            <b>Back up all characters</b>
            <small>Every hero on this device in one file</small>
          </span>
        </button>
        <button className="icon-btn settings-row" id="printBtn" onClick={printSheet}>
          <span className="settings-ico">🖶</span>
          <span className="settings-txt">
            <b>Print character sheet</b>
            <small>One page for the table or the DM’s binder — or save it as a PDF</small>
          </span>
        </button>
        <button className="icon-btn settings-row" id="importBtn" onClick={() => fileRef.current?.click()}>
          <span className="settings-ico">⇧</span>
          <span className="settings-txt">
            <b>Import / restore</b>
            <small>A character or full backup file — added as new heroes, nothing overwritten</small>
          </span>
        </button>
        <input
          type="file"
          id="importFile"
          ref={fileRef}
          onChange={e => {
            importCharFile(e.target.files?.[0], close);
            e.target.value = '';
          }}
          accept=".json,application/json"
          style={{
            display: 'none',
          }}
        />
      </div>
      <div className="settings-group settings-danger">
        <button className="icon-btn settings-row danger" id="resetBtn" onClick={resetChar}>
          <span className="settings-ico">↺</span>
          <span className="settings-txt">
            <b>Reset this character</b>
            <small>Wipes this sheet back to a blank one</small>
          </span>
        </button>
      </div>
      <details className="settings-credit">
        <summary>
          <span id="appVersion">{VERSION}</span>
          <span>Credits</span>
        </summary>
        {'Icons: '}
        <a href="https://game-icons.net" target="_blank" rel="noopener">
          game-icons.net
        </a>
        {' (CC BY 3.0) — Lorc, Delapouite, Skoll, sbed, carl-olsen.'}
        <br />
        {'Monsters: '}
        <a href="https://dnd.wizards.com/resources/systems-reference-document" target="_blank" rel="noopener">
          SRD 5.1
        </a>
        {', Wizards of the Coast LLC, '}
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">
          CC BY 4.0
        </a>
        {', adapted. Pictures: '}
        <a href="https://www.dnd5eapi.co" target="_blank" rel="noopener">
          dnd5eapi.co
        </a>
      </details>
    </Modal>
  );
});
