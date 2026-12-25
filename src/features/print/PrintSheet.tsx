import { observer } from 'mobx-react-lite';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BACKGROUNDS } from '../../data/backgrounds';
import { ABILITIES, CLASSES, SKILLS } from '../../data/classes-races';
import { splitMeta } from '../../data/spells';
import { buildCard } from '../../party/card';
import { atkSummary } from '../../rules/attacks';
import { abbr3, hdCount, rulesHitDice } from '../../rules/build';
import { castingClasses, freeLabel, mainCaster, spellClassOf } from '../../rules/casting';
import { classCastAbility, className } from '../../rules/classes';
import { spellDCAtk, spellIsConc } from '../../rules/cockpit';
import { amod, effSkill, fxSaveProf, score } from '../../rules/effects';
import { speedText } from '../../rules/hud';
import { saveTotal, skillTotal } from '../../rules/tempMods';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Feature } from '../../types';
import { fmt, num } from '../../util';
import { sizeStep, TRAIT_STEPS } from './layout';

// ---------- Printable character sheet ----------
// The classic three-page character sheet layout — main page, details, spells — drawn by the binder itself (no
// third-party art), filled from the same functions the tabs use, so paper and screen agree. Mounted only while
// printing (Settings → Print); print.css lays it out out of sight on screen and shows it under @media print. The browser prints it, so the app's own fonts
// (Hebrew included) carry over. Writable boxes the player fills at the table (current HP, slots spent…) stay blank.

/** Opens the print dialog over a freshly mounted sheet; it unmounts once the dialog closes. */
export function printSheet() {
  ui.settings = false;
  ui.printSheet = true;
  addEventListener(
    'afterprint',
    () => {
      ui.printSheet = false;
    },
    { once: true },
  );
  // Let React mount it, the Hebrew overlay (when on) translate it and the sheet settle which features go on page 2
  // before the dialog snapshots the page.
  setTimeout(() => window.print(), 450);
}

const txt = (v: unknown) => String(v ?? '').trim();
const AB_SHORT: Record<string, string> = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };

/** A framed box with its caption underneath, the way the classic sheet labels everything. */
const Box = ({ label, className = '', children }: { label: string; className?: string; children?: ReactNode }) => (
  <section className={`ps-box ${className}`.trim()}>
    <div className="ps-box-in">{children}</div>
    <h3 className="ps-cap">{label}</h3>
  </section>
);
/** An underlined field with its label below (the header strips). */
const Line = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="ps-line">
    <span className="ps-line-v">{value}</span>
    <small>{label}</small>
  </div>
);
const Dot = ({ on, exp }: { on?: boolean; exp?: boolean }) => (
  <i className={`ps-dot${exp ? ' exp' : on ? ' on' : ''}`} />
);
const Pips = ({ n, cls = '' }: { n: number; cls?: string }) => (
  <span className={`ps-pips ${cls}`.trim()} aria-hidden="true">
    {Array.from({ length: Math.min(n, 20) }, (_, i) => (
      <i key={i} />
    ))}
  </span>
);
const restLabel = (per?: string) => (per === 'long' ? 'long rest' : per === 'short' ? 'short rest' : '');

/** A feature as one paragraph: its name, boxes for its uses, and its text. */
const FeatLine = ({ f }: { f: Feature }) => (
  <p className="ps-feat">
    <b>
      <bdi>{f.title}</bdi>
    </b>
    {num(f.usesMax) > 0 ? (
      <>
        {' '}
        <Pips n={num(f.usesMax)} />
        {restLabel(f.usesPer) ? <small>{` / ${restLabel(f.usesPer)}`}</small> : null}
      </>
    ) : null}
    {txt(f.desc) ? (
      <span className="ps-feat-d">
        {' — '}
        <bdi>{txt(f.desc)}</bdi>
      </span>
    ) : null}
  </p>
);

/** A free-text box's paragraph: starts a size smaller for each length threshold it passes (s0 normal … s3 smallest),
 *  and the sheet then shrinks it further, measured, until it fits its box (fitText). */
const Prose = ({ text, steps, pre }: { text: string; steps: number[]; pre?: boolean }) => (
  <p className={`ps-text ps-fit ps-s${sizeStep(text, steps)}${pre ? ' ps-pre' : ''}`}>
    <bdi>{text}</bdi>
  </p>
);

const TRAITS = () =>
  [
    ['Personality Traits', txt(S.personality)],
    ['Ideals', txt(S.ideals)],
    ['Bonds', txt(S.bonds)],
    ['Flaws', txt(S.flaws)],
  ] as const;

/** The name banner every page opens with, and the page's own header fields beside it. */
const Head = ({ nameLabel, name, children }: { nameLabel: string; name: string; children: ReactNode }) => (
  <div className="ps-head">
    <div className="ps-name">
      <span className="ps-name-v">
        <bdi>{name}</bdi>
      </span>
      <small>{nameLabel}</small>
    </div>
    <div className="ps-headgrid">{children}</div>
  </div>
);

const MainPage = observer(({ feats }: { feats: Feature[] }) => {
  const card = buildCard();
  const hd = hdCount();
  const attacks = (S.attacks || []).filter(a => txt(a.name));
  const items = (S.equipment || []).filter(i => txt(i.name));
  const profs = [...(S.languages || []), ...(S.otherProfs || [])].map(txt).filter(Boolean);
  const { dc, atk } = spellDCAtk();
  const inspired = !!S.inspiration;
  return (
    <div className="ps-page ps-main">
      <Head nameLabel="Character Name" name={card.name}>
        <Line label="Class & Level" value={card.cls} />
        <Line label="Background" value={txt(S.background) || BACKGROUNDS[S.backgroundId]?.name || ''} />
        <Line label="Player Name" value={<bdi>{txt(S.playerName)}</bdi>} />
        <Line label="Race" value={card.race} />
        <Line label="Alignment" value={txt(S.alignment)} />
        <Line label="Experience Points" value={txt(S.xp)} />
      </Head>

      <div className="ps-cols">
        {/* ---- left column: abilities, saves, skills ---- */}
        <div className="ps-col ps-left">
          <div className="ps-left-top">
            <div className="ps-abilities">
              {ABILITIES.map(([k, name]) => (
                <div key={k} className="ps-ab">
                  <small>{name}</small>
                  <b>{fmt(amod(k))}</b>
                  <span className="ps-ab-score">{score(k)}</span>
                </div>
              ))}
            </div>
            <div className="ps-left-stack">
              <div className="ps-pill">
                <span className="ps-pill-v ps-square">{inspired ? '★' : ''}</span>
                <span className="ps-pill-l">Inspiration</span>
              </div>
              <div className="ps-pill">
                <span className="ps-pill-v ps-round">{fmt(num(S.profBonus))}</span>
                <span className="ps-pill-l">Proficiency Bonus</span>
              </div>
              <Box label="Saving Throws" className="ps-list">
                {ABILITIES.map(([k, name]) => (
                  <div key={k} className="ps-row">
                    <Dot on={!!S.saveProf?.[k] || fxSaveProf(k)} />
                    <span className="ps-num">{fmt(saveTotal(k))}</span>
                    <span>{name}</span>
                  </div>
                ))}
              </Box>
              <Box label="Skills" className="ps-list ps-skills">
                {SKILLS.map(([k, name, ab]) => {
                  const eff = effSkill(k);
                  return (
                    <div key={k} className="ps-row">
                      <Dot on={eff > 0} exp={eff === 2} />
                      <span className="ps-num">{fmt(skillTotal(k))}</span>
                      <span>
                        {name} <em>{`(${AB_SHORT[ab]})`}</em>
                      </span>
                    </div>
                  );
                })}
              </Box>
            </div>
          </div>
          <div className="ps-pill ps-passive">
            <span className="ps-pill-v ps-round">{card.pp}</span>
            <span className="ps-pill-l">Passive Wisdom (Perception)</span>
          </div>
          <Box label="Other Proficiencies & Languages" className="ps-grow">
            <p className="ps-text">
              <bdi>{profs.join(', ') || txt(S.profLang)}</bdi>
            </p>
          </Box>
        </div>

        {/* ---- middle column: combat ---- */}
        <div className="ps-col ps-mid">
          <div className="ps-trio">
            <div className="ps-shield">
              <svg viewBox="0 0 60 70" aria-hidden="true">
                <path d="M30 3 L56 12 L54 40 C52 54 42 62 30 67 C18 62 8 54 6 40 L4 12 Z" />
              </svg>
              <b>{card.ac}</b>
              <small>Armor Class</small>
            </div>
            <Box label="Initiative" className="ps-big">
              {card.init}
            </Box>
            <Box label="Speed" className="ps-big">
              {txt(speedText())}
            </Box>
          </div>
          <Box label="Current Hit Points" className="ps-hp">
            <div className="ps-hpmax">
              <span>Hit Point Maximum</span>
              <b>{card.hpMax}</b>
            </div>
          </Box>
          <Box label="Temporary Hit Points" className="ps-temp" />
          <div className="ps-duo">
            <Box label="Hit Dice" className="ps-hd">
              <div className="ps-hpmax">
                <span>Total</span>
                <b>{hd.n ? rulesHitDice() : txt(S.hdTotal)}</b>
              </div>
            </Box>
            <Box label="Death Saves" className="ps-death">
              <div className="ps-ds">
                <span>Successes</span>
                <Pips n={3} cls="round" />
              </div>
              <div className="ps-ds">
                <span>Failures</span>
                <Pips n={3} cls="round" />
              </div>
            </Box>
          </div>
          <Box label="Attacks & Spellcasting" className="ps-attacks">
            <div className="ps-atk ps-atk-head">
              <span>Name</span>
              <span>Atk Bonus</span>
              <span>Damage/Type</span>
            </div>
            {Array.from({ length: Math.max(3, attacks.length) }, (_, i) => {
              const a = attacks[i];
              const s = a ? atkSummary(a) : null;
              return (
                <div key={i} className="ps-atk">
                  <span>
                    <bdi>{a?.name || ''}</bdi>
                  </span>
                  <span>{s?.bonus || ''}</span>
                  <span>{s?.dmg || ''}</span>
                </div>
              );
            })}
            {dc != null ? (
              <p className="ps-text ps-small">{`Spell save DC ${dc} · Spell attack ${fmt(atk ?? 0)}`}</p>
            ) : null}
          </Box>
          <Box label="Equipment" className="ps-grow ps-equip">
            <div className="ps-coins">
              {(['cp', 'sp', 'ep', 'gp', 'pp'] as const).map(k => (
                <div key={k} className="ps-coin">
                  <small>{k.toUpperCase()}</small>
                  <b>{num(S.money?.[k]) || ''}</b>
                </div>
              ))}
            </div>
            <ul className="ps-items">
              {items.map((it, i) => (
                <li key={i}>
                  <bdi>{num(it.qty) > 1 ? `${it.name} ×${num(it.qty)}` : it.name}</bdi>
                </li>
              ))}
            </ul>
          </Box>
        </div>

        {/* ---- right column: personality, features ---- */}
        <div className="ps-col ps-right">
          <div className="ps-persona">
            {TRAITS().map(([label, v]) => (
              <Box key={label} label={label} className="ps-trait">
                <Prose text={v} steps={TRAIT_STEPS} />
              </Box>
            ))}
          </div>
          <Box label="Features & Traits" className="ps-grow ps-feats">
            {feats.map((f, i) => (
              <FeatLine key={i} f={f} />
            ))}
          </Box>
        </div>
      </div>
    </div>
  );
});

const DetailsPage = observer(({ more, dense }: { more: Feature[]; dense: number }) => {
  const card = buildCard();
  const extra = [txt(S.goals), txt(S.secrets)].filter(Boolean).join('\n\n');
  return (
    <div className="ps-page ps-details">
      <Head nameLabel="Character Name" name={card.name}>
        <Line label="Age" value={txt(S.age)} />
        <Line label="Height" value={txt(S.height)} />
        <Line label="Weight" value={txt(S.weight)} />
        <Line label="Eyes" value={txt(S.eyes)} />
        <Line label="Skin" value={txt(S.skin)} />
        <Line label="Hair" value={txt(S.hair)} />
      </Head>
      {/* With features carried over from page 1, their box takes the room the others can spare. */}
      <div className={`ps-dgrid${more.length ? ' more' : ''}${more.length && !txt(S.treasure) ? ' no-treasure' : ''}`}>
        <Box label="Character Appearance" className="ps-appear">
          {S.portrait ? <img className="ps-portrait" src={S.portrait} alt="" /> : null}
        </Box>
        <Box label="Allies & Organizations" className="ps-allies">
          {txt(S.factionName) ? (
            <p className="ps-faction">
              <bdi>{txt(S.factionName)}</bdi>
            </p>
          ) : null}
          <Prose text={txt(S.allies)} steps={[700, 1200, 1800]} pre />
        </Box>
        <Box label="Character Backstory" className="ps-backstory">
          <Prose text={txt(S.backstory)} steps={[1500, 2400, 3400]} pre />
        </Box>
        <Box label="Additional Features & Traits" className={`ps-extra${dense ? ` dense${dense}` : ''}`}>
          {more.map((f, i) => (
            <FeatLine key={i} f={f} />
          ))}
          {extra ? <Prose text={extra} steps={[600, 1100, 1700]} pre /> : null}
        </Box>
        <Box label="Treasure" className="ps-treasure">
          <Prose text={txt(S.treasure)} steps={[400, 800]} pre />
        </Box>
      </div>
    </div>
  );
});

/** Lines each spell level gets on the page (as on the classic sheet); a longer list simply runs on. */
const SPELL_LINES = [8, 12, 13, 13, 13, 9, 9, 9, 7, 7];
const SPELL_COLS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8, 9],
];

const SpellsPage = observer(() => {
  const { dc, atk } = spellDCAtk();
  const ab = ABILITIES.find(([k]) => k === S.spellAbility)?.[1] || '';
  const cls = txt(S.spellClass) || CLASSES[S.classId]?.name || '';
  // Two or more casting classes: each box holds every class's value, in the same order as the names.
  const casters = castingClasses();
  const multi = casters.length > 1;
  const per = casters.map(c => {
    const a = c.classId === mainCaster() ? S.spellAbility : classCastAbility(c.classId, c.subclass);
    // Each class with its own flat bonuses (S.spellMods), as the Spells tab shows them.
    return { a, ...spellDCAtk(a || null, c.classId) };
  });
  const pact = S.pact && num(S.pact.total) > 0 ? S.pact : null;
  return (
    <div className="ps-page ps-spells">
      <Head nameLabel="Spellcasting Class" name={multi ? casters.map(c => className(c.classId)).join(' / ') : cls}>
        <Box label="Spellcasting Ability" className="ps-big">
          {multi ? per.map(p => abbr3(p.a || 'int')).join(' · ') : ab}
        </Box>
        <Box label="Spell Save DC" className="ps-big">
          {multi ? per.map(p => p.dc ?? '—').join(' · ') : (dc ?? '')}
        </Box>
        <Box label="Spell Attack Bonus" className="ps-big">
          {multi ? per.map(p => (p.atk != null ? fmt(p.atk) : '—')).join(' · ') : atk != null ? fmt(atk) : ''}
        </Box>
      </Head>
      <div className="ps-scols">
        {SPELL_COLS.map((col, ci) => (
          <div key={ci} className="ps-scol">
            {col.map(L => {
              const lv = S.spellLevels[L];
              const list = (lv?.spells || []).filter(sp => txt(sp.name));
              const lines = Math.max(SPELL_LINES[L], list.length);
              return (
                <section key={L} className="ps-sl">
                  <div className="ps-sl-head">
                    <span className="ps-sl-lv">{L}</span>
                    {L === 0 ? (
                      <span className="ps-sl-cap">Cantrips</span>
                    ) : (
                      <>
                        <span className="ps-sl-slot">
                          <b>
                            {pact && pact.lv === L
                              ? `${num(lv?.total) ? `${num(lv?.total)} + ` : ''}${pact.total}✦`
                              : num(lv?.total) || ''}
                          </b>
                          <small>{pact && pact.lv === L ? 'Slots Total (✦ pact)' : 'Slots Total'}</small>
                        </span>
                        <span className="ps-sl-slot ps-sl-spent">
                          <small>Slots Expended</small>
                        </span>
                      </>
                    )}
                  </div>
                  <ul>
                    {Array.from({ length: lines }, (_, i) => {
                      const sp = list[i];
                      const [t, rg] = sp ? splitMeta(sp.meta) : ['', ''];
                      const tags = sp
                        ? [
                            // Two or more casting classes: whose spell it is (✦ = racial, feat or item magic).
                            multi ? (spellClassOf(sp) ? className(spellClassOf(sp)) : '✦') : '',
                            sp.conc || spellIsConc(sp) ? 'C' : '',
                            sp.ritual ? 'R' : '',
                            sp.free ? freeLabel(sp.free) : '',
                          ].filter(Boolean)
                        : [];
                      return (
                        <li key={i}>
                          {L > 0 ? <Dot on={!!(sp?.prep || sp?.always)} /> : null}
                          <span className="ps-sp">
                            {sp ? (
                              <>
                                <bdi>{sp.name}</bdi>
                                {tags.length ? <em>{` (${tags.join(', ')})`}</em> : null}
                                {t || rg ? <small>{` ${[t, rg].filter(Boolean).join(' · ')}`}</small> : null}
                              </>
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
});

/**
 * Shrinks a paragraph's type, half a pixel at a time down to about 5.6 pt, until its box stops overflowing. Set on
 * the element itself (React never sets a style on these), so a re-measure only ever shrinks further.
 */
function fitText(el: HTMLElement) {
  const box = el.parentElement;
  if (!box) return;
  let px = parseFloat(getComputedStyle(el).fontSize);
  while (box.scrollHeight > box.clientHeight + 1 && px > 7.5) {
    px -= 0.5;
    el.style.fontSize = `${px}px`;
    el.style.lineHeight = '1.18';
  }
}

/** Index of the first feature paragraph in `box` that runs past the box's bottom edge, or -1 when they all fit. */
function firstOverflow(box: Element | null | undefined): number {
  if (!box) return -1;
  const limit = box.getBoundingClientRect().bottom + 0.5;
  return [...box.querySelectorAll(':scope > .ps-feat')].findIndex(p => p.getBoundingClientRect().bottom > limit);
}

// The sheet first lays out every feature on page 1 (out of sight, at A4 size — see print.css), measures where they
// stop fitting, and moves that one and the rest to page 2's Additional Features & Traits. If even that box overflows,
// its features are set denser. Measured again a moment later, once the Hebrew overlay (when on) has translated it.
const Sheet = observer(() => {
  const feats = (S.features || []).filter(f => txt(f.title));
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(feats.length);
  const [dense, setDense] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const root = ref.current;
      if (!root) return;
      const k = firstOverflow(root.querySelector('.ps-main .ps-feats .ps-box-in'));
      if (k >= 0) setFit(k);
      const extra = root.querySelector('.ps-extra .ps-box-in');
      // Carried-over features first get denser; only once they can't, does the text under them shrink.
      const settling = !!extra && extra.scrollHeight > extra.clientHeight + 1 && dense < 2;
      if (settling) setDense(d => Math.min(2, d + 1));
      for (const el of root.querySelectorAll<HTMLElement>('.ps-fit'))
        if (!(settling && extra?.contains(el))) fitText(el);
    };
    measure();
    const t = setTimeout(measure, 150);
    return () => clearTimeout(t);
  });
  return (
    <div className="print-sheet" id="printSheet" ref={ref}>
      <MainPage feats={feats.slice(0, fit)} />
      <DetailsPage more={feats.slice(fit)} dense={dense} />
      <SpellsPage />
    </div>
  );
});

export const PrintSheet = observer(() => (ui.printSheet ? createPortal(<Sheet />, document.body) : null));
