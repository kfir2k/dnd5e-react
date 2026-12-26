// biome-ignore-all lint/correctness/useJsxKeyInIterable: a scene is three fixed layers, not a list
import { observer } from 'mobx-react-lite';
import { memo, type ReactNode } from 'react';
import { theme } from '../app/look';
import { Atmosphere } from './atmosphere';
import { at, disc, ground, H, heights, n, peak, pine, pines, type Rng, seeded, tower, W, windows } from './draw';
import { LUXE_SCENES } from './sceneryLuxe';
import { STYLE_SCENES } from './sceneryStyles';

// ---------- The place each theme happens in ----------
// Drawn, not downloaded: every scene is three flat layers (far, mid, near) of paths made here from a fixed seed, so a theme
// always shows the same mountains. The colours are the theme's own (--sc-* in themes.css). The layers drift apart a
// little as the page scrolls, by a scroll-driven CSS animation where the browser has one: no script runs while scrolling.
export type Scene = [far: ReactNode, mid: ReactNode, near: ReactNode];
/** The simple themes happen nowhere: their sky is all there is. */
const NOWHERE: Scene = [null, null, null];
const SCENES: Record<string, (r: Rng) => Scene> = {
  ...STYLE_SCENES,
  ...LUXE_SCENES,
  graphite: () => NOWHERE,
  midnight: () => NOWHERE,
  plum: () => NOWHERE,
  walnut: () => NOWHERE,
  paper: () => NOWHERE,
  sky: () => NOWHERE,
  peach: () => NOWHERE,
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
    const far = [80, 330, 560, 830, 1090, 1330, 1560].map(x =>
      peak(r, x + r() * 50, 760, 340 + r() * 140, 230 + r() * 190),
    );
    const mid = [190, 700, 1210, 1500].map(x => peak(r, x + r() * 60, 850, 420 + r() * 160, 240 + r() * 130));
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
  // A gate with no wall beside it, and the one week of the year that everybody comes to see.
  blossom: r => {
    const [a, b, c] = [heights(r, 640, 120, 0.5), heights(r, 742, 80, 0.46), heights(r, 838, 34, 0.42)];
    const cloud = (x: number, y: number, s: number, count: number) =>
      Array.from({ length: count }, () => {
        const g = r() * Math.PI * 2;
        const q = Math.sqrt(r());
        return disc(x + Math.cos(g) * 118 * s * q, y + Math.sin(g) * 58 * s * q, (24 + r() * 30) * s);
      }).join('');
    const trees = [
      { x: 470, s: 1.15 },
      { x: 1330, s: 1.3 },
      { x: 90, s: 0.9 },
    ].map(t => ({ ...t, y: at(b, t.x) + 24 }));
    const [gx, gy] = [930, 846];
    const side = (k: number) => `M${gx + k * 118} ${gy}L${gx + k * 98} ${gy - 268}h${k * -24}L${gx + k * 88} ${gy}z`;
    const gate =
      `M${gx - 142} ${gy - 214}h284v20h-284zM${gx - 11} ${gy - 270}h22v60h-22z` +
      `M${gx - 178} ${gy - 306}Q${gx} ${gy - 262} ${gx + 178} ${gy - 306}L${gx + 166} ${gy - 268}Q${gx} ${gy - 232} ${gx - 166} ${gy - 268}z`;
    return [
      <>
        <circle className="halo" cx="930" cy="360" r="270" />
        <circle className="planet" cx="930" cy="380" r="158" />
        <path className="far" d={ground(a)} />
      </>,
      <>
        <path className="mid" d={ground(b)} />
        {trees.map(({ x, y, s }) => (
          <g key={x}>
            <path
              className="limb"
              strokeWidth={20 * s}
              d={`M${x} ${n(y)}q${n(-18 * s)} ${n(-70 * s)} ${n(8 * s)} ${n(-150 * s)}m${n(-8 * s)} ${n(60 * s)}q${n(30 * s)} ${n(-30 * s)} ${n(62 * s)} ${n(-66 * s)}m${n(-62 * s)} ${n(56 * s)}q${n(-30 * s)} ${n(-26 * s)} ${n(-58 * s)} ${n(-58 * s)}`}
            />
            <path className="bloom" d={cloud(x + 4, y - 205 * s, s, 26)} />
            <path className="bloom soft deep" d={cloud(x + 10, y - 176 * s, s * 0.72, 16)} />
          </g>
        ))}
        {/* apart: laid over each other in one path, two shapes drawn in opposite directions cut a hole */}
        <path className="lit" d={side(1)} />
        <path className="lit" d={side(-1)} />
        <path className="lit" d={gate} />
      </>,
      <>
        <path className="near" d={ground(c)} />
        <path
          className="bloom"
          d={Array.from({ length: 90 }, () => {
            const x = r() * W;
            return disc(x, at(c, x) + 6 + r() * 40, 2 + r() * 3.5);
          }).join('')}
        />
      </>,
    ];
  },
  // Noon, five fathoms down.
  lagoon: r => {
    const [a, c] = [heights(r, 770, 60, 0.45), heights(r, 838, 44, 0.42)];
    const column = (x: number, y: number, h: number, w: number, whole: boolean) =>
      `M${x - w * 0.8} ${y}v-14h${w * 0.3}V${n(y - h)}${whole ? `h${n(-w * 0.3)}v-16h${n(w * 1.6)}v16h${n(-w * 0.3)}` : `l${n(w * 0.3)} 14 ${n(w * 0.3)} -22 ${n(w * 0.4)} 30`}V${y - 14}h${w * 0.3}v14z`;
    const coral = (x: number, y: number, len: number, a0: number, depth: number): string => {
      const [x2, y2] = [x + Math.sin(a0) * len, y - Math.cos(a0) * len];
      const seg = `M${n(x)} ${n(y)}L${n(x2)} ${n(y2)}`;
      if (!depth) return seg;
      return [-1, 1].reduce(
        (d, k) => d + coral(x2, y2, len * (0.66 + r() * 0.2), a0 + k * (0.3 + r() * 0.3), depth - 1),
        seg,
      );
    };
    const kelp = (x: number, y: number, h: number) => {
      let d = `M${n(x)} ${n(y)}`;
      for (let i = 0; i < 6; i++) d += `q${i % 2 ? -18 : 18} ${n(-h / 12)} 0 ${n(-h / 6)}`;
      return d;
    };
    const fish = (x: number, y: number, s: number) =>
      `M${n(x)} ${n(y)}q${n(14 * s)} ${n(-13 * s)} ${n(32 * s)} 0l${n(12 * s)} ${n(-8 * s)}v${n(16 * s)}l${n(-12 * s)} ${n(-8 * s)}q${n(-18 * s)} ${n(13 * s)} ${n(-32 * s)} 0z`;
    const y = 822;
    return [
      <>
        <path
          className="shaft"
          d="M420-10h90L300 910H80zM640-10h150L700 910H440zM930-10h70L1010 910H860zM1130-10h160L1500 910H1240z"
        />
        <path
          className="far"
          d={
            ground(a) +
            [380, 470, 560, 1240, 1340, 1440]
              .map((x, i) => column(x, 790, 210 + (i % 3) * 40, 30, i % 2 === 0))
              .join('')
          }
        />
        <path
          className="far"
          d={Array.from({ length: 16 }, () => fish(520 + r() * 260, 300 + r() * 130, 0.5 + r() * 0.4)).join('')}
        />
      </>,
      <>
        <path
          className="mid"
          d={
            [820, 900, 980, 1060, 1140].map((x, i) => column(x, y, i > 3 ? 170 : 260, 38, i < 4)).join('') +
            `M776 ${y - 276}h250l14 -22H776zM770 ${y - 304}L900 ${y - 372} 1000 ${y - 318}l-16 14zM760 ${y}h440v26H760z`
          }
        />
        <path className="mid" d="M-20 836H1620V920H-20z" />
      </>,
      <>
        <g className="limb" strokeWidth="9">
          <path
            d={Array.from({ length: 15 }, () => r() * W)
              .map(x => kelp(x, at(c, x) + 12, 110 + r() * 170))
              .join('')}
          />
        </g>
        <path className="near" d={ground(c)} />
        <path
          className="coral"
          strokeWidth="9"
          d={[60, 330, 420, 720, 1230, 1320, 1540]
            .map(x => coral(x, at(c, x) + 16, 26 + r() * 16, (r() - 0.5) * 0.2, 4))
            .join('')}
        />
        <path className="lit" d={[fish(560, 560, 1.4), fish(620, 600, 1.1), fish(530, 622, 0.9)].join('')} />
      </>,
    ];
  },
  // One lamp against the whole sea.
  storm: r => {
    const bank = (y: number, lo: number, hi: number, count: number) =>
      `M-20-20H1620V${y}H-20z${Array.from({ length: count }, (_, i) => disc((i + r()) * (W / count), y + (r() - 0.6) * 40, lo + r() * (hi - lo))).join('')}`;
    const cliff = [
      [770, 910],
      [792, 838],
      [828, 812],
      [842, 744],
      [890, 716],
      [902, 664],
      [960, 640],
      [1130, 632],
      [1190, 650],
      [1260, 616],
      [1400, 628],
      [1620, 590],
      [1620, 910],
    ];
    const sea = (y: number, step: number, s: number) => {
      let [x, d, foam] = [-60 - r() * step, '', ''];
      d = `M-80 920V${y}L${n(x)} ${y}`;
      while (x < W + 60) {
        const k = s * (0.75 + r() * 0.5);
        d += `Q${n(x + step * 0.42)} ${n(y - 6 * k)} ${n(x + step * 0.6)} ${n(y - 44 * k)}Q${n(x + step * 0.92)} ${n(y - 62 * k)} ${n(x + step * 0.98)} ${n(y - 22 * k)}Q${n(x + step * 0.8)} ${n(y - 40 * k)} ${n(x + step * 0.78)} ${n(y - 14 * k)}Q${n(x + step * 0.86)} ${n(y + 4)} ${n(x + step)} ${y}`;
        foam += `M${n(x + step * 0.5)} ${n(y - 18 * k)}Q${n(x + step * 0.64)} ${n(y - 58 * k)} ${n(x + step * 0.92)} ${n(y - 46 * k)}`;
        x += step;
      }
      return { d: `${d}V920z`, foam };
    };
    const [s1, s2, s3] = [sea(746, 150, 0.6), sea(812, 210, 0.95), sea(872, 280, 1.2)];
    const [lx, ly] = [1010, 640];
    return [
      <>
        <ellipse className="halo" cx="640" cy="330" rx="300" ry="190" />
        <path className="lit" d="M668 190l-62 158 44-10-50 122 40-8-34 108 104-150-42 8 58-104-44 8 34-132z" />
        <path className="lit dim" d="M606 348l-60 62 26 0-40 70 66-86-24 2zM660 402l62 46-10 8 52 64-74-54 12-8z" />
        <path className="far" d={bank(150, 60, 120, 17)} />
        <path className="far" d="M-20 690H1620V920H-20z" />
      </>,
      <>
        <path className="shaft" d={`M${lx} ${ly - 226}L-20 230V420zM${lx} ${ly - 226}L1620 330V470z`} />
        <path className="mid" d={bank(70, 50, 100, 14)} />
        <path className="mid" d={s1.d} />
        <path className="foam" d={s1.foam} />
        <path className="mid" d={`M${cliff.map(p => p.join(' ')).join('L')}z`} />
        <path
          className="mid"
          d={`M${lx - 34} ${ly + 8}L${lx - 21} ${ly - 200}h42L${lx + 34} ${ly + 8}zM${lx - 32} ${ly - 208}h64v10h-64zM${lx - 24} ${ly - 246}L${lx} ${ly - 276}l24 30zM${lx + 60} ${ly + 6}v-44l34-24 34 24v44z`}
        />
        <path className="lit" d={`M${lx - 15} ${ly - 244}h30v34h-30zM${lx + 86} ${ly - 24}h14v16h-14z`} />
      </>,
      <>
        <path className="near" d={s2.d} />
        <path className="foam" d={s2.foam} />
        <path className="near" d={s3.d} />
        <path className="foam" d={s3.foam} />
      </>,
    ];
  },
  // The painters gave the king his own night, with every star in its place.
  lapis: r => {
    const star = (x: number, y: number, s: number) =>
      `M${Array.from({ length: 10 }, (_, i) => {
        const [g, q] = [(i * Math.PI) / 5, i % 2 ? s * 0.36 : s];
        return `${n(x + Math.sin(g) * q)} ${n(y - Math.cos(g) * q)}`;
      }).join('L')}z`;
    const [b, c] = [heights(r, 792, 60, 0.42), heights(r, 862, 40, 0.4)];
    const pyramid = (x: number, y: number, w: number) => ({
      lit: `M${x} ${n(y - w * 0.62)}L${n(x + w * 0.1)} ${y}H${n(x - w / 2)}z`,
      cold: `M${x} ${n(y - w * 0.62)}L${n(x + w * 0.1)} ${y}H${n(x + w / 2)}z`,
    });
    const tombs = [pyramid(1290, 780, 330), pyramid(860, 790, 620), pyramid(420, 780, 260)];
    const jackal =
      'M0 0V-14Q14-44 62-46L138-48Q152-56 157-78L160-98 155-128 167-108 174-130 179-104Q192-95 216-88L214-79Q194-77 187-72 184-40 190-13L216-11V0zM-26 0H242V16H-26zM-14 16H230V66H-14z';
    const palm = (x: number, y: number, h: number) =>
      `M${x - 5} ${y}Q${x + 14} ${n(y - h * 0.5)} ${x + 4} ${n(y - h)}h8Q${x + 24} ${n(y - h * 0.5)} ${x + 7} ${y}z` +
      [-2.5, -1.9, -1.2, -0.5, 0.2, 0.7]
        .map(g => {
          const [dx, dy] = [Math.cos(g) * h * 0.5, Math.sin(g) * h * 0.26];
          return `M${x + 8} ${n(y - h)}q${n(dx * 0.5)} ${n(dy - 26)} ${n(dx)} ${n(dy + 14)}q${n(-dx * 0.44)} ${n(-22 - dy * 0.3)} ${n(-dx)} ${n(-dy - 14)}z`;
        })
        .join('');
    return [
      <>
        <circle className="halo" cx="860" cy="330" r="280" />
        <path
          className="gild"
          opacity="0.55"
          d={Array.from({ length: 7 }, (_, j) =>
            Array.from({ length: 23 }, (_, i) => star(30 + i * 72 + (j % 2) * 36, 34 + j * 58, 9)).join(''),
          ).join('')}
        />
        <circle className="planet" cx="860" cy="300" r="74" />
        {tombs.map((t, i) => (
          <g key={i}>
            <path className="far" d={t.cold} />
            <path className="far snow" d={t.lit} />
          </g>
        ))}
        <path className="far" d="M-20 778H1620V920H-20z" />
      </>,
      <>
        <path className="mid" d={ground(b)} />
        <path
          className="mid"
          d={`M1108 ${at(b, 1120) + 20}l8-330 14-26 14 26 8 330zM612 ${at(b, 620) + 20}l6-260 12-22 12 22 6 260z`}
        />
        <path className="gild" d={`M1116 ${at(b, 1120) - 310}l14-26 14 26zM618 ${at(b, 620) - 240}l12-22 12 22z`} />
      </>,
      <>
        <path className="near" d={ground(c)} />
        <path className="near" d={[60, 150, 1420, 1500].map(x => palm(x, at(c, x) + 14, 150 + r() * 90)).join('')} />
        <path className="near" transform={`translate(700 ${n(at(c, 800) - 56)})`} d={jackal} />
        <path
          className="lit"
          transform={`translate(700 ${n(at(c, 800) - 56)})`}
          d="M182-97l9 4-10 2zM150-66l28-4 1 6-30 5z"
        />
      </>,
    ];
  },
  // Nobody remembers who raised the stones. The lights do.
  aurora: r => {
    const far = [40, 260, 470, 700, 930, 1130, 1370, 1570].map(x =>
      peak(r, x + r() * 40, 770, 300 + r() * 130, 170 + r() * 190),
    );
    const c = heights(r, 840, 40, 0.42);
    const stones = [
      [560, 26, 100],
      [640, 32, 150],
      [735, 36, 186],
      [850, 40, 214],
      [968, 36, 178],
      [1062, 32, 150],
      [1140, 26, 96],
    ];
    const RUNES = [
      'M0-14V14M0-14L10-6 0 2',
      'M-7-14V14M-7-4L7-12M-7 6L7-2',
      'M0-14V14M-8-8L8 4',
      'M-8-14L8 14M8-14L-8 14',
      'M-7 14V-14L7-2V14',
      'M0-14L-9 0 0 14 9 0z',
      'M-6-14V14M-6-12L7-4-6 3',
    ];
    return [
      <>
        <ellipse className="halo" cx="760" cy="300" rx="560" ry="120" />
        {far.map((p, i) => (
          <g key={i}>
            <path className="far" d={p.cold} />
            <path className="far snow" d={p.lit} />
          </g>
        ))}
        <path className="far" d="M-20 768H1620V920H-20z" />
      </>,
      <>
        <path className="mid" d="M-20 806Q800 760 1620 806V920H-20z" />
        <path
          className="mid"
          d={
            stones
              .map(
                ([x, w, h]) =>
                  `M${x - w} 836L${n(x - w * 0.8)} ${n(832 - h * 0.9)}Q${n(x - w * 0.3)} ${832 - h - 10} ${n(x + w * 0.5)} ${832 - h}L${n(x + w * 0.86)} ${n(832 - h * 0.8)} ${x + w} 836z`,
              )
              .join('') + 'M700 652l280-14 14 26-300 16z'
          }
        />
        {stones.map(([x, , h], i) => (
          <path key={x} className="rune" transform={`translate(${x} ${n(832 - h * 0.52)})`} d={RUNES[i]} />
        ))}
      </>,
      <path
        className="near"
        d={ground(c) + pines(r, c, 20, 90, 210, 0, 470) + pines(r, c, 20, 90, 210, 1210, W) + pines(r, c, 8, 30, 60)}
      />,
    ];
  },
  // It is asleep. Probably.
  hoard: r => {
    const pillar = (x: number, w: number) =>
      `M${x - w} -20V60L${n(x - w * 0.62)} 120V800H${n(x + w * 0.62)}V120L${x + w} 60V-20z`;
    const heap = (y: number, peaks: [number, number, number][]) =>
      Array.from({ length: 81 }, (_, i) => {
        const x = (i * W) / 80;
        return (
          y -
          peaks.reduce((m, [px, pw, ph]) => Math.max(m, ph * Math.exp(-(((x - px) / pw) ** 2))), 0) +
          (r() - 0.5) * 7
        );
      });
    const back = heap(800, [
      [830, 330, 120],
      [1380, 220, 90],
      [180, 200, 70],
    ]);
    const front = heap(872, [
      [380, 210, 92],
      [1240, 240, 110],
      [820, 130, 26],
    ]);
    const coins = (p: number[], count: number, lo: number, hi: number, deep: number) =>
      Array.from({ length: count }, () => {
        const [x, w] = [r() * W, lo + r() * (hi - lo)];
        const y = at(p, x) + 3 + r() * r() * deep;
        return `M${n(x - w)} ${n(y)}a${n(w)} ${n(w * 0.42)} 0 1 1 ${n(w * 2)} 0a${n(w)} ${n(w * 0.42)} 0 1 1 ${n(-w * 2)} 0z`;
      }).join('');
    const dragon =
      'M12-34L44-58Q66-74 96-78L112-90 118-80 176-122 152-82 206-104 170-66Q214-58 246-92 286-150 356-168L340-226 372-196Q386-262 452-318L446-280Q528-262 596-176L604-196 622-150 640-164 650-124 670-132 678-98Q716-62 772-50 838-40 876-74L870-104 912-96 894-60Q850-6 760-6L700 40H190Q150 0 104-16L64-14 34-10Q10-16 12-34z';
    return [
      <>
        <ellipse className="halo" cx="820" cy="720" rx="620" ry="200" />
        <path className="far" d={[120, 420, 1230, 1530].map(x => pillar(x, 74)).join('')} />
        <path className="far" d="M-20-20H1620V70Q1230 10 1080 60 820 200 560 60 420 10-20 70z" />
      </>,
      <>
        <path className="mid" transform="translate(420 708)" d={dragon} />
        <path
          className="line"
          transform="translate(420 708)"
          d="M446-280Q440-190 402-120M446-280Q492-200 492-110M446-280Q556-210 578-120"
        />
        <path className="lit" transform="translate(420 708)" d="M84-60q12-12 26-6-10 10-26 6z" />
        <path className="ore" d={ground(back)} />
        <path className="gild" opacity="0.7" d={coins(back, 420, 5, 9, 70)} />
      </>,
      <>
        <path
          className="near"
          d="M352 800l-30-140-24 5-3-10 24-5-6-30q8-10 14-4l8 30 24-5 3 10-24 5 34 140zM1286 772l24-130-18-4 2-8 18 4 5-24q8-6 12 2l-5 24 18 4-2 8-18-4-22 130z"
        />
        <path className="ore deep" d={ground(front)} />
        <path className="gild" d={coins(front, 520, 7, 13, 60)} />
        <path
          className="bloom"
          d={Array.from({ length: 9 }, () => {
            const x = r() * W;
            const y = at(front, x) + 6;
            return `M${n(x - 11)} ${n(y)}l6-9h10l6 9-11 13z`;
          }).join('')}
        />
      </>,
    ];
  },
  // ---- pastel ----
  // Somebody built it higher than the weather.
  clouds: r => {
    const bank = (y: number, lo: number, hi: number, count: number) =>
      `M-20 ${y}H1620V920H-20z${Array.from({ length: count }, (_, i) => disc((i + r()) * (W / count), y + 12 + (r() - 0.5) * 34, lo + r() * (hi - lo))).join('')}`;
    const puff = (x: number, y: number, s: number) =>
      `M${n(x - 92 * s)} ${y}a${n(27 * s)} ${n(27 * s)} 0 0 1 ${n(20 * s)} ${n(-49 * s)}a${n(48 * s)} ${n(48 * s)} 0 0 1 ${n(88 * s)} ${n(-21 * s)}a${n(35 * s)} ${n(35 * s)} 0 0 1 ${n(58 * s)} ${n(24 * s)}a${n(24 * s)} ${n(24 * s)} 0 0 1 ${n(8 * s)} ${n(46 * s)}z`;
    const [x, y] = [960, 690];
    const towers: [number, number, number][] = [
      [x - 168, 34, 150],
      [x - 96, 46, 236],
      [x, 66, 330],
      [x + 92, 42, 262],
      [x + 160, 34, 176],
    ];
    return [
      <>
        <circle className="halo" cx="420" cy="300" r="240" />
        {[0, 1, 2, 3, 4].map(i => (
          <path
            key={i}
            className={`arc a${i}`}
            d={`M${330 + i * 24} 900A${620 - i * 24} ${620 - i * 24} 0 0 1 ${1570 - i * 24} 900`}
          />
        ))}
        <path className="far" d={puff(250, 330, 1.5) + puff(1380, 250, 1.1) + puff(690, 190, 0.7)} />
        <path className="far" d={bank(730, 50, 110, 16)} />
      </>,
      <>
        <path
          className="mid"
          d={
            towers.map(([tx, w, h]) => `M${tx - w / 2} ${y + 60}V${y - h}h${w}V${y + 60}z`).join('') +
            `M${x - 190} ${y + 60}V${y - 84}h16v-14h20v14h24v-14h20v14h24v-14h20v14h24v-14h20v14h24v-14h20v14h24v-14h20v14h24v-14h20v14h24v-14h20v14h36V${y + 60}z`
          }
        />
        {towers.map(([tx, w, h]) => (
          <path
            key={tx}
            className="bloom deep"
            d={`M${n(tx - w * 0.68)} ${y - h}Q${n(tx - w * 0.12)} ${n(y - h - w * 0.7)} ${tx} ${n(y - h - w * 2)}Q${n(tx + w * 0.12)} ${n(y - h - w * 0.7)} ${n(tx + w * 0.68)} ${y - h}z`}
          />
        ))}
        <path
          className="lit"
          d={
            towers.map(([tx, w, h]) => `M${tx} ${n(y - h - w * 2)}v-26l24 8-24 8z`).join('') +
            towers.map(([tx, , h]) => `M${tx - 6} ${y - h + 62}v-22q6-12 12 0v22z`).join('') +
            `M${x - 22} ${y + 40}v-54q22-32 44 0v54z`
          }
        />
        <path className="far" d={puff(x - 190, y + 56, 1.3) + puff(x + 200, y + 60, 1.2) + puff(x + 10, y + 70, 1.1)} />
      </>,
      <>
        <path className="far" d={bank(800, 50, 96, 15)} />
        <path className="near" d={bank(866, 40, 84, 17)} />
      </>,
    ];
  },
  // The last mile before home, in July.
  lavender: r => {
    const [a, b] = [heights(r, 560, 90, 0.42), heights(r, 610, 44, 0.4)];
    const [vx, vy] = [860, 628];
    // Rows run to one point on the horizon; each is a line of tufts that grow as they come nearer.
    const rows = Array.from({ length: 23 }, (_, i) => (i - 11) * 190 + 40);
    const row = (foot: number) =>
      `M${n(vx + (foot - 40) * 0.05)} ${vy}L${foot + 58} 930H${foot - 58}z` +
      Array.from({ length: 17 }, (_, k) => {
        const t = ((k + 1) / 17) ** 1.9;
        return disc(vx + (foot - 40) * 0.05 + (foot - vx - (foot - 40) * 0.05) * t, vy + 302 * t, 3 + 58 * t);
      }).join('');
    const cypress = (x: number, y: number, h: number) =>
      `M${n(x)} ${n(y - h)}Q${n(x + h * 0.17)} ${n(y - h * 0.34)} ${n(x + h * 0.07)} ${n(y)}h${n(-h * 0.14)}Q${n(x - h * 0.17)} ${n(y - h * 0.34)} ${n(x)} ${n(y - h)}z`;
    const [mx, my] = [1180, at(b, 1180) + 12];
    return [
      <>
        <circle className="halo" cx="560" cy="380" r="260" />
        <circle className="planet" cx="560" cy="400" r="96" />
        <path className="far" d={ground(a)} />
      </>,
      <>
        <path className="mid" d={ground(b)} />
        <path
          className="mid"
          d={[250, 292, 330, 1420, 1462].map(x => cypress(x, at(b, x) + 10, 90 + r() * 70)).join('')}
        />
        <path className="lit" d={`M${mx - 40} ${n(my)}L${mx - 26} ${n(my - 150)}h52L${mx + 40} ${n(my)}z`} />
        <path className="bloom deep" d={`M${mx - 36} ${n(my - 146)}Q${mx} ${n(my - 206)} ${mx + 36} ${n(my - 146)}z`} />
        {[22, 112, 202, 292].map(g => (
          <path
            key={g}
            className="near"
            transform={`translate(${mx - 6} ${n(my - 156)}) rotate(${g})`}
            d="M-3 0V-128H3V0zM5-26V-124H28V-26z"
          />
        ))}
        <path className="near" d={`M${mx - 9} ${n(my)}v-34q9-14 18 0v34z`} />
      </>,
      <>
        <path className="mid" d="M-20 628H1620V920H-20z" />
        {rows.map((f, i) => (
          <path key={f} className={i % 2 ? 'near' : 'bloom'} d={row(f)} />
        ))}
      </>,
    ];
  },
  // Knock first. The kettle is always on.
  toadstool: r => {
    const [a, b, c] = [heights(r, 600, 150, 0.4), heights(r, 750, 70, 0.4), heights(r, 850, 36, 0.4)];
    const house = (x: number, y: number, s: number) => ({
      x,
      s,
      stem: `M${n(x - 56 * s)} ${y}Q${n(x - 34 * s)} ${n(y - 90 * s)} ${n(x - 46 * s)} ${n(y - 176 * s)}H${n(x + 46 * s)}Q${n(x + 34 * s)} ${n(y - 90 * s)} ${n(x + 56 * s)} ${y}z`,
      cap: `M${n(x - 158 * s)} ${n(y - 168 * s)}C${n(x - 150 * s)} ${n(y - 330 * s)} ${n(x + 150 * s)} ${n(y - 330 * s)} ${n(x + 158 * s)} ${n(y - 168 * s)}Q${x} ${n(y - 132 * s)} ${n(x - 158 * s)} ${n(y - 168 * s)}z`,
      spots:
        disc(x - 84 * s, y - 214 * s, 20 * s) +
        disc(x - 20 * s, y - 252 * s, 24 * s) +
        disc(x + 52 * s, y - 206 * s, 18 * s) +
        disc(x + 98 * s, y - 226 * s, 14 * s) +
        disc(x + 6 * s, y - 188 * s, 12 * s),
      door: `M${n(x - 18 * s)} ${y}v${n(-52 * s)}a${n(18 * s)} ${n(18 * s)} 0 0 1 ${n(36 * s)} 0v${n(52 * s)}z`,
      pane: disc(x, y - 112 * s, 15 * s),
    });
    const homes = [house(1130, 826, 1.12), house(520, 836, 0.8), house(1400, 846, 0.62)];
    const small = Array.from({ length: 13 }, () => r() * W).map(x => ({ x, y: at(c, x) + 8, s: 0.09 + r() * 0.1 }));
    return [
      <>
        <circle className="halo" cx="820" cy="280" r="260" />
        <path className="far" d={ground(a)} />
      </>,
      <>
        <path className="mid" d={ground(b)} />
        <path className="line" d="M1206 540q-16-26 4-48t0-50q-18-26 6-50" strokeWidth="7" />
        <path className="lit" d="M1190 602v-62h30v72z" />
        {homes.map(h => (
          <g key={h.x}>
            <path className="lit" d={h.stem} />
            <path className="bloom" d={h.cap} />
            <path className="lit" d={h.spots} />
            <path className="near" d={h.door} />
            <path className="near" d={h.pane} />
          </g>
        ))}
      </>,
      <>
        <path className="near" d={ground(c)} />
        {small.map(m => {
          const h = house(m.x, m.y, m.s);
          return (
            <g key={m.x}>
              <path className="lit" d={h.stem} />
              <path className="bloom" d={h.cap} />
            </g>
          );
        })}
      </>,
    ];
  },
  // Dark, and nothing in it means you any harm.
  lullaby: r => {
    const star = (x: number, y: number, s: number) =>
      `M${Array.from({ length: 10 }, (_, i) => {
        const [g, q] = [(i * Math.PI) / 5, i % 2 ? s * 0.5 : s];
        return `${n(x + Math.sin(g) * q)} ${n(y - Math.cos(g) * q)}`;
      }).join('L')}z`;
    const hung = [170, 330, 470, 640, 1130, 1260, 1400, 1530].map((x, i) => ({
      x,
      y: 120 + ((i * 97) % 210),
      s: 15 + ((i * 5) % 11),
    }));
    const bank = (y: number, lo: number, hi: number, count: number) =>
      `M-20 ${y}H1620V920H-20z${Array.from({ length: count }, (_, i) => disc((i + r()) * (W / count), y + 12 + (r() - 0.5) * 30, lo + r() * (hi - lo))).join('')}`;
    return [
      <>
        <circle className="halo" cx="880" cy="300" r="250" />
        <path className="planet" d="M930 118a190 190 0 1 0 128 300a214 214 0 0 1-128-300z" />
        <path className="line" d={hung.map(h => `M${h.x}-10V${h.y - h.s}`).join('')} />
        {hung.map((h, i) => (
          <path key={h.x} className={`glass g${i % 5}`} d={star(h.x, h.y, h.s)} />
        ))}
        <path className="far" d={bank(700, 60, 120, 14)} />
      </>,
      <>
        {/* a small ship that sails on clouds */}
        <g transform="translate(980 712)">
          <path
            className="near"
            d="M-190-50Q-60-14 120-40L196-84 176 20Q20 70-130 30zM-62-40V-300h9v260zM52-40V-256h8v216z"
          />
          <path className="bloom" d="M-50-290Q56-214-50-128V-290zM-68-276Q-176-196-68-112zM64-246Q150-186 64-110z" />
          <path className="lit" d="M-58-330l46 14-46 14zM56-286l36 11-36 11z" />
          <path
            className="gild"
            d="M-92-4a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM-32 2a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM28 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM88-10a8 8 0 1 0 16 0a8 8 0 1 0-16 0z"
          />
        </g>
        <path className="mid" d={bank(778, 50, 100, 15)} />
      </>,
      <path className="near" d={bank(858, 40, 84, 17)} />,
    ];
  },
  // ---- high contrast ----
  // Everything under it is only a shape.
  bloodmoon: r => {
    const [b, c] = [heights(r, 776, 60, 0.5), heights(r, 846, 40, 0.45)];
    const limbs: string[][] = [[], [], [], [], [], [], []];
    const grow = (x: number, y: number, len: number, g: number, d: number) => {
      const [x2, y2] = [x + Math.sin(g) * len, y - Math.cos(g) * len];
      const k = (r() - 0.5) * len * 0.3;
      limbs[d].push(`M${n(x)} ${n(y)}Q${n((x + x2) / 2 + k)} ${n((y + y2) / 2)} ${n(x2)} ${n(y2)}`);
      if (d === 6) return;
      const fork = d < 2 || r() > 0.55 ? 3 : 2;
      for (let i = 0; i < fork; i++)
        grow(
          x2,
          y2,
          len * (0.66 + r() * 0.2),
          g + (i - (fork - 1) / 2) * (0.62 + r() * 0.3) + (r() - 0.5) * 0.2,
          d + 1,
        );
    };
    grow(640, 850, 150, 0.1, 0);
    const raven = (x: number, y: number, s: number) =>
      `M${n(x)} ${n(y)}q${n(-14 * s)} ${n(-18 * s)} ${n(-46 * s)} ${n(-16 * s)}q${n(20 * s)} ${n(4 * s)} ${n(34 * s)} ${n(24 * s)}l${n(-14 * s)} ${n(12 * s)}l${n(24 * s)} ${n(-6 * s)}q${n(14 * s)} ${n(4 * s)} ${n(26 * s)} ${n(-4 * s)}q${n(8 * s)} ${n(-26 * s)} ${n(38 * s)} ${n(-30 * s)}q${n(-36 * s)} ${n(-10 * s)} ${n(-50 * s)} ${n(16 * s)}z`;
    const grave = (x: number, w: number, h: number, tilt: number) =>
      `M${x} ${n(at(c, x) + 20)}l${tilt} ${-h}q${n(w / 2)} ${n(-w * 0.7)} ${w} 0l${-tilt} ${h}z`;
    return [
      <>
        <circle className="halo" cx="860" cy="390" r="400" />
        <circle className="planet" cx="860" cy="390" r="300" />
        <path
          className="lit dim"
          d={
            disc(760, 300, 52) +
            disc(960, 260, 30) +
            disc(1000, 470, 66) +
            disc(800, 540, 36) +
            disc(890, 380, 22) +
            disc(690, 430, 26)
          }
        />
        <path className="far" d={ground(b)} />
      </>,
      <>
        {limbs.map((l, i) => (
          <path key={i} className="limb" strokeWidth={[44, 27, 17, 10, 6, 3.6, 2.2][i]} d={l.join('')} />
        ))}
        <path
          className="near"
          d={raven(1090, 220, 1.1) + raven(1180, 300, 0.8) + raven(1010, 150, 0.6) + raven(1290, 200, 0.7)}
        />
      </>,
      <>
        <path
          className="near"
          d={
            ground(c) +
            grave(930, 44, 74, 6) +
            grave(1040, 38, 60, -5) +
            grave(1130, 50, 92, 3) +
            grave(1270, 40, 62, 8) +
            grave(330, 44, 70, -6)
          }
        />
        <path className="near" d={`M1192 ${n(at(c, 1192) + 20)}v-120h-26v-15h26v-30h16v30h26v15h-26v120z`} />
      </>,
    ];
  },
  // The spell went off. Something else did, too.
  spellstorm: r => {
    const [b, c] = [heights(r, 770, 110, 0.6), heights(r, 850, 60, 0.55)];
    const shard = (x: number, y: number, w: number, h: number, lean: number) => ({
      body: `M${n(x - w)} ${n(y)}L${n(x - w * 0.7 + lean)} ${n(y - h * 0.74)}L${n(x + lean * 1.4)} ${n(y - h)}L${n(x + w * 0.8 + lean)} ${n(y - h * 0.66)}L${n(x + w)} ${n(y)}z`,
      edge: `M${n(x + w * 0.1)} ${n(y)}L${n(x + w * 0.1 + lean)} ${n(y - h * 0.62)}L${n(x + lean * 1.4)} ${n(y - h)}M${n(x + w * 0.1 + lean)} ${n(y - h * 0.62)}L${n(x - w * 0.7 + lean)} ${n(y - h * 0.74)}M${n(x + w * 0.1 + lean)} ${n(y - h * 0.62)}L${n(x + w * 0.8 + lean)} ${n(y - h * 0.66)}`,
    });
    const back = [150, 330, 560, 1090, 1330, 1500].map(x =>
      shard(x, 800, 34 + r() * 26, 210 + r() * 210, (r() - 0.5) * 90),
    );
    const front = [40, 240, 450, 1250, 1420, 1580].map(x =>
      shard(x, 890, 36 + r() * 30, 170 + r() * 150, (r() - 0.5) * 80),
    );
    const poly = (k: number, q: number, turn: number, step = 1) =>
      `M${Array.from({ length: k }, (_, i) => {
        const g = ((i * step) / k) * Math.PI * 2 + turn;
        return `${n(830 + Math.sin(g) * q)} ${n(350 - Math.cos(g) * q)}`;
      }).join('L')}z`;
    const ticks = Array.from({ length: 48 }, (_, i) => {
      const g = (i / 48) * Math.PI * 2;
      const q = i % 4 ? 246 : 236;
      return `M${n(830 + Math.sin(g) * q)} ${n(350 - Math.cos(g) * q)}L${n(830 + Math.sin(g) * 258)} ${n(350 - Math.cos(g) * 258)}`;
    }).join('');
    return [
      <>
        <circle className="halo" cx="830" cy="350" r="260" />
        <path className="rune" d={disc(830, 350, 262) + disc(830, 350, 214) + disc(830, 350, 96) + ticks} />
        <path className="rune alt" d={poly(7, 214, 0, 3) + poly(4, 96, 0) + poly(4, 96, Math.PI / 4)} />
        {back.map((s, i) => (
          <g key={i}>
            <path className="far" d={s.body} />
            <path className="rune thin" d={s.edge} />
          </g>
        ))}
      </>,
      <>
        <path
          className="rune alt"
          d="M830 446l-26 96 38-10-30 104 26-8-20 130M832 540l64 48-8 14 46 60M812 640l-58 40 6 14-34 38"
        />
        <path className="mid" d={ground(b)} />
      </>,
      <>
        {front.map((s, i) => (
          <g key={i}>
            <path className="near" d={s.body} />
            <path className="rune alt thin" d={s.edge} />
          </g>
        ))}
        <path className="near" d={ground(c)} />
      </>,
    ];
  },
  // Outside it is night. In here it is never quite.
  cathedral: r => {
    const [cx, cy] = [800, 330];
    const ring = (count: number, q: number, w: number, h: number, off = 0) =>
      Array.from({ length: count }, (_, i) => (
        <path
          key={i}
          className={`glass g${(i + off) % 5}`}
          transform={`translate(${cx} ${cy}) rotate(${(i * 360) / count})`}
          d={`M0 ${-q}Q${-w} ${n(-q - h * 0.5)} ${n(-w * 0.8)} ${n(-q - h * 0.76)}Q0 ${n(-q - h * 1.18)} ${n(w * 0.8)} ${n(-q - h * 0.76)}Q${w} ${n(-q - h * 0.5)} 0 ${-q}z`}
        />
      ));
    const lancet = (x: number, k: number) => {
      const cells = [];
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 2; j++)
          cells.push(
            <path
              key={`${i}-${j}`}
              className={`glass g${(i * 2 + j * 3 + k) % 5}`}
              d={`M${x - 44 + j * 46} ${300 + i * 62 - (i ? 0 : j ? 0 : 0)}h42v56h-42z`}
            />,
          );
      return (
        <g key={x}>
          {cells}
          <path
            className={`glass g${k % 5}`}
            d={`M${x - 44} 292Q${x - 40} 214 ${x - 3} 176V292zM${x + 44} 292Q${x + 40} 214 ${x + 3} 176V292z`}
          />
        </g>
      );
    };
    const pillar = (x: number, w: number) =>
      `M${x - w} 920V150Q${x - w} 40 ${x - w * 3.4} -20H${x + w * 3.4}Q${x + w} 40 ${x + w} 150V920z`;
    return [
      <>
        <path className="far" d="M-20-20H1620V920H-20z" />
        <circle className="halo" cx={cx} cy={cy} r="300" />
        <circle className="near" cx={cx} cy={cy} r="272" />
        {ring(16, 170, 47, 84)}
        {ring(8, 64, 54, 88, 2)}
        <circle className="glass g0" cx={cx} cy={cy} r="50" />
        <path className="ring lead" d={disc(cx, cy, 266) + disc(cx, cy, 164) + disc(cx, cy, 58)} />
        {[250, 390, 1210, 1350].map((x, i) => lancet(x, i * 2 + 1))}
      </>,
      <>
        <path className="shaft s0" d="M640 420L280 920H640L800 500z" />
        <path className="shaft s1" d="M800 500L640 920H980L880 480z" />
        <path className="shaft s2" d="M880 480L980 920H1340L960 420z" />
        <path className="mid" d={pillar(70, 34) + pillar(502, 24) + pillar(1098, 24) + pillar(1530, 34)} />
      </>,
      <>
        <path
          className="near"
          d={`M-20 850H1620V920H-20z${[180, 330, 480, 1000, 1150, 1300, 1450].map(x => `M${x} 860v-66q0-12 12-12h84q12 0 12 12v66z`).join('')}`}
        />
        <path
          className="near"
          d={[700, 740, 780, 820, 860, 900].map((x, i) => `M${x - 5} 860v${-44 - ((i * 23) % 38)}h10v90z`).join('')}
        />
        <path
          className="gild"
          d={[700, 740, 780, 820, 860, 900]
            .map((x, i) => `M${x} ${792 - ((i * 23) % 38)}q12 16 0 22-12-6 0-22z`)
            .join('')}
        />
        <path className="line" d={`M0 ${n(850)}H1600`} opacity={0.4 + r() * 0.01} />
      </>,
    ];
  },
  // One block, one knife, two inks.
  woodcut: r => {
    const [cx, cy] = [850, 400];
    const rays = Array.from({ length: 56 }, (_, i) => {
      const [g, w] = [(i / 56) * Math.PI * 2, i % 2 ? 0.022 : 0.036];
      const [q0, q1] = [i % 2 ? 196 : 176, i % 2 ? 420 + r() * 120 : 1300];
      const pt = (q: number, d: number) => `${n(cx + Math.sin(g + d) * q)} ${n(cy - Math.cos(g + d) * q)}`;
      return `M${pt(q0, -w * 0.4)}L${pt(q1, -w)}L${pt(q1, w)}L${pt(q0, w * 0.4)}z`;
    }).join('');
    const crags = [60, 300, 520, 1120, 1330, 1540].map(x => {
      const [w, h] = [330 + r() * 120, 190 + r() * 170];
      const y = 800;
      // cut along the slope: strokes that thin out towards the light
      const cuts = Array.from({ length: 15 }, (_, i) => {
        const k = (i + 1) / 16;
        const [sx, sy] = [x + w * 0.5 * k, y - h * (1 - k)];
        const len = w * 0.3 * k * (0.7 + r() * 0.4);
        return `M${n(sx)} ${n(sy)}L${n(sx - len)} ${n(sy + len * 0.62)}l${n(len * 0.98)} ${n(-len * 0.3)}z`;
      }).join('');
      return { x, body: `M${x} ${n(y - h)}L${n(x + w / 2)} ${y}H${n(x - w / 2)}z`, cuts };
    });
    const c = heights(r, 842, 46, 0.45);
    const furrow = Array.from({ length: 60 }, () => {
      const x = r() * W;
      const y = at(c, x) + 14 + r() * 60;
      return `M${n(x)} ${n(y)}q${n(20 + r() * 40)}-7 ${n(60 + r() * 60)} 0q${n(-30)} 5 ${n(-60)} 0z`;
    }).join('');
    const dragon =
      'M0 40L30 26 40 4 48 24Q74 30 94 48 106 54 114 48L92-14Q98-70 158-112L170-82Q196-98 232-92 214-66 222-44 246-50 268-34 232-20 210 10 194 34 180 50 214 54 242 82 264 104 290 94 310 84 300 62L322 76 334 54 340 86Q324 118 286 118 244 120 214 96 190 80 170 88L180 116 164 106 156 122 146 92Q120 96 96 78 78 62 50 54L34 62 26 50 6 52z';
    return [
      <>
        <path className="near" d={rays} />
        <circle className="lit" cx={cx} cy={cy} r="158" />
        {crags.map(k => (
          <g key={k.x}>
            <path className="paper cut" d={k.body} />
            <path className="near" d={k.cuts} />
          </g>
        ))}
      </>,
      <>
        <path className="near" transform="translate(690 392) scale(0.94)" d={dragon} />
        <path className="paper cut" d="M-20 800Q400 744 800 792T1620 780V920H-20z" />
        <path
          className="near"
          d={
            tower(1010, 800, 40, 150, 'spire') +
            tower(1066, 800, 62, 110, 'crenel') +
            tower(1130, 800, 46, 200, 'spire') +
            tower(1180, 800, 34, 104, 'crenel')
          }
        />
        <path className="paper" d={windows(r, 1066, 800, 60, 100, 3) + windows(r, 1130, 800, 44, 180, 3)} />
      </>,
      <>
        <path className="near" d={ground(c) + pines(r, c, 15, 110, 250, 0, 520) + pines(r, c, 13, 110, 250, 1260, W)} />
        <path className="paper" d={furrow} />
      </>,
    ];
  },
  // The place is the cover itself: hide, blind tooling, gilt, and iron where it would wear.
  tome: () => {
    const [l, t, w, h] = [330, 60, 940, 780];
    const box = (o: number) =>
      `M${l + o + 30} ${t + o}H${l + w - o - 30}q0 30 30 30V${t + h - o - 30}q-30 0-30 30H${l + o + 30}q0-30-30-30V${t + o + 30}q30 0 30-30z`;
    // a net of diamonds, pressed without gold
    const cells = (f: (x: number, y: number) => string) =>
      Array.from({ length: 48 }, (_, i) => f(l + 85 + (i % 8) * 110, t + 115 + Math.floor(i / 8) * 110)).join('');
    const net = cells((x, y) => `M${x} ${y - 55}l55 55-55 55-55-55z`);
    const buds = cells((x, y) => `M${x} ${y - 13}q3 10 13 13-10 3-13 13-3-10-13-13 10-3 13-13z`);
    const [cx, cy] = [800, 520];
    const petal = (g: number, a: number, b: number, q: number) => {
      const p = (k: number, d: number) => `${n(cx + Math.sin(g + d) * k)} ${n(cy - Math.cos(g + d) * k)}`;
      return `M${p(a, 0)}Q${p((a + b) / 2, q)} ${p(b, 0)}Q${p((a + b) / 2, -q)} ${p(a, 0)}z`;
    };
    const turn = (k: number, f: (g: number) => string) =>
      Array.from({ length: k }, (_, i) => f((i * Math.PI * 2) / k)).join('');
    const hex = (k: number) =>
      Array.from({ length: 6 }, (_, i) => [
        n(cx + Math.sin((i * Math.PI) / 3) * k),
        n(cy - Math.cos((i * Math.PI) / 3) * k),
      ]);
    const [o, f] = [hex(98), [0, 2, 4].map(i => hex(56)[i])];
    // the die: its nearest face, and what runs from it to the rim
    const die =
      `M${o.map(p => p.join(' ')).join('L')}zM${f.map(p => p.join(' ')).join('L')}z` +
      f
        .map((p, i) => [2 * i + 5, 2 * i, 2 * i + 1].map(k => `M${p.join(' ')}L${o[k % 6].join(' ')}`).join(''))
        .join('');
    const corner =
      'M0 0H190Q176 26 146 28 156 58 128 66 112 74 98 62 104 92 78 100 88 112 74 128 66 156 28 146 26 176 0 190z';
    const spots = [
      [l - 26, t - 26, 1, 1],
      [l + w + 26, t - 26, -1, 1],
      [l - 26, t + h + 26, 1, -1],
      [l + w + 26, t + h + 26, -1, -1],
    ];
    return [
      <>
        <path className="far" d={box(0) + box(-22)} fillRule="evenodd" />
        <path className="tooled blind" d={net} />
        <path className="tooled" d={box(0) + box(12)} />
        <path className="tooled wide" d={box(-22)} />
        <path className="gild leaf" d={buds} />
      </>,
      <>
        <circle className="mid" cx={cx} cy={cy} r="236" />
        <path className="tooled wide" d={disc(cx, cy, 236) + disc(cx, cy, 134)} />
        <path className="tooled" d={disc(cx, cy, 224) + disc(cx, cy, 146) + die} />
        <path className="gild leaf" d={turn(12, g => petal(g, 150, 218, 0.17))} />
        <path className="tooled" d={turn(12, g => petal(g + Math.PI / 12, 152, 208, 0.13))} />
      </>,
      <>
        {[180, 1420].map(x => (
          <g key={x}>
            <path className="near" d={`M${x - 46}-20h92V920h-92z`} />
            <path className="seam" d={`M${x - 36}-20V920M${x + 36}-20V920`} />
            <path
              className="brass"
              fillRule="evenodd"
              d={`M${x - 62} 560h124v112h-124zM${x - 42} 580v72h84v-72zM${x - 7} 566h14v66h-14z`}
            />
          </g>
        ))}
        {spots.map(([x, y, a, b]) => (
          <g key={`${x} ${y}`} transform={`translate(${x} ${y}) scale(${a} ${b})`}>
            <path className="brass" d={corner} />
            <path className="etch" d="M14 14H150Q128 40 108 40 118 70 88 74 70 88 74 88 70 118 40 108 40 128 14 150z" />
            <path className="etch dot" d={disc(26, 26, 6) + disc(128, 24, 5) + disc(24, 128, 5) + disc(72, 72, 5)} />
          </g>
        ))}
      </>,
    ];
  },
  // Open where somebody stopped reading, with one leaf still coming down.
  grimoire: r => {
    // half of a spread, bowed up beside the fold: s = which side, w = how wide, t and b = its top and bottom
    const leaf = (s: number, w: number, t: number, b: number) => {
      const p = (k: number, y: number) => `${n(800 + s * k)} ${n(y)}`;
      return (
        `M${p(0, t + 40)}C${p(34, t + 8)} ${p(100, t)} ${p(190, t)}C${p(400, t)} ${p(w - 90, t + 22)} ${p(w, t + 14)}` +
        `L${p(w, b + 14)}C${p(w - 90, b + 22)} ${p(400, b)} ${p(190, b)}C${p(100, b)} ${p(34, b + 8)} ${p(0, b + 40)}z`
      );
    };
    const lines = (from: number, to: number, y: number, count: number, step = 27) =>
      Array.from({ length: count }, (_, i) => {
        let d = '';
        const end = i === count - 1 ? from + (to - from) * 0.6 : to;
        for (let x = from; x < end - 14; ) {
          const w = Math.min(end - x, 14 + r() * 52);
          d += `M${n(x)} ${n(y + i * step)}h${n(w)}`;
          x += w + 15;
        }
        return d;
      }).join('');
    // the seal on the left page
    const [cx, cy] = [545, 322];
    const spot = (g: number, k: number) => `${n(cx + Math.sin(g) * k)} ${n(cy - Math.cos(g) * k)}`;
    const star = Array.from({ length: 7 }, (_, i) => spot((i * 3 * Math.PI * 2) / 7, 118)).join('L');
    const signs = Array.from({ length: 21 }, (_, i) => {
      const g = (i * 360) / 21;
      const s = ['M-6 9L0-9 6 9M-4 3h8', 'M0-9V9M-6-3L6 3', 'M-6-8H6L-6 8H6', 'M0-9V9M0-9l7 6-7 4'][i % 4];
      return (
        <path key={i} className="drawn" transform={`translate(${cx} ${cy}) rotate(${n(g)}) translate(0-139)`} d={s} />
      );
    });
    const corner = 'M0 0H150L0 150z';
    return [
      <>
        {/* the cover it lies open on */}
        <path className="near" d="M50 14H1550V912H50z" />
        <path className="far" d="M62 26H1538V912H62z" />
        <path className="tooled" d="M84 48H1516V912H84z" />
        {[
          [62, 26, 1],
          [1538, 26, -1],
        ].map(([x, y, a]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${a} 1)`}>
            <path className="near" d={corner} />
            <path className="tooled" d="M150 0L0 150M138 0L0 138" />
          </g>
        ))}
        <path className="fold" d="M100 60H1500V900H100z" />
      </>,
      <>
        {[6, 5, 4, 3, 2, 1].map(i => (
          <path
            key={i}
            className="page under"
            d={leaf(-1, 648 + i * 7, 46, 800 + i * 9) + leaf(1, 648 + i * 7, 46, 800 + i * 9)}
          />
        ))}
      </>,
      <>
        <path className="page" d={leaf(-1, 648, 42, 800) + leaf(1, 648, 42, 800)} />
        <path className="fold soft" d="M690 90H910V830H690zM152 90h26V800h-26zM1422 90h26V800h-26z" />
        <path className="fold lift" d="M560 80H640V790H560zM1040 80h80V790h-80z" />
        <path
          className="stain"
          d={Array.from({ length: 16 }, () =>
            disc((r() > 0.5 ? 170 : 1090) + r() * 330, 70 + r() * 730, 5 + r() * 20),
          ).join('')}
        />
        {/* left: the seal, and what is said over it */}
        <path className="drawn" d={disc(cx, cy, 160) + disc(cx, cy, 118) + disc(cx, cy, 44) + `M${star}z`} />
        {signs}
        <path className="script red" d={lines(270, 640, 126, 1)} />
        <path className="script" d={lines(200, 700, 540, 9)} />
        {/* right: a chapter begins */}
        <path className="lit" d="M1050 118h76v76h-76z" />
        <path className="gild" d="M1062 182l20-52h12l20 52h-13l-5-14h-17l-5 14zM1083 158h10l-5-15z" />
        <path className="script" d={lines(1146, 1400, 128, 3) + lines(1050, 1400, 209, 8)} />
        <path className="script red" d={lines(1050, 1300, 470, 1)} />
        <path className="script" d={lines(1010, 1400, 512, 11)} />
        {/* the leaf coming down */}
        <path
          className="page turning"
          d="M800 82C816 30 868-2 968-8 950 250 954 560 984 786 890 780 822 800 800 840z"
        />
        <path className="fold" d="M790 80H812V838H790zM950 60h12l14 700h-14z" />
        <path className="fold lift" d="M856 40h40V770h-40z" />
        <path
          className="script slant"
          d={Array.from({ length: 22 }, (_, i) => {
            const y = 88 + i * 29;
            return `M${n(846 + r() * 6)} ${y + 7}q14-6 28-7M${n(886 + r() * 5)} ${y - 1}l${n(18 + r() * 14)}-2`;
          }).join('')}
        />
        <path className="ribbon" d="M791 74h15q-7 260 3 490t-6 296l-10-16-12 13q10-150 3-320T791 74z" />
      </>,
    ];
  },
  // The day of the tournament: everybody has come, and hung up his shield.
  medieval: r => {
    const [a, b, c] = [heights(r, 640, 130, 0.5), heights(r, 716, 50, 0.45), heights(r, 850, 26, 0.45)];
    const base = 640;
    // a round tower: its wall, its dark side, its roof
    const keep = (x: number, w: number, h: number, roof: boolean) => ({
      wall: tower(x, base, w, h, 'crenel'),
      shade: `M${n(x + w * 0.12)} ${base}V${n(base - h + 12)}H${n(x + w / 2)}V${base}z`,
      roof: roof
        ? `M${n(x - w * 0.42)} ${n(base - h - 8)}L${x} ${n(base - h - w * 1.35)}L${n(x + w * 0.42)} ${n(base - h - 8)}z`
        : '',
      // the half of the roof the sun doesn't reach
      eave: roof
        ? `M${n(x + w * 0.1)} ${n(base - h - 8)}L${x} ${n(base - h - w * 1.35)}L${n(x + w * 0.42)} ${n(base - h - 8)}z`
        : '',
      flag: `M${x} ${n(base - h - (roof ? w * 1.3 : 6))}v-46h3v46z`,
      cloth: `M${x + 3} ${n(base - h - (roof ? w * 1.3 : 6) - 46)}q14-7 26 0t28 1l-12 11 10 11q-14 4-26-1t-26 0z`,
    });
    const towers = [
      keep(690, 62, 170, true),
      keep(1110, 62, 180, true),
      keep(800, 74, 250, true),
      keep(1000, 74, 240, true),
      keep(900, 130, 330, false),
      keep(570, 48, 110, false),
      keep(1220, 48, 120, false),
    ];
    // a pavilion: a peaked roof, straight walls, stripes that run to the point
    const tent = (x: number, y: number, s: number, g: string) => {
      const k = (v: number, u: number) => `${n(x + v * s)} ${n(y - u * s)}`;
      const [w, e, top] = [78, 96, 176];
      const cut = (i: number) => -w + (i * w * 2) / 8;
      const eave = (i: number) => (cut(i) * e) / w;
      const odd = [0, 2, 4, 6];
      return (
        <g key={x}>
          <path
            className="glass g4"
            d={`M${k(-w, 0)}L${k(-w, 84)}H${n(x + w * s)}V${y}zM${k(-e, 84)}L${k(0, top)}L${k(e, 84)}z`}
          />
          <path
            className={`glass ${g}`}
            d={odd
              .map(
                i =>
                  `M${k(cut(i), 0)}L${k(cut(i), 84)}L${k(cut(i + 1), 84)}L${k(cut(i + 1), 0)}zM${k(eave(i), 84)}L${k(0, top)}L${k(eave(i + 1), 84)}z`,
              )
              .join('')}
          />
          {/* the scalloped edge, the way in, the side away from the sun */}
          <path
            className="gild"
            d={Array.from(
              { length: 8 },
              (_, i) => `M${k(eave(i), 86)}L${k(eave(i + 1), 86)}L${k((eave(i) + eave(i + 1)) / 2, 70)}z`,
            ).join('')}
          />
          <path className="wall door" d={`M${k(-20, 0)}L${k(0, 72)}L${k(20, 0)}z`} />
          <path className="fall" d={`M${k(34, 0)}L${k(38, 84)}L${k(0, top)}L${k(e, 84)}L${k(w, 84)}L${k(w, 0)}z`} />
          <path
            className="near"
            d={`M${k(-1.5, top - 4)}L${k(-1.5, top + 48)}L${k(1.5, top + 48)}L${k(1.5, top - 4)}z`}
          />
          <path className={`glass ${g}`} d={`M${k(1.5, top + 47)}L${k(48, top + 36)}L${k(1.5, top + 24)}z`} />
        </g>
      );
    };
    // one shield: the field, what is laid on it, its rim
    const shape = 'M-34-42H34V0Q34 34 0 52-34 34-34 0z';
    const arms: [string, string, string][] = [
      ['', 'g2', 'M-34-2L0-30 34-2V13L0-13-34 13z'],
      ['g1', 'g4', 'M-8-42H8V-10H34V6H8V48L0 52-8 48V6H-34V-10H-8z'],
      ['g2', '', 'M-34-42H0V52Q-34 34-34 0z'],
      ['g3', 'g2', 'M-34-42H-14L34 14Q32 24 22 34L-34-24z'],
      ['g4', '', 'M-34-42H34V-20H-34zM0-10l7 14h15l-12 9 5 15-15-9-15 9 5-15-12-9h15z'],
      ['g1', 'g2', 'M0-42H34V2H0zM-34 2H0V52Q-34 34-34 2z'],
    ];
    const posts = Array.from({ length: 9 }, (_, i) => 60 + i * 185);
    return [
      <>
        <circle className="halo" cx="1250" cy="470" r="170" />
        <path className="far" d={ground(a)} />
        <path className="grass far-off" d={`M380 740Q560 600 900 ${base - 14}T1420 740z`} />
        {towers.map((t, i) => (
          <g key={i}>
            <path className={`glass ${['', 'g1', 'g2', '', 'g1', 'g2', ''][i]}`} d={t.cloth} />
            <path className="near" d={t.flag} />
            <path className="wall" d={t.wall} />
            <path className="wall shade" d={t.shade} />
            <path className="hull" d={t.roof} />
            <path className="fall" d={t.eave} />
          </g>
        ))}
        {/* the curtain wall, its gate, and the lord's own colours over it */}
        <path className="wall" d={`M560 ${base + 26}V${base - 78}${'h14v-12h14v12'.repeat(24)}V${base + 26}z`} />
        <path className="wall door" d={`M864 ${base + 26}v-54a36 40 0 0 1 72 0v54z`} />
        <path className="glass" d={`M812 ${base - 62}h34v70l-17-14-17 14zM954 ${base - 62}h34v70l-17-14-17 14z`} />
        <path className="gild" d={disc(829, base - 36, 8) + disc(971, base - 36, 8)} />
        <path
          className="wall door"
          d={
            windows(r, 900, base - 60, 130, 240, 6) +
            windows(r, 800, base - 60, 60, 160, 3) +
            windows(r, 1000, base - 60, 60, 160, 3)
          }
        />
      </>,
      <>
        <path className="grass" d={ground(b)} />
        {tent(420, 762, 0.8, '')}
        {tent(1330, 768, 0.86, 'g1')}
        {tent(590, 792, 1.05, 'g1')}
        {tent(1120, 796, 1.1, '')}
        {tent(180, 800, 1.1, 'g3')}
        {tent(1510, 806, 1.15, '')}
      </>,
      <>
        <path className="grass close" d={ground(c)} />
        {/* lances against the rail, each with its pennon */}
        <path
          className="near"
          d={posts.map(x => `M${x + 88} 900l${x % 2 ? 10 : -10}-246h5l${x % 2 ? -8 : 12} 246z`).join('')}
        />
        {posts.map((x, i) => {
          const [px, s] = [x + 90 + (x % 2 ? 10 : -10), i % 2 ? -1 : 1];
          return (
            <path
              key={x}
              className={`glass ${['', 'g1', 'g2'][i % 3]}`}
              d={`M${px} 662q${s * 20}-8 ${s * 38} 2t${s * 34} 6q${s * -30} 14 ${s * -72} 14z`}
            />
          );
        })}
        <path
          className="timber"
          d={`M-20 806H1620v16H-20zM-20 858H1620v16H-20z${posts.map(x => `M${x - 9} 782l9-9 9 9V920h-18z`).join('')}`}
        />
        {posts.map((x, i) => {
          const [field, on, d] = arms[i % arms.length];
          return (
            <g key={x} transform={`translate(${x} 832)`}>
              <path className={`glass ${field}`} d={shape} />
              <path className={`glass ${on}`} d={d} />
              <path className="fall" d="M8-42H34V0Q34 34 0 52 10 20 8-42z" />
              <path className="etch" d={shape} />
            </g>
          );
        })}
      </>,
    ];
  },
  // Steam up, moorings off, and the whole city smells of hot brass.
  skyport: r => {
    const stacks = (y: number, count: number, lo: number, hi: number) =>
      Array.from({ length: count }, (_, i) => {
        const [x, w, h] = [(i + 0.5 + (r() - 0.5) * 0.6) * (W / count), 40 + r() * 50, lo + r() * (hi - lo)];
        const t = n(y - h);
        if (i % 3 === 0)
          return `M${n(x - w * 0.3)} ${y}L${n(x - w * 0.19)} ${t}h${n(w * 0.38)}L${n(x + w * 0.3)} ${y}zM${n(x - w * 0.27)} ${n(t - 12)}h${n(w * 0.54)}v14h${n(-w * 0.54)}z`;
        if (i % 3 === 1)
          return `M${n(x - w / 2)} ${y}V${t}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${y}zM${n(x - 2)} ${n(t - w * 0.95)}h4v${n(w * 0.5)}h-4z`;
        return `M${n(x - w * 0.7)} ${y}V${t}l${n(w * 0.7)} ${n(-w * 0.5)}l${n(w * 0.7)} ${n(w * 0.5)}V${y}z`;
      }).join('') + `M-20 ${y - 4}H1620V920H-20z`;
    // drawn around the middle of its own envelope
    const ship = {
      gas: 'M-300 6C-262-70-120-104 24-104 176-104 292-62 322 0 292 62 176 104 24 104-120 104-262 70-300 6z',
      ribs: 'M-190-72Q-150 0-190 74M-90-96Q-54 0-90 98M24-104Q48 0 24 104M136-97Q148 0 136 97M234-70Q238 0 234 72M-292-6Q20-44 316-6M-292 16Q20 50 316 14',
      fins: 'M-210-60L-344-134-322-30-268-10zM-210 66L-344 138-322 36-268 16zM-268-9L-352-16V24L-268 18z',
      car: 'M-96 150H118L148 168 122 206Q110 218 88 218H-66Q-90 216-100 198zM-126 162l26 8v22l-26 8zM-62 218h22v12h-22zM54 218h22v12H54z',
      ropes: 'M-150 86L-84 150M-60 100L-40 150M70 102L60 150M170 88L112 150M-134 146v70',
      lamps:
        'M-70 170h22v20h-22zM-36 170h22v20h-22zM-2 170h22v20H-2zM32 170h22v20H32zM66 170h22v20H66zM104 174l20 0-10 16h-10z',
    };
    const wheel = (x: number, y: number, k: number, teeth: number) =>
      `M${Array.from({ length: teeth * 4 }, (_, i) => {
        const g = ((i + 0.5) / (teeth * 4)) * Math.PI * 2;
        const q = i % 4 < 2 ? k : k * 0.86;
        return `${n(x + Math.cos(g) * q)} ${n(y + Math.sin(g) * q)}`;
      }).join('L')}z${disc(x, y, k * 0.62)}${disc(x, y, k * 0.2)}`;
    const spokes = (x: number, y: number, k: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const g = (i * Math.PI) / 3 + 0.2;
        return `M${n(x + Math.cos(g) * k * 0.18)} ${n(y + Math.sin(g) * k * 0.18)}L${n(x + Math.cos(g) * k * 0.66)} ${n(y + Math.sin(g) * k * 0.66)}`;
      }).join('');
    const wheels = [
      [70, 850, 190, 26],
      [330, 890, 100, 14],
      [1540, 860, 170, 24],
      [1306, 896, 92, 13],
    ];
    return [
      <>
        <circle className="halo" cx="1180" cy="560" r="330" />
        <circle className="planet" cx="1180" cy="590" r="120" />
        <g className="far" transform="translate(420 470) scale(0.46)">
          <path d={ship.gas + ship.car} />
          <path d={ship.fins} />
          <path className="line" d={ship.ropes} />
        </g>
        <g className="far" transform="translate(1390 380) scale(-0.26 0.26)">
          <path d={ship.gas + ship.car} />
          <path d={ship.fins} />
        </g>
        <path className="far" d={stacks(770, 23, 50, 210)} />
      </>,
      <>
        <path className="mid" d={stacks(850, 13, 40, 170)} />
        <path className="lit dim" d={windows(r, 260, 850, 300, 90, 8) + windows(r, 1300, 850, 400, 90, 9)} />
        <g transform="translate(860 566) scale(0.98)">
          <path className="line rope" d={ship.ropes} />
          <path className="hull" d={ship.fins} />
          <path className="hull" d={ship.gas} />
          <path
            className="sheen"
            d="M-262-22C-206-74-84-96 24-96 158-96 262-62 304-14 200-54 60-66-60-58-150-52-216-40-262-22z"
          />
          <path className="line rope" d={ship.ribs} />
          <path className="near" d={ship.car} />
          <path className="lit" d={ship.lamps} />
        </g>
      </>,
      <>
        <path className="near" d="M-20 868H1620V920H-20z" />
        {wheels.map(([x, y, k, teeth]) => (
          <g key={x}>
            <path className="brass" fillRule="evenodd" d={wheel(x, y, k, teeth)} />
            <path className="spoke" strokeWidth={k * 0.1} d={spokes(x, y, k)} />
          </g>
        ))}
        <path className="pipe brass-pipe" d="M470 920v-26q0-20 20-20H1120q20 0 20 20v26" />
        <path className="brass" d="M600 858h14v32h-14zM800 858h14v32h-14zM1000 858h14v32h-14z" />
      </>,
    ];
  },
  // The flag goes up at the last possible moment.
  corsair: r => {
    const sail = (x: number, y: number, a: number, b: number, h: number) =>
      `M${x - a} ${y}Q${x} ${y + 9} ${x + a} ${y}Q${n(x + b + 26)} ${n(y + h * 0.55)} ${x + b} ${y + h}Q${x} ${n(y + h - 26)} ${x - b} ${y + h}Q${n(x - b + 22)} ${n(y + h * 0.5)} ${x - a} ${y}z`;
    const sails =
      sail(-128, -348, 34, 46, 84) +
      sail(-128, -256, 48, 58, 98) +
      sail(0, -458, 40, 56, 86) +
      sail(0, -364, 60, 92, 232) +
      sail(126, -398, 36, 48, 84) +
      sail(126, -306, 50, 66, 116) +
      'M166-158Q230-190 306-186L144-352Q176-250 166-158z';
    const hull =
      'M-238-158L-166-152-154-106-44-98 88-98 102-120 192-126 262-150Q240-60 160 6L-178 6Q-222-60-238-158zM196-134L338-196 340-190 214-120z' +
      'M-132-372h8v276h-8zM-5-486h10v390h-10zM122-420h8v310h-8z';
    const rig =
      'M-128-372L-226-156M-128-372L-52-100M0-486L-120-112M0-486L102-122M126-420L30-100M126-420L336-192M0-486L126-420';
    const skull = 'M-34 4C-40-34-22-52 0-52S40-34 34 4L22 12V28H-22V12z';
    const bones = 'M-56-46l100 78 8-4-100-78zM56-46L-44 32l-8-4 100-78z';
    const socket = 'M-20-14a9 10 0 1 0 14 2zM20-14a9 10 0 1 1-14 2zM0 2l-5 9h10zM-11 18v10M0 18v10M11 18v10';
    const water = (y: number, step: number, s: number) => {
      let d = `M-40 920V${y}`;
      for (let x = -40; x < W + step; x += step)
        d += `q${n(step * 0.3)} ${n(-14 * s)} ${n(step * 0.5)} 0t${n(step * 0.5)} 0`;
      return `${d}V920z`;
    };
    const palm = (x: number, y: number, h: number, lean: number) =>
      `M${x - h * 0.05} ${y}Q${n(x + lean * 0.1)} ${n(y - h * 0.5)} ${x + lean} ${n(y - h)}h${n(h * 0.045)}Q${n(x + lean * 0.3)} ${n(y - h * 0.5)} ${n(x + h * 0.06)} ${y}z` +
      [-3, -2.45, -1.8, -1.1, -0.5, 0.05]
        .map(g => {
          const [dx, dy] = [Math.cos(g) * h * 0.56, Math.sin(g) * h * 0.3];
          return `M${n(x + lean)} ${n(y - h)}q${n(dx * 0.5)} ${n(dy - h * 0.14)} ${n(dx)} ${n(dy + h * 0.12)}q${n(-dx * 0.42)} ${n(-h * 0.1 - dy * 0.3)} ${n(-dx)} ${n(-dy - h * 0.12)}z`;
        })
        .join('');
    const [sx, sy] = [980, 800];
    const beach = 'M-20 920V806Q160 782 330 824T640 884 760 920z';
    return [
      <>
        <circle className="halo" cx="700" cy="640" r="360" />
        <circle className="planet" cx="700" cy="640" r="150" />
        <path
          className="strip"
          d="M200 430q160-22 330 0 120 12 260-4-150 26-300 20T200 430zM900 500q180-20 380 2-190 20-380-2zM40 560q170-18 300 0-150 16-300 0zM1010 330q200-24 460 0-240 22-460 0z"
        />
        {/* an island that is, from the right side, a face */}
        <path
          className="far"
          d="M1180 690L1204 640Q1190 560 1240 508 1300 462 1376 480 1440 500 1450 570 1462 616 1442 640L1452 690zM1130 690q90-26 200-22t310 22z"
        />
        <path
          className="cave"
          d="M1250 590q22-34 52-8 6 34-24 44-28-4-28-36zM1350 580q30-26 52 6 0 34-28 40-28-8-24-46zM1322 640l16-26 14 26zM1270 690v-24h110v24z"
        />
      </>,
      <>
        <path className="mid" d={water(690, 120, 0.5)} />
        <path
          className="glitter"
          d={Array.from({ length: 16 }, (_, i) => {
            const k = 26 + r() * 80;
            return `M${n(700 - k + (r() - 0.5) * 60)} ${704 + i * 9}h${n(k * 2)}`;
          }).join('')}
        />
        <g transform={`translate(${sx} ${sy}) rotate(-2)`}>
          <path className="line rope" d={rig} />
          <path className="near" d={hull} />
          <path className="snow" d={sails} />
          <path className="near" d="M0-484q34-20 62-6t58-8l-8 42q-30 16-58 4t-54 8z" />
          <path className="bloom" transform="translate(0 -236) scale(1.25)" d={bones} fillRule="nonzero" />
          <path className="bloom" transform="translate(0 -236) scale(1.25)" d={skull} />
          <path className="mark" transform="translate(0 -236) scale(1.25)" d={socket} />
          <path className="bloom" transform="translate(58 -470) scale(0.24)" d={bones} />
          <path className="bloom" transform="translate(58 -470) scale(0.24)" d={skull} />
          <path
            className="lit"
            d="M-222-138h12v16h-12zM-202-137h12v16h-12zM-182-136h12v16h-12zM-120-70h10v10h-10zM-70-68h10v10h-10zM-20-68h10v10h-10zM30-68h10v10H30zM80-70h10v10H80zM130-78h10v10h-10z"
          />
        </g>
        <path className="mid" d={water(806, 170, 0.8)} />
        <path className="glitter" d="M860 822h150M1040 828h120M700 836h90M1200 846h170M760 858h70" />
      </>,
      <>
        <path className="near" d={water(866, 230, 1)} />
        <path className="near sand" d={beach} />
        <path className="near" d={palm(120, 830, 400, 90) + palm(40, 830, 300, -40)} />
        <g transform="translate(430 842) rotate(5)">
          <ellipse className="halo" cx="0" cy="-40" rx="90" ry="50" />
          <path className="plank" d="M-62-46H62V8H-62zM-66-58Q-66-112-20-116H50Q74-112 70-76L62-64z" />
          <path className="gild" d="M-56-48q8-16 20-10 6-14 20-6 8-14 22-4 10-12 22 0 12-8 26 20z" />
          <path className="gild leaf" d="M-62-46h124v7H-62zM-40-46h8V8h-8zM32-46h8V8h-8zM-10-48H10v24H-10z" />
        </g>
        <path
          className="gild"
          d={[492, 510, 520, 546, 366, 352]
            .map((x, i) => `M${x - 8} ${852 + (i % 3) * 7}a8 3.4 0 1 0 16 0 8 3.4 0 1 0-16 0z`)
            .join('')}
        />
        <path className="near" d="M280 836l30-92 7 2-28 93zM296 762l40 13-3 8-40-13z" />
      </>,
    ];
  },
  // It snowed all night, and nobody has been out yet but the deer.
  evergreen: r => {
    const fir = (x: number, y: number, h: number) => {
      let [g, s] = [`M${n(x - h * 0.022)} ${n(y - h * 0.12)}h${n(h * 0.044)}V${n(y + 6)}h${n(-h * 0.044)}z`, ''];
      for (let i = 4; i >= 0; i--) {
        const t = y - h + i * h * 0.158;
        const k = h * (0.095 + 0.043 * i);
        const b = t + h * 0.25;
        const v = b - t;
        g += `M${n(x)} ${n(t)}Q${n(x + k * 0.3)} ${n(t + v * 0.66)} ${n(x + k)} ${n(b)}Q${n(x + k * 0.6)} ${n(b - v * 0.02)} ${n(x + k * 0.36)} ${n(b + v * 0.1)}Q${n(x + k * 0.1)} ${n(b - v * 0.02)} ${n(x - k * 0.2)} ${n(b + v * 0.12)}Q${n(x - k * 0.5)} ${n(b - v * 0.04)} ${n(x - k)} ${n(b)}Q${n(x - k * 0.3)} ${n(t + v * 0.66)} ${n(x)} ${n(t)}z`;
        // the snow lies on what shows of this branch, thick on the weather side
        const e = i ? 0.62 : 0.02;
        const p = i ? k * 0.36 : 0;
        s +=
          `M${n(x - p)} ${n(t + v * e)}Q${n(x - k * 0.46)} ${n(t + v * 0.8)} ${n(x - k)} ${n(b)}Q${n(x - k * 0.74)} ${n(b - v * 0.02)} ${n(x - k * 0.62)} ${n(b - v * 0.13)}Q${n(x - k * 0.44)} ${n(b - v * 0.02)} ${n(x - k * 0.3)} ${n(b - v * 0.17)}Q${n(x - k * 0.1)} ${n(b - v * 0.06)} ${n(x + k * 0.04)} ${n(b - v * 0.26)}Q${n(x + p * 0.2)} ${n(t + v * (e + 0.1))} ${n(x - p)} ${n(t + v * e)}z` +
          `M${n(x + k)} ${n(b)}Q${n(x + k * 0.6)} ${n(t + v * 0.84)} ${n(x + k * 0.42)} ${n(t + v * 0.72)}Q${n(x + k * 0.46)} ${n(b - v * 0.1)} ${n(x + k)} ${n(b)}z`;
      }
      return { g, s };
    };
    const wood = (p: number[], count: number, lo: number, hi: number, from = -20, to = W + 20) => {
      const all = Array.from({ length: count }, (_, i) => {
        const x = from + ((i + 0.5 + (r() - 0.5) * 0.8) / count) * (to - from);
        return fir(x, at(p, x) + 10, lo + r() * (hi - lo));
      });
      return { g: all.map(f => f.g).join(''), s: all.map(f => f.s).join('') };
    };
    const [a, b, c] = [heights(r, 640, 130, 0.5), heights(r, 764, 70, 0.45), heights(r, 850, 40, 0.42)];
    const [w1, w2, w3] = [wood(a, 34, 80, 150), wood(b, 15, 150, 250), wood(b, 7, 200, 300, 1150, 1640)];
    const front = [
      [40, 520],
      [200, 380],
      [330, 270],
      [1290, 300],
      [1420, 420],
      [1560, 540],
    ].map(([x, h]) => fir(x, at(c, x) + 16, h));
    const [hx, hy] = [820, 800];
    return [
      <>
        <circle className="halo" cx="900" cy="560" r="330" />
        <path className="cold" d={ground(a)} />
        <path className="far" d={w1.g} />
        <path className="far snow" d={w1.s} />
      </>,
      <>
        <path className="mid" d={w2.g + w3.g} />
        <path className="mid snow" d={w2.s + w3.s} />
        <path className="snowfield deep" d={ground(b.map(v => v + 26))} />
        {/* somebody lives here, and the fire is lit */}
        <path className="near" d={`M${hx - 74} ${hy}v-66l74-58 74 58v66zM${hx + 34} ${hy - 104}h22v-50h-22z`} />
        <path
          className="snowfield"
          d={`M${hx - 98} ${hy - 54}Q${hx - 50} ${hy - 100} ${hx} ${hy - 142}Q${hx + 50} ${hy - 100} ${hx + 98} ${hy - 54}q-12 8-22-4L${hx} ${hy - 116} ${hx - 76} ${hy - 58}q-10 12-22 4zM${hx + 30} ${hy - 154}h30v-9q-15-8-30 0z`}
        />
        <path
          className="lit glow"
          d={`M${hx - 50} ${hy - 48}h28v28h-28zM${hx + 20} ${hy - 48}h28v28H${hx + 20}zM${hx - 12} ${hy}v-40h22v40z`}
        />
        <path className="smoke" d={`M${hx + 45} ${hy - 168}q-16-30 4-56t-2-60q-14-24 10-52`} />
      </>,
      <>
        <path className="near" d={front.map(f => f.g).join('')} />
        <path className="near snow" d={front.map(f => f.s).join('')} />
        <path className="snowfield" d={ground(c)} />
        <path
          className="near"
          transform={`translate(1010 ${n(at(c, 1040) - 78)})`}
          d="M8 26Q30 18 62 24L74 4 72-10 88-18 104-12 116-4 112 2 98 4 88 32Q88 46 82 50L84 88H78L74 56 64 52Q44 54 26 50L22 66 26 88H20L14 66 12 88H6L6 60Q-2 40 8 26zM80-16Q66-34 70-56L73-56Q72-42 78-32 76-44 84-54L86-52Q81-40 84-18zM90-16Q96-36 90-56L93-57Q98-46 97-34 102-42 112-46L113-43Q100-36 94-16z"
        />
      </>,
    ];
  },
};
const DEPTH = ['far', 'mid', 'near'] as const;

/** `small`: on a theme's card in the Appearance window. */
export const Place = memo(({ id, small }: { id: string; small?: boolean }) => {
  const scene = (SCENES[id] || SCENES.slate)(seeded(id.length * 977 + id.charCodeAt(0)));
  return (
    <div className={small ? 'scn lk-place' : 'scn scenery'} aria-hidden="true" translate="no">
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
  return <Place key={id} id={id} />;
});
/** The whole place (sky, scenery, weather) for a screen that covers the sheet: character select, the DM Screen. */
export const Backdrop = () => (
  <div className="backdrop" aria-hidden="true">
    <Scenery />
    <Atmosphere />
  </div>
);
