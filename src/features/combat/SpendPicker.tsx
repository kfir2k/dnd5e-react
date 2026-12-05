import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { costSource } from '../../rules/features';
import {
  canBurnSlot,
  canCreateSlot,
  castingSlotLevels,
  pointsLeft,
  recoverFits,
  recoverLimit,
  recoverMaxLv,
  slotDiceAt,
  slotLevels,
} from '../../rules/slots';
import { ordinalLevel } from '../../rules/spells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Feature } from '../../types';
import { num } from '../../util';
import { convertSlot, recoverWith, useFeature, useWithSlot } from '../features/switches';
// ---------- Choices made when a feature is used ----------
// One modal for the four things a feature can ask before it is used, each built from the feature's data:
//   cost    — how much to spend this time (Focused Aim: 1–3 ki; Twinned Spell: the spell's level);
//   slot    — which spell slot to spend, with the dice each level deals (Divine Smite);
//   recover — which spent slots to take back, within the feature's limit (Arcane Recovery);
//   convert — points into slots and slots into points (Flexible Casting).

export const SpendPicker = observer(() => {
  const p = ui.spendPick;
  const f = p ? S.features[p.i] : null;
  const close = () => {
    ui.spendPick = null;
  };
  return (
    <Modal open={!!f} onClose={close} className="modal mode-modal spend-modal">
      <CloseX onClick={close} />
      <h2>{f ? f.title : ''}</h2>
      {f && p?.kind === 'cost' ? <CostOpts f={f} i={p.i} close={close} /> : null}
      {f && p?.kind === 'slot' ? <SlotOpts f={f} i={p.i} close={close} /> : null}
      {f && p?.kind === 'recover' ? <RecoverOpts key={p.i} f={f} i={p.i} close={close} /> : null}
      {f && p?.kind === 'convert' ? <ConvertOpts f={f} i={p.i} /> : null}
    </Modal>
  );
});
type Props = { f: Feature; i: number; close: () => void };

const CostOpts = observer(({ f, i, close }: Props) => {
  const src = costSource(f);
  const left = src ? Math.max(0, num(src.usesMax) - num(src.usesUsed)) : 0;
  return (
    <>
      <p className="prep-note">{src ? `How many ${src.title} this time? ${left} left.` : 'How many this time?'}</p>
      <div className="spend-opts">
        {(f.costOpts || []).map(n => (
          <button
            key={n}
            type="button"
            className={`sel-opt${n > left ? ' over' : ''}`}
            onClick={() => {
              close();
              useFeature(i, n);
            }}
          >
            {String(n)}
          </button>
        ))}
      </div>
    </>
  );
});

const SlotOpts = observer(({ f, i, close }: Props) => {
  const sd = f.slotDice!;
  const levels = slotLevels();
  return (
    <>
      <p className="prep-note">Spend a spell slot — the higher the slot, the more dice.</p>
      {levels.length ? null : <p className="prep-note">No spell slots on this sheet.</p>}
      <div className="mode-opts">
        {levels.map(x => (
          <button
            key={x.ref}
            type="button"
            className={`sel-opt${x.left > 0 ? '' : ' over'}`}
            onClick={() => {
              close();
              useWithSlot(i, x.ref);
            }}
          >
            <span>{`${x.pact ? 'Pact slot · ' : ''}${ordinalLevel(x.L)} level · ${slotDiceAt(sd, x.L)}${sd.type ? ` ${sd.type}` : ''}`}</span>
            <small>
              {sd.vs ? `${slotDiceAt(sd, x.L, true)} vs ${sd.vs} · ` : ''}
              {`${x.left} of ${x.total} left`}
            </small>
          </button>
        ))}
      </div>
    </>
  );
});

const RecoverOpts = observer(({ f, i, close }: Props) => {
  const [pick, setPick] = useState<Record<number, number>>({});
  const max = recoverMaxLv(f);
  const lim = recoverLimit(f);
  const levels = castingSlotLevels().filter(x => x.L <= max && x.used > 0);
  const total = Object.entries(pick).reduce((a, [L, n]) => a + ('slots' in lim ? n : +L * n), 0);
  const cap = 'slots' in lim ? lim.slots : lim.levels;
  const step = (L: number, d: number) => {
    const next = { ...pick, [L]: Math.max(0, (pick[L] || 0) + d) };
    if (d < 0 || recoverFits(f, next)) setPick(next);
  };
  return (
    <>
      <p className="prep-note">
        {'slots' in lim
          ? `Recover ${lim.slots === 1 ? 'one spent slot' : `up to ${lim.slots} spent slots`} of ${ordinalLevel(max)} level or lower.`
          : `Recover spent slots with a combined level up to ${lim.levels}, none above ${ordinalLevel(max)}.`}
      </p>
      {levels.length ? null : <p className="prep-note">No spent slots it can recover.</p>}
      <div className="spend-rows">
        {levels.map(x => (
          <div key={x.L} className="spend-row">
            <span>{`${ordinalLevel(x.L)} level`}</span>
            <small>{`${x.used} spent`}</small>
            <span className="ck-counter">
              <button type="button" onClick={() => step(x.L, -1)} aria-label="One fewer">
                −
              </button>
              <span className="cf-count">{String(pick[x.L] || 0)}</span>
              <button type="button" onClick={() => step(x.L, 1)} aria-label="One more">
                +
              </button>
            </span>
          </div>
        ))}
      </div>
      <div className="spend-foot">
        <span className="cf-count">{`${total} / ${cap}`}</span>
        <button
          type="button"
          className="btn"
          disabled={!total}
          onClick={() => {
            close();
            recoverWith(i, pick);
          }}
        >
          Recover
        </button>
      </div>
    </>
  );
});

const ConvertOpts = observer(({ f, i }: Omit<Props, 'close'>) => {
  const costs = f.slotConvert || [];
  const levels = castingSlotLevels();
  return (
    <>
      <p className="prep-note">{`${pointsLeft(f)} of ${num(f.usesMax)} ${f.title} left.`}</p>
      <h3 className="spend-h">Create a spell slot</h3>
      <div className="spend-rows">
        {levels
          .filter(x => costs[x.L - 1])
          .map(x => (
            <div key={x.L} className="spend-row">
              <span>{`${ordinalLevel(x.L)} level`}</span>
              <small>{`${x.left} of ${x.total} left`}</small>
              <button
                type="button"
                className="ck-quickuse"
                disabled={!canCreateSlot(f, x.L)}
                onClick={() => convertSlot(i, x.L, true)}
              >
                {`−${costs[x.L - 1]}`}
              </button>
            </div>
          ))}
      </div>
      <h3 className="spend-h">Turn a slot into points</h3>
      <div className="spend-rows">
        {levels.map(x => (
          <div key={x.L} className="spend-row">
            <span>{`${ordinalLevel(x.L)} level`}</span>
            <small>{`${x.left} of ${x.total} left`}</small>
            <button
              type="button"
              className="ck-quickuse"
              disabled={!canBurnSlot(f, x.L)}
              onClick={() => convertSlot(i, x.L, false)}
            >
              {`+${x.L}`}
            </button>
          </div>
        ))}
      </div>
      <p className="prep-note">
        A slot can only be created where one has been spent; points never go above the maximum.
      </p>
    </>
  );
});
