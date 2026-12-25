// biome-ignore-all lint/correctness/useJsxKeyInIterable: a scene is three fixed layers, not a list
import bust from '../assets/bust.webp';
import ceiling from '../assets/ceiling.webp';
import { at, disc, H, heights, n, type Rng, seeded, W } from './draw';
import type { Scene } from './scenery';

// ---------- Places out of the history of style ----------
// Drawn like the rest (scenery.tsx). Two carry a museum's own open-access picture (both CC0, The Cleveland Museum of Art):
// a Roman head of a youth, 1947.188, and Pietro Bardellino's study for a ceiling in Naples, 1968.208.

const list = <T,>(k: number, f: (i: number) => T) => Array.from({ length: k }, (_, i) => f(i));

/** One colour of a pixel picture: each run of `ch` in a row is a bar, s units to a pixel. */
const bits = (rows: string[], x: number, y: number, s: number, ch: string) => {
  let d = '';
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== ch) continue;
      let k = i;
      while (row[k] === ch) k++;
      d += `M${n(x + i * s)} ${n(y + j * s)}h${n((k - i) * s)}v${s}h${n((i - k) * s)}z`;
      i = k;
    }
  });
  return d;
};

/** A floor running to the horizon: lines to one point, and lines closing up as they get there. */
const floorLines = (y: number, step: number) =>
  list(41, i => `M800 ${y}L${n(800 + (i - 20) * step * 9)} ${H + 400}`).join('') +
  list(30, i => {
    const k = y + (H + 60 - y) / (1 + i * 0.42) ** 1.25;
    return `M-20 ${n(k)}H1620`;
  }).join('');

/** A palm: a thin leaning trunk and fronds that hang. */
const palm = (x: number, y: number, h: number, lean: number) => {
  const [tx, ty] = [x + lean, y - h];
  const w = h * 0.022;
  const trunk = `M${n(x - w)} ${y}Q${n(x + lean * 0.15 - w)} ${n(y - h * 0.5)} ${n(tx - w * 0.6)} ${n(ty)}h${n(w * 1.2)}Q${n(x + lean * 0.15 + w)} ${n(y - h * 0.5)} ${n(x + w)} ${y}z`;
  const L = h * 0.42;
  return (
    trunk +
    [-3.05, -2.7, -2.3, -1.85, -1.3, -0.85, -0.45, -0.1]
      .map(g => {
        const [ex, ey] = [tx + Math.cos(g) * L, ty + Math.sin(g) * L * 0.45 + L * 0.34];
        const [cx, cy] = [tx + Math.cos(g) * L * 0.55, ty + Math.sin(g) * L * 0.62 - L * 0.16];
        return `M${n(tx)} ${n(ty)}Q${n(cx)} ${n(cy)} ${n(ex)} ${n(ey)}Q${n(cx)} ${n(cy + L * 0.24)} ${n(tx)} ${n(ty + L * 0.05)}z`;
      })
      .join('')
  );
};

/** A setting sun cut into bars, thinner towards the top; k = how far down each one is. */
const barredSun = (cx: number, cy: number, r: number) => {
  const cuts = [
    -1, -0.7, -0.705, -0.45, -0.455, -0.2, -0.205, 0.02, 0.09, 0.2, 0.27, 0.38, 0.45, 0.56, 0.62, 0.73, 0.79, 0.9,
  ];
  const half = (k: number) => Math.sqrt(Math.max(0, 1 - k * k)) * r;
  return list(cuts.length / 2, i => {
    const [a, b] = [cuts[i * 2], cuts[i * 2 + 1]];
    const [p, q] = [half(a), half(b)];
    const [ya, yb] = [n(cy + a * r), n(cy + b * r)];
    return {
      k: Math.min(1, Math.max(0, (b + 0.35) / 1.2)),
      d: `M${n(cx - p)} ${ya}H${n(cx + p)}A${r} ${r} 0 0 1 ${n(cx + q)} ${yb}H${n(cx - q)}A${r} ${r} 0 0 1 ${n(cx - p)} ${ya}z`,
    };
  });
};
const mix = (a: string, b: string, k: number) => `color-mix(in oklab, var(${a}) ${Math.round(k * 100)}%, var(${b}))`;

const SKULL = [
  '....########....',
  '..############..',
  '.##############.',
  '.##############.',
  '################',
  '###...####...###',
  '##.....##.....##',
  '##.....##.....##',
  '###...####...###',
  '#######..#######',
  '.#####....#####.',
  '..############..',
  '...##########...',
  '...#.##..##.#...',
  '...#.##..##.#...',
];
const KNIGHT = [
  '....RR.......',
  '...RRR.......',
  '...SSSS......',
  '..SSSSSS.....',
  '..SKKKKS..W..',
  '..SSSSSS..W..',
  '...SSSS...W..',
  '.BBSSSSBB.W..',
  'BBBYBBBBSSW..',
  'BYYYBBBB.YYY.',
  'BBYBSSSS..Y..',
  '.BB.S..S.....',
  '...SS..SS....',
  '...KK..KK....',
];
const DRAGON = [
  '........RR..............',
  '.......RRRR........RR...',
  '......RRRRRR.....RRRR...',
  '......RRRRRRR..RRRRR....',
  '.O.O..RRRRRRRRRRRRR.....',
  'OOOOO..RRRRRRRRRRR......',
  'OKOOOO..OOOOOOOO........',
  'OOOOOOOOOOOOOOOOOO......',
  'WW.OOOOOYYYYYOOOOOOO....',
  '......OOYYYYYOOO..OOOO..',
  '.......OO..OOO......OOO.',
  '......WW..WW..........OR',
];
const SLIME = ['...KKKK...', '..KGGGGK..', '.KGWWGGGK.', 'KGGGGGGGGK', 'KGKGGGKGGK', 'KGGGGGGGGK', '.KKKKKKKK.'];
const CHEST = ['.KKKKKKKK.', 'KOOOOOOOOK', 'KOOOOOOOOK', 'KKKKYYKKKK', 'KOOOYYOOOK', 'KOOOOOOOOK', 'KKKKKKKKKK'];
const HEART = ['.RR.RR.', 'RWRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'];
const COIN = ['.YYY.', 'YWYYY', 'YWYYO', 'YYYYO', '.YOO.'];
const INKS: Record<string, string> = {
  K: 'near',
  S: 'snowfield',
  W: 'glass g4',
  R: 'glass',
  B: 'glass g1',
  Y: 'glass g2',
  G: 'glass g3',
  O: 'hull',
};
const Sprite = ({ rows, x, y, s }: { rows: string[]; x: number; y: number; s: number }) => (
  <g>
    {Object.keys(INKS)
      .filter(ch => rows.some(row => row.includes(ch)))
      .map(ch => (
        <path key={ch} className={INKS[ch]} d={bits(rows, x, y, s, ch)} />
      ))}
  </g>
);

export const STYLE_SCENES: Record<string, (r: Rng) => Scene> = {
  // Somebody is in the machine, and it is looking back.
  cybercore: r => {
    const hex = (x: number, y: number, s: number) =>
      `M${list(6, i => `${n(x + Math.sin((i * Math.PI) / 3) * s)} ${n(y - Math.cos((i * Math.PI) / 3) * s)}`).join('L')}z`;
    const net = list(150, i => ({ x: (i % 15) * 112 + (Math.floor(i / 15) % 2) * 56, y: Math.floor(i / 15) * 97 }));
    // a trace leaves the chip, turns once at 45 degrees and ends in a pad
    const traces = list(44, i => {
      const s = i % 2 ? 1 : -1;
      const row = Math.floor(i / 2);
      const y = 214 + row * 19;
      const far = 300 + r() * 420;
      const bend = 60 + Math.abs(row - 10) * 14;
      const up = (row - 10) * (10 + r() * 7);
      const x0 = 800 + s * 232;
      const x1 = x0 + s * bend;
      const x2 = x1 + s * Math.abs(up);
      return { d: `M${x0} ${y}H${n(x1)}L${n(x2)} ${n(y + up)}H${n(x0 + s * far)}`, x: x0 + s * far, y: y + up };
    });
    const [sx, sy, s] = [800 - 8 * 21, 240, 21];
    const slip = (rows: number[]) => SKULL.map((row, j) => (rows.includes(j) ? row : ''));
    const bars = (x: number, y: number, h: number) => {
      let d = '';
      for (let k = 0; k < 150; ) {
        const w = 2 + Math.floor(r() * 4) * 2;
        d += `M${n(x + k)} ${y}h${w}v${h}h${-w}z`;
        k += w + 3 + Math.floor(r() * 3) * 2;
      }
      return d;
    };
    return [
      <>
        <ellipse className="halo" cx="800" cy="420" rx="420" ry="300" />
        <path className="wire o2" d={net.map(p => hex(p.x, p.y, 62)).join('')} />
        <path
          className="far"
          d={net
            .filter(() => r() > 0.86)
            .map(p => hex(p.x, p.y, 56))
            .join('')}
        />
      </>,
      <>
        <path className="wire o6" d={traces.map(t => t.d).join('')} />
        <path className="lit" d={traces.map(t => disc(t.x, t.y, 5)).join('')} />
        <path
          className="wire alt o6"
          d={traces
            .filter((_, i) => i % 9 === 4)
            .map(t => t.d)
            .join('')}
        />
        <path className="near" d="M590 190H1010L1032 212V628L1010 650H590L568 628V212z" />
        <path className="wire fat" d="M590 190H1010L1032 212V628L1010 650H590L568 628V212z" />
        <path className="wire o4" d="M606 206H994L1016 228V612L994 634H606L584 612V228z" />
      </>,
      <>
        {/* the ghost: three prints that don't line up */}
        <path className="bloom o6" d={bits(SKULL, sx - 9, sy, s, '#')} />
        <path className="glass g1 o6" d={bits(SKULL, sx + 9, sy, s, '#')} />
        <path className="lit" d={bits(SKULL, sx, sy, s, '#')} />
        <path
          className="near"
          d={list(16, i => `M${sx - 20} ${sy + i * s + 15}h${16 * s + 40}v3h${-(16 * s + 40)}z`).join('')}
        />
        <path className="bloom" d={bits(slip([3, 10]), sx + 34, sy, s, '#')} />
        <path className="glass g1" d={bits(slip([7]), sx - 40, sy, s, '#')} />
        <text className="say mono lit" x="800" y="608" textAnchor="middle" fontSize="24">
          {'> ROOT ACCESS_'}
        </text>
        {/* what a screen says at the edges */}
        <path className="lit o6" d={bars(360, 760, 54) + bars(1090, 90, 40)} />
        <path
          className="wire alt"
          d={`${disc(1180, 760, 54) + disc(1180, 760, 34)}M1100 760h60M1200 760h60M1180 680v60M1180 780v60`}
        />
        <path className="wire fat alt" d="M420 92l52 90H368z" />
        <path className="bloom" d="M416 122h8l-2 30h-4zM416 158h8v8h-8z" />
        <text className="say mono lit o6" x="360" y="846" fontSize="20">
          {'0xD20 // NAT_20'}
        </text>
      </>,
    ];
  },
  // The road goes on until the tape runs out.
  synthwave: r => {
    const y0 = 640;
    const ridge = (from: number, to: number, hi: number) => {
      const k = 9;
      const top = list(k + 1, i => [
        from + ((to - from) * i) / k,
        y0 - hi * (0.25 + r() * 0.75) * Math.sin((Math.PI * (i + 0.4)) / (k + 0.8)),
      ]);
      const foot = list(k + 1, i => [from + ((to - from) * (i + (r() - 0.5) * 0.5)) / k, y0]);
      const line = (p: number[][]) => p.map(q => q.map(n).join(' ')).join('L');
      return {
        body: `M${from - 30} ${y0}L${line(top)}L${to + 30} ${y0}z`,
        net: `M${line(top)}${top.map((p, i) => `M${n(p[0])} ${n(p[1])}L${n(foot[i][0])} ${y0}${i ? `M${n(p[0])} ${n(p[1])}L${n(foot[i - 1][0])} ${y0}` : ''}`).join('')}`,
      };
    };
    const [a, b] = [ridge(-60, 560, 210), ridge(1040, 1680, 230)];
    let x = 470;
    const towers: number[][] = [];
    while (x < 1130) {
      const w = 22 + r() * 34;
      towers.push([x, w, 24 + r() * 92 * (1 - Math.abs(x - 800) / 460)]);
      x += w + 3;
    }
    const lamps = towers.flatMap(([tx, w, h]) =>
      list(Math.floor(h / 12), i =>
        r() > 0.45 ? `M${n(tx + 5 + r() * (w - 13))} ${n(y0 - h + 7 + i * 11)}h4v4h-4z` : '',
      ),
    );
    return [
      <>
        <path className="lit o6" d={list(70, () => disc(r() * W, r() * 360, 0.8 + r() * 1.6)).join('')} />
        <circle className="halo" cx="800" cy="440" r="250" />
        {barredSun(800, 440, 220).map(p => (
          <path key={p.k} d={p.d} style={{ fill: mix('--sc-bloom', '--sc-glass-3', p.k) }} />
        ))}
      </>,
      <>
        <path className="near" d={towers.map(([tx, w, h]) => `M${n(tx)} ${y0}V${n(y0 - h)}h${n(w)}V${y0}z`).join('')} />
        <path className="glass g2" d={lamps.join('')} />
        <path className="mid" d={a.body + b.body} />
        <path className="wire alt neon" d={a.net + b.net} />
      </>,
      <>
        <path className="near" d={`M-20 ${y0}H1620V${H + 20}H-20z`} />
        <path className="wire alt o6" d={floorLines(y0, 34)} />
        <path className="wire fat neon" d={`M-20 ${y0}H1620`} />
        <path
          className="near"
          d={palm(250, 900, 560, 70) + palm(120, 900, 420, -40) + palm(1350, 900, 600, -84) + palm(1490, 900, 440, 50)}
        />
        {/* a wedge of a car, seen from behind */}
        <g transform="translate(800 846)">
          <path className="fall" d="M-150 26h300l-24 22h-252z" />
          <path
            className="near"
            d="M-132-10Q-128-30-104-36L-74-72Q-68-80-54-80H54Q68-80 74-72L104-36Q128-30 132-10V22H-132zM-124 22h46v18h-46zM78 22h46v18H78z"
          />
          <path className="mid" d="M-90-38L-62-70H62L90-38z" />
          <path className="wire o6" d="M-82-44H82M-74-52H74M-66-60H66M-58-68H58" />
          <path className="wire" d="M-132-10Q-128-30-104-36L-74-72Q-68-80-54-80H54Q68-80 74-72L104-36Q128-30 132-10" />
          <path className="glass neon-red" d="M-122-20H-22V-8H-122zM22-20H122V-8H22z" />
          <text className="say lit" x="0" y="13" textAnchor="middle" fontSize="15">
            D20
          </text>
        </g>
      </>,
    ];
  },
  // It is always four in the afternoon here, and the shop is closing.
  vaporwave: r => {
    const y0 = 690;
    const tiles: string[] = [];
    const depth = (i: number) => y0 + (H + 30 - y0) / (1 + i * 0.36) ** 1.3;
    for (let i = 0; i < 12; i++) {
      const [near, far] = [depth(i), depth(i + 1)];
      const k = (y: number) => (y - y0) / (H + 30 - y0);
      for (let c = -40; c < 40; c++)
        if ((c + i) % 2 === 0) {
          const px = (col: number, y: number) => n(800 + col * 150 * k(y));
          if (px(c + 1, far) < -40 || px(c, far) > 1640) continue;
          tiles.push(
            `M${px(c, near)} ${n(near)}L${px(c, far)} ${n(far)}H${px(c + 1, far)}L${px(c + 1, near)} ${n(near)}z`,
          );
        }
    }
    const column = (x: number, top: number, foot: number, w: number) => (
      <g key={x}>
        <path className="glass g4" d={`M${x - w / 2} ${foot}V${top}h${w}V${foot}z`} />
        <path
          className="fall"
          d={list(5, i => `M${n(x - w / 2 + (i + 0.55) * (w / 5))} ${foot}V${top}h${n(w / 13)}V${foot}z`).join('')}
        />
        <path
          className="glass g4"
          d={`M${x - w * 0.8} ${top - 26}h${w * 1.6}v14h${-w * 1.6}zM${x - w * 0.62} ${top - 12}h${w * 1.24}v14h${-w * 1.24}zM${x - w * 0.62} ${foot - 12}h${w * 1.24}v12h${-w * 1.24}zM${x - w * 0.78} ${foot}h${w * 1.56}v16h${-w * 1.56}z`}
        />
      </g>
    );
    const win = (x: number, y: number, w: number, h: number, body: boolean) => (
      <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
        <path className="near o4" d={`M8 8h${w}v${h}H8z`} />
        <path className="pane" d={`M0 0h${w}v${h}H0z`} />
        <path className="glass g1" d={`M4 4h${w - 8}v24H4z`} />
        <path className="pane" d={`M${w - 26} 8h16v16h-16z`} />
        <path className="wire dark" d={`M${w - 22} 12l8 8M${w - 14} 12l-8 8`} />
        {body ? (
          <>
            <path className="glass" d={disc(40, 72, 19)} />
            <path
              className="glass g4"
              d="M31 63l4-4 5 5 5-5 4 4-5 5 5 5-4 4-5-5-5 5-4-4 5-5z"
              transform="translate(0 4)"
            />
            <path className="near o6" d={`M76 58h${w - 112}v6H76zM76 74h${w - 144}v6H76z`} />
            <path className="pane" d={`M${w / 2 - 38} ${h - 38}h76v26h-76z`} />
            <text className="say mono" x={w / 2} y={h - 20} textAnchor="middle" fontSize="15">
              OK
            </text>
          </>
        ) : null}
      </g>
    );
    return [
      <>
        <circle className="halo" cx="960" cy="380" r="240" />
        {barredSun(960, 400, 230).map(p => (
          <path key={p.k} d={p.d} className="o6" style={{ fill: mix('--sc-bloom', '--sc-glass-3', p.k) }} />
        ))}
        <path
          className="wire o4"
          d={`${list(15, i => `M${i * 115} 0V${y0}`).join('')}${list(7, i => `M-20 ${i * 115}H1620`).join('')}`}
        />
        <path
          className="glass g4 o6"
          d={[
            [420, 250, 1],
            [1290, 180, 0.8],
            [700, 130, 0.6],
          ]
            .map(
              ([x, y, s]) =>
                disc(x, y, 34 * s) +
                disc(x + 44 * s, y - 16 * s, 46 * s) +
                disc(x + 96 * s, y, 36 * s) +
                `M${x} ${y}h${n(96 * s)}v${n(34 * s)}h${n(-96 * s)}z`,
            )
            .join('')}
        />
      </>,
      <>
        <path className="glass g4" d={`M-20 ${y0}H1620V${H + 20}H-20z`} />
        <path className="bloom" d={tiles.join('')} />
        {column(420, 270, y0 + 34, 74)}
        {column(250, 330, y0 + 20, 60)}
        {column(1330, 300, y0 + 26, 66)}
        <text className="say glass" x="560" y="330" fontSize="92" style={{ writingMode: 'vertical-rl' }}>
          夢の城
        </text>
      </>,
      <>
        <path className="glass g1" d="M836 820h270l26 44H810z" />
        <path className="glass g4 o6" d="M836 820h270l4 8H832z" />
        <image href={bust} x="792" y="354" width="360" height="488" />
        {/* the tape slips */}
        <path className="glass g1 o4" d="M770 470h330v10H770zM820 610h350v7H820z" />
        <path className="glass o4" d="M800 484h300v6H800zM790 702h340v9H790z" />
        {win(520, 600, 236, 130, false)}
        {win(546, 626, 236, 130, false)}
        {win(572, 652, 236, 130, true)}
        <path className="leafy" d={palm(1500, 940, 420, -90) + palm(90, 940, 460, 80)} />
        <path
          className="lit"
          d={list(9, () => [360 + r() * 900, 90 + r() * 420])
            .map(([x, y]) => `M${n(x)} ${n(y - 15)}q2 13 15 15-13 2-15 15-2-13-15-15 13-2 15-15z`)
            .join('')}
        />
      </>,
    ];
  },
  // Everything at once, and in capital letters.
  popart: r => {
    const burst = (x: number, y: number, a: number, b: number, k: number, squash = 0.74) =>
      `M${list(k * 2, i => {
        const g = (i * Math.PI) / k - 0.2;
        const q = (i % 2 ? b : a) * (0.86 + r() * 0.28);
        return `${n(x + Math.cos(g) * q)} ${n(y + Math.sin(g) * q * squash)}`;
      }).join('L')}z`;
    const dots = (x: number, y: number, k: number, step: number, sx: number, sy: number) =>
      list(k * k, i => {
        const [c, w] = [i % k, Math.floor(i / k)];
        const q = step * 0.62 * (1 - (c + w) / (k * 1.35));
        return q > 1 ? disc(x + sx * (c * step + (w % 2) * step * 0.5), y + sy * w * step * 0.86, q) : '';
      }).join('');
    let x = -30;
    const town: string[] = [];
    const lit: string[] = [];
    while (x < 1630) {
      const [w, h] = [70 + r() * 80, 110 + r() * 200];
      town.push(`M${n(x)} 930V${n(860 - h)}h${n(w)}V930z`);
      for (let i = 0; i < Math.floor(h / 40); i++)
        for (let c = 0; c < Math.floor(w / 28); c++)
          if (r() > 0.4) lit.push(`M${n(x + 14 + c * 26)} ${n(880 - h + i * 38)}h12v18h-12z`);
      x += w;
    }
    // the same potion, four times, like soup
    const can = (i: number, ground: string, brew: string) => (
      <g key={i} transform={`translate(${330 + (i % 2) * 150} ${330 + Math.floor(i / 2) * 170})`}>
        <path className={`${ground} cel`} d="M0 0h150v170H0z" />
        <path className="glass g4 cel" d="M60 26h30v34q30 14 30 48 0 36-45 36t-45-36q0-34 30-48z" />
        <path className={brew} d="M34 104q20-12 41 0t41 0q2 36-41 36t-41-36z" />
        <path className="hull cel" d="M56 14h38v16H56z" />
        <path className="glass g4" d="M46 88q4-14 14-20" />
      </g>
    );
    return [
      <>
        <path className="glass" d={dots(-10, -10, 26, 34, 1, 1)} />
        <path className="glass g1" d={dots(1610, 40, 24, 32, -1, 1)} />
      </>,
      <>
        <path className="glass g1 cel" d={town.join('')} />
        <path className="glass g2" d={lit.join('')} />
      </>,
      <>
        {can(0, 'glass', 'glass g1')}
        {can(1, 'glass g1', 'glass')}
        {can(2, 'glass g3', 'hull')}
        {can(3, 'hull', 'glass g3')}
        <path className="near" d={burst(988, 428, 300, 196, 15)} transform="translate(12 12)" />
        <path className="glass cel" d={burst(980, 420, 300, 200, 15)} />
        <path className="glass g2 cel" d={burst(980, 420, 224, 160, 13)} />
        <text className="say shout" x="980" y="466" textAnchor="middle" fontSize="150" transform="rotate(-8 980 420)">
          POW!
        </text>
        {/* what the DM just said */}
        <path
          className="glass g4 cel"
          d="M520 60h330q40 0 40 40v56q0 40-40 40H680l-52 56 10-56H520q-40 0-40-40v-56q0-40 40-40z"
        />
        <text className="say near" x="686" y="146" textAnchor="middle" fontSize="50">
          ROLL FOR IT!
        </text>
        <path className="glass g4 cel" d={burst(560, 780, 170, 116, 11, 0.6)} />
        <text className="say glass g1" x="560" y="804" textAnchor="middle" fontSize="70" transform="rotate(6 560 780)">
          CRIT!
        </text>
        <path className="glass cel" d="M1190 690l22 46 50 6-37 34 10 50-45-25-45 25 10-50-37-34 50-6z" />
      </>,
    ];
  },
  // Insert coin.
  pixel: r => {
    const u = 10;
    const snap = (v: number) => Math.round(v / u) * u;
    const steps = (p: number[], w: number) =>
      `M-20 ${H + 20}${list(Math.ceil(1640 / w), i => `V${snap(at(p, i * w))}h${w}`).join('')}V${H + 20}z`;
    const [a, b] = [heights(r, 600, 260, 0.55), heights(r, 690, 120, 0.5)];
    const rects = (l: number[][]) => l.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('');
    const round = (cx: number, cy: number, k: number) =>
      rects(
        list(k * 2, j => {
          const half = Math.round(Math.sqrt(k * k - (j - k + 0.5) ** 2));
          return [cx - half * u, cy + (j - k) * u, half * 2 * u, u];
        }),
      );
    const cloud = (x: number, y: number) =>
      rects([
        [x, y, 140, 20],
        [x + 20, y - 20, 90, 20],
        [x + 40, y - 30, 40, 10],
        [x - 20, y + 20, 190, 10],
      ]);
    const [cx, cy] = [880, 700];
    const merlons = (x: number, y: number, k: number) => list(k, i => [x + i * 30, y - 20, 20, 20]);
    const castle = rects([
      [cx - 150, cy - 130, 300, 130],
      ...merlons(cx - 100, cy - 130, 7),
      [cx - 190, cy - 210, 70, 210],
      ...merlons(cx - 200, cy - 210, 3),
      [cx - 200, cy - 210, 90, 20],
      [cx + 120, cy - 210, 70, 210],
      ...merlons(cx + 110, cy - 210, 3),
      [cx + 110, cy - 210, 90, 20],
      [cx - 50, cy - 290, 100, 180],
      ...merlons(cx - 60, cy - 290, 4),
      [cx - 60, cy - 290, 120, 20],
    ]);
    const tree = (x: number, y: number) => [
      rects([[x - 10, y - 30, 20, 30]]),
      rects([
        [x - 50, y - 60, 100, 30],
        [x - 40, y - 90, 80, 30],
        [x - 30, y - 120, 60, 30],
        [x - 20, y - 140, 40, 20],
        [x - 10, y - 160, 20, 20],
      ]),
    ];
    const trees = [350, 470, 1130, 1260, 130, 1450].map((x, i) => tree(x, i % 2 ? 790 : 780));
    // the line between two colours of the sky, the way four colours made a fifth
    const dither = (y: number, cls: string) => (
      <path
        key={y}
        className={cls}
        d={rects(list(80, i => [i * 20, y, 10, 10]).concat(list(40, i => [i * 40 + 10, y - 10, 10, 10])))}
      />
    );
    return [
      <>
        <path className="snowfield" d={rects(list(46, () => [snap(r() * W), snap(r() * 300), 5, 5]))} />
        <path className="sky3" d="M-20 260H1620V400H-20z" />
        <path className="sky4" d="M-20 390H1620V510H-20z" />
        <path className="sky5" d="M-20 500H1620V800H-20z" />
        {dither(250, 'sky3')}
        {dither(380, 'sky4')}
        {dither(490, 'sky5')}
        <path className="glass g2" d={round(1080, 440, 9)} />
        <path className="snowfield o6" d={cloud(420, 210) + cloud(1180, 170) + cloud(760, 130)} />
        <path className="far" d={steps(a, 20)} />
      </>,
      <>
        <path className="mid" d={steps(b, 40)} />
        <path className="wall" d={castle} />
        <path
          className="fall"
          d={rects([
            [cx + 160, cy - 190, 30, 190],
            [cx + 20, cy - 270, 30, 140],
            [cx - 140, cy - 190, 20, 190],
          ])}
        />
        <path
          className="near"
          d={rects([
            [cx - 30, cy - 70, 60, 70],
            [cx - 20, cy - 80, 40, 10],
            [cx - 10, cy - 240, 20, 30],
            [cx - 160, cy - 160, 10, 30],
            [cx + 140, cy - 160, 10, 30],
          ])}
        />
        <path
          className="near"
          d={rects([
            [cx, cy - 370, 5, 70],
            [cx - 160, cy - 280, 5, 60],
            [cx + 150, cy - 280, 5, 60],
          ])}
        />
        <path
          className="glass"
          d={rects([
            [cx + 5, cy - 370, 50, 10],
            [cx + 5, cy - 360, 40, 10],
            [cx + 5, cy - 350, 50, 10],
            [cx - 155, cy - 280, 40, 20],
            [cx + 155, cy - 280, 40, 20],
          ])}
        />
        <Sprite rows={DRAGON} x={500} y={300} s={9} />
      </>,
      <>
        <path className="timber" d={trees.map(t => t[0]).join('')} />
        <path className="glass g3" d={trees.map(t => t[1]).join('')} />
        <path className="timber" d={rects([[-20, 790, 1660, 130]])} />
        <path className="glass g3" d={rects([[-20, 780, 1660, 20], ...list(41, i => [i * 40, 800, 20, 10])])} />
        <path className="near o4" d={rects(list(60, () => [snap(r() * W), snap(830 + r() * 60), 20, 10]))} />
        <Sprite rows={KNIGHT} x={600} y={668} s={8} />
        <Sprite rows={SLIME} x={760} y={724} s={8} />
        <Sprite rows={CHEST} x={1010} y={724} s={8} />
        {[0, 1, 2].map(i => (
          <Sprite key={i} rows={HEART} x={360 + i * 56} y={70} s={7} />
        ))}
        {[0, 1, 2].map(i => (
          <Sprite key={i} rows={COIN} x={1016 + i * 44} y={640 - (i % 2) * 24} s={7} />
        ))}
      </>,
    ];
  },
  // Nothing here has any weight.
  ethereal: r => {
    const veil = (y: number, amp: number, k: number, ph: number) => {
      const p = (x: number) => y + Math.sin(x / (210 + k * 60) + ph) * amp + Math.sin(x / 97 + ph * 2.3) * amp * 0.22;
      return `M-20 ${H + 20}${list(83, i => `L${i * 20 - 20} ${n(p(i * 20))}`).join('')}V${H + 20}z`;
    };
    // threads drawn between two curves
    const threads = list(26, i => {
      const t = i / 25;
      const y = (v: number, q: number) => n(v + (q - v) * t);
      return `M-20 ${y(520, 300)}C300 ${y(300, 520)} 520 ${y(660, 380)} 820 ${y(470, 520)}S1300 ${y(250, 480)} 1620 ${y(430, 180)}`;
    });
    const feather = (x: number, y: number, s: number, g: number) => (
      <g key={x} transform={`translate(${x} ${y}) rotate(${g}) scale(${s})`}>
        <path className="glass g4" d="M0 0C-26-40-30-110 2-172 34-120 30-44 0 0z" />
        <path
          className="wire o4"
          d={`M0 34Q4-60 2-172${list(9, i => `M${n(1 + i * 0.1)} ${-14 - i * 16}l-18-20M${n(1 + i * 0.1)} ${-14 - i * 16}l19-20`).join('')}`}
        />
      </g>
    );
    const arch = (x: number, y: number, w: number, h: number) =>
      `M${x - w} ${y}V${y - h}a${w} ${w} 0 0 1 ${w * 2} 0V${y}h${-w * 0.2}V${y - h}a${w * 0.8} ${w * 0.8} 0 0 0 ${-w * 1.6} 0V${y}z`;
    return [
      <>
        <circle className="halo" cx="800" cy="330" r="280" />
        <circle className="glass g4 o6" cx="800" cy="330" r="190" />
        <path className="wire o4" d={[214, 236, 300, 380].map(k => disc(800, 330, k)).join('')} />
        <path
          className="lit"
          d={list(12, i =>
            disc(800 + Math.cos(i * 0.5236) * 236, 330 + Math.sin(i * 0.5236) * 236, i % 3 ? 3.5 : 8),
          ).join('')}
        />
        <path className="glass g1 o2" d={veil(560, 60, 2, 0.4)} />
      </>,
      <>
        {/* a gate with nothing on either side of it */}
        <path className="glass g4" d={arch(800, 690, 128, 230)} />
        <path className="lit o2" d={arch(806, 690, 118, 226)} />
        <path className="glass g4 o6" d={arch(520, 640, 60, 120) + arch(1080, 640, 60, 120)} />
        <path
          className="glass g4"
          d={list(6, i => `M${n(672 - i * 26)} ${690 + i * 17}h${n(256 + i * 52)}v11h${n(-256 - i * 52)}z`).join('')}
        />
        <path className="wire alt o4 thin" d={threads.join('')} />
        <path className="glass o2" d={veil(640, 54, 1, 2.1)} />
        <path className="glass g2 o2" d={veil(705, 44, 3, 4.4)} />
      </>,
      <>
        <path className="glass g3 o2" d={veil(750, 40, 1, 1.2)} />
        <path className="glass g4 o4" d={veil(800, 34, 2, 3.3)} />
        <path className="glass g4 o6" d={veil(850, 24, 1, 5.2)} />
        {feather(420, 420, 0.8, 38)}
        {feather(1190, 330, 1, -46)}
        {feather(1010, 760, 0.7, 64)}
        {feather(190, 640, 1.1, 20)}
        {feather(1430, 620, 0.9, -24)}
        <path
          className="wire o4"
          d={list(7, () => [420 + r() * 760, 90 + r() * 150])
            .map(([x, y]) => `M${n(x)} ${n(y)}q8-9 15 0 8-9 15 0`)
            .join('')}
        />
      </>,
    ];
  },
  // Light with nowhere to be, folding over itself.
  borealis: () => {
    // a ribbon: threads between two curves that cross, so it seems to turn over
    type Curve = number[];
    const ribbon = (key: string, p: Curve, q: Curve, k: number, c: [string, string], cls = '') =>
      list(k, i => {
        const t = i / (k - 1);
        const v = p.map((a, j) => n(a + (q[j] - a) * t));
        return (
          <path
            key={`${key}${i}`}
            className={`wire ${cls}`}
            style={{
              stroke: mix(c[0], c[1], t),
              opacity: n((0.25 + 0.6 * Math.abs(Math.cos(t * Math.PI * 1.5))) * 100) / 100,
            }}
            d={`M-40 ${v[0]}C${v[1]} ${v[2]} ${v[3]} ${v[4]} 800 ${v[5]}S${v[6]} ${v[7]} 1640 ${v[8]}`}
          />
        );
      });
    const r = seeded(5);
    return [
      <>
        <circle className="halo" cx="560" cy="300" r="260" />
        <path className="snowfield o6" d={list(90, () => disc(r() * W, r() * 560, 0.7 + r() * 1.6)).join('')} />
        {ribbon('a', [180, 220, 20, 520, 420, 190, 1240, 40, 260], [330, 260, 480, 470, 40, 330, 1160, 520, 60], 46, [
          '--sc-lit',
          '--sc-glass-1',
        ])}
      </>,
      <>
        {ribbon(
          'b',
          [620, 200, 330, 560, 820, 470, 1180, 700, 300],
          [470, 300, 760, 480, 300, 610, 1260, 260, 640],
          54,
          ['--sc-bloom', '--sc-glass-1'],
        )}
      </>,
      <>
        {ribbon(
          'c',
          [860, 260, 620, 500, 980, 740, 1220, 900, 610],
          [760, 180, 960, 620, 560, 880, 1120, 560, 900],
          44,
          ['--sc-lit', '--sc-bloom'],
        )}
        <path
          className="wire o6"
          d={[
            [470, 210, 60],
            [1130, 560, 84],
            [1000, 170, 34],
          ]
            .map(([x, y, q]) => disc(x, y, q))
            .join('')}
        />
        <path className="snowfield o2" d={disc(470, 210, 60) + disc(1130, 560, 84) + disc(1000, 170, 34)} />
        <path className="snowfield o6" d={disc(448, 184, 9) + disc(1098, 524, 13) + disc(988, 156, 5)} />
      </>,
    ];
  },
  // More. No, more than that.
  baroque: r => {
    const [cx, cy, rx, ry] = [800, 436, 292, 408];
    const rays = list(72, i => {
      const g = (i * Math.PI * 2) / 72;
      const L = 1.24 + (i % 2 ? 0.1 : 0.34) + r() * 0.16;
      const p = (k: number, d: number) => `${n(cx + Math.cos(g + d) * rx * k)} ${n(cy + Math.sin(g + d) * ry * k)}`;
      return `M${p(1, -0.03)}L${p(L, 0)}L${p(1, 0.03)}z`;
    });
    // an acanthus scroll: the stem curls in, and leaves break off it
    const scroll = (key: string, x: number, y: number, s: number, sx: number, g: number) => (
      <g key={key} transform={`translate(${x} ${y}) rotate(${g}) scale(${n(s * sx)} ${s})`}>
        <path
          className="gilt-stem"
          d="M0 0C30-54 92-78 136-46 172-18 160 34 118 36 88 36 76 4 98-10 110-16 122-6 116 4"
        />
        <path
          className="brass"
          d="M22-30Q12-66 40-92 42-62 58-52zM62-56Q60-96 94-114 88-82 104-64zM118-54Q132-90 168-92 148-70 148-44zM150-12Q186-14 204 14 176 10 158 20zM146 26Q172 40 172 70 150 52 130 48zM8-2Q-22-12-34-44-6-34 12-16z"
        />
        <path className="gilt-stem shine" d="M0-3C30-57 92-81 136-49" />
      </g>
    );
    const pilaster = (x: number) => (
      <g key={x}>
        <path className="mid" d={`M${x - 62} 0h124v900h-124z`} />
        <path className="far" d={`M${x - 40} 120h80v700h-80z`} />
        <path className="wire gold o6" d={`M${x - 40} 120h80v700h-80zM${x - 30} 130h60v680h-60z`} />
        <path
          className="brass"
          d={`M${x - 82} 58h164v16h-164zM${x - 72} 74h144l-14 24h-116zM${x - 76} 846h152v16h-152zM${x - 90} 862h180v40h-180z`}
        />
        {scroll(`a${x}`, x, 330, 0.36, 1, -90)}
        {scroll(`b${x}`, x, 330, 0.36, -1, 90)}
        {scroll(`c${x}`, x, 620, 0.36, 1, -90)}
        {scroll(`d${x}`, x, 620, 0.36, -1, 90)}
      </g>
    );
    // one curtain, gathered to its tassel
    const curtain = (
      <>
        <path
          className="glass"
          d="M-20-20H470C450 120 380 210 268 268 200 304 168 360 160 440 190 560 214 720 196 920H-20z"
        />
        <path
          className="fall"
          d="M420-20C396 110 330 196 232 246 190 268 160 300 146 340 180 250 250 210 300 150 350 90 372 40 380-20zM300-20C290 90 230 170 150 220 110 246 80 290 70 340 90 240 140 200 190 130 230 74 250 30 256-20zM150-20C146 80 100 150 40 200L-20 250V180C60 120 100 60 104-20zM150 460C176 580 196 740 178 920H140C160 740 150 590 130 460zM104 460C120 600 124 760 104 920H60C84 760 88 600 84 460zM50 460C58 620 50 780 30 920H-10V460z"
        />
        <path
          className="sheen o6"
          d="M446-20C424 116 356 204 252 256 330 200 392 120 412-20zM136 460C160 590 166 750 150 920h-14C152 750 146 600 126 460z"
        />
        <path className="wire gold fat" d="M470-20C450 120 380 210 268 268 200 304 168 360 160 440" />
        <path className="brass" d="M-20 428H176v26H-20zM166 440q34 6 34 34l-8 14 14 78h-46l14-78-8-14q0-20-14-30z" />
      </>
    );
    return [
      <>
        <circle className="halo" cx="800" cy="430" r="460" />
        {[60, 1540, 404, 1196].map(pilaster)}
        <path className="brass" d="M-20-10H1620V30H-20z" />
        <path className="etch" d={list(66, i => `M${i * 25} 4h14v18h-14z`).join('')} />
      </>,
      <>
        <path className="gild o6" d={rays.join('')} />
        <ellipse className="near" cx={cx} cy={cy} rx={rx + 26} ry={ry + 26} />
        <image href={ceiling} x={cx - rx} y={cy - ry} width={rx * 2} height={ry * 2} preserveAspectRatio="none" />
        <ellipse className="moulding" cx={cx} cy={cy} rx={rx + 10} ry={ry + 10} />
        <ellipse className="moulding light" cx={cx} cy={cy} rx={rx + 4} ry={ry + 4} />
        <ellipse className="moulding beads" cx={cx} cy={cy} rx={rx + 21} ry={ry + 21} />
        {scroll('l1', cx - 20, 858, 1, -1, 0)}
        {scroll('r1', cx + 20, 858, 1, 1, 0)}
        {scroll('l2', cx - 210, 768, 0.8, -1, 34)}
        {scroll('r2', cx + 210, 768, 0.8, 1, -34)}
        {scroll('l3', cx - 16, 40, 0.86, -1, 22)}
        {scroll('r3', cx + 16, 40, 0.86, 1, -22)}
        {scroll('l4', cx - 306, 380, 0.62, -1, 78)}
        {scroll('r4', cx + 306, 380, 0.62, 1, -78)}
        <path className="brass" d="M800 800q34 16 34 46t-34 50q-34-20-34-50t34-46z" />
      </>,
      <>
        {curtain}
        <g transform="translate(1600 0) scale(-1 1)">{curtain}</g>
      </>,
    ];
  },
};
