import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Children, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseX, gi, Modal } from '../../components/common';
import { Field } from '../../components/fields';
import { AB_COLOR, AB_ICON } from '../../components/glyphs';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { RULES_DB } from '../../data/rules';
import { atkSummary } from '../../rules/attacks';
import { ck } from '../../rules/cockpit';
import { conditionGroups, EXHAUSTION_LEVELS, statePresetFor } from '../../rules/conditions';
import {
  allFx,
  fxAmount,
  fxDescribe,
  fxLive,
  fxNotes,
  fxSaveNotes,
  fxSkillGrant,
  fxStatFormulas,
  noteBadge,
  tempAbilityDelta,
} from '../../rules/effects';
import { AB_NAMES, csFeatures, FX_STATS } from '../../rules/features';
import { saveTotal, skillTotal } from '../../rules/tempMods';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Condition } from '../../types';
import { fmt, num, srch } from '../../util';
import { toggleFeature } from '../features/FeaturesPage';
import { addConditionByName, toggleCondition } from '../skills/SkillsPage';
import { atkCondBonusView } from './Attacks';
import { consumeItem } from './cards';

// The condition-picker — a small centered modal (same .modal-bg/.modal idiom as the weapon
// picker) with one-tap preset buttons. Tapping a preset toggles it on/off; the modal stays open
// so several can be added in one go, and the custom-text row underneath covers anything not in
// STATE_PRESETS.
// ---------- Condition picker ----------
// Grouped by the question each answers (can I act? can I see? can I move?), each card with its one-line
// rule, so nothing hides behind a hover. Tapping toggles it and the picker stays open for the next one;
// what's already on sits at the top with ✕. Exhaustion carries its level (1–6) and that level's effect.
const condMatches = (q: string, name: string, blurb: string) => !q || srch(name).includes(q) || srch(blurb).includes(q);
export function exhaustionLevel(s: Condition) {
  return Math.min(6, Math.max(1, num(s.lvl) || 1));
}
function stepExhaustion(e: React.MouseEvent, s: Condition, d: number) {
  e.stopPropagation();
  s.lvl = Math.min(6, Math.max(1, exhaustionLevel(s) + d));
}
const ExhaustionStepper = observer(({ s }: { s: Condition }) => {
  const L = exhaustionLevel(s);
  return (
    <span className="cond-lvl" onClick={e => e.stopPropagation()}>
      <button type="button" onClick={e => stepExhaustion(e, s, -1)} aria-label="One level less" disabled={L <= 1}>
        −
      </button>
      <b>{`Level ${L}`}</b>
      <button type="button" onClick={e => stepExhaustion(e, s, 1)} aria-label="One level more" disabled={L >= 6}>
        +
      </button>
    </span>
  );
});
export const ConditionPicker = observer(({ q }: { q: string }) => {
  const groups = conditionGroups()
    .map(g => ({ ...g, presets: g.presets.filter(p => condMatches(q, p.name, p.blurb)) }))
    .filter(g => g.presets.length);
  if (!groups.length) return <p className="prep-note">No condition matches — add it as a custom one below.</p>;
  return (
    <>
      {groups.map(g => (
        <section key={g.label} className="cond-group">
          <h3 className="cond-group-h">{g.label}</h3>
          <div className="cond-cards">
            {g.presets.map(p => {
              const st = S.states.find(x => x.key === p.key);
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`ck-cond-btn cond-card ${p.bad ? 'bad' : 'buff'} ${st ? 'on' : ''}`}
                  onClick={() => toggleCondition(p.key, true)}
                  aria-pressed={!!st}
                >
                  <span className="cond-card-name">{`${st ? '✓ ' : ''}${p.name}`}</span>
                  {p.key === 'exhaustion' && st ? (
                    <>
                      <ExhaustionStepper s={st} />
                      <span className="cond-card-blurb">{exhaustionText(exhaustionLevel(st))}</span>
                    </>
                  ) : (
                    <span className="cond-card-blurb">{p.blurb}</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
});
/** "Speed halved" … — every level's effect up to L (they stack). */
export function exhaustionText(L: number) {
  return EXHAUSTION_LEVELS.slice(0, L).join(' · ');
}
export function customStatsPanelView() {
  const formulas = fxStatFormulas(),
    feats = csFeatures();
  if (!formulas.length && !feats.length)
    return (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        Nothing here yet.
      </p>
    );
  const formulaView = formulas.map((x, ix) => (
    <div key={ix} className="ck-customstats-tile">
      <span className="ckv-l">{x.label || 'Custom Stat'}</span> <span className="ckv-big">{fmt(fxAmount(x.n))}</span>
      <p
        className="prep-note"
        style={{
          margin: '2px 0 0',
        }}
      >{`${String(x.n).toUpperCase()} · ${x.src}`}</p>
    </div>
  ));
  const featView = feats.map((f, ix) => (
    <div key={ix} className="ck-customstats-feat">
      <span className="ckv-l">{f.title || 'Feature'}</span>{' '}
      {f.desc ? (
        <p
          className="prep-note"
          style={{
            margin: '3px 0 0',
            whiteSpace: 'pre-wrap',
          }}
        >
          {f.desc}
        </p>
      ) : null}
    </div>
  ));
  return (
    <>
      {formulaView}
      {featView}
    </>
  );
}
// ----- Quick View panel (right edge) -----
// Mirrors the Custom Stats handle+panel on the opposite edge, but its content is player-picked
// rather than data-driven: four optional sections (Items/Saves/Skills/Attacks), each toggled from
// the panel's own header and persisted in S.cockpit.quickRef, so a player can pin whichever
// compact reference they actually want at the table without leaving Combat or hunting through a
// zone filter mid-fight. Items = the same "Show in Combat" equipment the item zone already uses
// (reuse data-ckituse — it's delegated on document, so it works here with no new wiring); Saves/
// Skills/Attacks are computed fresh each render, the same formulas their own tabs use, and carry
// the same ability color-coding (AB_COLOR) and condition-active glow (condActive/atknudge) those
// tabs have, so this panel isn't a flatter, greyer copy of them.
export function ckQuickSavesView() {
  return (
    <div className="ck-qr-grid">
      {ABILITIES.map(([k, label]) => {
        const b = saveTotal(k);
        const notes = fxSaveNotes(k),
          hot = notes.filter(fxLive);
        const advWord = (n: any) => (n.kind === 'dis' ? 'disadvantage' : 'advantage');
        const tip = (hot.length ? hot : notes)
          .map(n => `${n.src}: ${advWord(n)}${n.cond ? ` (${n.cond})` : ''}`)
          .join('; ');
        const hotDis = hot.length && hot.every(n => n.kind === 'dis'),
          hotMix = hot.some(n => n.kind === 'dis') && !hotDis;
        return (
          <div
            key={k}
            className={`ck-qr-cell${hot.length ? ' active' : ''}`}
            style={{
              '--ab-color': AB_COLOR[k],
            }}
            title={tip}
          >
            <span className="ck-qr-ic">{gi(AB_ICON[k])}</span> <span className="ck-qr-l">{label}</span>
            <span className="ck-qr-v">{fmt(b)}</span>{' '}
            {hot.length ? (
              <span className={`ck-qr-badge${hotDis ? ' dis' : ''}`}>
                {hotDis ? 'DIS' : hotMix ? 'ADV/DIS' : 'ADV'}
              </span>
            ) : notes.length ? (
              <span className="ck-qr-badge dim">★</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
export function ckQuickSkillsView() {
  // Grouped by ability (same layout the Skills tab itself uses) so a player scanning this
  // side panel mid-fight can jump straight to "all WIS skills" etc. instead of one flat A-Z
  // list. Each cell also gets a small proficiency dot (same on/exp/grant language as the
  // Skills tab's own .dot) so proficiency is visible here without opening that tab.
  return ABILITIES.filter(([abKey]) => SKILLS.some(([, , ab]) => ab === abKey)).map(([abKey, abLabel]) => {
    const cells = SKILLS.filter(([, , ab]) => ab === abKey).map(([k, label]) => {
      const man = S.skills[k] || 0,
        g = fxSkillGrant(k),
        eff = Math.max(man, g);
      const b = skillTotal(k);
      const notes = fxNotes(k),
        hot = notes.filter(fxLive);
      const tip = hot.length
        ? hot.map(n => `${n.src}: ${noteBadge(k, abKey, n)}${n.cond ? ` (${n.cond})` : ''}`).join('; ')
        : '';
      const granted = g > man;
      let profCls = eff === 2 ? 'exp' : eff === 1 ? 'on' : '';
      if (granted) profCls += ' grant';
      const profTitle =
        (eff === 2 ? 'Expertise' : eff === 1 ? 'Proficient' : 'Not proficient') +
        (granted ? ' (granted by a feature)' : '');
      return (
        <div
          key={k}
          className={`ck-qr-cell${hot.length ? ' active' : ''}`}
          style={{
            '--ab-color': AB_COLOR[abKey],
          }}
          title={tip}
        >
          <span className={`ck-qr-prof ${profCls}`} title={profTitle} /> <span className="ck-qr-l">{label}</span>
          <span className="ck-qr-v">{fmt(b)}</span> {hot.length ? <span className="ck-qr-badge">★</span> : null}
        </div>
      );
    });
    return (
      <div key={abKey} className="ck-qr-abgroup">
        <span
          className="ck-qr-abgroup-title"
          style={{
            '--ab-color': AB_COLOR[abKey],
          }}
        >
          {gi(AB_ICON[abKey])}
          {` ${abLabel}`}
        </span>
        <div className="ck-qr-grid ck-qr-skills">{cells}</div>
      </div>
    );
  });
}
export function ckQuickItemsView() {
  const items = (S.equipment || [])
    .map((e, i) => ({
      e,
      i,
    }))
    .filter(x => x.e.combat && (x.e.name || '').trim());
  if (!items.length)
    return (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        No items flagged "Show in Combat" yet — flag one on the Inventory tab.
      </p>
    );
  return items.map(({ e, i }) => {
    const tracked = String(e.qty ?? '').trim() !== '';
    const out = tracked && num(e.qty) <= 0;
    return (
      <div key={i} className={`ck-qr-item ${out ? 'out' : ''}`}>
        <span className="ck-qr-item-name">{e.name}</span>
        {tracked ? <span className="ck-qr-item-qty">{`×${num(e.qty)}`}</span> : null}
        {!out ? (
          <button className="ck-quickuse" onClick={() => consumeItem(i)} title="Use one — no need to open the card">
            Use
          </button>
        ) : null}
      </div>
    );
  });
}
// Same Hit/Damage a weapon's own card shows, plus the identical read-only condition-bonus badge
// — the point of pinning Attacks here is not having to flip back to the main panel just to see it.
export function ckQuickAttacksView() {
  const list = (S.attacks || []).filter(a => (a.name || '').trim());
  if (!list.length)
    return (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        No attacks yet — add one in the Attacks panel.
      </p>
    );
  return list.map((a, ix) => {
    const c = atkSummary(a);
    const ranged = !!(c.w && c.w.rng);
    return (
      <div key={ix} className={`ck-qr-atk ${ranged ? 'ranged' : 'melee'}`}>
        <span className="ck-qr-atk-name">{a.name}</span>
        <span className="ck-qr-atk-hit">{c.bonus}</span>
        <span className="ck-qr-atk-dmgwrap">
          <span className="ck-qr-atk-dmg">{c.dmg}</span>
          {atkCondBonusView(a)}
        </span>
      </div>
    );
  });
}
export function quickRefPanelView() {
  const c = ck().quickRef,
    secs: ReactNode[] = [];
  if (c.items)
    secs.push(
      <div key="i" className="ck-qr-sec qr-items">
        <span className="ck-qr-sec-title">Items</span>
        {ckQuickItemsView()}
      </div>,
    );
  if (c.attacks)
    secs.push(
      <div key="a" className="ck-qr-sec qr-attacks">
        <span className="ck-qr-sec-title">Attacks</span>
        {ckQuickAttacksView()}
      </div>,
    );
  if (c.saves)
    secs.push(
      <div key="s" className="ck-qr-sec qr-saves">
        <span className="ck-qr-sec-title">Saves</span>
        {ckQuickSavesView()}
      </div>,
    );
  if (c.skills)
    secs.push(
      <div key="k" className="ck-qr-sec qr-skills">
        <span className="ck-qr-sec-title">Skills</span>
        {ckQuickSkillsView()}
      </div>,
    );
  return secs.length ? (
    secs
  ) : (
    <p
      className="prep-note"
      style={{
        margin: '0',
      }}
    >
      Nothing shown — tap Items, Attacks, Saves, or Skills above to pin them here.
    </p>
  );
}
// Concentration banner, state chips, ★ reminders feed, rules drawer. Concentration/top-states/
// full-states-list each render into every instance found (Combat's HUD + reference zone, and
// Overview's identity banner + states card) — same data, several homes.
export const ConcentrationLine = observer(() =>
  S.concentration ? (
    <>
      {'◉ Concentrating: '}
      <b>{S.concentration.name}</b>{' '}
      <button
        onClick={() => {
          S.concentration = null;
        }}
        title="Drop concentration"
      >
        ✕
      </button>
      <span className="ck-conc-tip">CON save when you take damage — DC 10 or half the damage, whichever is higher</span>
    </>
  ) : null,
);
export const ConcentrationChip = observer(() =>
  S.concentration ? (
    <>
      <span className="ck-conc-main">
        <span className="ck-conc-lbl">Concentrating</span>
        <b>{S.concentration.name}</b>
        <button
          onClick={() => {
            S.concentration = null;
          }}
          title="Drop concentration"
          aria-label="Drop concentration"
        >
          ✕
        </button>
      </span>
      <span className="ck-conc-tip">Taking damage: CON save, DC 10 or half the damage (whichever is higher)</span>
    </>
  ) : null,
);
/** Temporary ability changes and conditions, woven into the HUD strip. (Switched-on features: ActiveFeatures.) */
export const TopStates = observer(() => {
  const abChips = ABILITIES.filter(([k]) => tempAbilityDelta(k)).map(([k]) => (
    <span
      key={k}
      className={`ck-state ${tempAbilityDelta(k) < 0 ? 'down' : 'up'}`}
      title="Temporary adjustment — clear it from the Ability Scores card on Overview"
    >
      {gi(AB_ICON[k])}
      {` ${k.toUpperCase()} ${fmt(tempAbilityDelta(k))}`}
    </span>
  ));
  const all = [
    ...abChips,
    ...S.states.map(s => {
      const p = s.key ? statePresetFor(s.key) : null;
      const durTag = s.dur != null ? ` ${s.dur}` : '';
      return <span key={s.id} className={`ck-state ${p ? (p.bad ? 'bad' : 'buff') : ''}`}>{`${s.name}${durTag}`}</span>;
    }),
  ];

  return <>{Children.toArray(all)}</>;
});
// ---------- Active now: switched-on features, spelled out ----------
// Each switched-on feature (Rage, Reckless Attack, a mutagen, Starry Form…) gets its own line under the HP
// panel: its name, an Off button, and every effect as a full sentence — "+2 damage on melee weapon attacks
// made with Strength", "Resistance to bludgeoning, piercing and slashing damage" — so the player can read
// exactly what turning it on changed. A drawback is marked as one.
export function activeFeatures() {
  return S.features.map((f, i) => ({ f, i })).filter(({ f }) => f.toggle && f.on && (f.title || '').trim());
}
export const ActiveFeatures = observer(() => {
  const list = activeFeatures();
  if (!list.length) return null;
  return (
    <div className="ck-onlist" id="ckActive">
      {list.map(({ f, i }) => {
        const lines = fxDescribe(f);
        return (
          <div key={i} className="ck-on-item">
            <div className="ck-on-head">
              <b className="ck-on-name">{`◉ ${f.title}`}</b>
              {f.mode ? <span className="ck-on-mode">{f.mode}</span> : null}
              <button
                type="button"
                className="ck-tbtn ck-on-off"
                onClick={e => toggleFeature(e, i)}
                title="Switch it off"
              >
                Off
              </button>
            </div>
            {lines.length ? (
              <ul className="ck-on-fx">
                {lines.map((l, j) => (
                  <li key={j} className={l.side ? 'side' : ''}>
                    {l.side ? <b className="ck-on-drawback">Drawback:</b> : null}
                    {l.side ? ' ' : null}
                    <span>{l.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
});
export const StatesList = observer(() => (
  <>
    {S.states.length ? (
      S.states.map(s => {
        const p = s.key ? statePresetFor(s.key) : null;
        const open = ui.ckStateOpen.has(s.id);
        const durHtml =
          s.dur != null ? (
            <span className="ck-cond-dur">
              <button onClick={e => setDuration(e, s, Math.max(0, num(s.dur) - 1))} title="1 round passed">
                −
              </button>
              <b>{s.dur}</b>
              <button onClick={e => setDuration(e, s, num(s.dur) + 1)} title="Add a round back">
                +
              </button>
            </span>
          ) : (
            <button className="ck-cond-adddur" onClick={e => setDuration(e, s, 3)} title="Track a round countdown">
              +dur
            </button>
          );
        return (
          <span
            key={s.id}
            className={`ck-cond-chip ${p ? (p.bad ? 'bad' : 'buff') : 'custom'} ${s.dur === 0 ? 'expiring' : ''} ${open ? 'open' : ''}`}
            onClick={e => tapConditionChip(e, s.id)}
          >
            <span className="ck-cond-main">
              <span className="ck-cond-name">
                {s.key === 'exhaustion' ? `${s.name} ${exhaustionLevel(s)}` : s.name}
              </span>
              {durHtml}
              <button
                className="ck-cond-del"
                onClick={e => {
                  e.stopPropagation();
                  removeCondition(s.id);
                }}
                title="Remove"
              >
                ✕
              </button>
            </span>
            {p && p.blurb ? (
              <span className="ck-cond-blurb">
                {s.key === 'exhaustion' ? exhaustionText(exhaustionLevel(s)) : p.blurb}
              </span>
            ) : null}
            {open && s.key === 'exhaustion' ? <ExhaustionStepper s={s} /> : null}
          </span>
        );
      })
    ) : S.concentration || activeFeatures().length ? null : (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        Nothing active — tap + Add to pick a condition.
      </p>
    )}
  </>
));
function setDuration(e: React.MouseEvent, s: Condition, v: number) {
  e.stopPropagation();
  s.dur = v;
}
function removeCondition(id: string) {
  const i = S.states.findIndex(s => s.id === id);
  if (i >= 0) S.states.splice(i, 1);
}
function tapConditionChip(e: React.MouseEvent, id: string) {
  if ((e.target as Element).closest('button')) return;
  if (!ui.ckStateOpen.delete(id)) ui.ckStateOpen.add(id);
}
export const Reminders = observer(() => {
  const rems = allFx()
    .filter(x => x.t === 'statnote' || x.t === 'savenote')
    .sort((a, b) => +fxLive(b) - +fxLive(a));
  return (
    <>
      {rems.length ? (
        rems.map((r, ix) => {
          const active = fxLive(r),
            cls = (active ? ' active' : '') + (r.kind === 'dis' ? ' dis' : '');
          if (r.t === 'savenote')
            return (
              <div key={ix} className={`ck-rem${cls}`}>
                {`★ ${r.src} — ${AB_NAMES[r.ab!] || r.ab} save `}
                <b>{r.kind === 'dis' ? 'disadvantage' : 'advantage'}</b>
                {r.cond ? <span className="ck-rem-cond">{r.cond}</span> : null}
              </div>
            );
          const amt =
            r.n != null && String(r.n).trim() !== '' ? (
              <>
                {' '}
                <b>{fmt(fxAmount(r.n))}</b>
              </>
            ) : null;
          return (
            <div key={ix} className={`ck-rem${cls}`}>
              {`★ ${r.src} — ${FX_STATS[r.stat!] || r.stat}`}
              {amt}
              {r.cond ? <span className="ck-rem-cond">{r.cond}</span> : null}
            </div>
          );
        })
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '0',
          }}
        >
          ★ Stat and save reminders you add on the Features tab show up here too.
        </p>
      )}
    </>
  );
});
function toggleRules(si: number) {
  if (!ui.ckRulesOpen.delete(si)) ui.ckRulesOpen.add(si);
}
export const RulesDrawer = observer(() => (
  <>
    {RULES_DB.map((sec, si) => {
      const open = ui.ckRulesOpen.has(si);
      return (
        <div key={si} className={`ck-rsec ${open ? 'open' : ''}`}>
          <button className="ck-rsec-head" onClick={() => toggleRules(si)}>{`${open ? '▾' : '▸'} ${sec.s}`}</button>{' '}
          {open ? (
            <div className="ck-rsec-body">
              {sec.items.map(([n, d]) => (
                <div key={n} className="ck-rule">
                  <b>{`${n}.`}</b>
                  {` ${d}`}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      );
    })}
  </>
));

export const ConditionsModal = observer(() => {
  const ref = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const close = () => {
    ui.conditions = false;
    setQ('');
  };
  const add = () => {
    if (ref.current && addConditionByName(ref.current.value)) ref.current.value = '';
  };
  return (
    <Modal open={ui.conditions} onClose={close} className="modal cond-modal" bgId="conditionsModal">
      <CloseX onClick={close} />
      <h2>Conditions</h2>
      <Field
        type="text"
        className="cond-search"
        placeholder="Search conditions or effects…"
        value={q}
        onText={v => setQ(v)}
      />
      {S.states.length ? (
        <div className="cond-active">
          <span className="ck-k">Active</span>
          {S.states.map(st => (
            <span key={st.id} className={`cond-active-chip ${statePresetFor(st.key)?.bad === false ? 'buff' : 'bad'}`}>
              {st.key === 'exhaustion' ? `${st.name} ${exhaustionLevel(st)}` : st.name}
              <button type="button" onClick={() => removeCondition(st.id)} title="Remove" aria-label="Remove">
                ✕
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="ck-cond-grid" id="ckCondGrid">
        <ConditionPicker q={q.trim().toLowerCase()} />
      </div>
      <div className="fx-addrow" style={{ marginTop: '12px' }}>
        <Field
          type="text"
          id="ckStateInDrawer"
          placeholder="Custom condition…"
          style={{ flex: '1', minWidth: '0' }}
          inputRef={ref}
          onKeyDown={e => {
            if (e.key === 'Enter') add();
          }}
        />
        <button className="add-btn" id="ckStateAddDrawer" onClick={add}>
          +
        </button>
      </div>
    </Modal>
  );
});

// ----- Edge panels -----
// Slim handles fixed to the viewport edges rather than overlays: on a wide window that is empty margin
// outside the centered column. No dimming backdrop — closing is the handle or the ✕ only.
export const EdgePanels = observer(() => {
  const onCombat = ui.tab === 'combat';
  useEffect(() => {
    if (onCombat) return;
    ui.customStats = false;
    ui.quickRef = false;
  }, [onCombat]);
  const hasStats = fxStatFormulas().length > 0 || csFeatures().length > 0;
  const qr = ck().quickRef;
  const o = (on: boolean) => (on ? ' open' : '');
  return createPortal(
    <>
      <button
        className={`ck-customstats-handle${o(ui.customStats)}`}
        id="customStatsHandle"
        title="Custom stats"
        hidden={!onCombat || !hasStats}
        onClick={() => {
          ui.customStats = !ui.customStats;
        }}
      >
        <span>Custom Stats</span>
      </button>
      <div className={`ck-customstats-panel${o(ui.customStats)}`} id="customStatsPanel">
        <div className="ck-cust-head">
          <h2>Custom Stats</h2>
          <CloseX
            onClick={() => {
              ui.customStats = false;
            }}
          />
        </div>
        <p className="prep-note" style={{ margin: '0 0 4px' }}>
          Any formula you add on the Features tab (e.g. 8+PROF+STR, or 4+LVL) shows up here as its own tile — or flag a
          whole feature with its "Stats" button to park its full text here too.
        </p>
        <div id="customStatsBody">{ui.customStats ? customStatsPanelView() : null}</div>
      </div>
      <button
        className={`ck-quickref-handle${o(ui.quickRef)}`}
        id="quickRefHandle"
        title="Quick view"
        hidden={!onCombat}
        onClick={() => {
          ui.quickRef = !ui.quickRef;
        }}
      >
        <span>Quick View</span>
      </button>
      <div className={`ck-quickref-panel${o(ui.quickRef)}`} id="quickRefPanel">
        <div className="ck-cust-head">
          <h2>Quick View</h2>
          <CloseX
            onClick={() => {
              ui.quickRef = false;
            }}
          />
        </div>
        <p className="prep-note" style={{ margin: '0 0 4px' }}>
          Pick what to keep in view while you fight.
        </p>
        <div className="ck-qr-toggles" id="quickRefToggles">
          {[
            ['items', 'Items'],
            ['attacks', 'Attacks'],
            ['saves', 'Saves'],
            ['skills', 'Skills'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={qr[k] ? 'on' : ''}
              onClick={() => {
                qr[k] = !qr[k];
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <div id="quickRefBody">{ui.quickRef ? quickRefPanelView() : null}</div>
      </div>
    </>,
    document.body,
  );
});
