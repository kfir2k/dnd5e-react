import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { CLASSIC, pick } from '../../app/look';
import { CloseX, gi, Modal, useFocusOnOpen } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { Area, BindArea, Field, Pick } from '../../components/fields';
import { dmgTypeIconView } from '../../components/glyphs';
import { arrive, keepFace, openQuietly, unfold, useChange, useUnfold } from '../../components/opening';
import { ATK_STATS, BUFF_PRESETS, DMG_COLOR, DMG_TYPES, WEAPONS } from '../../data/equipment';
import { atkSummary } from '../../rules/attacks';
import { ck } from '../../rules/cockpit';
import { fxVal } from '../../rules/effects';
import { ADD_TEMPLATES } from '../../rules/features';
import {
  atkMissingLinkedBuffs,
  atkNudgeAmountText,
  dmgTextColor,
  ENHANCE_TYPES,
  WEAPON_CATS,
  weaponCategory,
  weaponStatLine,
} from '../../rules/weapons';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Attack, Buff } from '../../types';
import { num, setPath } from '../../util';
import { openTurnWizard } from './TurnWizard';
// A read-only badge, not a button — it only shows what's available, the same way every other ★
// reminder in this app (statnote/savenote) displays a number without silently mutating anything
// on a tap. Adding the buff for real still goes through "+ Add buff… → Presets" below, same as
// any other buff; this just tells you it's there. Sits right beside the damage value everywhere
// a weapon's numbers show up (the collapsed row, the open card, the "Do Something" grid, Quick
// View), instead of only appearing in one of those places.
export function atkCondBonusView(a: Attack) {
  const nudges = atkMissingLinkedBuffs(a).map((l, ix) => {
    const p = BUFF_PRESETS[l.idx];
    return (
      <span
        key={ix}
        className="atk-condbonus"
        title={`You're ${l.stateName} — add the ${l.buffName} buff below to count it`}
      >
        {atkNudgeAmountText(p)}
      </span>
    );
  });
  // ★ reminders from features that fit this attack right now: Reckless Attack's advantage, Brutal
  // Critical's extra dice. Shown, never rolled — same as every other ★ reminder.
  const notes = atkSummary(a).atkNotes.map((x, ix) => {
    const n = fxVal(x);
    const label =
      x.kind === 'crit' ? `Crit +${n} ${n === 1 ? 'die' : 'dice'}` : x.kind === 'dis' ? 'Disadvantage' : 'Advantage';
    return (
      <span key={`n${ix}`} className={`atk-fxnote ${x.kind || 'adv'}`} title={`${x.src}${x.text ? ': ' + x.text : ''}`}>
        {`★ ${label}`}
      </span>
    );
  });
  return [...nudges, ...notes];
}
export function buffPill(a: Attack, b: Buff, j: number) {
  const c = DMG_COLOR[b.type] || '';
  return (
    <div
      key={j}
      className={`buff-pill ${b.on ? 'on' : ''}`}
      style={
        c
          ? {
              '--rider-c': c,
            }
          : undefined
      }
    >
      <label
        className="buff-toggle"
        title={b.on ? 'Active this turn — tap to switch off' : 'Off — tap to switch on for this turn'}
      >
        <input
          type="checkbox"
          checked={!!b.on}
          onChange={e => {
            b.on = e.currentTarget.checked;
          }}
        />
        <span className="buff-switch" aria-hidden={true} />
      </label>
      <span className="buff-namecell">
        <Field
          type="text"
          className="buff-name"
          placeholder="Buff name"
          onText={v => {
            b.name = v;
          }}
          aria-label="Buff name"
          value={b.name}
        />
        {b.conc ? (
          <span className="buff-conc" title="Requires concentration">
            Conc.
          </span>
        ) : null}
      </span>
      <Field
        type="text"
        className="buff-dice"
        placeholder="dice"
        onText={v => {
          b.dice = v;
        }}
        title="Extra dice — roll them with your weapon's damage"
        aria-label="Extra dice"
        value={b.dice}
      />
      <span className="buff-flatcell">
        <span className="buff-plus">+</span>
        <Field
          type="number"
          className="buff-flat"
          onText={v => {
            b.flat = num(v);
          }}
          title="Flat bonus — added automatically"
          aria-label="Flat bonus"
          value={num(b.flat)}
        />
      </span>
      <Pick
        className="buff-type"
        onPick={v => {
          b.type = v;
        }}
        aria-label="Damage type"
        value={b.type}
      >
        {DMG_TYPES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Pick>
      <button
        className="rider-del"
        onClick={() => {
          a.buffs.splice(j, 1);
        }}
        title="Remove this buff"
        aria-label="Remove this buff"
      >
        ✕
      </button>
    </div>
  );
}
// A weapon-property badge that unfolds its plain-language explanation on TAP, not hover — same
// mechanism as the Skills tab's .sk-fx badges (see wireAttackTips, mirrors wireSkillFx). Used for
// every static property tag and the Simple/Martial badge; the versatile tag is a real button
// instead (attackRowView) since tapping it changes your die rather than just explaining a rule.
export function wpnTag(label: string, explain: string, extraClass?: string) {
  return (
    <span className={`wpn-tag${extraClass ? ' ' + extraClass : ''}`} data-wtip="">
      {label}
      <span className="wtip">{explain}</span>
    </span>
  );
}
const AttackRow = observer(({ a, i }: { a: Attack; i: number }) => {
  const c = atkSummary(a);
  const isCustom = a.weapon === 'custom' || !WEAPONS[a.weapon];
  const icon = gi(isCustom ? 'sp-attack.svg' : c.w && c.w.rng ? 'class-ranger.svg' : 'class-fighter.svg');
  const open = ui.atkOpen.has(i) || !(a.name || '').trim();
  // The strip and the setup form are one element, so either way it grows or shrinks from what it was.
  const box = useRef<HTMLDivElement>(null);
  useChange(open, () => unfold(box.current, open));
  const dCol = dmgTextColor(c.dmgType),
    dIcon = dmgTypeIconView(c.dmgType);
  const roll = (
    <div className="atk-roll">
      <Field
        type="number"
        placeholder="roll"
        onText={v => {
          a.rolled = v;
        }}
        title="What you rolled on the weapon's damage dice"
        aria-label="Damage roll"
        value={a.rolled}
      />
      {(a.buffs || [])
        .filter(b => b.on && (b.dice || '').trim())
        .map((b, ix) => (
          <Fragment key={ix}>
            <span className="atk-plus">+</span>{' '}
            <Field
              type="number"
              className="atk-buffroll"
              placeholder={b.dice}
              onText={v => {
                b.rolled = v;
              }}
              title={`What you rolled on ${b.name || 'this buff'}'s ${b.dice} damage dice`}
              value={b.rolled}
            />
          </Fragment>
        ))}
      <span className="atk-eq">=</span>
      <span className="atk-final" data-atkfinal={i}>
        {c.finalDamage != null ? c.finalDamage : '—'}
      </span>
    </div>
  );
  if (!open) {
    // A collapsed card hides the buff row entirely, so a missing linked buff (see
    // atkMissingLinkedBuffs) would otherwise go unnoticed until the card happens to be opened —
    // show the actual number it would add right beside Damage instead.
    const miniTags = c.propTags.map((t, ix) => (
      <span key={ix} className="wpn-tag wpn-tag-mini">
        {t.label}
      </span>
    ));
    const note = (a.note || '').trim();
    return (
      <div ref={box} className="atk-card atk-collapsed">
        <div className="atk-mini-head" onClick={() => toggleAttackOpen(i)} title="Tap for full editing">
          <span className="atk-icon">{icon}</span>
          <span className="atk-mini-id">
            <span className="atk-mini-name" dir="auto">
              {a.name}
            </span>
            {miniTags.length ? <span className="atk-mini-tags">{miniTags}</span> : null}
          </span>
          <span className="atk-mini-hit">
            <span className="atk-label">To hit</span>
            <span className="big">{c.bonus}</span>
            <span className="atk-breakdown">{c.breakdown}</span>
          </span>
          <span
            className="atk-mini-dmg"
            style={{
              '--dc': dCol,
            }}
          >
            <span className="atk-label">Damage</span>
            <span className="atk-mini-dmg-row">
              {dIcon}
              <span className="atk-formula">{c.dmg}</span>
              {atkCondBonusView(a)}
            </span>
            <span className="atk-breakdown">{c.dmgBreakdown}</span>
          </span>
          <span className="atk-chevron">▸</span>
        </div>
        {roll}
        <button
          type="button"
          className="atk-rollbtn"
          onClick={() => openTurnWizard([i])}
          title="Roll helper — type what the d20 and the damage dice show, and it does the maths"
          aria-label="Roll helper"
        >
          🎲
        </button>
        <button className="del-btn" onClick={() => deleteAttack(i)} title="Remove this attack">
          ✕
        </button>
        {note ? (
          <div className="atk-mini-note" dir="auto">
            {note}
          </div>
        ) : null}
      </div>
    );
  }
  // Open = the setup form, laid out top-down as one story: which weapon (name, tags) → what it
  // does right now (the live Hit/Damage result + roll) → how it's built (setup fields) → what's
  // boosting it (buffs) → notes. Plain-text labels throughout, same field names as the legend.
  const statOpts = ATK_STATS.map(([v, l]) => (
    <option key={v} value={v}>
      {l}
    </option>
  ));
  const buffs = a.buffs || [];
  const cat = !isCustom ? weaponCategory(a.weapon) : '';
  const hasTags = !!cat || c.propTags.length > 0;
  const tags = (
    <>
      {cat
        ? wpnTag(
            cat,
            cat === 'Simple'
              ? 'Every class is proficient with Simple weapons, or none are, per your training.'
              : 'Needs martial weapon proficiency to add your proficiency bonus — check your class/background.',
            'wpn-cat',
          )
        : null}
      {c.propTags.map((t, ix) =>
        t.key === 'ver' ? (
          <button
            key={ix}
            type="button"
            className={`wpn-tag wpn-tag-ver ${c.isTwoHanded ? 'on' : ''}`}
            onClick={() => toggleVersatile(a)}
          >{`⇄ ${c.isTwoHanded ? `One-handed (${c.w!.d})` : `Two-handed (${c.w!.ver})`}`}</button>
        ) : (
          <Fragment key={ix}>{wpnTag(t.label, t.title)}</Fragment>
        ),
      )}
    </>
  );
  const fld = (label: string, control: any) => (
    <label className="atk-f">
      <span>{label}</span>
      {control}
    </label>
  );
  return (
    <div ref={box} className="atk-card atk-open">
      <div className="atk-head">
        <button
          className="atk-collapse"
          onClick={() => toggleAttackOpen(i)}
          title="Collapse to a summary strip"
          aria-label="Collapse"
        >
          ▾
        </button>
        <span
          className="atk-icon"
          title={isCustom ? 'Custom weapon' : c.w && c.w.rng ? 'Ranged weapon' : 'Melee weapon'}
        >
          {icon}
        </span>
        <Field
          type="text"
          className="atk-combo"
          autoComplete="off"
          onText={v => typeAttackName(i, v)}
          data-nameinput={i}
          placeholder="Weapon name — browse or type your own"
          title="Type any name for a custom weapon, or browse the PHB weapon table"
          value={a.name}
        />
        <button
          type="button"
          className="wpn-browse-btn"
          onClick={() => {
            ui.wpnModal = i;
          }}
          title="Browse the full weapon table"
        >
          Browse
        </button>
        <button
          type="button"
          className="atk-rollbtn"
          onClick={() => openTurnWizard([i])}
          title="Roll helper — type what the d20 and the damage dice show, and it does the maths"
          aria-label="Roll helper"
        >
          🎲
        </button>
        <button
          className="del-btn"
          onClick={() => deleteAttack(i)}
          title="Remove this attack"
          aria-label="Remove this attack"
        >
          ✕
        </button>
      </div>
      {hasTags ? <div className="atk-props">{tags}</div> : null}
      <div className="atk-result">
        <div className="atk-hit">
          <span className="atk-label">To hit</span> <span className="big">{c.bonus}</span>{' '}
          <span className="atk-breakdown">{c.breakdown}</span>
        </div>
        <div
          className="atk-dmg"
          style={{
            '--dc': dCol,
          }}
        >
          <span className="atk-label">Damage</span>{' '}
          <span className="atk-formula-row">
            {dIcon}
            <span className="atk-formula">{c.dmg}</span>
            {atkCondBonusView(a)}
          </span>{' '}
          <span className="atk-breakdown">{c.dmgBreakdown}</span> {roll}
        </div>
      </div>
      {a.legacyNote ? (
        <span className="atk-legacy">{`Converted from an older version — was: ${a.legacyNote}. Rebuild it with the fields below.`}</span>
      ) : null}
      <div className="atk-sec">
        <div className="atk-sec-h">Setup</div>
        <div className="atk-setup">
          {fld(
            'Ability',
            <Pick
              className="atk-stat-sel"
              onPick={v => {
                a.dmgStat = v;
              }}
              value={a.dmgStat || 'auto'}
            >
              {statOpts}
            </Pick>,
          )}
          {fld(
            'Damage die',
            <Field
              type="text"
              className="atk-die"
              onText={v => {
                a.die = v;
              }}
              placeholder="1d8"
              value={c.die}
            />,
          )}
          {isCustom
            ? fld(
                'Damage type',
                <Pick
                  className="atk-dtype-sel"
                  onPick={v => {
                    a.dmgType = v;
                  }}
                  value={a.dmgType || ''}
                >
                  {DMG_TYPES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Pick>,
              )
            : null}
          {fld(
            'Magic bonus',
            <Field
              type="number"
              className="atk-tiny"
              onText={v => setPath(S, `attacks.${i}.magic`, num(v))}
              value={num(a.magic)}
            />,
          )}
          {fld(
            'Extra to hit',
            <Field
              type="number"
              className="atk-tiny"
              onText={v => setPath(S, `attacks.${i}.miscAtk`, num(v))}
              value={num(a.miscAtk)}
            />,
          )}
          {fld(
            'Extra damage',
            <Field
              type="number"
              className="atk-tiny"
              onText={v => setPath(S, `attacks.${i}.miscDmg`, num(v))}
              value={num(a.miscDmg)}
            />,
          )}
        </div>
      </div>
      <div className="atk-sec">
        <div className="atk-sec-h">
          {'Buffs '}
          <small>switch on what's active this turn</small>
          <Pick className="add-btn atk-addbuff" onPick={v => addBuff(a, v)} aria-label="Add a buff">
            <option value="">+ Add buff…</option>
            <optgroup label="Quick add">
              <option value="magic1">Magic Weapon +1</option>
              <option value="magic2">Magic Weapon +2</option>
              <option value="magic3">Magic Weapon +3</option>
              {ENHANCE_TYPES.map(([v, l]) => (
                <option key={v} value={`dmg:${v}`}>{`${l} damage`}</option>
              ))}
            </optgroup>
            <optgroup label="Presets">
              {BUFF_PRESETS.map((p, k) => (
                <option key={k} value={k}>{`${p.n}${p.conc ? ' (concentration)' : ''}`}</option>
              ))}
            </optgroup>
            <option value="custom">Custom buff…</option>
          </Pick>
        </div>
        {buffs.length ? (
          <div className="buff-row">
            <div className="buff-colhead" aria-hidden={true}>
              <span />
              <span>Name</span>
              <span>Dice</span>
              <span>Flat</span>
              <span>Type</span>
              <span />
            </div>
            {buffs.map((b, j) => buffPill(a, b, j))}
          </div>
        ) : (
          <p className="atk-empty">No buffs yet — add Hunter's Mark, Hex, Rage, a magic bonus and so on.</p>
        )}
      </div>
      <div className="atk-sec">
        <div className="atk-sec-h">Notes</div>
        <Area
          className="atk-note"
          onText={v => {
            a.note = v;
          }}
          placeholder="Reach, thrown 20/60, silvered, two-handed, or anything else worth writing down…"
          value={a.note || ''}
        />
      </div>
    </div>
  );
});

/** The Attacks panel: one card per weapon, collapsed to a glance-only strip until opened. */
export const AttacksPanel = observer(() => {
  const [body, bodyHere] = useUnfold<HTMLDivElement>(ui.atkPanel);
  const [legend, legendHere] = useUnfold<HTMLDivElement>(ui.atkLegend);
  return (
    <div
      className={`panel ck-atk-panel ck-collapsible${pick(ui.atkPanel, ck().atkOpen) ? ' open' : ''}`}
      id="ckAtkPanel"
    >
      <h2
        id="ckAtkHead"
        onClick={() => {
          if (CLASSIC) ck().atkOpen = !ck().atkOpen;
          else ui.atkPanel = !ui.atkPanel;
        }}
      >
        {pick('Edit weapons', '⚔ Attacks')}
      </h2>
      <div
        ref={body}
        className="ck-atk-body ck-collapsible-body"
        style={bodyHere && !ui.atkPanel ? { display: 'block' } : undefined}
      >
        <button
          type="button"
          className={`atk-legend-btn${ui.atkLegend ? ' open' : ''}`}
          id="atkLegendBtn"
          onClick={() => {
            ui.atkLegend = !ui.atkLegend;
          }}
        >
          ⓘ How to read this
        </button>
        <div ref={legend} className="atk-legend" id="atkLegend" hidden={!legendHere}>
          <p>
            <b>To hit</b>
            {' is your attack roll bonus; '}
            <b>Damage</b>
            {' is the formula you roll if it lands.'}
          </p>
          <p>
            <b>Magic bonus</b>
            {" is a magic weapon's flat +N, added to both To hit and Damage. "}
            <b>Extra to hit</b>
            {' only changes whether you hit (Bless, a fighting style); '}
            <b>Extra damage</b>
            {
              " only changes how much you deal (Dueling, a DM boost) — split apart so one doesn't silently affect the other."
            }
          </p>
          <p>
            Tags under the weapon's name (Finesse, Versatile, Heavy, ...) describe its built-in rules — tap one to read
            what it means. The Versatile tag also switches your die between one- and two-handed.
          </p>
          <p>
            <b>+ Add buff…</b>
            {' in the Buffs section layers on anything extra — its '}
            <i>Quick add</i>
            {' group is a one-tap magic bonus or elemental damage type, its '}
            <i>Presets</i>
            {
              " group covers named effects (Sneak Attack, Hunter's Mark, ...), and Custom lets you build your own. Whatever you add shows up as its own on/off switch, never deleted just by disabling it."
            }
          </p>
        </div>
        <div id="attackList">
          {S.attacks.map((a, i) => (
            <AttackRow key={i} a={a} i={i} />
          ))}
        </div>
        <button className="add-btn" onClick={addAttack}>
          + Add attack
        </button>{' '}
        <label
          className="fld"
          style={{
            marginTop: '14px',
          }}
        >
          <span>Additional notes</span>{' '}
          <BindArea path="atkNotes" placeholder="Ammunition, special attack options, spell attack reminders..." />
        </label>
      </div>
    </div>
  );
});
function toggleAttackOpen(i: number) {
  if (ui.atkOpen.has(i)) keepFace();
  if (!ui.atkOpen.delete(i)) ui.atkOpen.add(i);
}
// A weapon can carry real setup (buffs, misc bonuses, a note), so its small ✕ asks first.
function deleteAttack(i: number) {
  const name = S.attacks[i]?.name.trim() || 'this attack';
  uiConfirm(`Delete "${name}"? This can't be undone.`, { title: 'Delete?', ok: 'Delete', danger: true }).then(ok => {
    if (!ok) return;
    S.attacks.splice(i, 1);
    ui.atkOpen = new Set([...ui.atkOpen].filter(x => x !== i).map(x => (x > i ? x - 1 : x)));
  });
}
export function addAttack() {
  S.attacks.push(ADD_TEMPLATES.attacks());
  requestAnimationFrame(() => {
    const card = document.querySelector<HTMLElement>('#attackList .atk-card:last-child');
    unfold(card);
    card?.querySelector<HTMLInputElement>('.atk-combo')?.focus();
  });
}
// The name box is both the weapon picker and the name: typing a name that exactly matches a built-in
// weapon locks in that weapon's die and stat; anything else is a custom weapon.
function typeAttackName(i: number, v: string) {
  const a = S.attacks[i];
  a.name = v;
  // An unnamed card is open only because it is unnamed; keep it open while a name is being typed.
  ui.atkOpen.add(i);
  const norm = v.trim().toLowerCase();
  const matchId = Object.keys(WEAPONS).find(id => WEAPONS[id].n.toLowerCase() === norm);
  if (matchId && a.weapon !== matchId) {
    a.weapon = matchId;
    a.die = WEAPONS[matchId].d;
    a.dmgStat = 'auto';
  } else if (!matchId && a.weapon !== 'custom') a.weapon = 'custom';
}
// Versatile weapons deal more damage two-handed: the tag toggles between the two dice.
function toggleVersatile(a: Attack) {
  const w = WEAPONS[a.weapon];
  if (w?.ver) a.die = a.die === w.ver ? w.d : w.ver;
}
function addBuff(a: Attack, v: string) {
  if (!v) return;
  const magic = /^magic(\d)$/.exec(v);
  const dmg = /^dmg:(.+)$/.exec(v);
  const buff: Buff = magic
    ? { name: `Magic Weapon +${magic[1]}`, dice: '', flat: +magic[1], type: '', on: true, rolled: '' }
    : dmg
      ? { name: DMG_TYPES.find(([t]) => t === dmg[1])![1], dice: '1d6', flat: 0, type: dmg[1], on: true, rolled: '' }
      : v === 'custom'
        ? { name: '', dice: '', flat: 0, type: '', on: true, rolled: '' }
        : { ...BUFF_PRESETS[+v], name: BUFF_PRESETS[+v].n, on: true, rolled: '' };
  if (!a.buffs) a.buffs = [];
  a.buffs.push(buff);
}

/** Weapon picker: browsable exactly like the PHB weapon table (Simple/Martial × Melee/Ranged). */
export const WeaponModal = observer(() => {
  const isOpen = ui.wpnModal != null;
  const [q, setQ] = useState('');
  const ref = useFocusOnOpen<HTMLInputElement>(isOpen);
  useEffect(() => {
    if (isOpen) setQ('');
  }, [isOpen]);
  const close = () => {
    ui.wpnModal = null;
  };
  const ql = q.trim().toLowerCase();
  const matches = (id: string) => !ql || WEAPONS[id].n.toLowerCase().includes(ql);
  const groups: [string, string[]][] = WEAPON_CATS.map(([label, ids]) => [
    label as string,
    (ids as string[]).filter(matches),
  ]);
  const other = Object.keys(WEAPONS).filter(id => !weaponCategory(id) && matches(id));
  if (other.length) groups.push(['Other', other]);
  const pick = (id: string) => {
    const a = ui.wpnModal != null ? S.attacks[ui.wpnModal] : null;
    const w = WEAPONS[id];
    if (!a || !w) return;
    a.name = w.n;
    a.weapon = id;
    a.die = w.d;
    a.dmgStat = 'auto';
    close();
  };
  return (
    <Modal open={isOpen} onClose={close} className="modal eq-index-modal" bgId="weaponModal">
      <CloseX onClick={close} />
      <h2>Choose a Weapon</h2>
      <Field
        type="text"
        id="weaponModalSearch"
        dir="auto"
        placeholder="Search the weapon table…"
        autoComplete="off"
        value={q}
        onText={setQ}
        inputRef={ref}
      />
      <div id="weaponModalList" className="eq-index-list">
        {groups.some(([, ids]) => ids.length) ? (
          groups.map(([label, ids]) =>
            ids.length ? (
              <Fragment key={label}>
                <div className="grp">{label}</div>
                {ids.map(id => (
                  <div key={id} className="item" data-wpick={id} onClick={() => pick(id)}>
                    {WEAPONS[id].n}
                    <small>{weaponStatLine(WEAPONS[id])}</small>
                  </div>
                ))}
              </Fragment>
            ) : null,
          )
        ) : (
          <div className="empty">No matches — close this and type a custom name instead</div>
        )}
      </div>
    </Modal>
  );
});
/** The new design: from a weapon's card to the place where it is set up. */
export function editAttack(i: number) {
  // At its full height at once, or the page would scroll to where it was before it unfolded.
  openQuietly();
  ui.atkPanel = true;
  ui.atkOpen.add(i);
  requestAnimationFrame(() => {
    const card = document.querySelectorAll<HTMLElement>('#attackList > .atk-card')[i];
    if (!card) return;
    card.scrollIntoView({ block: card.offsetHeight > innerHeight * 0.7 ? 'start' : 'center', behavior: 'smooth' });
    arrive(card);
    card.querySelector<HTMLInputElement>('.atk-combo')?.focus({ preventScroll: true });
  });
}
