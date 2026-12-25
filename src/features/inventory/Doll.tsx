import { observer } from 'mobx-react-lite';
import { CLASSIC, pick } from '../../app/look';
import { useEscape } from '../../components/common';
import { Field } from '../../components/fields';
import { eqIcon } from '../../components/glyphs';
import { CLASSES } from '../../data/classes-races';
import { ARMORS } from '../../data/equipment';
import { I18N } from '../../i18n/i18n';
import { computedBaseAC } from '../../rules/attacks';
import { classArtSrc } from '../../rules/build';
import { amod, fxStat, score } from '../../rules/effects';
import {
  armorFormula,
  armorIdFromName,
  DOLL_SLOTS,
  ITEM_TYPE_COLOR,
  isShieldName,
  itemIsWorn,
  slotFits,
} from '../../rules/inventory';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { asset, fmt, num, srch } from '../../util';
import { eqDrag, eqDropApply } from './equipDrag';
import { SLOT_ICON } from './slotIcons';

// ---------- The paperdoll and its bag ----------
// Lights each filled slot and its pip on the figure, with the class art behind it. Ways to equip: tap a bag tile,
// then a slot; drag a tile (or a card from the Inventory list) onto a slot; or tap a slot for the picker. Dragging
// a worn slot back to the bag takes it off; onto another slot moves it (swapping if that one is full).
const slotValue = (k: string) => String(S.equip[k] || '').trim();
const bagItem = () => (ui.bagSel != null ? S.equipment[ui.bagSel] : null);
const openArmor = () => {
  ui.armorModal = true;
};

const Slot = observer(({ k, label, title }: { k: string; label: string; title: string }) => {
  const v = slotValue(k);
  const hint = eqDrag.hint || (bagItem()?.name || '').trim();
  return (
    <button
      type="button"
      className={`doll-slot${v ? ' on' : ''}${hint && slotFits(k, hint) ? ' fit' : ''}`}
      data-slot={k}
      data-equip={k}
      title={title}
      onClick={() => {
        ui.equipSlot = k;
      }}
    >
      <span className="doll-sock">{SLOT_ICON[k]}</span>
      <span className="doll-txt">
        <span className="inv-lbl">{label}</span>
        <span className={`doll-name${v ? '' : ' empty'}`}>{v || I18N.t('Empty')}</span>
      </span>
    </button>
  );
});
// With a tile picked, a tap on a slot equips it instead of opening that slot's picker.
function tapWithPick(e: React.MouseEvent) {
  if (ui.bagSel == null) return;
  const el = e.target as Element;
  if (el.closest('.doll-plus')) return;
  const t = el.closest<HTMLElement>('[data-equip],.doll-armor,.doll-shield');
  e.preventDefault();
  e.stopPropagation();
  const name = (bagItem()?.name || '').trim();
  if (t && name) eqDropApply(t, name);
  ui.bagSel = null;
}
export const Doll = observer(() => {
  const eq = S.equip;
  const armor = ARMORS[eq.armor] || ARMORS.none;
  const picked = !!(bagItem()?.name || '').trim();
  const hint = eqDrag.hint || (bagItem()?.name || '').trim();
  const mag = num(eq.armorMagic) + (eq.shield ? num(eq.shieldMagic) : 0);
  const art = S.classId && CLASSES[S.classId] ? classArtSrc(S.classId) : '';
  const on: Record<string, string> = {
    armor: eq.armor && eq.armor !== 'none' ? ' on' : '',
    shield: eq.shield ? ' on' : '',
  };
  for (const k of DOLL_SLOTS) on[k] = slotValue(k) ? ' on' : '';
  return (
    <div
      className={`doll${mag > 0 ? ' magic' : ''}${eq.acAuto ? ' auto' : ''}${picked ? ' picking' : ''}${eqDrag.on ? ' dragging' : ''}`}
      id="doll"
      onClickCapture={tapWithPick}
    >
      <div className="doll-col doll-l">
        <Slot k="head" label="Head" title="Helm, hat, circlet…" />
        <Slot k="neck" label="Neck" title="Amulet, periapt…" />
        <Slot k="cloak" label="Cloak" title="Cloak, mantle…" />
        <Slot k="hands" label="Hands" title="Gloves, gauntlets…" />
        <Slot k="boots" label="Boots" title="Boots, greaves…" />
      </div>
      <div className="doll-mid">
        <div className="doll-mirror" id="dollMirror" style={{ '--doll-art': art ? `url("${asset(art)}")` : 'none' }}>
          <svg className="doll-fig" viewBox="0 0 120 262" aria-hidden={true}>
            <defs>
              <linearGradient id="dollFigFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity=".22" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".04" />
              </linearGradient>
            </defs>
            <ellipse className="doll-floor" cx="60" cy="251" rx="44" ry="7" />
            <path
              className={`doll-cape${on.cloak}`}
              data-dpip="cloak"
              d="M44 50C30 58 22 120 18 238Q60 246 102 238C98 120 90 58 76 50Z"
            />
            <circle className="doll-body" cx="60" cy="27" r="15" />
            <path
              className="doll-body"
              d="M54 42L66 42L67 50C80 51 92 54 97 62L104 100L108 132Q109 142 104 146L99 146Q96 140 97 132L92 102L88 84L86 112L90 134L86 190L84 244Q84 250 78 250L70 250Q66 250 66 244L64 190L61 146L59 146L56 190L54 244Q54 250 50 250L42 250Q36 250 36 244L34 190L30 134L34 112L32 84L28 102L23 132Q24 140 21 146L16 146Q11 142 12 132L16 100L23 62C28 54 40 51 53 50Z"
            />
            <path className="doll-line" d="M34 112L86 112M33 120L87 120M60 50V112" />
            <g className="doll-pips">
              <circle className={on.head.trim() || undefined} data-dpip="head" cx="60" cy="12" r="3" />
              <circle className={on.neck.trim() || undefined} data-dpip="neck" cx="60" cy="50" r="3" />
              <circle className={on.hands.trim() || undefined} data-dpip="hands" cx="14" cy="132" r="3" />
              <circle className={on.hands.trim() || undefined} data-dpip="hands" cx="106" cy="132" r="3" />
              <circle className={on.ring1.trim() || undefined} data-dpip="ring1" cx="22" cy="140" r="2.2" />
              <circle className={on.ring2.trim() || undefined} data-dpip="ring2" cx="98" cy="140" r="2.2" />
              <circle className={on.mainhand.trim() || undefined} data-dpip="mainhand" cx="18" cy="148" r="3.4" />
              <circle className={on.offhand.trim() || undefined} data-dpip="offhand" cx="102" cy="148" r="3.4" />
              <circle className={on.shield.trim() || undefined} data-dpip="shield" cx="102" cy="148" r="6" />
              <circle className={on.boots.trim() || undefined} data-dpip="boots" cx="45" cy="246" r="3" />
              <circle className={on.boots.trim() || undefined} data-dpip="boots" cx="75" cy="246" r="3" />
            </g>
          </svg>
          <div className="doll-crest" id="hudAC">
            <small>AC</small>
            <b>{computedBaseAC() + fxStat('ac')}</b>
          </div>
        </div>
        <div className={`doll-armor${on.armor}${hint && armorIdFromName(hint) ? ' fit' : ''}`} data-slot="armor">
          <span className="doll-sock" onClick={openArmor}>
            <svg viewBox="0 0 24 24" aria-hidden={true}>
              <path d="M8 3l4 2 4-2 4 3-2 4v10H6V10L4 6z" />
              <path d="M12 5v15" />
              <path d="M8 11h8" />
            </svg>
          </span>
          <button type="button" className="doll-txt doll-armtxt" id="dollArmBtn" onClick={openArmor}>
            <span className="inv-lbl">Armor worn</span>
            <span className="doll-armname" id="dollArmName">
              {armor.n.split(' (')[0]}
            </span>
            <span className="doll-armsub" id="dollArmSub">
              {armorFormula(armor)}
            </span>
          </button>
          <label className="doll-plus" title="Armor magic +N">
            <span>+</span>
            <Field
              type="number"
              id="armorMagic"
              min="0"
              max="5"
              value={num(eq.armorMagic)}
              onText={v => {
                eq.armorMagic = num(v);
              }}
            />
          </label>
        </div>
      </div>
      <div className="doll-col doll-r">
        <Slot k="mainhand" label="Main hand" title="Weapon" />
        <Slot k="offhand" label="Off hand" title="Weapon, focus, shield…" />
        <div
          className={`doll-slot doll-shield${on.shield}${hint && isShieldName(hint) ? ' fit' : ''}`}
          data-slot="shield"
          title="Shield"
        >
          <label className="doll-sock">
            <svg viewBox="0 0 24 24" aria-hidden={true}>
              <path d="M12 3l7 2.5V12c0 4.5-3.5 6.8-7 9-3.5-2.2-7-4.5-7-9V5.5z" />
              <path d="M12 6.5v10" />
            </svg>
            <input
              type="checkbox"
              id="shieldChk"
              checked={!!eq.shield}
              onChange={e => {
                eq.shield = e.currentTarget.checked;
              }}
            />
          </label>
          <label className="doll-txt" htmlFor="shieldChk">
            <span className="inv-lbl">Shield</span>
            <span className="doll-shtxt">equipped (+2)</span>
          </label>
          <label className="doll-plus" title="Shield magic +N">
            <span>+</span>
            <Field
              type="number"
              id="shieldMagic"
              min="0"
              max="5"
              value={num(eq.shieldMagic)}
              onText={v => {
                eq.shieldMagic = num(v);
              }}
            />
          </label>
        </div>
        <Slot k="ring1" label="Ring I" title="Ring" />
        <Slot k="ring2" label="Ring II" title="Ring" />
      </div>
    </div>
  );
});
export const Bag = observer(() => {
  const items = S.equipment.map((e, i) => ({ e, i, name: (e.name || '').trim() })).filter(x => x.name);
  const q = ui.bagQ.trim().toLowerCase();
  const shown = q ? items.filter(x => srch(x.name).includes(q)) : items;
  const rows = shown.map(({ e, i, name }) => ({
    i,
    name,
    ty: e.type,
    qty: String(e.qty || '').trim(),
    worn: itemIsWorn(name),
  }));
  const picked = !!(bagItem()?.name || '').trim();
  useEscape(ui.bagSel != null, () => {
    ui.bagSel = null;
  });
  return (
    <aside
      className={`doll-bag${picked ? ' picking' : ''}${eqDrag.on && eqDrag.kind === 'slot' ? ' drop-ok' : ''}`}
      id="dollBag"
    >
      <div className="bag-head">
        <span className="bag-title">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 9V7a5 5 0 0 1 10 0v2" />
            <rect x="5" y="9" width="14" height="12" rx="3" />
            <path d="M9 13h6" />
          </svg>
          Bag
        </span>
        <span className="bag-count" id="bagCount">
          {items.length ? String(items.length) : ''}
        </span>
        <Field
          type="text"
          id="bagSearch"
          dir="auto"
          placeholder="Filter the bag…"
          autoComplete="off"
          value={ui.bagQ}
          onText={v => {
            ui.bagQ = v;
          }}
        />
      </div>
      <div
        className="bag-grid"
        id="bagGrid"
        onClick={e => {
          if (e.target === e.currentTarget) ui.bagSel = null;
        }}
      >
        {rows.length ? (
          rows.map(r => (
            <button
              key={r.i}
              type="button"
              className={`bag-tile${r.worn ? ' worn' : ''}${ui.bagSel === r.i ? ' sel' : ''}`}
              onClick={() => bagSelect(r.i)}
              data-bagi={r.i}
              title={r.name}
              style={{
                '--cat': ITEM_TYPE_COLOR[r.ty] || ITEM_TYPE_COLOR.G,
              }}
            >
              <span className="bag-ico">{eqIcon(r.ty)}</span>
              <span className="bag-name">{r.name}</span>
              {num(r.qty) > 1 ? <span className="bag-qty">{`×${r.qty}`}</span> : null}
              {r.worn ? (
                <span className="bag-worn" aria-label="Equipped">
                  ✓
                </span>
              ) : null}
            </button>
          ))
        ) : (
          <p className="bag-empty">{items.length ? 'Nothing in your pack matches.' : 'Your pack is empty.'}</p>
        )}
      </div>
      <p className="bag-hint">
        <span className="bag-hint-idle">Tap an item, then a slot — or drag it onto one.</span>
        <span className="bag-hint-pick">Now tap a slot to equip it. Tap the item again to cancel.</span>
      </p>
    </aside>
  );
});
function bagSelect(i: number) {
  ui.bagSel = ui.bagSel === i ? null : i;
}
const AcNote = observer(() => {
  const eq = S.equip;
  const a = ARMORS[eq.armor] || ARMORS.none;
  const dexB = Math.min(amod('dex'), a.dex === 99 ? 999 : a.dex);
  const bits = [`${a.n.split(' (')[0]} ${a.base}`, `DEX ${fmt(dexB)}`];
  if (num(eq.armorMagic)) bits.push(`magic ${fmt(num(eq.armorMagic))}`);
  if (eq.shield) bits.push(`shield +${2 + num(eq.shieldMagic)}`);
  if (fxStat('ac')) bits.push(`features ${fmt(fxStat('ac'))}`);
  const warns: string[] = [];
  if (a.str && score('str') < a.str) warns.push(`needs STR ${a.str} — speed −10 ft`);
  if (a.sd) warns.push('stealth disadvantage');
  const tail = eq.acAuto ? '' : ' (preview — enable to apply)';
  return warns.length ? (
    <>
      {`${bits.join(' · ')} `}
      <span style={{ color: 'var(--red)' }}>{`⚠ ${warns.join(' · ')}`}</span>
      {tail}
    </>
  ) : (
    <>{bits.join(' · ') + tail}</>
  );
});
export const DollFoot = observer(() => (
  <div className="doll-foot">
    <label className="doll-auto">
      <input
        type="checkbox"
        id="acAutoChk"
        checked={!!S.equip.acAuto}
        onChange={e => {
          S.equip.acAuto = e.currentTarget.checked;
        }}
      />
      <span>{pick('Compute AC from armor', 'COMPUTE AC FROM ARMOR')}</span>
    </label>
    <span className="prep-note" id="hudACnote">
      <AcNote />
    </span>
    {/* Of use once there is something to take off. */}
    {CLASSIC || DOLL_SLOTS.some(slotValue) ? (
      <span className="doll-tip">
        Tip: drag a worn item back to the bag to take it off, or onto another slot to move it. On a tablet, press and
        hold before dragging.
      </span>
    ) : null}
  </div>
));
