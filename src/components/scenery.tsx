// biome-ignore-all lint/correctness/useJsxKeyInIterable: a scene is three fixed layers, not a list
import { observer } from 'mobx-react-lite';
import { memo, type ReactNode } from 'react';
import { theme } from '../app/look';
import { Atmosphere } from './atmosphere';

// ---------- The place each theme happens in ----------
// Drawn, not downloaded: every scene is three flat layers (far, mid, near) of paths made here from a fixed seed, so a theme
// always shows the same mountains. The colours are the theme's own (--sc-* in themes.css). The layers drift apart a
// little as the page scrolls, by a scroll-driven CSS animation where the browser has one: no script runs while scrolling.
const W = 1600;
const H = 900;
type Rng = () => number;
const seeded = (s: number): Rng => {
  let a = s;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const n = (v: number) => Math.round(v * 10) / 10;

/** A skyline by midpoint displacement: `rough` near 1 is broken rock, near 0.4 a rolling hill. */
function heights(r: Rng, y: number, amp: number, rough: number, depth = 6) {
  let p = [y + (r() - 0.5) * amp, y + (r() - 0.5) * amp];
  let a = amp;
  for (let d = 0; d < depth; d++) {
    const q: number[] = [];
    p.forEach((v, i) => {
      if (i) q.push((p[i - 1] + v) / 2 + (r() - 0.5) * a);
      q.push(v);
    });
    p = q;
    a *= rough;
  }
  return p;
}
const at = (p: number[], x: number) => p[Math.max(0, Math.min(p.length - 1, Math.round((x / W) * (p.length - 1))))];
const ground = (p: number[], edge = H + 20) =>
  `M-20 ${edge}${p.map((v, i) => `L${n((i / (p.length - 1)) * (W + 40) - 20)} ${n(v)}`).join('')}L${W + 20} ${edge}z`;

const pine = (x: number, y: number, h: number) => {
  const w = h * 0.2;
  let d = '';
  for (let i = 0; i < 4; i++) {
    const top = y - h + i * h * 0.2;
    const half = w * (0.45 + i * 0.25);
    d += `M${n(x)} ${n(top)}L${n(x + half)} ${n(top + h * 0.34)}L${n(x - half)} ${n(top + h * 0.34)}z`;
  }
  return `${d}M${n(x - 2)} ${n(y - h * 0.1)}h4v${n(h * 0.2)}h-4z`;
};
const pines = (r: Rng, p: number[], count: number, lo: number, hi: number, from = 0, to = W) =>
  Array.from({ length: count }, () => {
    const x = from + r() * (to - from);
    return pine(x, at(p, x) + 8, lo + r() * (hi - lo));
  }).join('');

/** A tower: battlements, a pointed roof, or an edge where the top has fallen in. */
function tower(x: number, y: number, w: number, h: number, top: 'crenel' | 'spire' | 'broken') {
  const [l, t] = [x - w / 2, y - h];
  if (top === 'spire')
    return `M${l} ${y}V${t}h${-w * 0.14}L${x} ${n(t - w * 2.1)}L${n(l + w * 1.14)} ${t}h${n(-w * 0.14)}V${y}z`;
  if (top === 'broken')
    return `M${l} ${y}V${t}l${n(w * 0.2)} ${n(w * 0.34)}l${n(w * 0.16)} ${n(-w * 0.12)}l${n(w * 0.26)} ${n(w * 0.72)}l${n(w * 0.2)} ${n(w * 0.1)}l${n(w * 0.18)} ${n(w * 0.5)}V${y}z`;
  const c = w / 5;
  return `M${n(l - 4)} ${n(t + 12)}V${n(t - 10)}h${n(c)}v10h${n(c)}v-10h${n(c + 8)}v10h${n(c)}v-10h${n(c)}V${n(t + 12)}h-4V${y}H${l}V${n(t + 12)}z`;
}
const windows = (r: Rng, x: number, y: number, w: number, h: number, count: number) =>
  Array.from({ length: count }, () => {
    const [cx, cy] = [x + (r() - 0.5) * w * 0.5, y - h * (0.25 + r() * 0.65)];
    return `M${n(cx - 2)} ${n(cy + 5)}v-7q2-4 4 0v7z`;
  }).join('');
const disc = (x: number, y: number, r: number) =>
  `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0z`;

type Scene = [far: ReactNode, mid: ReactNode, near: ReactNode];
const SCENES: Record<string, (r: Rng) => Scene> = {
  // A keep nobody has held for a century.
  slate: r => {
    const [a, b, c] = [heights(r, 610, 190, 0.56), heights(r, 730, 90, 0.5), heights(r, 850, 50, 0.45)];
    const y = at(b, 1130) + 30;
    return [
      <>
        <circle className="halo" cx="1150" cy="250" r="150" />
        <path className="lit" d="M1178 172a80 80 0 1 0 38 128a92 92 0 0 1-38-128z" />
        <path className="far" d={ground(a)} />
      </>,
      <>
        <path
          className="mid"
          d={
            tower(1010, y, 54, 190, 'crenel') +
            tower(1090, y, 90, 130, 'crenel') +
            tower(1180, y, 66, 260, 'broken') +
            tower(1270, y, 44, 110, 'broken') +
            `M1000 ${y}V${n(y - 70)}h290V${y}z`
          }
        />
        <path className="lit dim" d={windows(r, 1010, y, 50, 180, 2) + windows(r, 1090, y, 80, 120, 1)} />
        <path className="mid" d={ground(b)} />
      </>,
      <path className="near" d={ground(c) + pines(r, c, 34, 60, 150)} />,
    ];
  },
  // The party's own map: ink, not landscape.
  vellum: r => {
    const hill = (x: number, y: number, s: number) =>
      `M${n(x - s)} ${n(y)}L${n(x - s * 0.1)} ${n(y - s * 1.1)}L${n(x + s * 0.2)} ${n(y - s * 0.86)}L${n(x + s)} ${n(y)}` +
      [0.2, 0.4, 0.6].map(k => `M${n(x + s * k)} ${n(y - s * (0.86 - k * 0.8))}l${n(s * 0.04)} ${n(s * 0.3)}`).join('');
    const coast = (o: number) => {
      const q = seeded(77);
      const p = heights(q, 760, 150, 0.6, 5);
      return `M${p.map((v, i) => `${n((i / (p.length - 1)) * (W + 40) - 20)} ${n(v + o)}`).join('L')}`;
    };
    const rose = [0, 45, 90, 135, 180, 225, 270, 315]
      .map(
        g =>
          `<path transform="rotate(${g})" d="M0 0L${g % 90 ? '7-7 0-44' : '10-10 0-78'} ${g % 90 ? '-7-7' : '-10-10'}z"/>`,
      )
      .join('');
    return [
      <path className="ink soft" d={[14, 28, 44].map(coast).join('')} />,
      <>
        <path className="ink" d={coast(0)} />
        <path
          className="ink"
          d={Array.from({ length: 16 }, (_, i) =>
            hill(180 + i * 62 + r() * 30, 540 + (i % 3) * 44 + r() * 20, 26 + r() * 26),
          ).join('')}
        />
      </>,
      <>
        <path className="ink route" d="M210 690C420 610 520 700 700 640S960 560 1120 640 1330 700 1400 600" />
        <path className="lit ink-x" d="M1388 588l24 24M1412 588l-24 24" />
        {/* the compass rose: a constant string, nothing of the player's */}
        <g
          className="ink rose"
          transform="translate(1390 760)"
          dangerouslySetInnerHTML={{ __html: `<circle r="52"/><circle r="58"/>${rose}` }}
        />
      </>,
    ];
  },
  // Every peak has a lit side and a cold one.
  rime: r => {
    const peak = (x: number, y: number, w: number, h: number) => {
      const j = [0.24, 0.5, 0.76].map((k, i) => [x + (i % 2 ? 1 : -1) * w * 0.05 * (0.6 + r()), y - h * (1 - k)]);
      const mid = j.map(([a, b]) => `L${n(a)} ${n(b)}`).join('');
      return {
        cold: `M${x} ${y - h}${mid}L${n(x + w * 0.06)} ${y}L${n(x + w / 2)} ${y}z`,
        lit: `M${x} ${y - h}${mid}L${n(x + w * 0.06)} ${y}L${n(x - w / 2)} ${y}z`,
      };
    };
    const far = [80, 330, 560, 830, 1090, 1330, 1560].map(x =>
      peak(x + r() * 50, 760, 340 + r() * 140, 230 + r() * 190),
    );
    const mid = [190, 700, 1210, 1500].map(x => peak(x + r() * 60, 850, 420 + r() * 160, 240 + r() * 130));
    const c = heights(r, 846, 46, 0.42);
    return [
      <>
        <path className="far" d={'M-20 758H1620V920H-20z'} />
        {far.map((p, i) => (
          <g key={i}>
            <path className="far" d={p.cold} />
            <path className="far snow" d={p.lit} />
          </g>
        ))}
      </>,
      <>
        {mid.map((p, i) => (
          <g key={i}>
            <path className="mid" d={p.cold} />
            <path className="mid snow" d={p.lit} />
          </g>
        ))}
      </>,
      <>
        <path className="near" d={pines(r, c, 26, 50, 120)} />
        <path className="lit" d={ground(c)} />
      </>,
    ];
  },
  hellfire: r => {
    const [a, b, c] = [heights(r, 690, 120, 0.7), heights(r, 780, 130, 0.72), heights(r, 850, 90, 0.8)];
    return [
      <>
        <ellipse className="halo" cx="1080" cy="330" rx="330" ry="210" />
        <path
          className="far"
          d="M640 900C860 760 960 560 1016 372l34 14 28-10 36 12 30-14C1206 560 1310 760 1540 900z"
        />
        <path className="far" d={ground(a)} />
      </>,
      <>
        <path
          className="flow"
          d="M1062 384c-6 66 26 92 8 150s-52 78-40 132 60 66 44 122M1104 386c10 52-8 84 20 138s52 70 48 128 34 76 62 112"
        />
        <path className="mid" d={ground(b)} />
      </>,
      <>
        <path className="near" d={ground(c)} />
        <path
          className="flow thin"
          d={Array.from({ length: 13 }, (_, i) => {
            const x = i * 128 + r() * 60;
            const y = at(c, x) + 26;
            return `M${n(x)} ${n(y)}l${n(18 + r() * 16)} ${n(14 + r() * 8)}l${n(-10 + r() * 24)} ${n(16 + r() * 10)}l${n(22 + r() * 12)} ${n(20)}`;
          }).join('')}
        />
      </>,
    ];
  },
  // Trees old enough to have opinions.
  fey: r => {
    const tree = (x: number, y: number, s: number) => {
      const lean = (r() - 0.5) * 60 * s;
      const crown = Array.from({ length: 11 }, () => {
        const a = r() * Math.PI * 2;
        return disc(x + lean + Math.cos(a) * 105 * s, y - 330 * s + Math.sin(a) * 62 * s, (48 + r() * 42) * s);
      }).join('');
      const k = (v: number) => n(v * s);
      return (
        `${crown}M${n(x - 40 * s)} ${y}C${n(x - 12 * s)} ${n(y - 60 * s)} ${n(x - 20 * s)} ${n(y - 170 * s)} ${n(x + lean - 22 * s)} ${n(y - 320 * s)}` +
        `h${k(40)}C${n(x + 22 * s)} ${n(y - 170 * s)} ${n(x + 14 * s)} ${n(y - 60 * s)} ${n(x + 50 * s)} ${y}z`
      );
    };
    const cap = (x: number, y: number, s: number) =>
      `M${n(x - 30 * s)} ${n(y - 34 * s)}q${n(30 * s)} ${n(-46 * s)} ${n(60 * s)} 0q${n(-30 * s)} ${n(12 * s)} ${n(-60 * s)} 0z`;
    const [a, b, c] = [heights(r, 740, 60, 0.45), heights(r, 800, 50, 0.45), heights(r, 862, 30, 0.45)];
    const spots = Array.from({ length: 9 }, () => ({ x: 60 + r() * 1480, s: 0.5 + r() * 0.7 }));
    return [
      <>
        <circle className="halo" cx="1080" cy="290" r="250" />
        <circle className="lit dim" cx="1080" cy="290" r="118" />
        <path
          className="far"
          d={ground(a) + [60, 260, 430, 700, 860, 1290, 1480].map(x => tree(x, 790, 0.72 + r() * 0.3)).join('')}
        />
      </>,
      <path className="mid" d={ground(b) + [140, 560, 1230, 1540].map(x => tree(x, 850, 1.1 + r() * 0.35)).join('')} />,
      <>
        <path
          className="near"
          d={
            ground(c) +
            Array.from({ length: 150 }, () => {
              const x = r() * W;
              const y = at(c, x) + 6;
              return `M${n(x)} ${n(y)}q${n((r() - 0.5) * 14)} ${n(-22 - r() * 20)} ${n((r() - 0.5) * 34)} ${n(-34 - r() * 26)}q${n(-2)} ${n(24)} 5 ${n(46)}z`;
            }).join('') +
            spots
              .map(({ x, s }) => `M${n(x - 6 * s)} ${n(at(c, x) + 12)}v${n(-52 * s)}h${n(12 * s)}v${n(52 * s)}z`)
              .join('')
          }
        />
        <path className="lit" d={spots.map(({ x, s }) => cap(x, at(c, x) + 4, s)).join('')} />
      </>,
    ];
  },
  // Rocks that forgot to fall.
  astral: r => {
    const isle = (x: number, y: number, w: number) => {
      const k = 7;
      let d = `M${n(x - w / 2)} ${n(y)}q${n(w / 2)} ${n(-w * 0.13)} ${n(w)} 0`;
      for (let i = 1; i < k; i++)
        d += `L${n(x + w / 2 - (i * w) / k)} ${n(y + w * 0.62 * Math.sin((i / k) * Math.PI) * (0.55 + r() * 0.5) + (i % 2 ? 0 : 12))}`;
      return `${d}z`;
    };
    const stars = Array.from({ length: 5 }, () => [180 + r() * 420, 120 + r() * 260]).sort((p, q) => p[0] - q[0]);
    return [
      <>
        <circle className="halo" cx="1090" cy="330" r="300" />
        <g transform="rotate(-18 1090 330)">
          <path className="ring back" d="M850 330a240 46 0 0 1 480 0" />
          <circle className="planet" cx="1090" cy="330" r="136" />
          <path className="band" d="M958 298q132 40 264 0M955 350q135 44 270 0M984 246q106 30 212 0" />
          <path className="ring" d="M850 330a240 46 0 0 0 480 0" />
        </g>
        <path className="line" d={`M${stars.map(p => p.map(n).join(' ')).join('L')}`} />
        <path className="lit" d={stars.map(([x, y]) => disc(x, y, 3 + r() * 2)).join('')} />
      </>,
      <>
        <path className="far" d={isle(300, 560, 250) + isle(760, 640, 190) + isle(1420, 600, 220)} />
        <path
          className="far"
          d={
            pines(() => 0.5, [548], 1, 60, 60, 270, 270) +
            tower(1400, 592, 26, 80, 'spire') +
            tower(1436, 592, 18, 44, 'spire')
          }
        />
      </>,
      <>
        <path className="mid" d={isle(560, 790, 420) + isle(1210, 770, 320) + isle(40, 760, 240)} />
        <path
          className="mid"
          d={
            tower(500, 772, 34, 120, 'spire') +
            tower(560, 768, 46, 170, 'spire') +
            tower(622, 772, 30, 90, 'spire') +
            pine(1160, 756, 80) +
            pine(1200, 752, 110) +
            pine(1250, 754, 70)
          }
        />
        <path className="lit" d={windows(r, 560, 768, 40, 160, 4) + windows(r, 500, 772, 28, 110, 2)} />
      </>,
    ];
  },
  hollow: r => {
    const teeth = (count: number, y: number, lo: number, hi: number, up: boolean) =>
      Array.from({ length: count }, () => {
        const [x, l, w] = [r() * W, lo + r() * (hi - lo), 14 + r() * 40];
        const s = up ? -1 : 1;
        return `M${n(x - w)} ${y}Q${n(x - w * 0.16)} ${n(y + s * l * 0.35)} ${n(x)} ${n(y + s * l)}Q${n(x + w * 0.16)} ${n(y + s * l * 0.35)} ${n(x + w)} ${y}z`;
      }).join('');
    const c = heights(r, 846, 60, 0.5);
    const shrooms = [90, 210, 330, 780, 1180, 1310, 1470].map(x => ({ x, s: 0.7 + r() * 1.3 }));
    return [
      <>
        <path
          className="far"
          d={teeth(34, -10, 90, 330, false) + teeth(26, 800, 60, 240, true) + 'M-20 790H1620V920H-20z'}
        />
        <ellipse className="halo" cx="980" cy="800" rx="520" ry="90" />
      </>,
      <path
        className="mid"
        d={teeth(20, -10, 50, 230, false) + teeth(17, 860, 80, 210, true) + 'M-20 850H1620V920H-20z'}
      />,
      <>
        <path className="near" d={ground(c)} />
        <path
          className="near"
          d={shrooms
            .map(
              ({ x, s }) =>
                `M${n(x - 5 * s)} ${n(at(c, x) + 20)}q${n(8 * s)} ${n(-50 * s)} ${n(0)} ${n(-90 * s)}h${n(10 * s)}q${n(8 * s)} ${n(50 * s)} 0 ${n(90 * s)}z`,
            )
            .join('')}
        />
        <path
          className="lit"
          d={shrooms
            .map(({ x, s }) => {
              const y = at(c, x) + 20 - 84 * s;
              return `M${n(x - 42 * s)} ${n(y)}C${n(x - 36 * s)} ${n(y - 54 * s)} ${n(x + 36 * s)} ${n(y - 54 * s)} ${n(x + 42 * s)} ${n(y)}q${n(-42 * s)} ${n(13 * s)} ${n(-84 * s)} 0z`;
            })
            .join('')}
        />
      </>,
    ];
  },
  // Somebody is home.
  crimson: r => {
    const [a, b, c] = [heights(r, 700, 110, 0.55), heights(r, 780, 70, 0.5), heights(r, 866, 26, 0.45)];
    const bat = (x: number, y: number, s: number) =>
      `M${x} ${y}q${n(-10 * s)} ${n(-16 * s)} ${n(-30 * s)} ${n(-10 * s)}q${n(8 * s)} ${n(4 * s)} ${n(8 * s)} ${n(12 * s)}q${n(8 * s)} ${n(-4 * s)} ${n(12 * s)} ${n(4 * s)}q${n(4 * s)} ${n(-4 * s)} ${n(10 * s)} ${n(4 * s)}q${n(6 * s)} ${n(-8 * s)} ${n(10 * s)} ${n(-4 * s)}q${n(4 * s)} ${n(-8 * s)} ${n(12 * s)} ${n(-4 * s)}q0 ${n(-8 * s)} ${n(8 * s)} ${n(-12 * s)}q${n(-20 * s)} ${n(-6 * s)} ${n(-30 * s)} ${n(10 * s)}z`;
    const keep: [number, number, number][] = [
      [960, 40, 210],
      [1010, 30, 290],
      [1066, 62, 250],
      [1120, 34, 380],
      [1172, 56, 270],
      [1226, 32, 320],
      [1280, 46, 200],
    ];
    const y = 770;
    return [
      <>
        <circle className="halo" cx="1120" cy="300" r="290" />
        <circle className="moon" cx="1120" cy="300" r="165" />
        <path className="far" d={ground(a)} />
        <path className="near" d={bat(860, 260, 1.2) + bat(930, 210, 0.8) + bat(1370, 240, 1) + bat(790, 330, 0.6)} />
      </>,
      <>
        <path
          className="mid"
          d={`${keep.map(([x, w, h]) => tower(x, y, w, h, 'spire')).join('')}M930 ${y}V640h380V${y}z`}
        />
        <path className="lit" d={keep.map(([x, w, h]) => windows(r, x, y, w, h, 3)).join('')} />
        <path className="mid" d={ground(b)} />
      </>,
      <path
        className="near"
        d={
          ground(c) +
          Array.from({ length: 54 }, (_, i) => {
            const x = i * 30 + 6;
            return `M${x} 880V${800 + (i % 2) * 8}l4-14 4 14V880z`;
          }).join('') +
          'M-20 818H1620v5H-20zM-20 858H1620v5H-20z'
        }
      />,
    ];
  },
  clockwork: r => {
    const works = (y: number, count: number, lo: number, hi: number) =>
      Array.from({ length: count }, (_, i) => {
        const [x, w, h] = [(i + 0.5 + (r() - 0.5) * 0.5) * (W / count), 46 + r() * 70, lo + r() * (hi - lo)];
        const kind = Math.floor(r() * 3);
        const l = n(x - w / 2);
        const t = n(y - h);
        if (kind === 0)
          return `M${l} ${y}V${t}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${y}zM${n(x - 2)} ${n(t - w * 0.9)}h4v${n(w * 0.5)}h-4z`;
        if (kind === 1)
          return `M${n(x - w * 0.24)} ${y}L${n(x - w * 0.16)} ${n(t - 50)}h${n(w * 0.32)}L${n(x + w * 0.24)} ${y}zM${n(x - w * 0.22)} ${n(t - 62)}h${n(w * 0.44)}v14h${n(-w * 0.44)}z`;
        return `M${l} ${y}V${t}l${n(w / 3)} -26v26l${n(w / 3)} -26v26l${n(w / 3)} -26V${y}z`;
      }).join('') + `M-20 ${y - 4}H1620V920H-20z`;
    const ticks = Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      return `M${n(1120 + Math.cos(a) * 66)} ${n(404 + Math.sin(a) * 66)}L${n(1120 + Math.cos(a) * 78)} ${n(404 + Math.sin(a) * 78)}`;
    }).join('');
    return [
      <>
        <ellipse className="halo" cx="1120" cy="640" rx="620" ry="190" />
        <path className="far" d={works(760, 17, 60, 230)} />
      </>,
      <>
        <path className="mid" d={`${tower(1120, 800, 200, 340, 'spire')}${works(830, 11, 40, 130)}`} />
        <circle className="face" cx="1120" cy="404" r="88" />
        <path className="line" d={`${ticks}M1120 404V348M1120 404L1160 428`} />
      </>,
      <>
        <path className="near" d="M-20 846H1620V920H-20z" />
        <path
          className="pipe"
          d="M-20 812H240q24 0 24 24v84M330 920V800q0-24 24-24H760q24 0 24 24v120M900 920v-70q0-24 24-24H1380q24 0 24-24V700q0-24 24-24H1620"
        />
      </>,
    ];
  },
};
const DEPTH = ['far', 'mid', 'near'] as const;

const Layers = memo(({ id }: { id: string }) => {
  const scene = (SCENES[id] || SCENES.slate)(seeded(id.length * 977 + id.charCodeAt(0)));
  return (
    <div className="scenery" aria-hidden="true">
      {scene.map((g, i) => (
        <svg key={DEPTH[i]} className={`sc-${DEPTH[i]}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
          {g}
        </svg>
      ))}
    </div>
  );
});
export const Scenery = observer(() => {
  const id = theme().id;
  return <Layers key={id} id={id} />;
});
/** The whole place (sky, scenery, weather) for a screen that covers the sheet: character select, the DM Screen. */
export const Backdrop = () => (
  <div className="backdrop" aria-hidden="true">
    <Scenery />
    <Atmosphere />
  </div>
);
