import { Container, Geometry, Graphics, Mesh, Shader, Sprite, Texture, Ticker, WebGLRenderer } from 'pixi.js';
import type { Bit, Recipe } from './recipes';
import { FRAGMENT, VERTEX } from './shaders';

// ---------- The stage a spell is cast on ----------
// The only file that knows PixiJS, and a download of its own (cast.ts): it takes types from the app, never code, or the app
// would end up inside that download. One canvas over the page that nothing can tap,
// drawn only while a spell is in the air. The renderer is used directly: Pixi's Application and its tickers would keep a
// frame loop going between casts.
Ticker.system.autoStart = false;
Ticker.system.stop();

/** The moments of a cast, in seconds (the shader has the same ones). */
const LIFT = 0.35;
const GONE = 0.9;
const END = 2;
const SKIP = 0.15;
const MAX_BITS = 260;
const MOTES = 46;
const TAU = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ramp = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const rgb = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255);

/** Each kind of spark, drawn once in white and tinted. */
function drawBit(bit: Bit) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(32, 32);
  const soft = (r: number, mid: number) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    f.addColorStop(0, '#fff');
    f.addColorStop(mid, 'rgba(255,255,255,.55)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(-32, -32, 64, 64);
  };
  g.strokeStyle = g.fillStyle = '#fff';
  if (bit === 'mote') soft(32, 0.22);
  else if (bit === 'streak') {
    g.scale(1, 0.14);
    soft(32, 0.4);
  } else if (bit === 'shard') {
    g.beginPath();
    g.moveTo(-26, 4);
    g.lineTo(4, -11);
    g.lineTo(28, 2);
    g.lineTo(-4, 9);
    g.fill();
  } else if (bit === 'flake') {
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -27);
      g.moveTo(-8, -23);
      g.lineTo(0, -15);
      g.lineTo(8, -23);
      g.stroke();
    }
  } else {
    soft(18, 0.2);
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 4 : 30;
      g.lineTo(Math.cos((i * TAU) / 8) * r, Math.sin((i * TAU) / 8) * r);
    }
    g.fill();
  }
  return Texture.from(c);
}

/** Where a spark starts, how it flies and how long it lasts. */
interface Flight {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  from: number;
  lasts: number;
}

export interface Play {
  look: Recipe;
  /** The level it is cast at: only how rich the seal and the sparks are, never how long or how large. */
  level: number;
  /** The card on the page: the stage lifts it and eats it away (`--burn`), so its own words burn. */
  card: HTMLElement;
  /** Where it was tapped, on the screen. */
  tap: { x: number; y: number };
  /** The card is gone, or the cast was cut short. Once. */
  gone: () => void;
  /** Nothing of it is on the screen any more, however it ended. Once. */
  over: () => void;
}

export async function makeStage(lost: () => void) {
  const renderer = new WebGLRenderer();
  const ratio = Math.min(1.5, devicePixelRatio || 1);
  await renderer.init({
    width: innerWidth,
    height: innerHeight,
    backgroundAlpha: 0,
    resolution: ratio,
    autoDensity: true,
    antialias: false,
    powerPreference: 'high-performance',
  });
  const canvas = renderer.canvas as HTMLCanvasElement;
  canvas.className = 'cast-stage';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  document.body.append(canvas);

  const shader = Shader.from({
    gl: { vertex: VERTEX, fragment: FRAGMENT },
    resources: {
      cast: {
        uSize: { value: new Float32Array([innerWidth, innerHeight]), type: 'vec2<f32>' },
        uTap: { value: new Float32Array(2), type: 'vec2<f32>' },
        uCard: { value: new Float32Array(4), type: 'vec4<f32>' },
        uA: { value: new Float32Array(3), type: 'vec3<f32>' },
        uB: { value: new Float32Array(3), type: 'vec3<f32>' },
        uC: { value: new Float32Array(3), type: 'vec3<f32>' },
        uTime: { value: 0, type: 'f32' },
        uFade: { value: 0, type: 'f32' },
        uHole: { value: 0, type: 'f32' },
        uSeed: { value: 0, type: 'f32' },
        uShape: { value: 0, type: 'i32' },
        uGrain: { value: 0, type: 'i32' },
      },
    },
  });
  const u = shader.resources.cast.uniforms;
  const light = new Mesh({
    geometry: new Geometry({
      attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]) },
      indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
    }),
    shader,
  });
  const world = new Container();
  const seal = new Graphics();
  seal.blendMode = 'add';
  const sparks = new Container();
  const kinds = {} as Record<Bit, Texture>;
  for (const b of ['mote', 'streak', 'shard', 'flake', 'star'] as Bit[]) kinds[b] = drawBit(b);
  const pool = Array.from({ length: MAX_BITS }, () => {
    const s = new Sprite(kinds.mote);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.visible = false;
    sparks.addChild(s);
    return s;
  });
  world.addChild(light, seal, sparks);

  let raf = 0;
  let now: (Play & { t0: number; cut: number; told: boolean; end: () => void }) | null = null;

  /** One ring and one more point of its star for every level. */
  const drawSeal = (r: Recipe, level: number, size: number) => {
    const points = level + 3;
    const skip = points > 4 ? 2 : 1;
    const at = (i: number, R: number) => {
      const a = (i * TAU) / points - Math.PI / 2;
      return [Math.cos(a) * R, Math.sin(a) * R] as const;
    };
    seal.clear();
    for (let i = 0; i < 1 + Math.min(level, 5); i++) seal.circle(0, 0, size * (1 + i * 0.055));
    seal.circle(0, 0, size * 0.56);
    for (let i = 0; i < points; i++) {
      seal.moveTo(...at(i, size)).lineTo(...at((i + skip) % points, size));
      seal.moveTo(...at(i, size * 0.48)).lineTo(...at(i, size * 0.56));
    }
    seal.stroke({ width: 1.6, color: r.colors[1], alpha: 0.75 });
  };

  /** Every spark's whole flight is decided at once, so a slow frame never changes the picture. */
  const scatter = (r: Recipe, level: number, tap: Play['tap']) => {
    const w = innerWidth;
    const h = innerHeight;
    const span = Math.min(w, h);
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const n = Math.min(MAX_BITS, MOTES + r.n + level * 10);
    return pool.map((s, i): Flight | null => {
      s.visible = false;
      if (i >= n) return null;
      const a = rnd(0, TAU);
      s.tint = r.colors[Math.random() < 0.4 ? 1 : 0];
      // The first ones are gathered from all around into the key that was pressed.
      if (i < MOTES) {
        s.texture = kinds.mote;
        const far = rnd(0.25, 0.6) * span;
        return {
          x: tap.x + Math.cos(a) * far,
          y: tap.y + Math.sin(a) * far,
          vx: 0,
          vy: 0,
          size: rnd(4, 11),
          spin: 0,
          from: rnd(0, 0.16),
          lasts: 0.34,
        };
      }
      s.texture = kinds[r.bit];
      const size = r.bit === 'mote' ? rnd(4, 20) : rnd(9, 30);
      const f = { size, spin: r.bit === 'streak' ? 0 : rnd(-5, 5), from: rnd(0.72, 1), lasts: rnd(0.6, 1) };
      if (r.motion === 'rise')
        return { ...f, x: rnd(0, w), y: rnd(h * 0.45, h * 1.05), vx: rnd(-30, 30), vy: -rnd(0.3, 0.8) * h };
      if (r.motion === 'fall')
        return { ...f, x: rnd(0, w), y: rnd(-0.1, 0.5) * h, vx: rnd(-20, 20), vy: rnd(0.3, 0.8) * h };
      const v = rnd(0.25, 1.15) * Math.max(w, h);
      return { ...f, x: w / 2, y: h / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v };
    });
  };

  let flights: (Flight | null)[] = [];
  const fly = (t: number, fade: number, r: Recipe, tap: Play['tap']) => {
    for (const [i, f] of flights.entries()) {
      const s = pool[i];
      const k = f ? (t - f.from) / f.lasts : -1;
      s.visible = k > 0 && k < 1;
      if (!f || !s.visible) continue;
      if (i < MOTES) {
        const e = k * k;
        s.position.set(f.x + (tap.x - f.x) * e, f.y + (tap.y - f.y) * e);
        s.alpha = Math.sin(k * Math.PI) * fade;
        s.scale.set((f.size / 32) * (1.2 - k * 0.6));
        continue;
      }
      // Thrown hard, slowed by the air.
      const e = 1 - (1 - k) ** 2.4;
      let dx = f.vx * e;
      let dy = f.vy * e;
      if (r.motion === 'swirl') {
        const turn = e * 2.6;
        [dx, dy] = [
          (dx * Math.cos(turn) - dy * Math.sin(turn)) * 0.8,
          (dx * Math.sin(turn) + dy * Math.cos(turn)) * 0.8,
        ];
      } else if (r.bit === 'shard' || r.bit === 'mote') dy += r.motion === 'burst' ? k * k * 90 : 0;
      s.position.set(f.x + dx, f.y + dy);
      s.rotation = r.bit === 'streak' ? Math.atan2(f.vy, f.vx) : f.spin * k;
      s.alpha = Math.min(1, k * 8) * (1 - k) ** 1.2 * fade;
      s.scale.set((f.size / 32) * (1 - k * 0.45));
    }
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    canvas.hidden = true;
    const was = now;
    now = null;
    was?.end();
  };

  const play = (p: Play) => {
    stop();
    const r = p.look;
    const w = innerWidth;
    const h = innerHeight;
    if (renderer.width !== Math.round(w * ratio) || renderer.height !== Math.round(h * ratio)) renderer.resize(w, h);
    const box = p.card.getBoundingClientRect();
    const at = { x: p.tap.x - box.left, y: p.tap.y - box.top };
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    // How far the hole has to grow to reach the last corner.
    const reach = Math.hypot(Math.max(at.x, box.width - at.x), Math.max(at.y, box.height - at.y));
    p.card.style.setProperty('--cast-at', `${reach}px at ${at.x}px ${at.y}px`);
    u.uSize.set([w, h]);
    u.uA.set(rgb(r.colors[0]));
    u.uB.set(rgb(r.colors[1]));
    u.uC.set(rgb(r.colors[2]));
    u.uShape = r.shape;
    u.uGrain = r.grain;
    u.uSeed = Math.random() * 40;
    drawSeal(r, p.level, Math.min(w, h) * 0.36);
    seal.position.set(w / 2, h / 2);
    flights = scatter(r, p.level, p.tap);

    const cut = () => {
      if (now && !now.cut) now.cut = performance.now();
    };
    const cutKey = (e: KeyboardEvent) => e.repeat || cut();
    // The press that cast it is over by now: the next one wants the page back.
    addEventListener('pointerdown', cut, true);
    addEventListener('keydown', cutKey, true);
    const tell = () => {
      if (!now || now.told) return;
      now.told = true;
      p.gone();
    };
    now = {
      ...p,
      t0: performance.now(),
      cut: 0,
      told: false,
      end: () => {
        removeEventListener('pointerdown', cut, true);
        removeEventListener('keydown', cutKey, true);
        p.gone();
        p.over();
      },
    };
    canvas.hidden = false;

    const frame = () => {
      if (!now) return;
      const clock = performance.now();
      const t = (clock - now.t0) / 1000;
      const fade = now.cut ? 1 - (clock - now.cut) / 1000 / SKIP : 1;
      if (t >= END || fade <= 0) return stop();
      const lift = ramp(0, LIFT, t);
      const size = 1 + lift * 0.035;
      const hole = now.cut ? 1.2 : clamp((t - LIFT) / (GONE - LIFT - 0.06)) ** 1.5 * 1.12;
      if (t < GONE && !now.told) {
        p.card.style.transform = `translateY(${-10 * lift}px) scale(${size})`;
        p.card.style.setProperty('--burn', t < LIFT && !now.cut ? '-20%' : `${hole * 100}%`);
      } else tell();
      u.uCard.set([cx, cy - 10 * lift, (box.width / 2) * size, (box.height / 2) * size]);
      u.uTap.set([cx + (p.tap.x - cx) * size, cy - 10 * lift + (p.tap.y - cy) * size]);
      u.uHole = t < LIFT ? 0 : hole * reach * size;
      u.uTime = t;
      u.uFade = fade;
      const shown = ramp(0.66, 0.95, t) * (1 - ramp(1.3, 1.85, t)) * fade;
      seal.visible = shown > 0;
      seal.alpha = shown * 0.6;
      seal.rotation = (1 - clamp((t - 0.6) / 1.3)) ** 2 * -1.3;
      seal.scale.set(0.7 + ramp(0.6, 1.9, t) * 0.45);
      fly(t, fade, r, p.tap);
      try {
        renderer.render(world);
      } catch {
        stop();
        return lost();
      }
      raf = requestAnimationFrame(frame);
    };
    frame();
  };

  // Taken away by the browser. Destroying the renderer says the same of its own accord, so that one isn't listened to.
  const taken = () => {
    stop();
    lost();
  };
  canvas.addEventListener('webglcontextlost', taken);
  // The programs are compiled and the sparks uploaded now, out of sight, not in the middle of the first cast.
  seal.circle(0, 0, 50).stroke({ width: 1, color: '#fff' });
  for (const [i, t] of Object.values(kinds).entries()) {
    pool[i].texture = t;
    pool[i].visible = true;
  }
  renderer.render(world);

  return {
    play,
    /** Another card was drawn: what is in the air makes room for it. */
    cut: () => {
      if (now && !now.cut) now.cut = performance.now();
    },
    destroy: () => {
      canvas.removeEventListener('webglcontextlost', taken);
      stop();
      world.destroy({ children: true });
      for (const t of Object.values(kinds)) t.destroy(true);
      renderer.destroy({ removeView: true });
      // Given back at once: Safari counts every canvas of the page (freeCanvas in store/media.ts).
      canvas.width = canvas.height = 0;
    },
  };
}
export type Stage = Awaited<ReturnType<typeof makeStage>>;
