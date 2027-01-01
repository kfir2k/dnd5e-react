// The pictures on the cards of the spell deck: every look a cast can have (board/cast/recipes.ts), painted once by the very
// shader that casts it, so that a card and its magic always match. Run it again after changing a look or the shader.
// Usage: node tools/spell-art.mjs [look,look…]      writes src/assets/spell-art/spell-<look>.webp
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { RECIPES } from '../src/features/combat/board/cast/recipes.ts';
import { FRAGMENT } from '../src/features/combat/board/cast/shaders.ts';

const [W, H] = [330, 462];
/** The middle of the picture, from the top: the words stand on the card's lower part. */
const MIDDLE = 0.38;
/** The moment that shows each one best, where the usual one doesn't, and its grain of chance. */
const TIME = {
  fire: 1.3,
  evocation: 1.22,
  force: 1.06,
  physical: 1.06,
  poison: 1.3,
  necrotic: 1.3,
  necromancy: 1.3,
  acid: 1.02,
};
const SEED = {
  fire: 12.6,
  evocation: 27.1,
  necrotic: 21.7,
  poison: 3.1,
  necromancy: 33.3,
  heal: 15.2,
  physical: 18.4,
  arcane: 2.2,
};

const only = process.argv[2]?.split(',');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const dir = 'src/assets/spell-art';
fs.mkdirSync(dir, { recursive: true });
for (const [kind, r] of Object.entries(RECIPES)) {
  if (only && !only.includes(kind)) continue;
  const url = await page.evaluate(
    ({ FRAGMENT, r, W, H, MIDDLE, time, seed }) => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [W, H];
      const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false });
      const p = gl.createProgram();
      const add = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      };
      add(
        gl.VERTEX_SHADER,
        `#version 300 es
in vec2 at; out vec2 vPx;
void main() { vPx = vec2(at.x * .5 + .5, .5 - at.y * .5) * vec2(${W}., ${H}.); gl_Position = vec4(at, 0., 1.); }`,
      );
      add(gl.FRAGMENT_SHADER, FRAGMENT);
      gl.linkProgram(p);
      gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(p, 'at');
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      const u = n => gl.getUniformLocation(p, n);
      const rgb = h => [1, 3, 5].map(i => Number.parseInt(h.slice(i, i + 2), 16) / 255);
      // Measured as a screen whose middle is where the picture's should be.
      const size = [W, H * MIDDLE * 2];
      const unit = Math.min(...size);
      gl.uniform2f(u('uSize'), ...size);
      gl.uniform2f(u('uTap'), -9999, -9999);
      gl.uniform4f(u('uCard'), size[0] / 2, size[1] / 2, unit * 0.34, unit * 0.48);
      for (const [n, h] of [
        ['uA', r.colors[0]],
        ['uB', r.colors[1]],
        ['uC', r.colors[2]],
      ])
        gl.uniform3f(u(n), ...rgb(h));
      gl.uniform1f(u('uTime'), time);
      gl.uniform1f(u('uFade'), 1);
      gl.uniform1f(u('uHole'), 9999);
      gl.uniform1f(u('uSeed'), seed);
      gl.uniform1i(u('uShape'), r.shape);
      gl.uniform1i(u('uGrain'), r.grain);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return c.toDataURL('image/webp', 0.8);
    },
    { FRAGMENT, r, W, H, MIDDLE, time: TIME[kind] ?? 1.16, seed: SEED[kind] ?? 7.3 },
  );
  fs.writeFileSync(`${dir}/spell-${kind}.webp`, Buffer.from(url.split(',')[1], 'base64'));
}
const all = fs.readdirSync(dir);
await page.setViewportSize({ width: 7 * 170, height: 760 });
await page.setContent(
  `<body style="margin:0;background:#222;color:#fff;font:13px sans-serif;display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${all
    .map(
      f =>
        `<div>${f}<img width=160 src="data:image/webp;base64,${fs.readFileSync(`${dir}/${f}`).toString('base64')}"></div>`,
    )
    .join('')}`,
);
fs.mkdirSync('tools/review', { recursive: true });
await page.screenshot({ path: 'tools/review/spell-art.png' });
console.log(
  `${all.length} pictures, ${Math.round(all.reduce((n, f) => n + fs.statSync(`${dir}/${f}`).size, 0) / 1024)} kB`,
);
await browser.close();
