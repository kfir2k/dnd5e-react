import { CLASSIC } from '../../app/look';
import { WeaponModal } from './Attacks';
import { DrawnCard } from './board/Drawn';
import { CkPop, PlanDragGhost } from './cards';
import { ConditionsModal } from './extras';
import { FeaturePickers } from './FormCard';
import { TurnWizard } from './TurnWizard';

/** Combat's windows; mounted once by the shell so a tab switch never tears them down. */
export const CombatOverlays = () => (
  <>
    {CLASSIC ? <CkPop /> : <DrawnCard />}
    <WeaponModal />
    <ConditionsModal />
    {CLASSIC ? <PlanDragGhost /> : null}
    <TurnWizard />
    <FeaturePickers />
  </>
);
