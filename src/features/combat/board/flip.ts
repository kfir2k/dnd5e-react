// ---------- One card, two sides ----------
// A card of the deck (features/spells/Deck.tsx) is picked out of the hand: it grows towards the player with its picture up,
// and turns over on the way. The drawn card is its back. Closed, it turns back and lands in the place it left. The two sides
// are two elements on one path, each seen only while it faces the player.

const OUT = 780;
const HOME = 520;
const STEPS = 28;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const inOut = (k: number) => k * k * (3 - 2 * k);

/** The card's own place among the others, while it is on the page. */
export const placeOf = (key: string) => {
  const el = document.querySelector<HTMLElement>(`.dk-card[data-card="${key}"]`);
  return el?.offsetWidth && el.offsetParent ? el : null;
};

/** Both sides' whole way from the hand (0) to the middle of the screen (1). */
function path(back: HTMLElement, place: HTMLElement) {
  // Where it will stand, whatever is moving it just now.
  for (const a of back.getAnimations()) a.cancel();
  const to = back.getBoundingClientRect();
  const from = place.getBoundingClientRect();
  const [w, h] = [place.offsetWidth, place.offsetHeight];
  // In a fan it is turned, and larger while it is raised.
  const m = new DOMMatrix(getComputedStyle(place).transform);
  const tilt = (Math.atan2(m.b, m.a) * 180) / Math.PI;
  const size = Math.hypot(m.a, m.b) * h;
  const [cx, cy] = [to.left + to.width / 2, to.top + to.height / 2];
  const [dx, dy] = [from.left + from.width / 2 - cx, from.top + from.height / 2 - cy];
  const side = dx > 0 ? -1 : 1;
  // As large as its picture side can be seen whole; its back may be longer, and takes its full height while it turns to us.
  const shown = Math.min(to.height, innerHeight * 0.86, ((innerWidth - 40) * h) / w / 1.06);
  const sides = Array.from({ length: STEPS + 1 }, (_, i) => {
    const p = i / STEPS;
    const e = 1 - (1 - clamp(p / 0.72)) ** 3;
    const turn = 180 * inOut(clamp((p - 0.26) / 0.74));
    // Lifted a little nearer in the middle of the turn.
    const tall =
      mix(mix(size, shown, e), to.height, inOut(clamp((turn - 90) / 90))) * (1 + 0.06 * Math.sin(Math.PI * p));
    const at = `translate(${dx * (1 - e)}px, ${dy * (1 - e)}px) perspective(1500px) rotate(${tilt * (1 - e)}deg)`;
    return {
      front: `${at} rotateY(${side * turn}deg) scale(${tall / h})`,
      back: `${at} rotateY(${side * (turn - 180)}deg) scale(${tall / to.height})`,
    };
  });
  // Its front: the card itself, as it lies in the hand.
  const front = place.cloneNode(true) as HTMLElement;
  front.inert = true;
  front.removeAttribute('data-card');
  front.setAttribute('aria-hidden', 'true');
  front.className = `${front.className.replace(/\b(up|out)\b/g, '')} dk-front`;
  front.style.cssText += `;--w:${w}px;width:${w}px;height:${h}px;left:${cx - w / 2}px;top:${cy - h / 2}px;transform:none`;
  return { front, sides };
}

function run(back: HTMLElement, place: HTMLElement, home: boolean) {
  const { front, sides } = path(back, place);
  if (home) sides.reverse();
  back.parentElement!.append(front);
  const how = { duration: home ? HOME : OUT, easing: 'linear', fill: 'both' } as const;
  const hidden = { backfaceVisibility: 'hidden' };
  front.animate(
    sides.map(s => ({ ...hidden, transform: s.front })),
    how,
  );
  const a = back.animate(
    sides.map(s => ({ ...hidden, transform: s.back })),
    how,
  );
  return { front, a };
}

/** Out of the hand and over. */
export function flipOut(back: HTMLElement, place: HTMLElement) {
  const { front, a } = run(back, place, false);
  a.onfinish = () => {
    front.remove();
    a.cancel();
  };
  // Used or closed before it got there.
  a.oncancel = () => front.remove();
}
/** Over again and back into its place; `done` once it lies there. */
export function flipHome(back: HTMLElement, place: HTMLElement, done: () => void) {
  back.inert = true;
  const { a } = run(back, place, true);
  back.parentElement!.animate([{}, { backgroundColor: 'transparent' }], { duration: HOME, fill: 'forwards' });
  a.onfinish = done;
}
