import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { Field } from '../../components/fields';
import { eqIcon } from '../../components/glyphs';
import { eqpCandidates, ITEM_TYPE_COLOR, SLOT_LABEL } from '../../rules/inventory';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { srch } from '../../util';
import { SLOT_ICON } from './slotIcons';

type Candidate = ReturnType<typeof eqpCandidates>[number];
/**
 * A themed sheet for each paperdoll slot: your pack (items that look like they belong there first), the weapons
 * on your Attacks list for the hands, fitting magic items from the Gear Index, or any name typed in. The name
 * hints only sort and badge the list — nothing is ever hidden.
 */
const Picker = observer(({ slot }: { slot: string }) => {
  const [text, setText] = useState('');
  const close = () => {
    ui.equipSlot = null;
  };
  const equip = (name: string) => {
    S.equip[slot] = name;
    close();
  };
  const q = text.trim();
  const ql = q.toLowerCase();
  const cur = String(S.equip[slot] || '').trim();
  const all = eqpCandidates(slot).filter(c => !ql || srch(c.name).includes(ql) || srch(c.desc).includes(ql));
  const row = (c: Candidate) => {
    const on = c.name.toLowerCase() === cur.toLowerCase();
    const tag = on ? (
      <span className="eqp-tag on">Equipped</span>
    ) : c.src === 'index' ? (
      <span className="eqp-tag">Gear Index</span>
    ) : c.src === 'attack' ? (
      <span className="eqp-tag">Attacks</span>
    ) : null;
    return (
      <button
        key={c.name}
        type="button"
        className={`eqp-item${on ? ' cur' : ''}`}
        onClick={() => equip(c.name)}
        style={{
          '--cat': ITEM_TYPE_COLOR[c.ty] || 'var(--gold-dim)',
        }}
      >
        <span className="eqp-ico">{c.ty === 'W' ? SLOT_ICON.mainhand : eqIcon(c.ty)}</span>
        <span className="eqp-txt">
          <b>{c.name}</b>
          {c.desc ? <small>{c.desc}</small> : null}
        </span>
        {tag}
      </button>
    );
  };
  const fits = all.filter(c => c.fit);
  const rest = all.filter(c => !c.fit);
  return (
    <>
      <CloseX onClick={close} />
      <div className="eqp-head">
        <span className={`doll-sock${cur ? ' on' : ''}`} id="eqpSock">
          {SLOT_ICON[slot]}
        </span>
        <div className="eqp-headtxt">
          <h2 id="eqpTitle">{SLOT_LABEL[slot]}</h2>
          <div className="eqp-cur" id="eqpCur">
            {cur ? (
              <>
                <span className="inv-lbl">Equipped</span>
                <bdi>{cur}</bdi>
              </>
            ) : (
              <span className="inv-lbl">Empty</span>
            )}
          </div>
        </div>
      </div>
      <div className="eqp-search">
        <Field
          type="text"
          id="eqpInput"
          dir="auto"
          placeholder="Search your pack or type a name…"
          autoComplete="off"
          value={text}
          onText={setText}
          onKeyDown={e => {
            if (e.key === 'Enter' && q) {
              e.preventDefault();
              equip(q);
            }
          }}
        />
        <button type="button" className="eq-newbtn" id="eqpUse" disabled={!q} onClick={() => equip(q)}>
          Equip
        </button>
      </div>
      <div className="eqp-list" id="eqpList">
        {q && !all.some(c => c.name.toLowerCase() === ql) ? (
          <button type="button" className="eqp-item eqp-custom" onClick={() => equip(q)}>
            <span className="eqp-ico">✎</span>
            <span className="eqp-txt">
              <small>Equip as typed</small>
              <b>{q}</b>
            </span>
          </button>
        ) : null}
        {fits.length ? (
          <>
            <div className="eqp-sec">Suggested for this slot</div>
            {fits.map(row)}
          </>
        ) : null}
        {rest.length ? (
          <>
            <div className="eqp-sec">Rest of your pack</div>
            {rest.map(row)}
          </>
        ) : null}
        {!all.length && !q ? <p className="eqp-empty">Your pack is empty — type a name above and tap Equip.</p> : null}
      </div>
      <div className="eqp-foot">
        <button type="button" className="eqp-clear" id="eqpClear" disabled={!cur} onClick={() => equip('')}>
          Unequip
        </button>
      </div>
    </>
  );
});
export const EquipModal = observer(() => (
  <Modal
    open={ui.equipSlot != null}
    onClose={() => {
      ui.equipSlot = null;
    }}
    className="modal eqp-modal"
    bgId="equipModal"
    labelledBy="eqpTitle"
  >
    {ui.equipSlot != null ? <Picker key={ui.equipSlot} slot={ui.equipSlot} /> : null}
  </Modal>
));
