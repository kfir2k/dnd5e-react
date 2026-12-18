// ---------- Dragging a row of the order ----------
// A mouse can take a row anywhere; a finger takes the grip, so a swipe still scrolls the page. The rows are only moved by
// transforms while the pointer is down: the order itself changes once, when the row is dropped. The "Reorder" arrows do
// the same from the keyboard.

/** Clicks this short are clicks, not drags. */
const SLOP = 6;
/** Scrolls the page while the row is held this close to the top or bottom edge. */
const EDGE = 90;

/** Call from a row's pointerdown. `drop` gets the new place of the row, counted without gaps from 0. */
export function dragRow(e: React.PointerEvent<HTMLElement>, drop: (to: number) => void) {
  const row = e.currentTarget.closest<HTMLElement>('li');
  const list = row?.parentElement;
  const on = e.target as HTMLElement;
  const grip = !!on.closest('.dm-grip');
  if (!row || !list || e.button !== 0 || !e.isPrimary) return;
  if (!grip && (e.pointerType !== 'mouse' || on.closest('input,.dm-moves,.dm-roll,.dm-btn'))) return;

  const rows = [...list.children] as HTMLElement[];
  const from = rows.indexOf(row);
  const startY = e.clientY + scrollY;
  const id = e.pointerId;
  let y = e.clientY;
  let to = from;
  let frame = 0;
  // Measured once: from here on everything moves by transforms.
  const boxes = rows.map(r => ({ top: r.offsetTop, h: r.offsetHeight }));
  const step = boxes[from].h + (boxes[1] ? boxes[1].top - boxes[0].top - boxes[0].h : 0);
  let moving = false;

  const draw = () => {
    const dy = y + scrollY - startY;
    const mid = boxes[from].top + boxes[from].h / 2 + dy;
    // Past the middle of a neighbour, the two change places.
    to = boxes.filter((b, i) => i !== from && b.top + b.h / 2 < mid).length;
    row.style.transform = `translateY(${dy}px)`;
    rows.forEach((r, i) => {
      if (i === from) return;
      const shift = i > from && i <= to ? -step : i < from && i >= to ? step : 0;
      r.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  const scroll = () => {
    const top = EDGE - y;
    const bottom = y - (innerHeight - EDGE);
    if (top > 0) scrollBy(0, -Math.min(14, top / 4));
    else if (bottom > 0) scrollBy(0, Math.min(14, bottom / 4));
    if (top > 0 || bottom > 0) draw();
    frame = requestAnimationFrame(scroll);
  };
  const begin = () => {
    moving = true;
    list.classList.add('dragging');
    row.classList.add('lifted');
    try {
      row.setPointerCapture(id);
    } catch {}
    frame = requestAnimationFrame(scroll);
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    // Someone joined or left meanwhile (a player, another tab): the places measured no longer mean anything.
    if (list.children.length !== rows.length || !row.isConnected) return end(false);
    y = ev.clientY;
    if (!moving && Math.abs(y + scrollY - startY) < SLOP) return;
    if (!moving) begin();
    ev.preventDefault();
    draw();
  };
  const end = (keep: boolean) => {
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', key, true);
    list.classList.remove('dragging');
    row.classList.remove('lifted');
    for (const r of rows) r.style.transform = '';
    if (!moving) return;
    // The click that follows a mouse drag would open the row's details.
    const eat = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true), 0);
    if (keep && to !== from) drop(to);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId === id) end(true);
  };
  const cancel = (ev: PointerEvent) => {
    if (ev.pointerId === id) end(false);
  };
  const key = (k: KeyboardEvent) => {
    if (k.key !== 'Escape' || !moving) return;
    k.stopPropagation();
    end(false);
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
}
