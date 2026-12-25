import { observable, runInAction, toJS } from 'mobx';
import { useEffect } from 'react';
import { replay } from '../../components/common';
import { eqIconSvg } from '../../components/glyphs';
import { ARMORS } from '../../data/equipment';
import { armorIdFromName, ITEM_TYPE_COLOR, isShieldName, plusOf } from '../../rules/inventory';
import { S } from '../../store/state';
import { eqToast, ui } from '../../store/ui';

// Pointer events, not HTML5 drag-and-drop (iPad/Android touch never fire those): a mouse drags after a few pixels, a
// finger presses and holds first, so a swipe still scrolls.
export const eqDrag = observable({ on: false, kind: '', name: '', ico: '', cat: '', x: 0, y: 0, hint: '' });

function flash(el?: Element | null) {
  replay(el, 'drop-flash');
}
export function eqDropApply(target: HTMLElement, name: string): boolean {
  const before = toJS(S.equip);
  if (target.dataset.equip) {
    const slot = target.dataset.equip;
    S.equip[slot] = name;
    if (slot === 'offhand' && isShieldName(name)) {
      S.equip.shield = true;
      S.equip.shieldMagic = plusOf(name);
    }
  } else if (target.classList.contains('doll-armor')) {
    const id = armorIdFromName(name);
    if (!id) {
      eqToast(`${name} is not on the armor table`);
      return false;
    }
    S.equip.armor = id;
    S.equip.armorMagic = plusOf(name);
  } else {
    if (!isShieldName(name)) {
      eqToast(`${name} is not a shield`);
      return false;
    }
    S.equip.shield = true;
    S.equip.shieldMagic = plusOf(name);
  }
  flash(target);
  eqToast(`Equipped ${name}`, () => {
    S.equip = before;
  });
  return true;
}
function slotName(el: HTMLElement): string {
  const eq = S.equip;
  if (el.dataset.equip) return String(eq[el.dataset.equip] || '').trim();
  if (el.classList.contains('doll-armor'))
    return eq.armor && eq.armor !== 'none' && ARMORS[eq.armor] ? ARMORS[eq.armor].n.split(' (')[0] : '';
  return eq.shield ? 'Shield' : '';
}
function unequip(el: HTMLElement) {
  const before = toJS(S.equip);
  const name = slotName(el);
  if (el.dataset.equip) S.equip[el.dataset.equip] = '';
  else if (el.classList.contains('doll-armor')) {
    S.equip.armor = 'none';
    S.equip.armorMagic = 0;
  } else {
    S.equip.shield = false;
    S.equip.shieldMagic = 0;
  }
  eqToast(`Unequipped ${name}`, () => {
    S.equip = before;
  });
}
function moveSlot(from: HTMLElement, to: HTMLElement) {
  const a = from.dataset.equip!;
  const b = to.dataset.equip!;
  const [va, vb] = [S.equip[a] || '', S.equip[b] || ''];
  S.equip[b] = va;
  S.equip[a] = vb;
  flash(to);
}

interface Drag {
  kind: 'item' | 'slot';
  el: HTMLElement;
  name: string;
  ico: string;
  cat: string;
  x: number;
  y: number;
  x0: number;
  y0: number;
  touch: boolean;
  active: boolean;
  hold?: ReturnType<typeof setTimeout>;
  over?: HTMLElement | null;
  raf?: number;
  sc?: Element;
}
let st: Drag | null = null;

function sourceAt(e: PointerEvent): Omit<Drag, 'x' | 'y' | 'x0' | 'y0' | 'touch' | 'active'> | null {
  const t = e.target as Element;
  const item = (el: HTMLElement, i: number) => {
    const it = S.equipment[i];
    const name = (it?.name || '').trim();
    return name
      ? { kind: 'item' as const, el, name, ico: eqIconSvg(it.type), cat: ITEM_TYPE_COLOR[it.type] || ITEM_TYPE_COLOR.G }
      : null;
  };
  const card = t.closest<HTMLElement>('#equipList :is(.eq-card,.ft-row)');
  if (card)
    return ui.eqSelectMode || t.closest('[data-eqstep],button:not(.ft-name *),input,label')
      ? null
      : item(card, +(card.dataset.eqopen ?? card.dataset.row)!);
  const tile = t.closest<HTMLElement>('#bagGrid .bag-tile');
  if (tile) return item(tile, +tile.dataset.bagi!);
  const slot = t.closest<HTMLElement>('#doll [data-equip].on,#doll .doll-armor.on,#doll .doll-shield.on');
  if (!slot || t.closest('.doll-plus')) return null;
  const name = slotName(slot);
  return name
    ? { kind: 'slot', el: slot, name, ico: slot.querySelector('.doll-sock svg')?.outerHTML || '', cat: 'var(--gold)' }
    : null;
}
function targetAt(d: Drag): HTMLElement | null {
  const el = document.elementFromPoint(d.x, d.y);
  if (!el) return null;
  if (d.kind === 'item') return el.closest<HTMLElement>('#doll [data-equip],#doll .doll-armor,#doll .doll-shield');
  const back = el.closest<HTMLElement>('#dollBag,#equipList');
  if (back) return back;
  if (!d.el.dataset.equip) return null;
  const t = el.closest<HTMLElement>('#doll [data-equip]');
  return t && t !== d.el ? t : null;
}
/** The nearest scrolling box around the doll, or the page. */
function scroller(): Element {
  for (let el = document.getElementById('doll')?.parentElement; el && el !== document.body; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return document.scrollingElement || document.documentElement;
}
function hover() {
  if (!st) return;
  const t = targetAt(st);
  if (t === st.over) return;
  st.over?.classList.remove('drop-hover');
  t?.classList.add('drop-hover');
  st.over = t;
}
function autoScroll() {
  if (!st?.active) return;
  const edge = 70;
  const h = window.innerHeight;
  const dy = st.y < edge ? -(edge - st.y) / 4 : st.y > h - edge ? (st.y - (h - edge)) / 4 : 0;
  if (dy && st.sc) {
    st.sc.scrollTop += dy;
    hover();
  }
  st.raf = requestAnimationFrame(autoScroll);
}
function move(x: number, y: number) {
  if (!st) return;
  st.x = x;
  st.y = y;
  runInAction(() => {
    eqDrag.x = x;
    eqDrag.y = y;
  });
  hover();
  if (!st.raf) {
    st.sc = scroller();
    st.raf = requestAnimationFrame(autoScroll);
  }
}
function begin(d: Drag) {
  d.active = true;
  runInAction(() => {
    ui.bagSel = null;
    S.invEqOpen = true;
    Object.assign(eqDrag, {
      on: true,
      kind: d.kind,
      name: d.name,
      ico: d.ico,
      cat: d.cat,
      hint: d.kind === 'item' ? d.name : '',
    });
  });
  d.el.classList.add('eq-dragsrc');
  try {
    navigator.vibrate?.(12);
  } catch {}
  move(d.x, d.y);
}
function end(drop: boolean) {
  const d = st;
  if (!d) return;
  clearTimeout(d.hold);
  if (d.raf) cancelAnimationFrame(d.raf);
  st = null;
  if (!d.active) return;
  const t = drop ? targetAt(d) : null;
  d.el.classList.remove('eq-dragsrc');
  document.querySelectorAll('.drop-hover').forEach(el => {
    el.classList.remove('drop-hover');
  });
  runInAction(() => {
    eqDrag.on = false;
    eqDrag.hint = '';
    if (!t) return;
    if (d.kind === 'item') eqDropApply(t, d.name);
    else if (t.id === 'dollBag' || t.id === 'equipList') unequip(d.el);
    else moveSlot(d.el, t);
  });
  // the click that follows a drag must not open the drawer / picker or pick the tile
  const swallow = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
}

/** Listens for equip drags while the Inventory tab is on screen. */
export function useEquipDrag() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (e.button > 0 || st) return;
      const src = sourceAt(e);
      if (!src) return;
      const d: Drag = {
        ...src,
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        touch: e.pointerType !== 'mouse',
        active: false,
      };
      st = d;
      if (d.touch)
        d.hold = setTimeout(() => {
          if (st === d) begin(d);
        }, 320);
    };
    const onMove = (e: PointerEvent) => {
      if (!st) return;
      if (st.active) {
        e.preventDefault();
        move(e.clientX, e.clientY);
        return;
      }
      if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) <= (st.touch ? 10 : 6)) return;
      if (st.touch) {
        clearTimeout(st.hold); // a swipe: let it scroll
        st = null;
        return;
      }
      st.x = e.clientX;
      st.y = e.clientY;
      begin(st);
    };
    // once a touch drag is live, stop the page from scrolling under the finger
    const touch = (e: TouchEvent) => {
      if (st?.active) e.preventDefault();
    };
    const up = () => end(true);
    const cancel = () => end(false);
    // a long press would otherwise open the browser's own menu on the item
    const menu = (e: Event) => {
      if (st) e.preventDefault();
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('touchmove', touch, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('contextmenu', menu);
    return () => {
      end(false);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('touchmove', touch);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('contextmenu', menu);
    };
  }, []);
}
