import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, pick } from '../../app/look';
import { intersperse, useEscape } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { Area, Field, Pick } from '../../components/fields';
import { dmgIconView, dmgTypeIconView, resolveIconView } from '../../components/glyphs';
import { spellDetailView } from '../../components/spellDetail';
import { SPELL_DB, spellRulesCallout, splitMeta } from '../../data/spells';
import { atkSummary } from '../../rules/attacks';
import { freeLabel } from '../../rules/casting';
import {
  CK_PILL,
  CK_TYPE_ORDER,
  CK_TYPES,
  CK_ZONES,
  ck,
  ckPlan,
  ckRef,
  cockpitCards,
  type GrantedAttack,
  spellActionType,
  spellDCAtk,
  spellIsConc,
} from '../../rules/cockpit';
import { featMode, fxSummary, usesUnlimited } from '../../rules/effects';
import { costAmount, costLabel, costSource, stepValue, usesLeft } from '../../rules/features';
import { dieNow, PACT_SLOT, slotLevelOf, slotPool } from '../../rules/slots';
import { ordinalLevel, spellDmgAt, spellDmgNow, spellTier } from '../../rules/spells';
import { dmgTextColor } from '../../rules/weapons';
import { S } from '../../store/state';
import type { CkUndo } from '../../store/ui';
import { ui } from '../../store/ui';
import type { CockpitCard, CustomCard, Feature, Spell } from '../../types';
import { fmt, num, srch } from '../../util';
import { featSwitchView } from '../features/FeaturesPage';
import { undoFeatureSpend, useFeature } from '../features/switches';
import { spellTagsView } from '../spells/SpellsPage';
import { atkCondBonusView } from './Attacks';
import { concStarted } from './encounter';
import { openTurnWizard } from './TurnWizard';
// ref = a spell level 1–9, or PACT_SLOT for the pact slots.
export function ckSlotPips(ref: number, spellKey?: string) {
  const lv = slotPool(ref);
  if (!lv || !lv.total) return null;
  return (
    <span className="pips ck-pips">
      {Array.from(
        {
          length: lv.total,
        },
        (_, k) => (
          <button
            key={k}
            className={`pip ${k < lv.used ? 'used' : ''}${ref === PACT_SLOT ? ' pact' : ''}`}
            onClick={() => tapSlot(ref, k, spellKey)}
          />
        ),
      )}
    </span>
  );
}
// The "cast with a free slot" row — used by the popover's full card body (ckCardOpenView). Ordinary
// slots of the spell's level or higher, then the pact slots when they are high enough (Pact Magic and
// Spellcasting slots cast each other's spells), then a slot-free cast for racial / feat / item magic.
export function ckSpellCastRowView(card: CockpitCard) {
  const L = card.L,
    castable: number[] = [];
  const sp: Spell | undefined = ckRef(card.key);
  const free = sp?.free;
  const slotsOk = L > 0 && !free?.noSlot;
  if (slotsOk)
    S.spellLevels.forEach((lv, k) => {
      if (k >= L && lv.total > lv.used) castable.push(k);
    });
  if (slotsOk && S.pact && num(S.pact.lv) >= L && num(S.pact.total) > num(S.pact.used)) castable.push(PACT_SLOT);
  const freeBtn = free ? (
    free.per === 'will' ? (
      <span className="cf-tag">at will</span>
    ) : (
      <button
        className="ck-cast ck-free"
        disabled={num(free.used) >= num(free.n)}
        onClick={() => castFree(card)}
        title={`Cast without a slot${free.lv ? ` (as ${ordinalLevel(free.lv)} level)` : ''}`}
      >
        {freeLabel(free)}
        <small>{`${Math.max(0, num(free.n) - num(free.used))} left`}</small>
      </button>
    )
  ) : null;
  if (L > 0 && free && !castable.length) return freeBtn;
  return L === 0 ? (
    <span className="cf-tag">at will</span>
  ) : castable.length ? (
    <>
      <span className="ck-castlbl">Cast with slot:</span>
      {castable.map((k, ix) => {
        const pool = slotPool(k)!;
        const left = pool.total - pool.used;
        const lv = slotLevelOf(k);
        const deals = sp ? spellDmgAt(sp, lv).split(' ')[0] : '';
        return (
          <button
            key={ix}
            className={`ck-cast${k === PACT_SLOT ? ' ck-pact' : ''}`}
            onClick={() => castWithSlot(card, k)}
            title={
              k === PACT_SLOT
                ? `Spend one pact slot (${ordinalLevel(lv)} level)`
                : `Spend one ${ordinalLevel(k)}-level slot`
            }
          >
            {k === PACT_SLOT ? `Pact ${ordinalLevel(lv)}` : ordinalLevel(k)}
            {deals ? <span className="ck-deals">{deals}</span> : null}
            <small>{`${left} left`}</small>
          </button>
        );
      })}
      {freeBtn}
    </>
  ) : (
    <span
      className="prep-note"
      style={{
        margin: '0',
      }}
    >{`No free slots of ${ordinalLevel(L)}+`}</span>
  );
}
// Structured pieces of a spell's "what you need to know" line — used by ckSubView's 'sp' branch.
// Deliberately narrow: standard spell-card fields (name/level/school/casting time/range/duration/
// components) are all in the tap-open popover (see ckCardOpenView) at full depth, but a card face
// glanced at mid-turn only needs the two things that actually drive "do I cast this right now" —
// can I resolve it (save DC / attack bonus) and what does it do (damage/healing) — so those are
// the only pieces bolded. Casting time is dropped entirely (Action/Bonus/Reaction is already the
// card's own economy pill) unless it's something that pill can't say, like "1 Minute", which can
// block using this on a normal turn at all; range stays since it's a real targeting decision.
export function ckSpellMetaParts(card: CockpitCard) {
  const sp: Spell = ckRef(card.key);
  const [t, rg] = splitMeta(sp.meta);
  const resolve = spellRulesCallout(sp.desc).resolve;
  const sca = spellDCAtk(sp);
  let resolveTxt = '';
  let resolveIcon: ReactNode = null;
  if (resolve) {
    resolveIcon = resolveIconView('save');
    resolveTxt = `${resolve.label}${sca.dc != null ? ' DC ' + sca.dc : ''}`;
  } else if (sp.dmg && sp.dmgType !== 'heal' && sca.atk != null) {
    resolveIcon = resolveIconView('attack');
    resolveTxt = `Attack ${fmt(sca.atk)}`;
  }
  return {
    range: rg ? rg : '',
    timeFlag: spellActionType(sp) === 'other' && t ? t : '',
    resolveIcon,
    resolve: resolveTxt,
    dmgType: sp.dmgType || '',
    dmgIcon: dmgIconView(sp),
    dmg: spellDmgNow(sp),
  };
}
// stepIdx present → this open body is a turn-plan step, not the "Do Something" grid card.
// Same weapon, two different questions: the card's tags say every economy slot it *could* fill
// (drives where it shows up when browsing); a step's own type says what it *is*, right here, in
// this one planned turn — so "Shortsword" attacked three times in a row can have its third swing
// marked as the Bonus Action without relabeling the other two, or the card everywhere else.
export function ckGearRow(card: CockpitCard, stepIdx?: number) {
  const obj = ckRef(card.key);
  if (!obj) return null;
  // A granted attack is derived from its feature or beast form — nothing on it to edit but the pin.
  if (card.kind === 'va')
    return stepIdx != null ? null : (
      <div className="ck-gear">
        <button onClick={() => togglePin(card.key)} data-ckpin={card.key}>
          {card.pin ? 'Unpin' : 'Pin to top'}
        </button>
      </div>
    );
  let typePicker: ReactNode;
  let label = '';
  if (stepIdx != null) {
    const step = ckPlan().steps[stepIdx],
      stepType = step.type || card.type;
    label = '';
    typePicker = CK_TYPES.map(([v, l]) => (
      <button
        key={v}
        type="button"
        className={`ck-typechip ${CK_PILL[v]} ${stepType === v ? 'on' : ''}`}
        onClick={() => {
          ckPlan().steps[stepIdx].type = v;
        }}
        title={`Mark this one step as ${l}`}
      >
        {l}
      </button>
    ));
  } else {
    label = 'Shows under:';
    typePicker = CK_TYPES.map(([v, l]) => (
      <button
        key={v}
        type="button"
        className={`ck-typechip ${CK_PILL[v]} ${card.types.includes(v) ? 'on' : ''}`}
        onClick={() => toggleCardType(card, v)}
        title={card.types.includes(v) ? `Tap to stop showing this under ${l}` : `Tap to also show this under ${l}`}
      >
        {l}
      </button>
    ));
  }
  return (
    <div className="ck-gear">
      <div className="ck-typepick">
        {label ? <span className="ck-gear-label">{label}</span> : null}
        {typePicker}
      </div>
      <Field
        type="text"
        onText={v => {
          obj.cond = v;
        }}
        placeholder="Condition — e.g. first turn of combat, once per turn"
        value={obj.cond || ''}
      />
      <button onClick={() => togglePin(card.key)} data-ckpin={card.key}>
        {card.pin ? 'Unpin' : 'Pin to top'}
      </button>
    </div>
  );
}
export function ckCardOpenView(card: CockpitCard, stepIdx?: number) {
  const g = ckGearRow(card, stepIdx);
  if (card.kind === 'atk') {
    const i = card.i,
      a = S.attacks[i],
      cSum = atkSummary(a);
    return (
      <div className="ck-body">
        <div className="ck-desc">{`${cSum.breakdown} · damage ${cSum.dmgBreakdown || cSum.dmg}`}</div>
        {a.note ? <div className="ck-note">{`✎ ${a.note}`}</div> : null}
        <p
          className="prep-note"
          style={{
            margin: '4px 0 0',
          }}
        >
          Full editing (buffs, magic, dice) in the Attacks panel below.
        </p>
        {g}
      </div>
    );
  }
  if (card.kind === 'sp') {
    // Full parity with the Spells tab's own tap-open detail (spellModalView) — same stat strip,
    // pills, resolve/damage, description and SRD facts+link, just reusing those exact builders —
    // so nothing the card face leaves off (see ckSpellMetaParts) is actually unavailable, only a
    // tap away, and a player never has to leave Combat to look a spell up on the Spells tab.
    const sp: Spell = ckRef(card.key);
    const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
    const [t, rg, du] = splitMeta(sp.meta);
    const comp = db ? db.cp.split('').join(', ') : '';
    const pills = spellTagsView(sp);
    const resolve = spellRulesCallout(sp.desc).resolve;
    const detail = spellDetailView(sp.name, card.L);
    return (
      <div className="ck-body">
        <div className="spell-stats">
          <div className="ss-cell">
            <b>Cast</b>
            <span>{t || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Range</b>
            <span>{rg || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Duration</b>
            <span>{du || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Comp.</b>
            <span>{comp || '—'}</span>
          </div>
        </div>
        {pills ? <div className="spell-pills">{pills}</div> : null}
        {resolve ? (
          <div className="spell-resolve">
            {resolveIconView('save')}
            {resolve.label}
          </div>
        ) : null}
        {sp.dmg ? (
          <div className={`spell-damage${sp.dmgType === 'heal' ? ' heal' : ''}`}>
            {dmgIconView(sp)}
            {spellDmgNow(sp)}
          </div>
        ) : null}
        {sp.desc ? <div className="ck-desc">{sp.desc}</div> : null}
        {detail}
        {card.conc ? (
          <div className="ck-note">◉ Concentration — casting this drops anything you're already concentrating on.</div>
        ) : null}
        <div className="ck-castrow">{ckSpellCastRowView(card)}</div>
        {g}
      </div>
    );
  }
  if (card.kind === 'ft') {
    const f: Feature = ckRef(card.key);
    const mode = featMode(f);
    return (
      <div className="ck-body">
        {f.desc ? <div className="ck-desc">{f.desc}</div> : null}
        {mode?.d ? <div className="ck-note">{`◈ ${mode.n}: ${mode.d}`}</div> : null}
        {num(f.usesMax) > 0 || usesUnlimited(f) ? (
          <div className="ck-note">
            {usesUnlimited(f) ? 'Unlimited uses.' : `Recharges on a ${f.usesPer === 'long' ? 'long' : 'short'} rest.`}
          </div>
        ) : null}
        {g}
      </div>
    );
  }
  if (card.kind === 'va') {
    const v: GrantedAttack | null = ckRef(card.key);
    if (!v) return null;
    return (
      <div className="ck-body">
        <div className="ck-desc">{`${v.reach ? v.reach + ' · ' : ''}${v.form ? 'Beast form' : 'From'}: ${v.src}`}</div>
        {v.note ? <div className="ck-note">{v.note}</div> : null}
        {g}
      </div>
    );
  }
  if (card.kind === 'cc') {
    const i = card.i,
      cc = S.customCards[i];
    return (
      <div className="ck-body">
        <Field
          type="text"
          onText={v => {
            cc.title = v;
          }}
          placeholder="Card name"
          value={cc.title}
        />
        <Area
          onText={v => {
            cc.body = v;
          }}
          placeholder="Anything — a maneuver, an item, a pact boon..."
          value={cc.body || ''}
        />
        <div
          className="fx-addrow"
          style={{
            marginTop: '4px',
          }}
        >
          <span
            className="prep-note"
            style={{
              margin: '0',
            }}
          >
            Uses
          </span>
          <Field
            type="number"
            min="0"
            style={{
              width: '3.5rem',
            }}
            onText={v => setCustomUses(cc, v)}
            title="0 = not tracked"
            value={num(cc.usesMax)}
          />
          <button className="del-btn" onClick={() => deleteCustomCard(i)} title="Delete card">
            ✕
          </button>
        </div>
        {g}
      </div>
    );
  }
  if (card.kind === 'it') {
    const e = S.equipment[card.i],
      tracked = String(e.qty ?? '').trim() !== '',
      q = num(e.qty);
    const useRow = !tracked ? (
      <>
        <button className="ck-cast" onClick={() => consumeItem(card.i)}>
          Use
        </button>
        <span
          className="prep-note"
          style={{
            margin: '0',
          }}
        >
          no count tracked — set a Qty on the Inventory tab to track uses
        </span>
      </>
    ) : q > 0 ? (
      <button className="ck-cast" onClick={() => consumeItem(card.i)}>{`Use 1 (×${q} left)`}</button>
    ) : (
      <span
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        None left — restock on the Inventory tab.
      </span>
    );
    return (
      <div className="ck-body">
        {e.desc ? <div className="ck-desc">{e.desc}</div> : null}
        <div className="ck-castrow">{useRow}</div>
        {g}
      </div>
    );
  }
  return g;
}
// The one-line "what you need to know" strip for a card — shared by the grid cards and the
// turn-plan steps, so both always show the same live numbers and pips.
export function ckSubView(card: CockpitCard, withRoll?: boolean) {
  if (card.kind === 'atk') {
    const i = card.i,
      a = S.attacks[i],
      cSum = atkSummary(a);
    // withRoll (plan steps): type what the damage dice showed, the total auto-calcs live —
    // same S.attacks[i].rolled the attack editor uses, so the two stay in sync.
    const roll = withRoll ? (
      <span className="ck-roll">
        <span className="ck-k">Roll</span>
        <Field
          type="number"
          onText={v => {
            a.rolled = v;
          }}
          placeholder={cSum.die || 'roll'}
          title="What the damage dice showed — total adds your modifiers and active buffs"
          value={a.rolled}
        />
        {'= '}
        <b data-atkfinal={i}>{cSum.finalDamage != null ? cSum.finalDamage : '—'}</b>
      </span>
    ) : null;
    // Damage and its condition-bonus badge (Rage etc.) travel together in one inline-flex group
    // (ck-atkdmg-wrap) — an atomic unit that wraps as a whole onto this line's next row if it has
    // to, rather than a bare badge splitting away from "1d10+8 bludgeoning" mid-formula.
    const condBonus = atkCondBonusView(a);
    return (
      <>
        <span className="ck-atkhit-wrap">
          <span className="ck-k">Hit</span>
          <b className="ck-atkhit">{cSum.bonus}</b>
        </span>{' '}
        <span
          className="ck-atkdmg-wrap"
          style={{
            '--dc': dmgTextColor(cSum.dmgType),
          }}
        >
          {dmgTypeIconView(cSum.dmgType, 'ck-dmgicon')}
          <span className="ck-atkdmg">{cSum.dmg}</span>
          {condBonus}
        </span>
        {roll}
      </>
    );
  }
  if (card.kind === 'sp') {
    // Headline first, own line, bolded and color-split like the weapon-attack branch's Hit/Damage
    // above (gold = will it land, red/green = what it does) — this is the number a caster actually
    // needs mid-turn. Range/an unusual cast time (see ckSpellMetaParts) trail as a small muted
    // caption on their own line underneath, never competing with the headline for attention.
    const p = ckSpellMetaParts(card);
    const savatk = p.resolve ? (
      <span className="ck-spell-savatk">
        {p.resolveIcon}
        {p.resolve}
      </span>
    ) : null;
    const dmg = p.dmg ? (
      <span className={`ck-spell-dmg ${p.dmgType === 'heal' ? 'heal' : ''}`}>
        {p.dmgIcon}
        {p.dmg}
      </span>
    ) : null;
    const resolvePart =
      savatk || dmg ? (
        <span className="ck-spell-resolve">
          {savatk}
          {savatk && dmg ? ' · ' : ''}
          {dmg}
        </span>
      ) : null;
    const capBits = [p.timeFlag, p.range].filter(Boolean);
    const capPart = capBits.length ? <span className="ck-spell-cap">{capBits.join(' · ')}</span> : null;
    const pips = card.L > 0 ? spellFacePips(card) : null;
    return resolvePart || capPart || pips ? (
      <>
        {resolvePart}
        {capPart}
        {pips ? <> {pips}</> : null}
      </>
    ) : null;
  }
  if (card.kind === 'ft') {
    const f: Feature = ckRef(card.key);
    return <FeatSub f={f} gi={card.gi} />;
  }
  if (card.kind === 'va') {
    const v: GrantedAttack | null = ckRef(card.key);
    if (!v) return null;
    return (
      <>
        <span className="ck-atkhit-wrap">
          <span className="ck-k">Hit</span>
          <b className="ck-atkhit">{fmt(v.hit)}</b>
        </span>{' '}
        <span className="ck-atkdmg-wrap" style={{ '--dc': dmgTextColor(v.type) }}>
          {dmgTypeIconView(v.type, 'ck-dmgicon')}
          <span className="ck-atkdmg">{`${v.dmg}${v.type ? ' ' + v.type : ''}`}</span>
        </span>
      </>
    );
  }
  if (card.kind === 'cc') {
    const cc = S.customCards[card.i],
      max = num(cc.usesMax),
      used = Math.min(num(cc.usesUsed), max);
    return !cc.body && !max ? null : (
      <>
        {cc.body ? cc.body.split('\n')[0] : ''}
        {max > 0 ? (
          <span className="pips ck-pips">
            {Array.from(
              {
                length: max,
              },
              (_, k) => (
                <button key={k} className={`pip ${k < used ? 'used' : ''}`} onClick={() => tapUse(cc, k)} />
              ),
            )}
          </span>
        ) : null}
      </>
    );
  }
  if (card.kind === 'it') {
    const e = S.equipment[card.i],
      tracked = String(e.qty ?? '').trim() !== '',
      q = num(e.qty);
    return !tracked && !e.desc ? null : (
      <>
        {tracked ? <span className="cf-count" title="Quantity left">{`×${q}`}</span> : null}
        {tracked && q <= 0 ? <span className="cf-tag">out</span> : null}
        {e.desc ? ' ' + e.desc.split('\n')[0] : ''}
      </>
    );
  }
  return null;
}
// Spell cards in the Do Something grid get their own level sub-headers (Cantrips/1st/2nd/…),
// same tier color language as the Spells tab's own chapter headers (spellTier/toRoman/ordinalLevel
// — all already shared globals) — so "is this a cantrip or a 3rd-level spell" reads at a glance
// without opening every card, instead of one flat wall of spell cards in whatever order they
// happen to sort in. Every other zone (weapons/feats/items) stays a single flat grid — spells are
// the one category where level is a real, frequent decision axis (slots to spend).
export function ckSpellLevelGroupsView(list: CockpitCard[]) {
  const byL = new Map<number, CockpitCard[]>();
  list.forEach(c => {
    if (!byL.has(c.L)) byL.set(c.L, []);
    byL.get(c.L)!.push(c);
  });
  const levels = [...byL.keys()].sort((a, b) => a - b);
  return levels.map((L, ix) => (
    <div key={ix} className={`ck-spell-lvlgroup tier${spellTier(L)}`}>
      <div className="ck-spell-lvlhead">{L === 0 ? 'Cantrips' : ordinalLevel(L) + ' Level'}</div>
      <div className="ck-cards">
        {byL.get(L)!.map(c => (
          <CkCard key={c.key} card={c} />
        ))}
      </div>
    </div>
  ));
}
const CkCard = observer(({ card }: { card: CockpitCard }) => {
  const active = ui.ckOpenKey === card.key;
  const sub = ckSubView(card);
  const tl = Object.fromEntries(CK_TYPES);
  // One pill per tag — usually just one, but a card tagged for more than one economy slot
  // (Action + Bonus Action) shows both right here, no need to open it to see where it lives.
  const pills = card.types.map((v, ix) => (
    <span key={ix} className={`sp-pill ${CK_PILL[v] || 'pill-cast'}`}>
      {tl[v] || 'Other'}
    </span>
  ));
  // Spell level as its own badge in the header — the sub-line already carries it, but buried
  // among DC/damage text it's easy to miss when scanning a full grid at a glance.
  const lvlBadge =
    card.kind === 'sp' ? <span className="ck-lvl-badge">{card.L === 0 ? 'Cantrip' : 'Lv ' + card.L}</span> : null;
  // Name gets the whole top line (wrapping in full, never clipped) with ⤵ fixed in the corner, and
  // every tag — spell level, economy pills, Pinned, Concentration — sits on its own row under it,
  // so a card with two pills is no taller in the head than one with a single pill.
  const flags = (
    <>
      {card.pin ? <span className="ck-flag">Pinned</span> : null}
      {card.conc ? <span className="ck-flag ck-flag-conc">Concentration</span> : null}
    </>
  );
  const tgf = card.kind === 'ft' && card.gi != null ? S.features[card.gi] : null;
  return (
    <div
      className={`ck-card ck-card-${card.type || 'other'} ${tgf && tgf.toggle ? (tgf.on ? 'tg-on' : 'tg-off') : ''} ${card.kind === 'sp' ? 'ck-card-spell' : ''} ${card.kind === 'va' ? 'ck-card-granted' : ''} ${card.isFeat ? 'ck-card-feat' : ''} ${card.cond ? 'ck-cond' : ''} ${card.out ? 'ck-out' : ''} ${active ? 'ck-active' : ''}`}
      onClick={e => tapCard(e, card.key)}
      data-ckopen={card.key}
      data-ckdrag={card.key}
    >
      <div className="ck-card-head">
        <span className="ck-drag-handle" data-ckdraghandle="" title="Drag to place in your turn plan">
          ⠿
        </span>
        <span className="ck-card-name">{card.name}</span>
        <button
          className="ck-plan-add"
          onClick={() => addToPlan(card.key)}
          title="Add to end of turn plan (or drag the ⠿ handle to place it precisely)"
        >
          ⤵
        </button>
      </div>
      <div className="ck-card-tags">
        {lvlBadge}
        <span className="ck-pillgroup">{pills}</span>
        {flags}
        {card.kind === 'it' && !card.out ? (
          <button
            className="ck-quickuse"
            onClick={() => consumeItem(card.i)}
            title="Use one — no need to open the card"
          >
            Use
          </button>
        ) : null}
      </div>
      {sub ? <div className="ck-card-sub">{sub}</div> : null}
      {card.kind === 'ft' && card.gi != null ? featSwitchView(S.features[card.gi], card.gi) : null}
      {card.cond ? (
        <div className="ck-card-cond">
          <span className="ck-k">When</span>
          {` ${card.cond}`}
        </div>
      ) : null}
    </div>
  );
});
export const DoSomething = observer(() => {
  const c = ck();
  let cards = cockpitCards();
  // Free-text search narrows the whole pool first — the type dropdown, the zone chips, and
  // their counts all work off whatever it leaves, same as the type filter always has.
  const q = ui.ckSearch.trim().toLowerCase();
  if (q) cards = cards.filter(x => srch(x.name).includes(q));
  const counts: Record<string, number> = {
    all: cards.length,
  };
  // A card tagged with more than one economy slot counts (and shows up) under every filter it's
  // tagged for, rather than being forced into one exclusive bucket.
  CK_TYPES.forEach(([v]) => (counts[v] = cards.filter(x => x.types.includes(v)).length));
  // Zone (source) counts are computed from the full list too, same reasoning as the economy
  // counts above — the rail's numbers shouldn't jump around as the economy filter changes.
  const zoneCounts = Object.fromEntries(CK_ZONES.map(([z]) => [z, cards.filter(x => x.zone === z).length]));
  if (ui.ckFilter !== 'all') cards = cards.filter(x => x.types.includes(ui.ckFilter));
  cards.sort(
    (a, b) =>
      +b.pin - +a.pin ||
      CK_TYPE_ORDER[a.type] - CK_TYPE_ORDER[b.type] ||
      (a.cond ? 1 : 0) - (b.cond ? 1 : 0) ||
      a.name.localeCompare(b.name),
  );

  const hiddenZones = new Set(c.hiddenZones);
  const groups = CK_ZONES.map(([z, icon, label]) => ({
    z,
    icon,
    label,
    list: cards.filter(x => x.zone === z),
  })).filter(g => g.list.length);
  const visible = groups.filter(g => !hiddenZones.has(g.z));

  const anyPrep = S.spellLevels.some((lv, L) => L > 0 && lv.spells.some(s => s.prep));
  return (
    <div className="panel ck-actions-panel">
      <h2>⚡ Do Something</h2>
      <div id="ckUndo">
        {ui.ckUndo ? (
          <div className="ck-undo">
            {ui.ckUndo.msg} <button onClick={undoLast}>Undo</button>
            <button
              onClick={() => {
                ui.ckUndo = null;
              }}
            >
              ✕
            </button>
          </div>
        ) : null}
      </div>
      <div className="ck-toolbar">
        <div className="ck-search">
          <span className="ck-search-ic">🔍</span>
          <Field
            type="text"
            id="ckSearch"
            placeholder="Search actions…"
            autoComplete="off"
            value={ui.ckSearch}
            onText={v => {
              ui.ckSearch = v;
            }}
          />
        </div>
        {/* Only a category the character actually has anything in earns a chip. */}
        <div className="ck-zone-chips" id="ckZoneChips">
          {CK_ZONES.filter(([z]) => zoneCounts[z] > 0).map(([z, icon, label]) => {
            const hidden = hiddenZones.has(z);
            return (
              <button
                key={z}
                className={`ck-zone-chip ck-zc-${z} ${hidden ? '' : 'on'}`}
                onClick={() => toggleZone(z)}
                title={`${hidden ? 'Show' : 'Hide'} ${label}`}
              >
                {`${icon} ${label} `}
                <i>{zoneCounts[z]}</i>
              </button>
            );
          })}
        </div>
        <div id="ckTypeWrap">
          <Pick
            className="ck-pill-sel"
            id="ckTypeDd"
            title="Filter by action type"
            value={ui.ckFilter}
            onPick={v => {
              ui.ckFilter = v;
            }}
          >
            {[['all', 'All types'], ...CK_TYPES].map(([v, l]) => (
              <option key={v} value={v}>{`${l}${counts[v] ? ` (${counts[v]})` : ''}`}</option>
            ))}
          </Pick>
        </div>
      </div>
      <div className="ck-zones" id="ckCards">
        {!cards.length ? (
          q ? (
            <p
              className="prep-note"
              style={{
                margin: '0',
              }}
            >{`No actions match “${ui.ckSearch.trim()}”.`}</p>
          ) : (
            <p
              className="prep-note"
              style={{
                margin: '0',
              }}
            >
              Nothing here yet — add attacks below, pick spells on the Spells tab, add a feat on the Build tab, or add a
              custom card.
            </p>
          )
        ) : !visible.length ? (
          <p
            className="prep-note"
            style={{
              margin: '0',
            }}
          >
            Every category is hidden — tap one above to bring it back.
          </p>
        ) : (
          visible.map((g, ix) => (
            <div key={ix} className={`ck-zone ck-zone-${g.z}`}>
              <div className="ck-zone-lbl">{`${g.icon} ${g.label}`}</div>
              {g.z === 'spell' ? (
                ckSpellLevelGroupsView(g.list)
              ) : (
                <div className="ck-cards">
                  {g.list.map(c => (
                    <CkCard key={c.key} card={c} />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      <div className="fx-addrow" style={{ marginTop: '8px' }}>
        <button className="add-btn" id="ckAddCustom" onClick={addCustomCard}>
          + Custom card
        </button>
        <button
          className="add-btn"
          id="ckSpellsToggle"
          style={anyPrep ? undefined : { display: 'none' }}
          onClick={() => {
            c.showAllSpells = !c.showAllSpells;
          }}
        >
          {c.showAllSpells ? 'Showing all spells — tap for prepared only' : 'Prepared spells only — tap for all'}
        </button>
      </div>
    </div>
  );
});

/**
 * A card's detail: a centered modal (a bottom sheet on phones) directly under <body>. One at a time;
 * it closes by itself if its source card is deleted.
 */
export const CkPop = observer(() => {
  const card = ui.ckOpenKey ? cockpitCards().find(x => x.key === ui.ckOpenKey) : null;
  useEscape(!!card, closeCkPop);
  return createPortal(
    <div
      className={`ck-pop-bg${card ? ' open' : ''}`}
      id="ckPopBg"
      onClick={e => e.target === e.currentTarget && closeCkPop()}
    >
      <div className={`ck-pop${card ? ' open' : ''}`} id="ckPop" role="dialog" aria-modal="true">
        {card ? (
          <Fragment key={card.key}>
            <button className="ck-pop-close" onClick={closeCkPop} title="Close" aria-label="Close">
              ✕
            </button>
            <div className="ck-pop-name">{card.name}</div>
            {ckCardOpenView(card)}
          </Fragment>
        ) : null}
      </div>
    </div>,
    document.body,
  );
});
const closeCkPop = () => {
  ui.ckOpenKey = null;
};

// Controls inside a card (and an already opened step body) never count as a tap on the card itself.
const onControl = (e: React.MouseEvent) =>
  !!(e.target as Element).closest('input,select,textarea,button,a,.pips,.ck-body');
function tapCard(e: React.MouseEvent, key: string) {
  if (onControl(e)) return;
  ui.ckOpenKey = ui.ckOpenKey === key ? null : key;
}
function tapStep(e: React.MouseEvent, i: number) {
  if (onControl(e)) return;
  if (!ui.ckPlanOpen.delete(i)) ui.ckPlanOpen.add(i);
}
function castNote(sp: Spell, level: number, undo: Omit<CkUndo, 'msg'>, pact = false) {
  ui.ckUndo = {
    msg: `Cast ${sp.name} — spent a ${pact ? 'pact slot' : `${ordinalLevel(level)}-level slot`}.`,
    ...undo,
  };
}
/** Cast a racial / feat / item spell without a slot: one of its uses, concentration as usual, with Undo. */
export function castFree(card: CockpitCard) {
  const sp: Spell = ckRef(card.key);
  if (!sp?.free) return;
  const free = sp.free;
  if (free.per !== 'will') {
    if (num(free.used) >= num(free.n)) return;
    free.used = num(free.used) + 1;
  }
  const prevConc = S.concentration;
  if (spellIsConc(sp)) {
    S.concentration = { name: sp.name };
    concStarted();
  }
  const left = Math.max(0, num(free.n) - num(free.used));
  ui.ckUndo = {
    msg: `Cast ${sp.name} without a slot${free.per === 'will' ? '' : ` — ${left} left`}.`,
    freeKey: card.key,
    prevConc,
  };
}
// A circle tapped on a spell's own card is a cast of THAT spell — same as its "Cast with slot" button: a
// concentration spell becomes what you're concentrating on, with the same Undo. Un-marking a circle never
// touches concentration; plain slot trackers carry no spell key.
// What a spell card's face counts: its own level's slots; else the pact slots, when they reach its level;
// a slot-free spell (racial magic) its own uses instead.
function spellFacePips(card: CockpitCard) {
  const sp: Spell | undefined = ckRef(card.key);
  const free = sp?.free;
  const freeTag = free ? (
    <span className="cf-tag">
      {free.per === 'will' ? freeLabel(free) : `${freeLabel(free)} · ${Math.max(0, num(free.n) - num(free.used))} left`}
    </span>
  ) : null;
  if (free?.noSlot) return freeTag;
  if (num(S.spellLevels[card.L]?.total)) return ckSlotPips(card.L, card.key);
  if (S.pact && num(S.pact.total) && num(S.pact.lv) >= card.L) return ckSlotPips(PACT_SLOT, card.key);
  return freeTag;
}
function tapSlot(ref: number, k: number, spellKey?: string) {
  const lv = slotPool(ref);
  if (!lv) return;
  const prevUsed = lv.used;
  const spending = k >= lv.used;
  lv.used = pick(lv.used + (spending ? 1 : -1), spending ? k + 1 : k);
  const sp = spending && spellKey ? ckRef(spellKey) : null;
  if (!sp || !spellIsConc(sp)) return;
  const prevConc = S.concentration;
  S.concentration = { name: sp.name };
  concStarted();
  castNote(sp, slotLevelOf(ref), { slot: ref, prevUsed, prevConc }, ref === PACT_SLOT);
}
export function castWithSlot(card: CockpitCard, k: number) {
  const sp: Spell = ckRef(card.key);
  if (!sp) return;
  const lv = slotPool(k);
  if (!lv) return;
  lv.used = Math.min(lv.total, lv.used + 1);
  const prevConc = S.concentration;
  if (spellIsConc(sp)) {
    S.concentration = { name: sp.name };
    concStarted();
  }
  castNote(sp, slotLevelOf(k), { slot: k, prevConc }, k === PACT_SLOT);
}
export function tapUse(o: { usesUsed?: number }, k: number) {
  const used = num(o.usesUsed);
  o.usesUsed = k < used ? pick(used - 1, k) : pick(used + 1, k + 1);
}
// A feature card's second line, built from the feature's own data — no class-specific code:
//   uses    — pips (∞ when a level table says unlimited; a −/+ counter for big pools like Ki);
//   cost    — what switching it on / using it spends, and from whose uses ("1 Wild Shape · 1 left");
//   step    — a climbing number (Relentless Rage: DC 10, 15, 20 …) with its own "Used" tap;
//   active  — what it does right now, in one line ("+2 melee dmg · Resist B/P/S · Adv STR saves").
export const FeatSub = observer(
  ({ f, gi, run = fn => fn() }: { f: Feature; gi: number; run?: (fn: () => void) => void }) => {
    if (!f) return null;
    const unl = usesUnlimited(f);
    const max = num(f.usesMax),
      used = Math.min(num(f.usesUsed), max);
    const src = costSource(f);
    const costsOther = src && src !== f;
    const parts: ReactNode[] = [];
    if (unl)
      parts.push(
        <span key="u" className="cf-count" title="Unlimited uses">
          ∞
        </span>,
      );
    else if (max > 10)
      parts.push(
        <span key="u" className="ck-counter">
          <button type="button" onClick={() => (f.usesUsed = Math.min(max, used + 1))} aria-label="Spend one">
            −
          </button>
          <span className="cf-count">{`${max - used}/${max}`}</span>
          <button type="button" onClick={() => (f.usesUsed = Math.max(0, used - 1))} aria-label="Get one back">
            +
          </button>
        </span>,
      );
    else if (max > 0)
      parts.push(
        <Fragment key="u">
          <span className="cf-count">{`${max - used}/${max}`}</span>{' '}
          <span className="pips ck-pips">
            {Array.from({ length: max }, (_, k) => (
              <button key={k} className={`pip ${k < used ? 'used' : ''}`} onClick={() => tapUse(f, k)} />
            ))}
          </span>
        </Fragment>,
      );
    const die = dieNow(f);
    if (die)
      parts.push(
        <span key="d" className="ck-die" title="Its die at your level">
          {die}
        </span>,
      );
    if (costsOther) {
      const left = usesUnlimited(src) ? '∞' : String(Math.max(0, num(src.usesMax) - num(src.usesUsed)));
      parts.push(
        <span
          key="c"
          className={`ck-cost${left === '0' ? ' empty' : ''}`}
        >{`Costs ${costLabel(f)} ${src.title} · ${left} left`}</span>,
      );
    }
    if (f.slotDice)
      parts.push(
        <button
          key="sd"
          type="button"
          className="ck-quickuse"
          onClick={() => run(() => useFeature(gi))}
          title="Spend a spell slot — pick its level"
        >
          {`Use · ${f.slotDice.dice}+`}
        </button>,
      );
    if (f.slotRecover)
      parts.push(
        <button
          key="sr"
          type="button"
          className="ck-quickuse"
          onClick={() => run(() => (ui.spendPick = { i: gi, kind: 'recover' }))}
          title="Choose spent slots to recover"
        >
          Recover slots
        </button>,
      );
    if (f.slotConvert)
      parts.push(
        <button
          key="sc"
          type="button"
          className="ck-quickuse"
          onClick={() => run(() => (ui.spendPick = { i: gi, kind: 'convert' }))}
          title="Trade points for spell slots, or slots for points"
        >
          ⇄ Slots
        </button>,
      );
    if (f.step)
      parts.push(
        <span key="s" className="ck-step">
          <b>{`${f.step.label} ${stepValue(f)}`}</b>
          <button
            type="button"
            className="ck-quickuse"
            onClick={() => run(() => useFeature(gi))}
            title="Used it — the number goes up"
          >
            Used
          </button>
        </span>,
      );
    else if (!f.toggle && src && !f.slotDice && !f.slotRecover && !(src === f && f.slotConvert))
      parts.push(
        <button
          key="b"
          type="button"
          className="ck-quickuse"
          disabled={!CLASSIC && usesLeft(src) < costAmount(f, f.costOpts?.length ? Math.min(...f.costOpts) : undefined)}
          onClick={() => run(() => useFeature(gi))}
        >
          Use
        </button>,
      );
    if (f.toggle && f.on) {
      const bits = fxSummary(f);
      if (f.mode || bits.length)
        parts.push(
          <span key="a" className="ck-live">
            {'◉ '}
            {f.mode ? <b>{f.mode}</b> : null}
            {f.mode && bits.length ? ' — ' : null}
            {intersperse(
              bits.map((b, j) => <span key={j}>{b}</span>),
              ' · ',
            )}
          </span>,
        );
    }
    if (!parts.length) return <span className="cf-tag">passive</span>;
    return <>{intersperse(parts, ' ')}</>;
  },
);
export function consumeItem(i: number) {
  const e = S.equipment[i];
  if (!e) return;
  if (String(e.qty ?? '').trim() === '') {
    ui.ckUndo = { msg: `Used ${e.name}.`, noop: true }; // untracked — nothing to count down
    return;
  }
  e.qty = String(Math.max(0, num(e.qty) - 1));
  ui.ckUndo = { msg: `Used ${e.name} — ${num(e.qty)} left.`, itemIdx: i };
}
export function undoLast() {
  const u = ui.ckUndo;
  ui.ckUndo = null;
  if (!u) return;
  if (u.spent) ui.spentTurn.delete(u.spent);
  if (u.concOnly) S.concentration = u.prevConc || null;
  if (u.noop || u.concOnly) return;
  if (u.freeKey != null) {
    const sp: Spell | undefined = ckRef(u.freeKey);
    if (sp?.free && sp.free.per !== 'will') sp.free.used = Math.max(0, num(sp.free.used) - 1);
    S.concentration = u.prevConc || null;
    return;
  }
  if (u.featSrc != null || u.featOn != null || u.restore) undoFeatureSpend(u);
  else if (u.itemIdx != null) {
    const e = S.equipment[u.itemIdx];
    if (e) e.qty = String(num(e.qty) + 1);
  } else if (u.slot != null) {
    const lv = slotPool(u.slot);
    if (lv) lv.used = u.prevUsed != null ? u.prevUsed : Math.max(0, lv.used - 1);
    S.concentration = u.prevConc || null;
  }
}
function addToPlan(key: string) {
  const c = cockpitCards().find(x => x.key === key);
  // Seeded from the card's current type, then independent — editing this step later never touches the card.
  ckPlan().steps.push({ key, name: c ? c.name : key, type: c ? c.type : 'action' });
  ui.ckPlanOpen.clear();
}
export function removeStep(i: number) {
  ckPlan().steps.splice(i, 1);
  ui.ckPlanOpen.clear();
}
export function togglePin(key: string) {
  const c = ck();
  c.pins = c.pins.includes(key) ? c.pins.filter(x => x !== key) : [...c.pins, key];
}
export function toggleCardType(card: CockpitCard, v: string) {
  const obj = ckRef(card.key);
  const cur = card.types;
  if (!cur.includes(v)) obj.actionTypes = [...cur, v];
  else if (cur.length > 1) obj.actionTypes = cur.filter(x => x !== v); // always keep at least one tag
}
function toggleZone(z: string) {
  const c = ck();
  c.hiddenZones = c.hiddenZones.includes(z) ? c.hiddenZones.filter(x => x !== z) : [...c.hiddenZones, z];
}
export function addCustomCard() {
  S.customCards.push({ title: '', body: '', actionTypes: ['action'], cond: '', usesMax: 0, usesUsed: 0 });
  ui.ckOpenKey = `cc:${S.customCards.length - 1}`;
}
export function setCustomUses(c: CustomCard, v: string) {
  c.usesMax = Math.max(0, num(v));
  c.usesUsed = Math.min(num(c.usesUsed), c.usesMax);
}
export function deleteCustomCard(i: number) {
  uiConfirm('Delete this custom card?', { title: 'Delete card', ok: 'Delete', danger: true }).then(ok => {
    if (!ok) return;
    S.customCards.splice(i, 1);
    closeCkPop();
  });
}
/** The turn-plan timeline: each step is a snapshot {key,name}, so the name survives even if the source card is later deleted. */
export const TurnPlanPanel = observer(() => {
  const cur = ckPlan();
  const all = cockpitCards();
  const tl = Object.fromEntries(CK_TYPES);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ui.ckPlanRename) nameRef.current?.select();
  }, [ui.ckPlanRename]);
  const dragged = (i: number) => (drag.on && drag.stepIdx === i ? ' ck-dragging-source' : '');
  const rows: ReactNode[] = cur.steps.map((p, i) => {
    const card = all.find(x => x.key === p.key);
    const open = ui.ckPlanOpen.has(i);
    const noteIn = (
      <Field
        type="text"
        className="ck-ps-note"
        onText={v => {
          p.note = v;
        }}
        placeholder="Quick note…"
        title="Free text for this step — e.g. 'only if he saves', 'target the caster'"
        value={p.note || ''}
      />
    );
    if (!card)
      return (
        <div key={i} className={`ck-plan-step ck-ps-gone${dragged(i)}`} onClick={e => tapStep(e, i)} data-planstep={i}>
          <span className="ck-drag-handle" data-ckdraghandle="" title="Drag to reorder">
            ⠿
          </span>
          <i>{i + 1}</i>
          <div className="ck-ps-main">
            <span className="ck-ps-name">{p.name}</span>
            {noteIn}
            <span className="ck-ps-sub">source card was removed — step kept as a note</span>
          </div>
          <button onClick={() => removeStep(i)} data-plandel={i} title="Remove step">
            ✕
          </button>
        </div>
      );
    // A step's own type (set independently below) wins over the card's — the same weapon can
    // be one step's Action and another step's Bonus Action within the same planned turn.
    const stepType = p.type || card.type;
    return (
      <div
        key={i}
        className={`ck-plan-step ck-ps-${stepType} ${card.kind === 'sp' ? 'ck-card-spell' : ''} ${open ? 'open' : ''}${dragged(i)}`}
        onClick={e => tapStep(e, i)}
        data-planstep={i}
      >
        <span className="ck-drag-handle" data-ckdraghandle="" title="Drag to reorder">
          ⠿
        </span>
        <i>{i + 1}</i>
        <div className="ck-ps-main">
          <div className="ck-ps-head">
            <span className="ck-ps-name">{card.name}</span>
            {card.kind === 'sp' ? (
              <span className="ck-lvl-badge">{card.L === 0 ? 'Cantrip' : 'Lv ' + card.L}</span>
            ) : null}
            {card.conc ? <span className="ck-flag ck-flag-conc">Concentration</span> : null}
            <span className={`sp-pill ${CK_PILL[stepType] || 'pill-cast'}`}>{tl[stepType] || 'Other'}</span>
          </div>
          {noteIn}
          <div className="ck-ps-sub">{ckSubView(card, true)}</div>
          {card.cond ? (
            <div className="ck-card-cond">
              <span className="ck-k">When</span>
              {` ${card.cond}`}
            </div>
          ) : null}
          {open ? ckCardOpenView(card, i) : null}
        </div>
        <button onClick={() => removeStep(i)} data-plandel={i} title="Remove step">
          ✕
        </button>
      </div>
    );
  });
  if (drag.on && drag.dropIndex != null) {
    // dropIndex counts the steps without the one being dragged.
    let at = drag.dropIndex;
    if (drag.stepIdx != null && at >= drag.stepIdx) at++;
    rows.splice(at, 0, <div key="drop" className="ck-drop-indicator" />);
  }
  // Always offered while there is anything to roll: with no attack in the plan it walks every weapon on the
  // sheet instead (see openTurnWizard), so the helper can't quietly disappear.
  const canRoll = cur.steps.some(p => p.key.startsWith('atk:')) || S.attacks.some(a => (a.name || '').trim());
  const addPlan = () => {
    S.turnPlans.push({ name: 'Plan ' + (S.turnPlans.length + 1), steps: [] });
    S.turnPlanIdx = S.turnPlans.length - 1;
    ui.ckPlanOpen.clear();
    ui.ckPlanRename = false;
  };
  const deletePlan = () => {
    const di = num(S.turnPlanIdx);
    const p = S.turnPlans[di];
    const n = p.steps.length;
    uiConfirm(`Delete plan "${p.name || 'Plan ' + (di + 1)}"${n ? ` and its ${n} step${n > 1 ? 's' : ''}` : ''}?`, {
      title: 'Delete plan',
      ok: 'Delete',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      S.turnPlans.splice(di, 1);
      S.turnPlanIdx = Math.max(0, di - 1);
      ui.ckPlanOpen.clear();
      ui.ckPlanRename = false;
    });
  };
  const clearPlan = () => {
    const n = cur.steps.length;
    uiConfirm(`Clear all ${n} step${n > 1 ? 's' : ''} from "${cur.name}"?`, {
      title: 'Clear plan',
      ok: 'Clear',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      ckPlan().steps = [];
      ui.ckPlanOpen.clear();
    });
  };
  return (
    <div className="panel ck-plan-panel" id="ckPlanPanel">
      <div
        className="ck-plan-collapsed-tab"
        id="ckPlanCollapsedTab"
        title="Show Turn Plan"
        onClick={() => {
          ck().planCollapsed = false;
        }}
      >
        <span>🗺 Turn Plan</span>
        <span className="ck-plan-collapsed-count" id="ckPlanCollapsedCount">
          {cur.steps.length ? String(cur.steps.length) : ''}
        </span>
      </div>
      <div className="ck-plan-open">
        <h2>
          🗺 Turn Plan
          <button
            className="ck-tbtn"
            id="ckPlanCollapseBtn"
            title="Hide Turn Plan to widen Do Something"
            onClick={() => {
              ck().planCollapsed = true;
            }}
          >
            ≫
          </button>
        </h2>
        <div className="ck-plan-toolbar" id="ckPlanToolbar">
          <span className="ck-plan-switch" id="ckPlanSwitch">
            {ui.ckPlanRename ? (
              <Field
                type="text"
                className="ck-plan-name-in"
                id="ckPlanNameIn"
                maxLength={24}
                placeholder="Plan name"
                value={cur.name}
                inputRef={nameRef}
                onText={v => {
                  ckPlan().name = v;
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    ui.ckPlanRename = false;
                  }
                }}
              />
            ) : (
              <Pick
                className="ck-pill-sel"
                id="ckPlanSel"
                title="Switch turn plan"
                value={num(S.turnPlanIdx)}
                onPick={v => {
                  S.turnPlanIdx = +v;
                  ui.ckPlanOpen.clear();
                  ui.ckPlanRename = false;
                }}
              >
                {S.turnPlans.map((p, i) => (
                  <option key={i} value={i}>
                    {p.name || 'Plan ' + (i + 1)}
                  </option>
                ))}
              </Pick>
            )}
          </span>
          <button
            className="ck-tbtn"
            id="ckPlanRenameBtn"
            title={ui.ckPlanRename ? 'Done renaming' : 'Rename this plan'}
            onClick={() => {
              ui.ckPlanRename = !ui.ckPlanRename;
            }}
          >
            {ui.ckPlanRename ? '✓' : '✎'}
          </button>
          <button className="ck-tbtn" id="ckPlanAddBtn" title="New plan" onClick={addPlan}>
            +
          </button>
          <button
            className="del-btn"
            id="ckPlanDelBtn"
            title="Delete this plan"
            style={S.turnPlans.length > 1 ? undefined : { display: 'none' }}
            onClick={deletePlan}
          >
            ✕
          </button>
          <div className="ck-toolbar-spacer" />
          <button
            className="ck-tbtn ck-tbtn-accent"
            id="ckPlanWizard"
            style={canRoll ? undefined : { display: 'none' }}
            onClick={() => openTurnWizard()}
          >
            🧙 Roll This Turn
          </button>
          <button
            className="ck-tbtn"
            id="ckPlanClear"
            style={cur.steps.length ? undefined : { display: 'none' }}
            onClick={clearPlan}
          >
            Clear
          </button>
        </div>
        <div className={`ck-plan${drag.on && drag.inside ? ' ck-plan-drophover' : ''}`} id="ckPlan">
          {rows.length ? (
            rows
          ) : (
            <div className="ck-plan-empty">
              Script your ideal turn: drag a card's ⠿ handle up here, or tap ⤵ on a card — e.g. Dread Ambusher →
              Shortsword → Hunter's Mark. Tap a step for its full info and cast/use buttons. Make templates (+) for
              different situations: boss fight, defensive, stealth...
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

// ----- Drag & drop (Pointer Events) -----
// Native HTML5 drag never fires from a touch gesture on a tablet — the device this screen is built for.
// Pointer Events fire identically for mouse, touch and pen. Only the ⠿ handle starts a drag, so tapping a
// card or a field is never mistaken for one; tap-to-add (⤵) is the one-handed alternative.
const drag = observable({
  on: false,
  key: '',
  label: '',
  x: 0,
  y: 0,
  stepIdx: null as number | null,
  inside: false,
  dropIndex: null as number | null,
});
export function startPlanDrag(e: React.PointerEvent) {
  const handle = (e.target as Element).closest('[data-ckdraghandle]');
  const cardEl = handle?.closest<HTMLElement>('[data-ckdrag]');
  const stepEl = handle?.closest<HTMLElement>('[data-planstep]');
  if (!cardEl && !stepEl) return;
  e.preventDefault();
  runInAction(() => {
    drag.on = true;
    drag.key = cardEl?.dataset.ckdrag || '';
    drag.stepIdx = stepEl ? +stepEl.dataset.planstep! : null;
    drag.label =
      (cardEl
        ? cockpitCards().find(x => x.key === drag.key)?.name
        : stepEl?.querySelector('.ck-ps-name')?.textContent) || 'Step';
    drag.x = e.clientX + 14;
    drag.y = e.clientY + 10;
    drag.inside = false;
    drag.dropIndex = null;
  });
  const move = (ev: PointerEvent) => {
    ev.preventDefault();
    const box = document.getElementById('ckPlan');
    const r = box?.getBoundingClientRect();
    const inside =
      !!r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    let at: number | null = null;
    if (box && r && inside) {
      const els = [...box.querySelectorAll<HTMLElement>(':scope > [data-planstep]')].filter(
        el => drag.stepIdx == null || +el.dataset.planstep! !== drag.stepIdx,
      );
      at = els.findIndex(el => {
        const q = el.getBoundingClientRect();
        return ev.clientY < q.top + q.height / 2;
      });
      if (at < 0) at = els.length;
      if (ev.clientY < r.top + 32) box.scrollTop -= 16;
      else if (ev.clientY > r.bottom - 32) box.scrollTop += 16;
    }
    runInAction(() => {
      drag.x = ev.clientX + 14;
      drag.y = ev.clientY + 10;
      drag.inside = inside;
      drag.dropIndex = at;
    });
  };
  const end = (commit: boolean) => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', cancel);
    runInAction(() => {
      drag.on = false;
      if (!commit || drag.dropIndex == null) return;
      const steps = ckPlan().steps;
      if (drag.stepIdx == null) {
        const c = cockpitCards().find(x => x.key === drag.key);
        steps.splice(drag.dropIndex, 0, { key: drag.key, name: c ? c.name : drag.key, type: c ? c.type : 'action' });
      } else {
        const [moved] = steps.splice(drag.stepIdx, 1);
        steps.splice(drag.dropIndex, 0, moved);
      }
      ui.ckPlanOpen.clear();
    });
  };
  const up = () => end(true);
  const cancel = () => end(false);
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', cancel);
}
export const PlanDragGhost = observer(() =>
  drag.on
    ? createPortal(
        <div className="ck-drag-ghost" style={{ left: drag.x, top: drag.y }}>
          {drag.label}
        </div>,
        document.body,
      )
    : null,
);
