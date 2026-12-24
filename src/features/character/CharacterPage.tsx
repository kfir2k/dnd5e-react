import { toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef, useState } from 'react';
import { pick } from '../../app/look';
import { intersperse, LineIcon } from '../../components/common';
import { uiAlert } from '../../components/dialogs';
import { BindArea, BindInput, Pick } from '../../components/fields';
import { BACKGROUND_ORDER, BACKGROUNDS } from '../../data/backgrounds';
import { PACKS } from '../../data/items';
import { applyBuild, backgroundSummaryText } from '../../rules/build';
import { SKILL_NAMES } from '../../rules/features';
import { addPackItem, eqSnapshot } from '../../rules/inventory';
import { readImage } from '../../store/media';
import { S } from '../../store/state';
import { eqToast } from '../../store/ui';
import { num } from '../../util';

// Stored as a data URL right on S.portrait (so it rides along with export/import), but downscaled first — an
// unscaled phone photo would blow past localStorage's ~5 MB quota fast.
async function pickPortrait(e: React.ChangeEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  const file = el.files?.[0];
  el.value = '';
  if (!file) return;
  try {
    S.portrait = (await readImage(file, 360, 0.85)).url;
  } catch {
    uiAlert('Could not load that image file.');
  }
}

const BackgroundInfo = observer(() => {
  const bg = BACKGROUNDS[S.backgroundId];
  return (
    <>
      <div className="bg-skill-grant" id="backgroundSkillGrant" style={bg ? undefined : { display: 'none' }}>
        {bg ? (
          <>
            {'✓ Grants proficiency: '}
            {intersperse(
              bg.skills.map(k => <b key={k}>{SKILL_NAMES[k] || k}</b>),
              ', ',
            )}
            {bg.skillNote ? (
              <>
                {' '}
                <span className="bg-skill-note">{`(${bg.skillNote})`}</span>
              </>
            ) : null}
          </>
        ) : null}
      </div>
      <p className="bg-info-text" id="backgroundInfo">
        {bg ? backgroundSummaryText(bg) : 'Pick a background to see what it grants.'}
      </p>
      <button
        type="button"
        className="add-btn"
        id="bgGrantBtn"
        style={bg ? undefined : { display: 'none' }}
        onClick={grantBackgroundGear}
      >
        {'Grant Starting Gear & Gold'}
      </button>
    </>
  );
});
// A deliberate one-click action, never applied automatically when picking a background — browsing options must
// never silently mutate money or inventory. Clicking twice doubles the grant, like the Starting Pack button.
function grantBackgroundGear() {
  const bg = BACKGROUNDS[S.backgroundId];
  if (!bg) return;
  const snap = { equipment: eqSnapshot(), money: toJS(S.money), otherProfs: S.otherProfs.slice() };
  for (const [name, qty] of bg.equipment.items || []) addPackItem(name, qty);
  for (const packName of bg.equipment.packs || [])
    PACKS.find(p => p.n === packName)?.items.forEach(([name, qty]) => addPackItem(name, qty));
  S.money.gp = num(S.money.gp) + num(bg.gold);
  if (bg.silver) S.money.sp = num(S.money.sp) + num(bg.silver);
  for (const t of bg.tools || [])
    if (!S.otherProfs.some(p => p.toLowerCase() === t.toLowerCase())) S.otherProfs.push(t);
  S.eqTab = 'ALL';
  const coins =
    [bg.gold ? `${bg.gold} gp` : '', bg.silver ? `${bg.silver} sp` : ''].filter(Boolean).join(', ') || 'no coin';
  eqToast(`Added ${bg.name}'s starting gear, ${coins}${bg.tools.length ? ', tools' : ''}`, () => {
    S.equipment = snap.equipment;
    S.money = snap.money;
    S.otherProfs = snap.otherProfs;
  });
}

// ---------- Backstory ----------
// A plain <textarea> can't host a real drop cap (::first-letter plus float only applies to rendered text), so
// the backstory is a contenteditable box synced by hand: state → DOM unless it is being typed in, DOM → state
// on every keystroke.
const isRtlChar = (ch: string) => {
  if (!ch) return false;
  const c = ch.codePointAt(0)!;
  return (c >= 0x0591 && c <= 0x07ff) || (c >= 0xfb1d && c <= 0xfdfd) || (c >= 0xfe70 && c <= 0xfefc);
};
const Backstory = observer(() => {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const text = S.backstory || '';
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.textContent = '';
      text.split('\n').forEach((line, i) => {
        if (i) el.append(document.createElement('br'));
        if (line) el.append(line);
      });
    }
    setLong(el.scrollHeight > el.clientHeight + 4);
  }, [text, expanded]);
  const onInput = () => {
    const el = ref.current!;
    // biome-ignore lint/performance/useDomNodeTextContent: innerText (not textContent) turns each <br> or block boundary back into a newline.
    const t = el.innerText.replace(/\n+$/, '');
    // A browser can leave a stray <br> behind after deleting everything, which defeats the :empty placeholder.
    if (!t) el.textContent = '';
    S.backstory = t;
  };
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <div className={`panel cp-scroll${expanded ? ' expanded' : ''}${long ? ' cp-scroll-long' : ''}`} id="cpScroll">
      <h2>Backstory</h2>
      <div className={`cp-scroll-body${isRtlChar(text.trimStart().slice(0, 1)) ? ' rtl' : ''}`} id="cpScrollBody">
        <div
          className="cp-backstory-edit"
          id="cpBackstoryEdit"
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          data-placeholder="Where they came from, what shaped them, how they ended up here…"
          onInput={onInput}
          onPaste={e => {
            // Plain-text paste — otherwise a web page drags in its own fonts, colors and stray markup.
            e.preventDefault();
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          }}
        />
        <div className="cp-scroll-fade" />
      </div>
      <div className="cp-scroll-foot">
        <span className="cp-scroll-count" id="cpWordCount">
          {words ? `${words.toLocaleString()} word${words === 1 ? '' : 's'}` : ''}
        </span>
        <button type="button" className="cp-expand-btn" id="cpExpandBtn" onClick={() => setExpanded(!expanded)}>
          {expanded ? '⤡ Collapse' : '⤢ Expand'}
        </button>
      </div>
    </div>
  );
});
export const CharacterPage = observer(() => {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="panel cp-dossier">
        <div className="cp-photo-col">
          <div className="cp-photo-mount">
            <div className="cp-photo-tape" />
            <div
              className="cp-photo-inner"
              id="cpPortraitImg"
              style={{ backgroundImage: S.portrait ? `url("${S.portrait}")` : 'none' }}
            >
              {S.portrait
                ? null
                : pick(
                    <LineIcon
                      size={56}
                      d="M12 12a4.2 4.2 0 100-8.4 4.2 4.2 0 000 8.4zM4 21c0-4.2 3.8-6.3 8-6.3s8 2.1 8 6.3"
                    />,
                    '🎭',
                  )}
            </div>
          </div>
          <input
            type="file"
            id="cpPortraitFile"
            ref={fileRef}
            onChange={pickPortrait}
            accept="image/*"
            style={{
              display: 'none',
            }}
          />
          <button type="button" className="cp-portrait-btn" id="cpPortraitBtn" onClick={() => fileRef.current?.click()}>
            Upload Portrait
          </button>
          <button
            type="button"
            className="cp-portrait-remove"
            id="cpPortraitRemove"
            style={S.portrait ? undefined : { display: 'none' }}
            onClick={() => {
              S.portrait = '';
            }}
          >
            Remove photo
          </button>
        </div>
        <div className="cp-id-fields">
          <h2>Identity</h2>
          <div className="grid g3">
            <label className="fld-paper">
              <span>Player Name</span>
              <BindInput path="playerName" type="text" />
            </label>
            <label className="fld-paper">
              <span>Faction / Organization</span>
              <BindInput path="factionName" type="text" />
            </label>
            <label className="fld-paper">
              <span>Age</span>
              <BindInput path="age" type="text" />
            </label>
            <label className="fld-paper">
              <span>Height</span>
              <BindInput path="height" type="text" />
            </label>
            <label className="fld-paper">
              <span>Weight</span>
              <BindInput path="weight" type="text" />
            </label>
            <label className="fld-paper">
              <span>Eyes</span>
              <BindInput path="eyes" type="text" />
            </label>
            <label className="fld-paper">
              <span>Skin</span>
              <BindInput path="skin" type="text" />
            </label>
            <label className="fld-paper">
              <span>Hair</span>
              <BindInput path="hair" type="text" />
            </label>
          </div>
        </div>
      </div>
      <div className="panel cp-bg">
        <h2>Background</h2>
        <label className="fld">
          <span>Background</span>{' '}
          <Pick
            id="backgroundSelect"
            value={S.backgroundId || ''}
            onPick={v => {
              S.backgroundId = v;
              applyBuild();
            }}
          >
            <option value="">— None —</option>
            {BACKGROUND_ORDER.map(id => (
              <option key={id} value={id}>
                {BACKGROUNDS[id].name}
              </option>
            ))}
          </Pick>
        </label>
        <BackgroundInfo />
      </div>
      <div className="panel cp-ledger">
        <div className="ledger-row">
          <label>Personality Traits</label>
          <BindArea path="personality" placeholder="How they walk into a room, speak, react under pressure…" />
        </div>
        <div className="ledger-row">
          <label>Ideals</label>
          <BindArea path="ideals" placeholder="What they believe in, live by, would die for…" />
        </div>
        <div className="ledger-row">
          <label>Bonds</label>
          <BindArea path="bonds" placeholder="People, places, or things they're tied to…" />
        </div>
        <div className="ledger-row">
          <label>Flaws</label>
          <BindArea path="flaws" placeholder="Vices, blind spots, the thing that keeps tripping them up…" />
        </div>
        <div className="ledger-row">
          <label>{'Goals & Motivations'}</label>
          <BindArea path="goals" placeholder="What are they chasing? What would make all this worth it?" />
        </div>
        <div className="ledger-row">
          <label>{'Fears & Secrets'}</label>
          <BindArea path="secrets" placeholder="What do they hide — from the party, or from themselves?" />
        </div>
        <div className="ledger-row">
          <label>{'Allies & Organizations'}</label>
          <BindArea path="allies" placeholder="Contacts, patrons, rivals, debts owed either way…" />
        </div>
      </div>
      <Backstory />
    </>
  );
});
