import { observer } from 'mobx-react-lite';
import { createPortal } from 'react-dom';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { splitMeta } from '../../data/spells';
import { buildCard } from '../../party/card';
import { atkSummary } from '../../rules/attacks';
import { spellIsConc } from '../../rules/cockpit';
import { amod, effSkill, fxSaveProf, score } from '../../rules/effects';
import { calc } from '../../rules/hud';
import { ordinalLevel } from '../../rules/spells';
import { saveTotal, skillTotal } from '../../rules/tempMods';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { fmt, num } from '../../util';

// ---------- Printable character sheet ----------
// A paper copy of the sheet on screen: mounted only while printing (Settings → Print), shown only by
// @media print (print.css). Every number comes from the same functions the tabs use, so paper and screen agree.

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
  // Let React mount it and the Hebrew overlay (when on) translate it before the dialog snapshots the page.
  setTimeout(() => window.print(), 250);
}

const Boxes = ({ n }: { n: number }) =>
  n > 12 ? (
    <span className="ps-boxline">{`___ / ${n}`}</span>
  ) : (
    <span className="ps-boxes" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
const restLabel = (per?: string) => (per === 'long' ? 'long rest' : per === 'short' ? 'short rest' : '');

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <div className="ps-stat">
    <b>{value === '' ? '—' : value}</b>
    <small>{label}</small>
  </div>
);

const Sheet = observer(() => {
  const card = buildCard();
  const casting = S.spellLevels.some((lv, L) => (L === 0 ? lv.spells.length : num(lv.total) || lv.spells.length));
  const feats = (S.features || []).filter(f => (f.title || '').trim());
  const items = (S.equipment || []).filter(i => (i.name || '').trim());
  const coins = (['pp', 'gp', 'ep', 'sp', 'cp'] as const).filter(k => num(S.money?.[k]));
  const profs = [...(S.languages || []), ...(S.otherProfs || [])].filter(Boolean);
  return (
    <div className="print-sheet" id="printSheet">
      <div className="ps-head">
        {S.portrait ? <img className="ps-pic" src={S.portrait} alt="" /> : null}
        <div className="ps-id">
          <h1>
            <bdi>{card.name}</bdi>
          </h1>
          <p>
            <bdi>{[card.cls, card.race, S.background, S.alignment].filter(s => (s || '').trim()).join(' · ')}</bdi>
          </p>
          {(S.playerName || '').trim() ? (
            <p className="ps-player">
              {'Player: '}
              <bdi>{S.playerName}</bdi>
            </p>
          ) : null}
        </div>
      </div>

      <section className="ps-stats">
        <Stat label="Armor Class" value={card.ac} />
        <Stat label="Initiative" value={card.init} />
        <Stat label="Speed" value={card.speed} />
        <div className="ps-stat ps-hp">
          <b>{`____ / ${card.hpMax}`}</b>
          <small>Hit Points</small>
        </div>
        <Stat label="Temp HP" value="____" />
        <Stat label="Hit Dice" value={calc('hd')} />
        <Stat label="Proficiency" value={calc('prof')} />
        <Stat label="Passive Perception" value={card.pp} />
        {card.dc ? <Stat label="Spell Save DC" value={card.dc} /> : null}
        {card.dc ? <Stat label="Spell Attack" value={calc('spellAtk')} /> : null}
      </section>

      <div className="ps-cols">
        <section className="ps-block ps-abilities">
          <h2>Abilities & Saves</h2>
          {ABILITIES.map(([k, name]) => (
            <div key={k} className="ps-ab">
              <span className="ps-ab-name">{name}</span>
              <span className="ps-ab-score">{score(k)}</span>
              <span className="ps-ab-mod">{fmt(amod(k))}</span>
              <span className="ps-save" title="Saving throw">
                <i className={S.saveProf?.[k] || fxSaveProf(k) ? 'on' : ''} />
                {fmt(saveTotal(k))}
              </span>
            </div>
          ))}
          <p className="ps-small">{`Passive Insight ${card.pi} · Passive Investigation ${card.pv}`}</p>
        </section>

        <section className="ps-block ps-skills">
          <h2>Skills</h2>
          {SKILLS.map(([k, name, ab]) => {
            const eff = effSkill(k);
            return (
              <div key={k} className="ps-skill">
                <i className={eff === 2 ? 'exp' : eff ? 'on' : ''} />
                <span className="ps-sk-val">{fmt(skillTotal(k))}</span>
                <span>{name}</span>
                <small>{ab.toUpperCase()}</small>
              </div>
            );
          })}
        </section>

        <section className="ps-block ps-attacks">
          <h2>Attacks</h2>
          {(S.attacks || []).filter(a => (a.name || '').trim()).length ? (
            <table>
              <tbody>
                {(S.attacks || [])
                  .filter(a => (a.name || '').trim())
                  .map((a, i) => {
                    const s = atkSummary(a);
                    return (
                      <tr key={i}>
                        <td>
                          <bdi>{a.name}</bdi>
                        </td>
                        <td className="ps-num">{s.bonus}</td>
                        <td>{s.dmg}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          ) : (
            <p className="ps-small">No attacks on the sheet.</p>
          )}
          <h2>Death Saves</h2>
          <p className="ps-death">
            {'Successes '}
            <Boxes n={3} />
            {' Failures '}
            <Boxes n={3} />
          </p>
        </section>
      </div>

      {feats.length ? (
        <section className="ps-block ps-feats">
          <h2>Features & Traits</h2>
          <ul>
            {feats.map((f, i) => (
              <li key={i}>
                <b>
                  <bdi>{f.title}</bdi>
                </b>
                {num(f.usesMax) > 0 ? (
                  <>
                    {' '}
                    <Boxes n={num(f.usesMax)} />
                    {restLabel(f.usesPer) ? <small>{` / ${restLabel(f.usesPer)}`}</small> : null}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="ps-cols ps-cols-2">
        <section className="ps-block ps-gear">
          <h2>Equipment</h2>
          <p>
            <bdi>{items.map(i => (num(i.qty) > 1 ? `${i.name} ×${num(i.qty)}` : i.name)).join(', ') || '—'}</bdi>
          </p>
          {coins.length ? <p className="ps-coins">{coins.map(k => `${num(S.money[k])} ${k}`).join(' · ')}</p> : null}
        </section>
        <section className="ps-block ps-profs">
          <h2>Languages & Proficiencies</h2>
          <p>
            <bdi>{profs.join(', ') || (S.profLang || '').trim() || '—'}</bdi>
          </p>
        </section>
      </div>

      {casting ? (
        <section className="ps-block ps-spells">
          <h2>Spells</h2>
          {S.spellLevels.map((lv, L) => {
            const list = lv.spells.filter(sp => (sp.name || '').trim());
            if (!list.length && !(L > 0 && num(lv.total))) return null;
            return (
              <div key={L} className="ps-splv">
                <h3>
                  {L === 0 ? 'Cantrips' : `${ordinalLevel(L)} level`}
                  {L > 0 && num(lv.total) ? (
                    <>
                      {' '}
                      <Boxes n={num(lv.total)} />
                    </>
                  ) : null}
                </h3>
                <ul>
                  {list.map((sp, i) => {
                    const [t, rg] = splitMeta(sp.meta);
                    const tags = [sp.conc || spellIsConc(sp) ? '(C)' : '', sp.ritual ? '(R)' : '']
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <li key={i} className={sp.prep ? 'prep' : ''}>
                        <bdi>{sp.name}</bdi>
                        {tags ? <em>{` ${tags}`}</em> : null}
                        <small>
                          <bdi>{[t, rg].filter(Boolean).join(' · ')}</bdi>
                        </small>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      ) : null}
    </div>
  );
});

export const PrintSheet = observer(() => (ui.printSheet ? createPortal(<Sheet />, document.body) : null));
