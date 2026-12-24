import { observer } from 'mobx-react-lite';
import { createPortal } from 'react-dom';
import { CLASSIC } from '../../app/look';
import { BindInput } from '../../components/fields';
import { coinsInGold } from '../../rules/build';
import { S } from '../../store/state';
import { ArmorModal } from './ArmorModal';
import { Bag, Doll, DollFoot } from './Doll';
import { EquipModal } from './EquipModal';
import { eqDrag, useEquipDrag } from './equipDrag';
import { ItemDrawer, ItemIndexModal, PackModal, PackPanel, Toast } from './Pack';

export const InventoryPage = observer(() => {
  useEquipDrag();
  return (
    <>
      <div className="money-hud">
        <span className="coin-hud c-cp" title="Copper">
          <BindInput path="money.cp" type="number" />
          <i>CP</i>
        </span>
        <span className="coin-hud c-sp" title="Silver">
          <BindInput path="money.sp" type="number" />
          <i>SP</i>
        </span>
        <span className="coin-hud c-ep" title="Electrum">
          <BindInput path="money.ep" type="number" />
          <i>EP</i>
        </span>
        <span className="coin-hud c-gp" title="Gold">
          <BindInput path="money.gp" type="number" />
          <i>GP</i>
        </span>
        <span className="coin-hud c-pp" title="Platinum">
          <BindInput path="money.pp" type="number" />
          <i>PP</i>
        </span>
        {CLASSIC ? null : (
          <span className="coin-total">
            <b>{coinsInGold().toLocaleString()}</b>
            <i>{' gp equiv.'}</i>
          </span>
        )}
      </div>
      <div className={`panel${S.invEqOpen === false ? ' closed' : ''}`} id="invEqPanel">
        {/* Folds too — on a tablet you set it once and want it out of the way. */}
        <h2
          id="invEqHead"
          onClick={() => {
            S.invEqOpen = S.invEqOpen === false;
          }}
        >
          {'Equipped & Defense'}
        </h2>
        <div className="inv-duo">
          <div className="eqx">
            <Doll />
            <Bag />
          </div>
          <DollFoot />
        </div>
      </div>
      <PackPanel />
    </>
  );
});
const DragGhost = observer(() =>
  eqDrag.on
    ? createPortal(
        <div
          className="eq-ghost"
          style={{ '--cat': eqDrag.cat, transform: `translate(${eqDrag.x + 14}px,${eqDrag.y - 18}px)` }}
        >
          <span className="eqp-ico" dangerouslySetInnerHTML={{ __html: eqDrag.ico }} />
          <b>{eqDrag.name}</b>
        </div>,
        document.body,
      )
    : null,
);
/** Inventory's modals, drawer and toast; mounted once by the shell (the toast is also raised from other tabs). */
export const InventoryOverlays = () => (
  <>
    <EquipModal />
    <ArmorModal />
    <ItemIndexModal />
    <PackModal />
    <ItemDrawer />
    <DragGhost />
    <Toast />
  </>
);
