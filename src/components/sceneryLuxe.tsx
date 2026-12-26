// biome-ignore-all lint/correctness/useJsxKeyInIterable: a scene is three fixed layers, not a list
import { disc, H, n, type Rng, seeded, tower, W, windows } from './draw';
import type { Scene } from './scenery';

// ---------- Places somebody paid a great deal for ----------
// Drawn like the rest (scenery.tsx), but in gradients: polished metal, lacquer and cut stone are only light changing over
// a shape. Every stop is one of the theme's own --sc-* colours, or a mix of two.

const list = <T,>(k: number, f: (i: number) => T) => Array.from({ length: k }, (_, i) => f(i));
const v = (name: string) => `var(--${name})`;
/** From a to b, both tokens. */
const mix = (a: string, b: string, t: number) => `color-mix(in oklab, ${v(b)} ${Math.round(t * 100)}%, ${v(a)})`;
type Stops = [offset: number, color: string, opacity?: number][];
const stops = (all: Stops) =>
  all.map(([o, c, a], i) => <stop key={i} offset={n(o * 100) / 100} style={{ stopColor: c, stopOpacity: a ?? 1 }} />);
/** Across a shape's own box; `down` from its top to its foot, `slant` how far the light leans. */
const Lin = ({ id, all, down, slant = 0 }: { id: string; all: Stops; down?: boolean; slant?: number }) => (
  <linearGradient id={id} x1="0" y1="0" x2={down ? 0 : 1} y2={down ? 1 : slant}>
    {stops(all)}
  </linearGradient>
);
const Rad = ({ id, all, at = [0.5, 0.5] }: { id: string; all: Stops; at?: [number, number] }) => (
  <radialGradient id={id} cx={at[0]} cy={at[1]} r="0.7">
    {stops(all)}
  </radialGradient>
);
const line = (p: (readonly [number, number])[]) => p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L');

/** One prism of crystal on x,y, pointing along g: a dark side, a lit one, and the cut of its tip. */
function prism(x: number, y: number, g: number, len: number, w: number) {
  const [c, s] = [Math.cos(g), Math.sin(g)];
  const p = (along: number, side: number) => [x + c * along - s * side, y + s * along + c * side] as const;
  const [neck, ridge] = [len - w * 1.1, -w * 0.12];
  return {
    dark: `M${line([p(-20, -w / 2), p(neck, -w / 2), p(neck - w * 0.2, ridge), p(-20, ridge)])}z`,
    lit: `M${line([p(-20, ridge), p(neck - w * 0.2, ridge), p(neck, w / 2), p(-20, w / 2)])}z`,
    tipDark: `M${line([p(neck, -w / 2), p(len, 0), p(neck - w * 0.2, ridge)])}z`,
    tip: `M${line([p(neck - w * 0.2, ridge), p(len, 0), p(neck, w / 2)])}z`,
    edge: `M${line([p(-20, ridge), p(neck - w * 0.2, ridge), p(len, 0)])}M${line([p(neck, -w / 2), p(neck - w * 0.2, ridge), p(neck, w / 2)])}`,
  };
}
const Prisms = ({ all, id }: { all: ReturnType<typeof prism>[]; id: string }) => (
  <>
    {all.map((p, i) => (
      <g key={i}>
        <path d={p.dark} fill={`url(#${id}D)`} />
        <path d={p.lit} fill={`url(#${id}L)`} />
        <path d={p.tipDark} style={{ fill: mix('sc-bloom', 'sc-glass-0', 0.35) }} />
        <path d={p.tip} style={{ fill: mix('sc-bloom', 'sc-lit', 0.6) }} />
        <path className="wire thin o4" d={p.edge} />
      </g>
    ))}
  </>
);

export const LUXE_SCENES: Record<string, (r: Rng) => Scene> = {
  // Sheets of red metal, poured one over the other and polished while they were still moving.
  ruby: () => {
    const sheet = (i: number, y: number, amp: number, phase: number) => {
      const top = list(81, k => {
        const x = -20 + k * 20.5;
        const u = x / W;
        return [
          x,
          y + amp * Math.sin(u * 5.2 + phase) + amp * 0.42 * Math.sin(u * 11 + phase * 2.3) - (u - 0.5) * 170,
        ] as const;
      });
      // where the light lies on this one
      const at = 0.2 + ((phase * 0.37) % 0.6);
      const deep = i / 8;
      const [dark, body] = [mix('sc-mid', 'sc-near', deep), mix('sc-glass-0', 'sc-mid', deep * 0.8)];
      const red = mix('sc-disc', 'sc-mid', deep * 0.6);
      const low = (d: number) =>
        `M${line(top.map(([x, y]) => [x, y + d + d * 0.5 * Math.sin((x / W) * 4 + phase)] as const))}`;
      return (
        <g key={i}>
          <Lin
            id={`rbH${i}`}
            slant={0.55}
            all={[
              [0, dark],
              [at - 0.2, body],
              [at - 0.07, red],
              [at, mix('sc-disc', 'sc-lit', 0.42 - deep * 0.4)],
              [at + 0.03, red],
              [at + 0.17, body],
              [at + 0.3, dark],
              [Math.min(0.94, at + 0.44), mix('sc-disc', 'sc-mid', 0.3 + deep * 0.5)],
              [1, dark],
            ]}
          />
          <path d={`M${line(top)}V${H + 20}H-20z`} fill={`url(#rbH${i})`} />
          <path d={`M${line(top)}V${H + 20}H-20z`} fill="url(#rbV)" />
          {/* what it reflects of the sheet above, and its own rolled edge */}
          {[7, 17, 34].map((d, j) => (
            <path
              key={d}
              className="wire"
              style={{ stroke: 'url(#rbE)', strokeWidth: 1.6 - j * 0.35, opacity: 0.42 - j * 0.12 }}
              d={low(d)}
            />
          ))}
          <path className="wire" style={{ stroke: 'url(#rbE)', strokeWidth: 3.4 - deep }} d={`M${line(top)}`} />
        </g>
      );
    };
    const defs = (
      <defs>
        <Lin
          id="rbV"
          down
          all={[
            [0, v('sc-lit'), 0.2],
            [0.03, v('sc-disc'), 0.05],
            [0.16, v('sc-mid'), 0.3],
            [0.3, v('sc-mid'), 0.72],
            [0.6, v('sc-near'), 0.92],
            [1, v('sc-near')],
          ]}
        />
        <Lin
          id="rbE"
          all={[
            [0, v('sc-disc'), 0.1],
            [0.3, v('sc-lit')],
            [0.45, v('sc-disc'), 0.4],
            [0.7, v('sc-lit'), 0.9],
            [1, v('sc-disc'), 0.1],
          ]}
        />
      </defs>
    );
    return [
      <>
        {defs}
        <ellipse className="halo" cx="1120" cy="190" rx="460" ry="190" />
        {sheet(0, 250, 74, 0.4)}
        {sheet(1, 345, 66, 1.5)}
        {sheet(2, 440, 78, 2.7)}
      </>,
      <>
        {sheet(4, 545, 62, 3.9)}
        {sheet(5, 645, 70, 5.2)}
      </>,
      <>
        {sheet(6, 752, 48, 6.3)}
        {sheet(7, 836, 36, 7.7)}
      </>,
    ];
  },
  // It has been awake for some time.
  wyrm: r => {
    // low and to the side: clear of the titles, and of the small panel on its card in the Appearance window
    const [ex, ey] = [1170, 610];
    const TIERS = 6;
    /** Rows of scales, the lowest first: each lies over the one under it. */
    const hide = (from: number, to: number, w: number, dim: number) => {
      const step = w * 0.62;
      const rows = Math.ceil((to - from) / step);
      return list(rows, q => {
        const j = rows - 1 - q;
        const y = from + j * step;
        return list(Math.ceil(W / w) + 2, i => {
          const x = (i - 0.5) * w + (j % 2 ? w / 2 : 0);
          const far = Math.hypot((x - ex) / 760, (y - ey) / 520);
          const t = Math.max(0, Math.min(TIERS - 1, Math.round(far * 5.4 + dim + (r() - 0.5) * 1.3)));
          const [a, b] = [w * 0.56, w * 1.16];
          return (
            <g key={`${j}-${i}`} transform={`translate(${n(x)} ${n(y)})`}>
              <path
                className="scale"
                fill={`url(#wy${t})`}
                d={`M${n(-a)} 0C${n(-a)} ${n(b * 0.5)} ${n(-a * 0.5)} ${n(b * 0.8)} 0 ${n(b)} ${n(a * 0.5)} ${n(b * 0.8)} ${n(a)} ${n(b * 0.5)} ${n(a)} 0z`}
              />
              <path
                className="sheen"
                style={{ fill: 'var(--sc-disc)', opacity: n(0.42 - t * 0.08) }}
                d={`M${n(-a * 0.08)} ${n(b * 0.3)}Q${n(-a * 0.5)} ${n(b * 0.5)} ${n(-a * 0.06)} ${n(b * 0.9)}z`}
              />
            </g>
          );
        });
      });
    };
    const lash = seeded(9);
    const lids = 'M-214 22C-136-104 84-142 212-34 118 92-96 118-214 22z';
    return [
      <>
        <defs>
          {list(TIERS, t => (
            <Lin
              key={t}
              id={`wy${t}`}
              down
              all={[
                [0, v('sc-near')],
                [0.42, mix('sc-mid', 'sc-near', t / TIERS)],
                [0.78, mix('sc-glass-0', 'sc-near', t / (TIERS + 0.4))],
                [0.93, mix('sc-disc', 'sc-near', t / (TIERS + 0.2))],
                [1, mix('sc-lit', 'sc-near', Math.min(1, 0.25 + t / TIERS))],
              ]}
            />
          ))}
          <Rad
            id="wyIris"
            all={[
              [0, v('sc-lit')],
              [0.3, v('gold')],
              [0.58, v('sc-bloom')],
              [0.78, v('sc-glass-0')],
              [1, v('sc-near')],
            ]}
          />
          <Lin
            id="wyLid"
            all={[
              [0, v('sc-near')],
              [0.26, v('sc-glass-0')],
              [0.44, v('sc-disc')],
              [0.52, mix('sc-disc', 'sc-lit', 0.6)],
              [0.6, v('sc-disc')],
              [0.8, v('sc-glass-0')],
              [1, v('sc-near')],
            ]}
          />
          <clipPath id="wyClip">
            <path d={lids} />
          </clipPath>
        </defs>
        {hide(-70, H, 92, 0)}
        <ellipse className="fold" cx={ex} cy={ey} rx="300" ry="170" />
        <g transform={`translate(${ex} ${ey})`}>
          <ellipse className="halo" rx="250" ry="130" />
          <path className="near" d={lids} stroke="var(--sc-near)" strokeWidth="34" strokeLinejoin="round" />
          <g clipPath="url(#wyClip)">
            <circle r="140" fill="url(#wyIris)" />
            <path
              className="wire thin o6"
              style={{ stroke: 'var(--sc-near)' }}
              d={list(64, i => {
                const g = (i * Math.PI) / 32;
                const [a, b] = [26 + lash() * 26, 104 + lash() * 30];
                return `M${n(Math.cos(g) * a)} ${n(Math.sin(g) * a)}L${n(Math.cos(g) * b)} ${n(Math.sin(g) * b)}`;
              }).join('')}
            />
            <path className="near" d="M4-128Q34-4 0 122-34-4 4-128z" />
            <path className="lit" d="M34-66q26 6 30 34-30 0-30-34z" />
            <path className="fall" d="M-220-140H220V-40C84-120-120-90-214 30z" style={{ opacity: 0.6 }} />
          </g>
          <path d={lids} fill="none" stroke="url(#wyLid)" strokeWidth="7" strokeLinejoin="round" />
          {/* the brow: plates lying over one another, the last one over the eye */}
          {[
            'M-300-40C-226-170-40-238 128-222 220-212 286-176 330-120 214-168 40-190-100-150-190-124-256-88-300-40z',
            'M-286-14C-214-136-40-204 118-188 206-178 266-144 304-92 196-138 40-158-90-122-178-96-240-62-286-14z',
            'M-262 14C-196-104-40-166 104-154 184-146 238-114 270-66 174-108 40-124-78-92-164-66-222-32-262 14z',
          ].map(d => (
            <path key={d} fill="url(#wyLid)" stroke="var(--sc-near)" strokeWidth="4" strokeLinejoin="round" d={d} />
          ))}
          <path
            className="wire o6"
            d="M-222 62C-120 156 96 140 224 26M-190 92C-96 178 92 164 214 70"
            style={{ stroke: 'url(#wyLid)', strokeWidth: 5 }}
          />
        </g>
      </>,
      null,
      <>
        <defs>
          <Lin
            id="wyDark"
            down
            all={[
              [0, v('sc-near'), 0],
              [1, v('sc-near'), 0.94],
            ]}
          />
        </defs>
        <path d={`M-20 720H1620V${H + 20}H-20z`} fill="url(#wyDark)" />
      </>,
    ];
  },
  // Every line in the room leads to the door, and the door is gold.
  regent: r => {
    const [cx, y0] = [800, 640];
    const wedge = (a: number, b: number, k: number, R: number) =>
      `M${line([
        [cx + Math.cos(a) * k, y0 + Math.sin(a) * k],
        [cx + Math.cos(a) * R, y0 + Math.sin(a) * R],
        [cx + Math.cos(b) * R, y0 + Math.sin(b) * R],
        [cx + Math.cos(b) * k, y0 + Math.sin(b) * k],
      ])}z`;
    const arch = (R: number) => `M${cx - R} ${y0}A${R} ${R} 0 0 1 ${cx + R} ${y0}`;
    const g = (i: number, k: number) => Math.PI + (i * Math.PI) / k;
    /** Scallops, each of three leaves: the cloth of the whole period. */
    const fans = (x: number, y: number, R: number) =>
      [1, 0.72, 0.44].map(k => `M${n(x - R * k)} ${y}A${n(R * k)} ${n(R * k)} 0 0 1 ${n(x + R * k)} ${y}`).join('') +
      list(5, i => {
        const a = g(i + 1, 6);
        return `M${x} ${y}L${n(x + Math.cos(a) * R)} ${n(y + Math.sin(a) * R)}`;
      }).join('');
    const pillar = (x: number, w: number) => (
      <g key={x}>
        <rect x={x - w / 2} y="60" width={w} height="800" fill="url(#rgWood)" />
        <path
          className="wire thin"
          style={{ stroke: 'url(#rgGoldV)' }}
          d={list(
            5,
            i => `M${n(x + (i - 2) * w * 0.17)} ${230 - Math.abs(i - 2) * 26}V${730 + Math.abs(i - 2) * 22}`,
          ).join('')}
        />
        {[0, 1, 2, 3].map(i => (
          <g key={i}>
            <rect
              x={x - w * (0.92 - i * 0.12)}
              y={60 + i * 24}
              width={w * (1.84 - i * 0.24)}
              height="17"
              fill="url(#rgGold)"
            />
            <rect
              x={x - w * (0.92 - i * 0.12)}
              y={846 - i * 24}
              width={w * (1.84 - i * 0.24)}
              height="17"
              fill="url(#rgGold)"
            />
          </g>
        ))}
        {/* a lamp, all glass and steps */}
        <ellipse className="halo" cx={x} cy="430" rx={w * 0.8} ry="120" />
        <path
          fill="url(#rgLamp)"
          stroke="var(--gold)"
          strokeWidth="2"
          d={`M${x} 540L${x - 15} 505V360h8v-26h7l0-24 0 24h7v26h8V505z`}
        />
        <path className="etch" d={`M${x - 15} 392h30M${x - 15} 430h30M${x - 15} 468h30M${x} 334V540`} />
      </g>
    );
    return [
      <>
        <defs>
          <Lin
            id="rgGold"
            all={[
              [0, mix('gold', 'sc-near', 0.62)],
              [0.22, v('gold')],
              [0.42, v('sc-lit')],
              [0.55, v('gold')],
              [0.8, mix('gold', 'sc-near', 0.5)],
              [1, v('gold')],
            ]}
          />
          <Lin
            id="rgGoldV"
            down
            all={[
              [0, v('sc-lit')],
              [0.4, v('gold')],
              [0.75, mix('gold', 'sc-near', 0.6)],
              [1, v('gold')],
            ]}
          />
          <Lin
            id="rgWood"
            all={[
              [0, v('sc-near')],
              [0.28, v('sc-mid')],
              [0.42, v('sc-disc')],
              [0.52, v('sc-far')],
              [0.8, v('sc-mid')],
              [1, v('sc-near')],
            ]}
          />
          <Lin
            id="rgLamp"
            down
            all={[
              [0, v('sc-lit')],
              [0.5, v('sc-lit')],
              [1, v('gold')],
            ]}
          />
          <Rad
            id="rgSun"
            at={[0.5, 1]}
            all={[
              [0, v('sc-lit')],
              [0.45, v('gold')],
              [1, mix('gold', 'sc-near', 0.6)],
            ]}
          />
          <Lin
            id="rgFloor"
            down
            all={[
              [0, v('sc-disc')],
              [0.25, v('sc-mid')],
              [1, v('sc-near')],
            ]}
          />
        </defs>
        {list(28, i => (
          <path
            key={i}
            style={{ fill: i % 2 ? mix('sc-far', 'sc-mid', 0.7) : mix('sc-far', 'sc-disc', 0.45) }}
            d={wedge(g(i, 28), g(i + 1, 28), 0, 1300)}
          />
        ))}
        <path
          className="wire o6"
          style={{ stroke: 'url(#rgGoldV)' }}
          d={list(27, i => {
            const a = g(i + 1, 28);
            return `M${n(cx + Math.cos(a) * 252)} ${n(y0 + Math.sin(a) * 252)}L${n(cx + Math.cos(a) * 1300)} ${n(y0 + Math.sin(a) * 1300)}`;
          }).join('')}
        />
        <circle className="halo" cx={cx} cy={y0 - 60} r="330" />
        {/* the door */}
        <path className="near" d={`${arch(250)}z`} />
        {list(12, i => (
          <path
            key={i}
            fill="url(#rgGold)"
            style={{ opacity: i % 2 ? 0.95 : 0.6 }}
            d={wedge(g(i, 12) + 0.018, g(i + 1, 12) - 0.018, 126, 226)}
          />
        ))}
        <path fill="url(#rgSun)" d={`${arch(112)}z`} />
        {[
          [250, 9],
          [268, 3],
          [372, 5],
          [388, 2],
          [520, 9],
          [540, 3],
          [700, 4],
        ].map(([R, w]) => (
          <path key={R} className="wire" style={{ stroke: 'url(#rgGold)', strokeWidth: w }} d={arch(R)} />
        ))}
        {/* the floor gives it all back, darker */}
        <rect x="-20" y={y0} width={W + 40} height={H - y0 + 20} fill="url(#rgFloor)" />
        <g transform={`translate(0 ${y0 * 1.5}) scale(1 -.5)`} style={{ opacity: 0.3 }}>
          <path fill="url(#rgSun)" d={`${arch(112)}z`} />
          {[250, 372, 520].map(R => (
            <path key={R} className="wire fat" style={{ stroke: 'url(#rgGold)' }} d={arch(R)} />
          ))}
        </g>
        <path
          className="wire thin o4"
          style={{ stroke: 'var(--gold)' }}
          d={
            list(25, i => `M${cx + (i - 12) * 46} ${y0}L${cx + (i - 12) * 330} ${H + 20}`).join('') +
            [664, 700, 756, 838].map(y => `M-20 ${y}H1620`).join('')
          }
        />
        <path d={`M-20 ${y0 - 4}H1620v8H-20z`} fill="url(#rgGold)" />
      </>,
      <>{[70, 292, 1308, 1530].map((x, i) => pillar(x, i % 3 ? 74 : 96))}</>,
      <>
        <path className="near" d="M-20-20H1620V48H-20zM-20 858H1620V920H-20z" />
        <path
          className="wire"
          style={{ stroke: 'url(#rgGold)' }}
          d={list(21, i => fans(i * 80, 46, 40) + fans(i * 80 + 40, 906, 40)).join('')}
        />
        <path d="M-20 48H1620v6H-20zM-20 856H1620v6H-20z" fill="url(#rgGold)" />
        <path className="lit o4" d={list(26, () => disc(r() * W, 80 + r() * 560, 0.8 + r() * 1.4)).join('')} />
      </>,
    ];
  },
  // The astronomer was given a budget, and then asked for more.
  sapphire: r => {
    const [cx, cy] = [1010, 330];
    const ring = (R: number, k: number, turn: number, w: number, id = 'spRose') => (
      <g key={`${R}-${turn}`} transform={`rotate(${turn} ${cx} ${cy})`}>
        <ellipse className="wire" cx={cx} cy={cy} rx={R} ry={R * k} style={{ stroke: `url(#${id})`, strokeWidth: w }} />
        {w > 6 ? (
          <ellipse
            className="wire thin dark"
            cx={cx}
            cy={cy}
            rx={R}
            ry={R * k}
            strokeDasharray="2 11"
            strokeWidth="5"
          />
        ) : null}
      </g>
    );
    const pearl = (x: number, y: number, q: number, id: string) => (
      <circle key={x} cx={x} cy={y} r={q} fill={`url(#${id})`} />
    );
    /** An onion dome on its drum, with a finial. */
    const dome = (x: number, y: number, w: number) => {
      const h = w / 2;
      return (
        `M${n(x - h * 0.8)} ${y}C${n(x - h * 1.5)} ${n(y - h * 0.9)} ${n(x - h * 0.5)} ${n(y - h * 1.5)} ${x} ${n(y - h * 2.5)}` +
        `C${n(x + h * 0.5)} ${n(y - h * 1.5)} ${n(x + h * 1.5)} ${n(y - h * 0.9)} ${n(x + h * 0.8)} ${y}z`
      );
    };
    const halls = [
      { x: 560, w: 60, y: 610 },
      { x: 660, w: 84, y: 560 },
      { x: 800, w: 150, y: 520 },
      { x: 940, w: 84, y: 560 },
      { x: 1040, w: 60, y: 610 },
      { x: 180, w: 70, y: 640 },
      { x: 1420, w: 76, y: 630 },
    ];
    const foot = 742;
    return [
      <>
        <defs>
          <Lin
            id="spRose"
            all={[
              [0, mix('sc-glass-3', 'sc-near', 0.6)],
              [0.25, v('sc-glass-3')],
              [0.42, v('sc-lit')],
              [0.58, v('sc-glass-3')],
              [0.8, mix('sc-glass-3', 'sc-near', 0.65)],
              [1, v('sc-glass-3')],
            ]}
          />
          <Lin
            id="spViolet"
            all={[
              [0, mix('sc-bloom', 'sc-near', 0.6)],
              [0.4, v('sc-bloom')],
              [0.55, v('sc-lit')],
              [0.7, v('sc-bloom')],
              [1, mix('sc-bloom', 'sc-near', 0.6)],
            ]}
          />
          {(
            [
              ['spSun', 'sc-glass-3'],
              ['spA', 'sc-bloom'],
              ['spB', 'sc-glass-1'],
            ] as const
          ).map(([id, c]) => (
            <Rad
              key={id}
              id={id}
              at={[0.34, 0.3]}
              all={[
                [0, v('sc-lit')],
                [0.3, v(c)],
                [0.75, mix(c, 'sc-near', 0.72)],
                [1, v('sc-near')],
              ]}
            />
          ))}
          <Lin
            id="spHall"
            down
            all={[
              [0, mix('sc-far', 'sc-bloom', 0.42)],
              [0.5, v('sc-far')],
              [0.8, v('sc-mid')],
              [1, v('sc-near')],
            ]}
          />
          <Lin
            id="spDome"
            all={[
              [0, v('sc-near')],
              [0.3, v('sc-glass-0')],
              [0.42, v('sc-bloom')],
              [0.55, v('sc-glass-0')],
              [1, v('sc-near')],
            ]}
          />
          <Lin
            id="spSea"
            down
            all={[
              [0, v('sc-glass-0')],
              [0.3, v('sc-mid')],
              [1, v('sc-near')],
            ]}
          />
        </defs>
        <ellipse className="halo" cx={cx} cy={cy} rx="430" ry="260" />
        <ellipse
          className="halo"
          cx="250"
          cy="200"
          rx="330"
          ry="150"
          style={{ fill: 'var(--sc-glass-1)', opacity: 0.22 }}
        />
        <path className="lit o6" d={list(150, () => disc(r() * W, r() * 640, 0.6 + r() * 1.5)).join('')} />
        {ring(420, 1, 0, 3)}
        {ring(396, 1, 0, 14)}
        {ring(372, 0.34, -24, 9)}
        {ring(330, 0.42, 38, 6, 'spViolet')}
        {ring(276, 0.24, 82, 6)}
        {ring(232, 0.5, -52, 4, 'spViolet')}
        {ring(168, 0.36, 14, 4)}
        <circle className="halo" cx={cx} cy={cy} r="110" style={{ fill: 'var(--sc-glass-3)', opacity: 0.5 }} />
        {pearl(cx, cy, 62, 'spSun')}
        {pearl(cx - 336, cy + 148, 34, 'spA')}
        {pearl(cx + 268, cy + 206, 24, 'spB')}
        {pearl(cx + 142, cy - 176, 17, 'spA')}
        {pearl(cx - 176, cy - 98, 20, 'spB')}
        {pearl(cx + 356, cy - 140, 13, 'spSun')}
      </>,
      <>
        <path
          fill="url(#spHall)"
          d={
            halls.map(({ x, w, y }) => `M${x - w * 0.42} ${foot}V${y}h${n(w * 0.84)}V${foot}z`).join('') +
            `M500 ${foot}V660h600V${foot}zM90 ${foot}v-54h260v54zM1290 ${foot}v-58h260v58z` +
            [470, 1130, 60, 380, 1260, 1580].map(x => tower(x, foot, 22, 190, 'spire')).join('')
          }
        />
        {halls.map(({ x, w, y }) => (
          <g key={x}>
            <path d={dome(x, y, w)} fill="url(#spDome)" />
            <path d={`M${n(x - w * 0.46)} ${y - 4}h${n(w * 0.92)}v8h${n(-w * 0.92)}z`} fill="url(#spRose)" />
            <path
              className="wire"
              style={{ stroke: 'var(--sc-glass-3)' }}
              d={`M${x} ${n(y - w * 1.22)}v-22${disc(x, y - w * 1.22 - 27, 4)}`}
            />
          </g>
        ))}
        <path
          className="lit glow"
          d={
            halls.map(({ x, w, y }) => windows(r, x, foot, w, foot - y, 5)).join('') +
            windows(r, 800, foot, 900, 70, 22)
          }
        />
        <path d={`M-20 ${foot - 3}H1620v6H-20z`} fill="url(#spRose)" />
        <rect x="-20" y={foot + 3} width={W + 40} height={H - foot + 20} fill="url(#spSea)" />
        <path
          className="glitter"
          style={{ stroke: 'var(--sc-glass-3)' }}
          d={list(46, () => {
            const y = foot + 12 + r() * 76;
            const x = cx + (r() - 0.5) * (260 + (y - foot) * 4);
            return `M${n(x)} ${n(y)}h${n(14 + r() * 46)}`;
          }).join('')}
        />
      </>,
      <>
        {/* the terrace it is all seen from */}
        <path
          className="near"
          d={`M-20 838H1620v12H-20zM-20 888H1620V920H-20z${list(
            41,
            i => `M${i * 40 + 14} 850q-9 12 0 20t0 20h12q-9-12 0-20t0-20z`,
          ).join('')}`}
        />
        <path d="M-20 834H1620v4H-20z" fill="url(#spRose)" />
      </>,
    ];
  },
  // Plain grey from outside. Somebody cut it open.
  geode: r => {
    const q = seeded(31);
    const wave = list(5, i => ({ k: i + 2, p: q() * 6.3, a: (0.055 + q() * 0.04) / (1 + i * 0.35) }));
    /** The outline of a band: all share one shape, and wander a little from it. */
    const point = (g: number, R: number, own: number) => {
      const w = wave.reduce((s, o) => s + o.a * Math.sin(o.k * g + o.p + own), 1);
      return [800 + Math.cos(g) * R * 1.34 * w, 440 + Math.sin(g) * R * w] as const;
    };
    const band = (R: number, own: number) => `M${line(list(120, i => point((i * Math.PI) / 60, R, own)))}z`;
    const inks = ['sc-glass-0', 'sc-mid', 'sc-glass-1', 'sc-glass-0', 'sc-bloom', 'sc-far', 'sc-glass-1', 'sc-mid'];
    const radii: number[] = [];
    for (let R = 930; R > 318; R -= 9 + r() * 30) radii.push(R);
    const grown = (count: number, R: number, lo: number, hi: number) =>
      list(count, i => {
        const g = ((i + r() * 0.7) * Math.PI * 2) / count;
        const [x, y] = point(g, R, 0);
        const len = lo + r() * (hi - lo);
        return prism(x, y, Math.atan2(440 - y, 800 - x) + (r() - 0.5) * 0.7, len, len * (0.24 + r() * 0.12));
      });
    const cluster = (x: number, s: number) =>
      [-0.62, 0.55, -0.3, 0.26, -0.04].map((lean, i) =>
        prism(x + lean * 210 * s, H + 20, -Math.PI / 2 + lean, (170 + i * 42 + r() * 40) * s, (58 + i * 7) * s),
      );
    return [
      <>
        <defs>
          <Rad
            id="gdHole"
            all={[
              [0, v('sc-bloom')],
              [0.34, mix('sc-bloom', 'sc-near', 0.6)],
              [1, v('sc-near')],
            ]}
          />
          {(
            [
              ['gdD', 'sc-glass-0', 'sc-near'],
              ['gdL', 'sc-bloom', 'sc-glass-0'],
            ] as const
          ).map(([id, a, b]) => (
            <Lin
              key={id}
              id={id}
              down
              all={[
                [0, v(a)],
                [0.5, mix(a, b, 0.45)],
                [1, v(b)],
              ]}
            />
          ))}
          <Lin
            id="gdVein"
            all={[
              [0, mix('sc-glass-3', 'sc-near', 0.5)],
              [0.2, v('sc-glass-3')],
              [0.32, v('sc-lit')],
              [0.45, mix('sc-glass-3', 'sc-near', 0.4)],
              [0.7, v('sc-glass-3')],
              [0.82, v('sc-lit')],
              [1, mix('sc-glass-3', 'sc-near', 0.5)],
            ]}
          />
        </defs>
        {radii.map((R, i) => (
          <path
            key={R}
            d={band(R, i * 0.045)}
            style={{
              fill: mix(inks[i % inks.length], 'sc-near', 0.2 + 0.52 * ((R - 318) / 612)),
              stroke: i % 5 === 2 ? 'url(#gdVein)' : 'var(--sc-lit)',
              strokeWidth: i % 5 === 2 ? 6 : 1.4,
              strokeOpacity: i % 5 === 2 ? 1 : 0.26,
            }}
          />
        ))}
        <path
          d={band(312, 0)}
          fill="url(#gdHole)"
          style={{ stroke: 'url(#gdVein)', strokeWidth: 9, strokeLinejoin: 'round' }}
        />
        <Prisms id="gd" all={grown(46, 306, 60, 150)} />
        <ellipse className="halo" cx="800" cy="440" rx="240" ry="150" />
      </>,
      <Prisms id="gd" all={[...cluster(330, 0.8), ...cluster(1290, 0.9)]} />,
      <Prisms id="gd" all={[...cluster(60, 1.35), ...cluster(1530, 1.5), ...cluster(760, 0.6)]} />,
    ];
  },
};
