import {
  Container,
  Geometry,
  ImageSource,
  Mesh,
  Shader,
  Sprite,
  Texture,
  Ticker,
  UniformGroup,
  WebGLRenderer,
} from 'pixi.js';

// ---------- The water in the portrait ----------
// The hero's picture as the glass their life stands in: in colour below the surface, drained above it. The second file that
// knows PixiJS; it shares the stage's download (vite.config.ts), so like stage.ts it takes only types from the app.
// It is drawn at 30 frames a second and only while something in it moves: at full health, with nothing held, it stands still.
Ticker.system.autoStart = false;
Ticker.system.stop();

const VERTEX = `#version 300 es
in vec2 aPosition;
uniform vec2 uSize;
out vec2 vPx;
void main() {
  vPx = vec2(aPosition.x * .5 + .5, .5 - aPosition.y * .5) * uSize;
  gl_Position = vec4(aPosition, 0., 1.);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPx;
out vec4 finalColor;
uniform sampler2D uPicture;
uniform vec2 uSize;
uniform vec2 uPic;
uniform float uTop;
uniform float uLife;
uniform float uWave;
uniform float uTime;
uniform float uHit;
uniform float uCure;
uniform float uHeld;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float t = uTime, up = uSize.y - vPx.y;
  float wave = sin(vPx.x * .031 + t * 1.5) + .6 * sin(vPx.x * .067 - t * 2.1) + .35 * sin(vPx.x * .13 + t * 2.9);
  // Full or empty there is no surface to see.
  float some = smoothstep(0., .02, uLife) * smoothstep(1., .985, uLife);
  float deep = uLife * (uSize.y + 2.) + wave * uWave * some - up;

  // Under the surface the picture sways, and a blow sends one ring through all of it.
  vec2 off = vec2(sin(up * .11 + t * 2.3), cos(vPx.x * .07 + t * 1.7)) * exp(-max(deep, 0.) / 26.) * step(0., deep) * some * 2.4;
  vec2 from = vPx - uSize * vec2(.5, .45);
  float far = length(from), ring = (uHit - .0) * 620.;
  float shock = uHit < 1. ? exp(-pow((far - ring) / 26., 2.)) * (1. - uHit) * 11. : 0.;
  off += from / (far + 1.) * shock;

  // As background-size: cover.
  float k = max(uSize.x / uPic.x, uSize.y / uPic.y);
  vec2 uv = ((uPic - uSize / k) * vec2(.5, uTop) + (vPx + off) / k) / uPic;
  vec4 pic = texture(uPicture, clamp(uv, 0., 1.));
  float grey = dot(pic.rgb, vec3(.3, .59, .11)) * .42;
  vec3 c = mix(vec3(grey), pic.rgb, smoothstep(-.8, .8, deep));

  float below = step(0., deep) * some;
  c += vec3(.89, .33, .25) * some * (exp(-abs(deep) / 1.3) * .95 + exp(-abs(deep) / 9.) * .28);
  c += vec3(.75, .16, .1) * below * exp(-deep / 24.) * .3;
  float net = abs(noise(vec2(vPx.x * .045 + t * .35, up * .09 - t * .5)) - .5);
  c += vec3(1., .72, .6) * below * smoothstep(.05, 0., net) * exp(-deep / 34.) * .22;

  if (uHit < 1.) c += vec3(.7, .08, .05) * (1. - uHit) * (1. - uHit) * smoothstep(.25, .9, far / uSize.x) * .9;
  if (uCure < 1.) {
    float at = up - uCure * (uSize.y + 90.) + 40.;
    c += (vec3(.35, .85, .5) * exp(-abs(at) / 26.) + vec3(1., .95, .7) * exp(-abs(at) / 4.) * .5) * (1. - uCure) * .9;
  }
  // A spell being held: its threads run along the edge.
  if (uHeld > 0.) {
    vec2 e = min(vPx, uSize - vPx);
    float edge = min(e.x, e.y);
    float n = noise(vec2(vPx.x * .03 + t * .5, vPx.y * .03 - t * .35)) + .5 * noise(vec2(vPx.x * .07 - t * .6, vPx.y * .07));
    float thread = smoothstep(.09, 0., abs(n - .72));
    c += (vec3(.62, .42, 1.) * thread * exp(-edge / 24.) + vec3(.36, .2, .7) * exp(-edge / 13.) * .5) * uHeld;
  }
  finalColor = vec4(c * step(.001, pic.a), pic.a);
}`;

export interface Mood {
  /** 0 to 1. */
  life: number;
  inspired: boolean;
  held: boolean;
}
const SPARKS = 44;
const GOLD = 14;
/** How fast a blow's ring and a cure's light pass, in seconds. */
const PASS = 0.9;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  lasts: number;
  size: number;
}

/** `top`: how far down a picture that is too tall is shown from, as in background-position. */
export async function fillPortrait(img: HTMLImageElement, top: number, mood: Mood, lost: () => void) {
  const renderer = new WebGLRenderer();
  await renderer.init({
    width: 8,
    height: 8,
    backgroundAlpha: 0,
    resolution: Math.min(2, devicePixelRatio || 1),
    autoDensity: false,
    antialias: false,
  });
  const canvas = renderer.canvas as HTMLCanvasElement;
  canvas.className = 'hero-water';
  // A photograph shown at a fifth of its size needs its smaller copies, or it shimmers.
  const picture = new ImageSource({ resource: img, autoGenerateMipmaps: true, mipmapFilter: 'linear' });
  const water = new UniformGroup({
    uSize: { value: new Float32Array([8, 8]), type: 'vec2<f32>' },
    uPic: { value: new Float32Array([img.naturalWidth, img.naturalHeight]), type: 'vec2<f32>' },
    uTop: { value: top, type: 'f32' },
    uLife: { value: mood.life, type: 'f32' },
    uWave: { value: 2, type: 'f32' },
    uTime: { value: Math.random() * 60, type: 'f32' },
    uHit: { value: 1, type: 'f32' },
    uCure: { value: 1, type: 'f32' },
    uHeld: { value: mood.held ? 1 : 0, type: 'f32' },
  });
  const u = water.uniforms;
  const shader = Shader.from({
    gl: { vertex: VERTEX, fragment: FRAGMENT },
    resources: { water, uPicture: picture },
  });
  const world = new Container();
  world.addChild(
    new Mesh({
      geometry: new Geometry({
        attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]) },
        indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader,
    }),
  );
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const g = dot.getContext('2d')!;
  const soft = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  soft.addColorStop(0, '#fff');
  soft.addColorStop(0.3, 'rgba(255,255,255,.6)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft;
  g.fillRect(0, 0, 32, 32);
  const mote = Texture.from(dot);
  const sprites = Array.from({ length: SPARKS }, () => {
    const s = new Sprite(mote);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.visible = false;
    world.addChild(s);
    return s;
  });
  /** The first ones are inspiration's gold, the rest what a blow or a cure throws up. */
  const sparks: (Spark | null)[] = sprites.map(() => null);

  let now = mood;
  let speed = 0;
  let stir = 0;
  let raf = 0;
  let last = 0;
  let w = 8;
  let h = 8;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  const throwUp = (n: number, tint: number, up: number) => {
    const y = h * (1 - u.uLife);
    for (let i = GOLD; i < SPARKS && n > 0; i++) {
      if (sparks[i]) continue;
      n--;
      sprites[i].tint = tint;
      const size = rnd(3, 9);
      sparks[i] = { x: rnd(0, w), y, vx: rnd(-50, 50), vy: -rnd(0.4, 1) * up, age: 0, lasts: rnd(0.5, 1), size };
    }
  };
  const moveSparks = (dt: number) => {
    for (const [i, s] of sprites.entries()) {
      let p = sparks[i];
      if (!p && i < GOLD && now.inspired) {
        s.tint = 0xffcf6b;
        p = sparks[i] = {
          x: rnd(0, w),
          y: rnd(h * 0.45, h),
          vx: rnd(-6, 6),
          vy: -rnd(14, 34),
          age: -rnd(0, 2),
          lasts: rnd(2, 3.6),
          size: rnd(3, 8),
        };
      }
      if (p) {
        p.age += dt;
        if (p.age > 0) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (i >= GOLD) p.vy += 300 * dt;
        }
        if (p.age >= p.lasts) p = sparks[i] = null;
      }
      s.visible = !!p && p.age > 0;
      if (!p) continue;
      s.position.set(p.x, p.y);
      s.scale.set(p.size / 16);
      s.alpha = Math.sin((Math.max(0, p.age) / p.lasts) * Math.PI) * 0.9;
    }
  };

  const draw = () => {
    try {
      renderer.render(world);
    } catch {
      lost();
    }
  };
  const frame = (clock: number) => {
    raf = requestAnimationFrame(frame);
    if (clock - last < 31) return;
    const dt = Math.min(0.05, (clock - last) / 1000);
    last = clock;
    // The level swings past where it is going and back, and what it swings by is how high the waves are.
    speed += ((now.life - u.uLife) * 46 - speed * 7) * dt;
    u.uLife = Math.max(0, Math.min(1, u.uLife + speed * dt));
    stir *= 1 - 2 * dt;
    u.uWave = 1.9 + stir + Math.min(7, Math.abs(speed) * 9);
    u.uTime += dt;
    u.uHit = Math.min(1, u.uHit + dt / PASS);
    u.uCure = Math.min(1, u.uCure + dt / PASS);
    u.uHeld += ((now.held ? 1 : 0) - u.uHeld) * Math.min(1, dt * 4);
    if (!now.held && u.uHeld < 0.01) u.uHeld = 0;
    moveSparks(dt);
    const settled = Math.abs(speed) < 0.002 && Math.abs(now.life - u.uLife) < 0.002;
    if (settled) u.uLife = now.life;
    draw();
    const still = settled && (now.life >= 1 || now.life <= 0);
    if (still && !now.inspired && !u.uHeld && u.uHit >= 1 && u.uCure >= 1 && !sparks.some(Boolean)) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const wake = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  canvas.addEventListener('webglcontextlost', lost);

  return {
    canvas,
    size(width: number, height: number) {
      if (!width || !height || (width === w && height === h)) return;
      w = width;
      h = height;
      renderer.resize(w, h);
      u.uSize.set([w, h]);
      draw();
      wake();
    },
    set(m: Mood) {
      now = m;
      wake();
    },
    blow(kind: 'hit' | 'heal', n: number) {
      if (kind === 'hit') u.uHit = 0;
      else u.uCure = 0;
      stir = Math.min(8, stir + 3 + n * 0.25);
      const many = Math.min(SPARKS - GOLD, 8 + n);
      throwUp(many, kind === 'hit' ? 0xff5a40 : 0x8dffb0, Math.min(260, 120 + n * 8));
      wake();
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(raf);
      world.destroy({ children: true });
      shader.destroy();
      mote.destroy(true);
      picture.destroy();
      renderer.destroy({ removeView: true });
      canvas.width = canvas.height = 0;
    },
  };
}
