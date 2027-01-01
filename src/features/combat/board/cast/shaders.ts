// ---------- The light of a spell ----------
// One program for every look, so it is compiled once, before the first cast. Everything is measured in the page's own pixels
// from its top left corner. What leaves it is premultiplied: dark where the page dims, bright where the magic is.
export const VERTEX = `#version 300 es
in vec2 aPosition;
uniform vec2 uSize;
out vec2 vPx;
void main() {
  vPx = vec2(aPosition.x * .5 + .5, .5 - aPosition.y * .5) * uSize;
  gl_Position = vec4(aPosition, 0., 1.);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPx;
out vec4 finalColor;
uniform vec2 uSize;
uniform vec2 uTap;
uniform vec4 uCard;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uTime;
uniform float uFade;
uniform float uHole;
uniform float uSeed;
uniform int uShape;
uniform int uGrain;

const float TAU = 6.2831853;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; }
  return v;
}
/** x: how far to the nearest wall between cells, y: which cell. They repeat every per across, to close a circle. */
vec2 cells(vec2 p, float per) {
  vec2 n = floor(p), f = fract(p);
  float a = 8., b = 8., id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), c = vec2(mod(n.x + g.x, per), n.y + g.y);
    float h = hash(c);
    vec2 r = g + vec2(h, hash(c + 17.)) - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d;
  }
  return vec2(sqrt(b) - sqrt(a), id);
}
vec2 cells(vec2 p) { return cells(p, 4096.); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float line(float d, float w) { return w / (abs(d) + w * .35) * smoothstep(w * 26., 0., abs(d)); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float tri(vec2 p, float r) {
  float d = -9.;
  for (int i = 0; i < 3; i++) { float a = float(i) * TAU / 3. + TAU / 4.; d = max(d, dot(p, vec2(cos(a), sin(a)))); }
  return d - r * .5;
}

/** The picture of a release: p from the middle (1 = the shorter half), x its progress, e the same slowing down. */
vec3 release(vec2 p, float x, float e) {
  float d = length(p), a = atan(p.y, p.x), t = uTime;
  if (uShape == 0) {
    vec2 dir = p / (d + .15);
    vec2 q = p * 3.4 - dir * t * 2.6 + uSeed;
    float n = fbm(q + vec2(fbm(q * 1.3 + 3.1), fbm(q * 1.3 + 8.7)) * 1.5);
    float w = d + (n - .5) * 1.5;
    float front = e * 2.1;
    float body = smoothstep(front, front - .55, w) * smoothstep(front - 1.7, front - .6, w);
    float hot = body * smoothstep(.38, .72, n);
    float core = smoothstep(.55, 0., d / (.25 + e)) * (1. - x) * (1. - x);
    return uC * body * .8 + uA * (body * n * .7 + hot * .9) + uB * (pow(hot, 2.5) * .75 + core);
  }
  if (uShape == 1) {
    float front = e * 1.9;
    vec2 c = cells(p * 4.2 + uSeed);
    vec2 c2 = cells(p * 9. - uSeed);
    float grown = smoothstep(front, front - .3, d + (c.y - .5) * .5);
    float six = abs(fract(a / TAU * 6. + .5) - .5) * TAU / 6. * d;
    float arm = line(six, .006) * smoothstep(front * .8, front * .5, d);
    float barb = line(six - abs(fract(d * 6.) - .5) * .17, .004) * smoothstep(front * .7, front * .3, d);
    float ice = line(c.x, .018) * .5 + line(c2.x, .012) * .22;
    return uA * grown * (ice + .16 + c.y * .2) + uB * (arm * .7 + barb * .35 + grown * pow(1. - min(c.x * 4., 1.), 6.) * .6) + uC * grown * .35;
  }
  if (uShape == 2) {
    vec3 o = vec3(0.);
    for (int i = 0; i < 6; i++) {
      float k = float(i), beat = floor(t * 7. + k * .37);
      vec2 q = rot(k * TAU / 6. + hash(vec2(k, uSeed)) * .8) * p;
      float jag = (noise(vec2(q.x * 4.5, k * 9. + beat)) - .5) * .5 + (noise(vec2(q.x * 15., k * 5. + beat)) - .5) * .13;
      float off = q.y - jag * smoothstep(0., .25, q.x);
      float on = step(0., q.x) * smoothstep(e * 2.3, e * 2.3 - .2, q.x);
      float twig = q.y - jag - (q.x - .5) * .55 - (noise(vec2(q.x * 12., beat + k)) - .5) * .14;
      float b = line(off, .009) * on + line(twig, .004) * on * step(.5, q.x) * .7;
      o += uA * b * .55 + uB * min(b * b * .12, 1.2);
    }
    return o + uC * .45 * smoothstep(1.5, 0., d) + uB * .5 * smoothstep(.4, 0., d);
  }
  if (uShape == 3) {
    float warp = uGrain == 2 ? sin(a * 5. + t * 5.) * .09 + sin(a * 3. - t * 4.) * .06 : (fbm(p * 5. + uSeed) - .5) * .1;
    vec3 o = vec3(0.);
    for (int i = 0; i < 5; i++) {
      float k = float(i), r = e * 2.1 - k * .27;
      float s = d + warp * (1. + k * .3) - r;
      float live = step(0., r) * (1. - k * .15);
      o += (uA * (smoothstep(-.24, 0., s) * step(s, 0.) * .6 + line(s, .012) * .4) + uB * line(s, .005) * .5) * live;
    }
    return o + uC * .5 * smoothstep(1.3, 0., d);
  }
  if (uShape == 4) {
    vec2 q = p * 1.7 + vec2(0., t * .7);
    vec2 w = vec2(fbm(q + uSeed), fbm(q + uSeed + 5.2));
    float n = fbm(q + w * 2.4 + vec2(t * .3, 0.));
    // thick in the middle from the start, and torn further out
    n += .2 * smoothstep(1.3, 0., d);
    float s = smoothstep(.26, .74, n) * smoothstep(e * 2.3, e * 2.3 - .8, d);
    float vein = line(n - .55, .012) * smoothstep(e * 2.2, e * 2.2 - .7, d);
    return uC * s * 1.5 + uA * s * s * 1.1 + uB * vein * .32;
  }
  if (uShape == 5) {
    vec2 o = p - vec2(0., -1.35);
    float b = atan(o.x, o.y);
    float r = noise(vec2(b * 9. + uSeed, t * .8)) * .6 + noise(vec2(b * 23. - uSeed, t * 1.3)) * .4;
    float shaft = smoothstep(.42, .85, r) * smoothstep(-1.4 + e * 3.2, -1.9 + e * 3.2, p.y) * smoothstep(1.15, .2, abs(b));
    float halo = line(d - .2 - e * .42, .012) + line(d - .12 - e * .55, .004);
    float sun = exp(-d * (5. - e * 2.));
    return uA * (shaft * .95 + halo * .45 + sun) + uB * (shaft * shaft * .55 + sun * sun * .9 + halo * .2) + uC * .4 * smoothstep(1.7, 0., d);
  }
  if (uShape == 6) {
    vec2 q = vec2(a / TAU * 14., log(d + .05) * 2.2 - e * 2.6);
    vec2 c = cells(q * vec2(1., 1.1) + vec2(0., uSeed), 14.);
    float front = e * 2.;
    float zone = smoothstep(front, front - .15, d) * smoothstep(front - 1.3, front - .5, d);
    float chip = smoothstep(.06, .16, c.x) * step(.35, c.y);
    return (uA * chip * (.25 + c.y * .75) + uB * (line(c.x - .1, .012) * .4 * step(.35, c.y)) + uC * .5) * zone
      + uB * line(d - front, .012) * .5 + uA * smoothstep(.6, 0., d) * (1. - x);
  }
  if (uShape == 7) {
    float R = .25 + e * .62;
    float z = sqrt(max(0., 1. - d * d / (R * R)));
    vec2 q = p / (R * (.55 + z * .6)) * 5.;
    vec2 s = vec2(1., 1.732);
    vec2 h1 = mod(q, s) - s * .5, h2 = mod(q - s * .5, s) - s * .5;
    vec2 h = abs(dot(h1, h1) < dot(h2, h2) ? h1 : h2);
    float hex = .5 - max(dot(h, s * .5), h.x);
    float in_ = smoothstep(R, R - .01, d);
    float wave = smoothstep(.2, 0., abs(d / R - fract(t * .9)));
    return in_ * (uA * (line(hex, .02) * (.3 + wave * .7) + pow(1. - z, 2.5) * .9) + uB * line(hex, .007) * wave * .5 + uC * .3)
      + uA * line(d - R, .016) * .7 + uB * line(d - R, .006) * .6;
  }
  if (uShape == 8) {
    float R = .12 + e * .6;
    float n = fbm(vec2(d * 5. - t * .6, 0.) + rot(d * 5. - t * 5.) * p * 2.2 + uSeed);
    float s = d - R + (n - .5) * .22;
    float rim = exp(-abs(s) * 9.);
    float in_ = smoothstep(0., -.12, s);
    float arms = smoothstep(.45, .8, noise(vec2(a / TAU * 6. + d * 6. - t * 3.5, d * 4.)));
    arms *= smoothstep(0., .3, .5 - abs(a / TAU)) * .9 + .1;
    return uA * (rim * 1.1 + in_ * arms * .25) + uB * pow(rim, 3.) * .9 + uC * in_ * (.45 + arms * .7) + uA * line(d - R * 1.25, .004) * .5;
  }
  if (uShape == 9) {
    float open = smoothstep(0., .45, x) * .62;
    vec2 q = p / (.55 + e * .5);
    float lid = open * max(0., 1. - q.x * q.x) ;
    float in_ = smoothstep(.0, .03, lid - abs(q.y));
    float rd = length(q);
    float iris = smoothstep(.43, .4, rd) * smoothstep(.15, .18, rd);
    float fibre = noise(vec2(abs(a) * 16., rd * 5. - t)) ;
    float rays = pow(noise(vec2(abs(a) * 11. + uSeed, t * .6)), 3.) * smoothstep(1.9, .7, rd) * smoothstep(.6, 1., rd);
    return uA * (line(abs(q.y) - lid, .012) * step(abs(q.x), 1.) * .8 + in_ * iris * (.3 + fibre * .9) + rays * e * 1.3)
      + uB * (in_ * (line(rd - .42, .007) + line(rd - .16, .006)) * .6 + in_ * smoothstep(.05, .0, length(q - vec2(.07, -.07))))
      + uC * (in_ * .6 + .3 * smoothstep(1.6, 0., d));
  }
  if (uShape == 10) {
    vec3 o = vec3(0.);
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      vec2 q = rot(k * .63 + .3) * p;
      float y = q.y - sin(q.x * (2.4 + k * .3) + t * 3. + k * 2.) * (.3 + .05 * k);
      float w = .05 + .05 * sin(q.x * 3. - t * 2. + k);
      float on = smoothstep(-2. + e * 4.4, -2.5 + e * 4.4, q.x);
      float body = smoothstep(w + .02, w - .03, abs(y));
      o += on * (mix(uA, uC, k / 6.) * body * .55 + uB * line(abs(y) - w, .005) * .4);
    }
    return o + uA * exp(-d * 4.) * .7;
  }
  if (uShape == 11) {
    vec3 o = vec3(0.);
    vec2 b = uCard.zw / min(uSize.x, uSize.y) * 2. * .62;
    for (int i = -3; i <= 3; i++) {
      float k = float(i);
      vec2 q = rot(k * .2 * e) * (p - vec2(k * .36 * e, abs(k) * .07 * e));
      q.x /= max(.25, abs(cos(t * 2.2 + k * .5)));
      float s = box(q, b, .05);
      float sheen = smoothstep(.16, 0., abs(q.x + q.y * .4 - fract(t * .8 + k * .17) * 2.4 + 1.2));
      vec3 tint = mix(uA, uB, .5 + .5 * sin(k * 1.9 + t * 2.));
      o += (tint * line(s, .008) * .55 + step(s, 0.) * (uC * .22 + uA * sheen * .4)) * (1. - abs(k) * .17);
    }
    return o;
  }
  if (uShape == 12) {
    float R = .3 + e * .45;
    vec2 q = rot(t * .9) * p, v = rot(-t * 1.3) * p;
    float s = line(d - R, .008) + line(d - R * 1.1, .004) + line(tri(q, R), .007) + line(tri(-v, R * .98), .005) + line(d - R * .5, .006);
    float ticks = line(d - R * 1.18, .018) * step(.5, fract(a / TAU * 36. + t * .6)) * .6;
    float dust = smoothstep(.55, .9, fbm(p * 5. + vec2(0., t))) * smoothstep(e * 2., e * 2. - .8, d);
    return uA * (s * .55 + ticks + dust * .9) + uB * (min(s * s * .07, .8) + exp(-d * 7.) * .8) + uC * .5 * smoothstep(1.4, 0., d);
  }
  float col = floor(p.x * 9. + uSeed);
  float fx = fract(p.x * 9. + uSeed) - .5;
  float fall = -1.3 + e * (1.5 + hash(vec2(col, 3.)) * 1.7);
  float wob = fbm(vec2(p.x * 3. + uSeed, p.y * 2. - t)) * .35;
  float wide = .42 - .22 * smoothstep(-1., fall, p.y);
  float drip = smoothstep(wide, wide - .1, abs(fx)) * smoothstep(fall + .02, fall - .04, p.y);
  float bead = smoothstep(.3, .2, length(vec2(fx, (p.y - fall) * 7.)));
  float sheet = smoothstep(.1, -.1, p.y + 1. - e * .5 + wob);
  float s = max(max(drip, bead), sheet);
  float pool = smoothstep(.5, .7, fbm(p * 4. + vec2(0., -t * 1.5))) * s;
  return uC * s * .9 + uA * s * (.45 + pool * .6) + uB * (bead * .35 + smoothstep(.06, 0., abs(fx + .12)) * drip * (1. - sheet) * .4);
}

void main() {
  float unit = min(uSize.x, uSize.y) * .5;
  vec2 p = (vPx - uSize * .5) / unit;
  float gather = smoothstep(0., .35, uTime);
  float leave = 1. - smoothstep(1.45, 2., uTime);

  // The page goes dark under it, in every theme: light only shows on dark.
  float ground = gather * leave * mix(.66, .86, smoothstep(0., 1.6, length(p)));
  vec3 glow = vec3(0.);
  // The card itself stays lit until it is gone.
  ground *= 1. - .8 * smoothstep(1., -1., box(vPx - uCard.xy, uCard.zw, 22.)) * (1. - smoothstep(.55, .85, uTime));

  // The card: its edge lights, then it is eaten away from where it was tapped.
  if (uTime < 1.05) {
    vec2 q = vPx - uCard.xy;
    float s = box(q, uCard.zw, 22.);
    float there = 1. - smoothstep(.72, .92, uTime);
    glow += (uA * exp(-max(s, 0.) / 26.) * .85 + uB * exp(-max(s, 0.) / 5.) * .6) * step(0., s) * gather * there;
    if (s < 2. && uHole > 0.) {
      float n = uGrain == 1 ? cells(vPx / 46. + uSeed).y : uGrain == 2 ? abs(noise(vPx / 26. + uSeed) - .5) * 2. : fbm(vPx / 48. + uSeed);
      float r = distance(vPx, uTap) - uHole;
      float w = r - (n - .35) * 62.;
      float rim = smoothstep(20., 0., abs(w)) + smoothstep(-26., 0., r) * smoothstep(12., 0., w);
      float ash = smoothstep(-130., -10., r) * step(w, 0.) * n;
      glow += (uA * (rim + ash * .7) + uB * min(pow(rim, 3.), 1.2) * .8 + uC * ash) * (1. - smoothstep(.9, 1.05, uTime));
    }
  }

  float x = clamp((uTime - .74) / 1.1, 0., 1.);
  if (x > 0.) {
    float e = 1. - pow(1. - x, 3.);
    float env = smoothstep(.74, .9, uTime) * (1. - smoothstep(1.35, 1.95, uTime));
    glow += max(release(p, x, e), 0.) * env;
  }
  glow = (1. - exp(-glow * 1.35)) * uFade;
  ground *= uFade;
  float alpha = max(ground, max(glow.r, max(glow.g, glow.b)));
  finalColor = vec4(min(glow + uC * .1 * ground, vec3(alpha)), alpha);
}`;
