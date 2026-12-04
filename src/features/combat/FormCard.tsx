import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { Field } from '../../components/fields';
import { allForms, crLabel, formHeal, formLimitNote, inForm, revertForm, speedLabel } from '../../rules/forms';
import { ordinalLevel } from '../../rules/spells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { BeastAttack, BeastForm } from '../../types';
import { fmt, mod, num, srch } from '../../util';
import { activateFeature } from '../features/switches';
import { SpendPicker } from './SpendPicker';
// ---------- Beast form on Combat (Wild Shape) ----------
// While the character is in a form, this card sits at the top of Combat: the form's own hit points (damage
// from the HUD comes off these first), AC, speeds, physical scores and traits. Its attacks are already in
// Do Something as cards of their own. Revert ends the form; Circle of the Moon can burn a slot to heal it.

export const FormCard = observer(() => {
  if (!inForm()) return null;
  const sh = S.shape!;
  const b = sh.form!;
  const max = Math.max(1, num(b.hp)),
    hp = Math.max(0, num(sh.hp));
  const pct = Math.min(100, (hp / max) * 100);
  const moon = (S.features || []).some(f => f.title === 'Combat Wild Shape');
  return (
    <div className="panel form-card">
      <div className="form-head">
        <span className="form-name">{`🐾 ${b.n}`}</span>
        <span className="form-cr">{`CR ${crLabel(b.cr)} · ${b.size}`}</span>
        <button type="button" className="ck-tbtn form-revert" onClick={revertForm} title="Back to your normal form">
          Revert
        </button>
      </div>
      <div className="form-stats">
        <span className="form-stat">
          <span className="ckv-l">Beast HP</span>
          <b className="form-hp">{`${hp} / ${max}`}</b>
        </span>
        <span className="form-stat">
          <span className="ckv-l">AC</span>
          <b>{b.ac}</b>
        </span>
        <span className="form-stat">
          <span className="ckv-l">Speed</span>
          <b>{speedLabel(b.speed)}</b>
        </span>
        {(['str', 'dex', 'con'] as const).map(k => (
          <span key={k} className="form-stat">
            <span className="ckv-l">{k.toUpperCase()}</span>
            <b>{`${b[k]} (${fmt(mod(b[k]))})`}</b>
          </span>
        ))}
      </div>
      <div className="hp-bar form-bar">
        <div className="hp-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="form-hint">
        Damage and healing in the HP bar above go to the beast first. At 0 you revert, and the rest carries over to you.
      </p>
      {b.senses ? <div className="form-line">{b.senses}</div> : null}
      {b.multi ? <div className="form-line">{b.multi}</div> : null}
      {b.traits.length ? (
        <details className="form-traits">
          <summary>Traits</summary>
          {b.traits.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </details>
      ) : null}
      {moon ? <SlotHeal /> : null}
    </div>
  );
});
/** Combat Wild Shape: a bonus action to spend a slot and regain 1d8 per slot level (the player rolls). */
const SlotHeal = observer(() => {
  const [rolled, setRolled] = useState('');
  const levels = S.spellLevels.map((lv, L) => ({ L, left: lv.total - lv.used })).filter(x => x.L > 0 && x.left > 0);
  if (!levels.length) return null;
  const spend = (L: number) => {
    const lv = S.spellLevels[L];
    lv.used = Math.min(lv.total, lv.used + 1);
    const n = num(rolled);
    if (n > 0) formHeal(n);
    setRolled('');
  };
  return (
    <div className="form-slotheal">
      <span className="ck-k">Heal with a slot</span>
      <Field
        type="number"
        min="0"
        className="form-rolled"
        placeholder="rolled"
        value={rolled}
        onText={v => setRolled(v)}
        title="Roll 1d8 per slot level and type the total, then tap the slot you spend"
      />
      {levels.map(x => (
        <button key={x.L} type="button" className="ck-quickuse" onClick={() => spend(x.L)}>
          {`${ordinalLevel(x.L)} (${x.L}d8)`}
        </button>
      ))}
    </div>
  );
});

// ---------- Pickers opened by switching a feature on ----------
export const FeaturePickers = () => (
  <>
    <ModePicker />
    <FormPicker />
    <SpendPicker />
  </>
);
const ModePicker = observer(() => {
  const i = ui.modePick;
  const f = i != null ? S.features[i] : null;
  const close = () => {
    ui.modePick = null;
  };
  return (
    <Modal open={!!f} onClose={close} className="modal mode-modal">
      <CloseX onClick={close} />
      <h2>{f ? f.title : ''}</h2>
      <p className="prep-note">Choose one for this time:</p>
      <div className="mode-opts">
        {(f?.modes || []).map(m => (
          <button
            key={m.n}
            type="button"
            className={`sel-opt ${f?.mode === m.n ? 'on' : ''}`}
            onClick={() => {
              const idx = i!;
              close();
              activateFeature(idx, { mode: m.n });
            }}
          >
            <span>{m.n}</span>
            {m.d ? <small>{m.d}</small> : null}
          </button>
        ))}
      </div>
    </Modal>
  );
});
const FormPicker = observer(() => {
  const i = ui.formPick;
  const f = i != null ? S.features[i] : null;
  const close = () => {
    ui.formPick = null;
    ui.formEdit = null;
    ui.formSearch = '';
  };
  const q = ui.formSearch.trim().toLowerCase();
  const list = allForms()
    .filter(b => !q || srch(b.n).includes(q))
    .sort((a, b) => a.cr - b.cr || a.n.localeCompare(b.n));
  const take = (b: BeastForm) => {
    const idx = i!;
    close();
    activateFeature(idx, { form: b });
  };
  return (
    <Modal open={!!f} onClose={close} className="modal form-modal">
      <CloseX onClick={close} />
      <h2>{f ? f.title : ''}</h2>
      {ui.formEdit != null ? (
        <FormEditor />
      ) : (
        <>
          <p className="prep-note">
            Pick a beast you have seen. Forms above your limit are shown dimmed — your DM has the last word.
          </p>
          <Field
            type="text"
            className="form-search"
            placeholder="Search beasts…"
            value={ui.formSearch}
            onText={v => {
              ui.formSearch = v;
            }}
          />
          <div className="form-opts">
            {list.map((b, ix) => {
              const note = formLimitNote(b);
              const own = b.custom ? (S.forms || []).indexOf(b) : -1;
              return (
                <div key={`${b.n}:${ix}`} className={`form-opt${note ? ' over' : ''}`}>
                  <button type="button" className="form-opt-main" onClick={() => take(b)}>
                    <b>{b.n}</b>
                    <span>{`CR ${crLabel(b.cr)} · AC ${b.ac} · HP ${b.hp} · ${speedLabel(b.speed)}`}</span>
                    {note ? <small>{note}</small> : null}
                  </button>
                  {own >= 0 ? (
                    <button
                      type="button"
                      className="del-btn"
                      title="Remove this form"
                      onClick={() =>
                        uiConfirm(`Remove "${b.n}" from your forms?`, { ok: 'Remove', danger: true }).then(ok => {
                          if (ok) S.forms!.splice(own, 1);
                        })
                      }
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="add-btn form-add"
            onClick={() => {
              ui.formEdit = -1;
            }}
          >
            + Your own form
          </button>
        </>
      )}
    </Modal>
  );
});
// A beast that isn't in the starting list: the few numbers the form card and its attack cards need.
const FormEditor = observer(() => {
  const [d] = useState(() => ({
    n: '',
    cr: '0',
    size: 'Medium',
    ac: '10',
    hp: '10',
    walk: '30',
    climb: '',
    swim: '',
    fly: '',
    str: '10',
    dex: '10',
    con: '10',
    atk: [{ n: '', hit: '', dmg: '', type: '' }] as { n: string; hit: string; dmg: string; type: string }[],
  }));
  const [, bump] = useState(0);
  const save = () => {
    if (!d.n.trim()) return;
    const crRaw = d.cr.trim();
    const cr = crRaw.includes('/') ? num(crRaw.split('/')[0]) / Math.max(1, num(crRaw.split('/')[1])) : num(crRaw);
    const attacks: BeastAttack[] = d.atk
      .filter(a => a.n.trim())
      .map(a => ({ n: a.n.trim(), hit: num(a.hit), dmg: a.dmg.trim() || '1', type: a.type.trim() }));
    const speed: BeastForm['speed'] = {};
    for (const k of ['walk', 'climb', 'swim', 'fly'] as const) if (num(d[k]) > 0) speed[k] = num(d[k]);
    const form: BeastForm = {
      n: d.n.trim(),
      cr,
      size: d.size.trim() || 'Medium',
      ac: num(d.ac),
      hp: Math.max(1, num(d.hp)),
      hpDice: '',
      speed,
      str: num(d.str),
      dex: num(d.dex),
      con: num(d.con),
      attacks,
      traits: [],
      custom: true,
    };
    if (!S.forms) S.forms = [];
    S.forms.push(form);
    ui.formEdit = null;
  };
  const fld = (k: keyof typeof d, label: string, type = 'number') => (
    <label className="fld form-fld">
      <span>{label}</span>
      <Field
        type={type}
        value={d[k] as string}
        onText={v => {
          (d as any)[k] = v;
        }}
      />
    </label>
  );
  return (
    <div className="form-editor">
      {fld('n', 'Name', 'text')}
      <div className="form-row">
        {fld('cr', 'CR', 'text')}
        {fld('size', 'Size', 'text')}
        {fld('ac', 'AC')}
        {fld('hp', 'HP')}
      </div>
      <div className="form-row">
        {fld('walk', 'Speed')}
        {fld('climb', 'Climb')}
        {fld('swim', 'Swim')}
        {fld('fly', 'Fly')}
      </div>
      <div className="form-row">
        {fld('str', 'STR')}
        {fld('dex', 'DEX')}
        {fld('con', 'CON')}
      </div>
      <h4>Attacks</h4>
      {d.atk.map((a, ix) => (
        <div key={ix} className="form-row">
          <Field type="text" placeholder="Name (Bite)" value={a.n} onText={v => (a.n = v)} />
          <Field type="number" placeholder="To hit" value={a.hit} onText={v => (a.hit = v)} />
          <Field type="text" placeholder="Damage (1d8+2)" value={a.dmg} onText={v => (a.dmg = v)} />
          <Field type="text" placeholder="Type (piercing)" value={a.type} onText={v => (a.type = v)} />
        </div>
      ))}
      <button
        type="button"
        className="ck-tbtn"
        onClick={() => {
          d.atk.push({ n: '', hit: '', dmg: '', type: '' });
          bump(x => x + 1);
        }}
      >
        + Attack
      </button>
      <div className="form-actions">
        <button
          type="button"
          className="ck-tbtn"
          onClick={() => {
            ui.formEdit = null;
          }}
        >
          Back
        </button>
        <button type="button" className="add-btn" onClick={save}>
          Save form
        </button>
      </div>
    </div>
  );
});
