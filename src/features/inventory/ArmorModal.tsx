import { observer } from 'mobx-react-lite';
import { CloseX, Modal } from '../../components/common';
import { ARMORS } from '../../data/equipment';
import { score } from '../../rules/effects';
import { armorAcWith, armorFormula, armorWeight } from '../../rules/inventory';
import { S } from '../../store/state';
import { ui } from '../../store/ui';

// Illustrated armor cards with the AC each one would give you. The pictures are drawn in SVG (100×100) from a
// few body shapes, material gradients and texture patterns (#amSteel, #amChain…) held once in the modal's defs.
const ARM_SHAPE: Record<string, string> = {
  shirt: 'M32 14L43 10Q50 19 57 10L68 14L86 28L80 42L72 36V84Q50 91 28 84V36L20 42L14 28Z',
  vest: 'M32 16L43 12Q50 21 57 12L68 16L74 28L71 38V84Q50 91 29 84V38L26 28Z',
  hide: 'M32 16L43 12Q50 21 57 12L68 16L74 28L71 38V80L66 86L61 81L55 88L50 82L45 88L39 81L34 86L29 80V38L26 28Z',
  haub: 'M32 12L43 8Q50 17 57 8L68 12L84 30L92 62L83 65L76 40L73 38L76 94Q50 99 24 94L27 38L24 40L17 65L8 62L16 30Z',
  breast: 'M31 20Q50 12 69 20L73 34Q71 58 66 74Q50 82 34 74Q29 58 27 34Z',
};
const armL = (shape: string, fill: string, tex?: string | null, op?: string) => {
  const d = ARM_SHAPE[shape],
    o = op ? ` opacity="${op}"` : '';
  return (
    `<path d="${d}" fill="url(#${fill})" stroke="#140f09" stroke-width="1.3" stroke-linejoin="round"${o}/>` +
    (tex ? `<path d="${d}" fill="url(#${tex})"${o}/>` : '')
  );
};
const ARM_X = {
  neck: '<path d="M43 11Q50 20 57 11" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="1.2"/>',
  belt: '<rect x="28" y="62" width="44" height="6" rx="1" fill="#3a2614" stroke="#140f09" stroke-width=".8"/><rect x="46.5" y="61.5" width="7" height="7" rx="1" fill="none" stroke="#d9b45a" stroke-width="1.2"/>',
  rope: '<path d="M29 63Q50 68 71 63" fill="none" stroke="#c9a56a" stroke-width="2.2" stroke-dasharray="2 1"/>',
  laces:
    '<path d="M47 20L53 26L47 32L53 38L47 44L53 50L47 56" fill="none" stroke="#e8d3a6" stroke-width="1" opacity=".85"/>',
  ridge:
    '<path d="M50 17V78" stroke="rgba(255,255,255,.4)" stroke-width="1"/><path d="M38 26Q35 44 40 62" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-linecap="round"/>',
  pauld:
    '<path d="M12 32Q16 15 35 15L37 30Q24 27 12 36Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M88 32Q84 15 65 15L63 30Q76 27 88 36Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M16 26Q22 20 33 19M84 26Q78 20 67 19" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/>',
  tassets:
    '<path d="M33 74Q50 82 67 74L70 90Q50 97 30 90Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M32 82Q50 89 68 82M50 80V95" fill="none" stroke="rgba(0,0,0,.45)" stroke-width=".9"/>',
  trim: `<path d="${ARM_SHAPE.breast}" fill="none" stroke="#e3c15c" stroke-width="1.4"/>`,
};
const ARMOR_ART: Record<string, string> = {
  none: armL('shirt', 'amCloth', null, '.7') + ARM_X.neck + ARM_X.rope,
  padded: armL('vest', 'amCloth', 'amQuilt') + ARM_X.neck,
  leather: armL('vest', 'amLeather') + ARM_X.laces + ARM_X.belt,
  studded: armL('vest', 'amLeather', 'amStud') + ARM_X.belt,
  hide: armL('hide', 'amHide', 'amFur') + ARM_X.neck + ARM_X.rope,
  chainshirt: armL('shirt', 'amSteel', 'amChain') + ARM_X.neck,
  scale: armL('shirt', 'amBronze', 'amScale') + ARM_X.belt,
  breastplate: armL('shirt', 'amCloth', null, '.8') + armL('breast', 'amSteel') + ARM_X.ridge,
  halfplate:
    armL('shirt', 'amSteel', 'amChain') + armL('breast', 'amSteel') + ARM_X.ridge + ARM_X.tassets + ARM_X.pauld,
  ringmail: armL('vest', 'amLeather', 'amRings') + ARM_X.belt,
  chainmail: armL('haub', 'amSteel', 'amChain') + ARM_X.neck + ARM_X.belt,
  splint: armL('haub', 'amDark', 'amSplint') + ARM_X.belt + ARM_X.pauld,
  plate:
    armL('haub', 'amSteel', 'amChain') +
    armL('breast', 'amSteel') +
    ARM_X.ridge +
    ARM_X.trim +
    ARM_X.tassets +
    ARM_X.pauld,
};
function wearArmor(id: string) {
  if (S.equip.armor !== id) {
    S.equip.armor = id;
    S.equip.armorMagic = 0;
  }
  ui.armorModal = false;
}
export const ArmorModal = observer(() => {
  const close = () => {
    ui.armorModal = false;
  };
  const eq = S.equip || {},
    worn = eq.armor && ARMORS[eq.armor] ? eq.armor : 'none',
    cur = armorAcWith(worn);
  const groups = ['Unarmored', 'Light armor', 'Medium armor', 'Heavy armor'].map((g, ix) => {
    const ids = Object.keys(ARMORS).filter(id => armorWeight(ARMORS[id]) === g);
    if (!ids.length) return null;
    return (
      <div key={ix} className="arm-group">
        <h3 className="arm-gh">{g}</h3>
        <div className="arm-grid">
          {ids.map(id => {
            const a = ARMORS[id],
              ac = armorAcWith(id),
              d = ac - cur,
              on = worn === id,
              strLow = a.str && score('str') < a.str;
            const delta = on ? null : (
              <i className={d > 0 ? 'up' : d < 0 ? 'down' : 'same'}>{d > 0 ? '+' + d : d < 0 ? '−' + -d : '±0'}</i>
            );
            return (
              <button key={id} type="button" className={`arm-card${on ? ' on' : ''}`} onClick={() => wearArmor(id)}>
                <span className="arm-art">
                  <svg
                    viewBox="0 0 100 100"
                    aria-hidden={true}
                    dangerouslySetInnerHTML={{ __html: ARMOR_ART[id] || '' }}
                  />
                </span>
                <span className="arm-name">{a.n.split(' (')[0]}</span>
                <span className="arm-f">{armorFormula(a)}</span>
                <span className="arm-ac">
                  <small>AC</small>
                  <b>{ac}</b>
                  {delta}
                </span>
                <span className="arm-tags">
                  {on ? <span className="arm-tag cur">Worn</span> : null}
                  {a.sd ? <span className="arm-tag warn">Stealth −</span> : null}
                  {a.str ? <span className={`arm-tag${strLow ? ' bad' : ''}`}>{`STR ${a.str}`}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  });

  return (
    <Modal open={ui.armorModal} onClose={close} className="modal arm-modal" bgId="armorModal" labelledBy="armTitle">
      <CloseX onClick={close} />
      <h2 id="armTitle">Choose Armor</h2>
      <p className="arm-hint">
        Each card shows the AC you would have in it, counting your Dexterity, shield and features.
      </p>
      <svg className="arm-defs" width="0" height="0" aria-hidden={true} focusable="false">
        <defs>
          <linearGradient id="amCloth" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9a8462" />
            <stop offset="1" stopColor="#4d3f2c" />
          </linearGradient>
          <linearGradient id="amLeather" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9a6438" />
            <stop offset="1" stopColor="#43270f" />
          </linearGradient>
          <linearGradient id="amHide" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9c7d52" />
            <stop offset="1" stopColor="#4b3820" />
          </linearGradient>
          <linearGradient id="amSteel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#dfe3e7" />
            <stop offset=".45" stopColor="#99a0a8" />
            <stop offset="1" stopColor="#4a5058" />
          </linearGradient>
          <linearGradient id="amDark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a9afb6" />
            <stop offset="1" stopColor="#3b4047" />
          </linearGradient>
          <linearGradient id="amBronze" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d9ad68" />
            <stop offset="1" stopColor="#6b4a22" />
          </linearGradient>
          <pattern id="amQuilt" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 0L8 8M8 0L0 8" stroke="rgba(0,0,0,.38)" strokeWidth=".8" />
          </pattern>
          <pattern id="amStud" width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="1.3" fill="#e6cf95" />
            <circle cx="3.6" cy="3.6" r=".5" fill="#fff6dc" />
          </pattern>
          <pattern id="amChain" width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.35" fill="none" stroke="rgba(30,34,40,.55)" strokeWidth=".6" />
            <circle cx="0" cy="0" r="1.35" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth=".5" />
            <circle cx="4" cy="4" r="1.35" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth=".5" />
          </pattern>
          <pattern id="amRings" width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="3.5" cy="3.5" r="2.3" fill="none" stroke="#cfc8b4" strokeWidth=".9" />
          </pattern>
          <pattern id="amScale" width="8" height="7" patternUnits="userSpaceOnUse">
            <path
              d="M0 7Q4 0 8 7M-4 3.5Q0 -3.5 4 3.5M4 3.5Q8 -3.5 12 3.5"
              fill="none"
              stroke="rgba(40,24,6,.6)"
              strokeWidth=".8"
            />
          </pattern>
          <pattern id="amSplint" width="6" height="12" patternUnits="userSpaceOnUse">
            <rect x="0" y="0" width="1.1" height="12" fill="rgba(0,0,0,.45)" />
            <rect x="1.3" y="0" width=".6" height="12" fill="rgba(255,255,255,.28)" />
            <circle cx="3.5" cy="6" r=".6" fill="rgba(255,255,255,.45)" />
          </pattern>
          <pattern id="amFur" width="10" height="8" patternUnits="userSpaceOnUse">
            <path d="M1 8l2-6M5 8l1-7M8 8l2-5" stroke="rgba(30,18,6,.45)" strokeWidth=".8" fill="none" />
          </pattern>
        </defs>
      </svg>
      <div className="arm-list" id="armList">
        {groups}
      </div>
    </Modal>
  );
});
