import { observer } from 'mobx-react-lite';
import { ABILITIES, SKILLS } from '../data/classes-races';
import { choicesLeft, effSkill, openChoices, picksOf } from '../rules/effects';
import { onlyAnswer, rowPicks, setPick, spellPicks } from '../rules/picks';
import type { Feature, LibChoice } from '../types';
import { Pick } from './fields';

// ---------- The questions a card asks (Resilient's ability, Skilled's three skills) ----------
// The same few selects wherever the card is met: on Features, under the feat on Build and in Level Up.
// Nothing is refused: an unusual pick only says what is unusual about it.

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function options(f: Feature, c: LibChoice, picked: string): [string, string][] {
  if (c.kind === 'spell' || c.kind === 'row') {
    const names = (c.kind === 'spell' ? spellPicks(f, c) : rowPicks(c)).map(x => x.n);
    return (picked && !names.includes(picked) ? [picked, ...names] : names).map(n => [n, n]);
  }
  const extra = (c.opts || []).map((o): [string, string] => [o, cap(o)]);
  if (c.kind === 'opt') return extra;
  const all = c.kind === 'ab' ? ABILITIES : SKILLS.map(([k, n]): [string, string] => [k, n]);
  return [...all.filter(([k]) => !c.of || c.of.includes(k)).map(([k, n]): [string, string] => [k, n]), ...extra];
}
/** Beside a skill: what makes it an odd pick. The pick already made isn't judged by its own effect. */
function skillNote(c: LibChoice, k: string, picked: string) {
  if (c.kind !== 'skill' || k === picked) return '';
  const have = effSkill(k);
  if ((c.fx || []).some(x => x.grant === 'exp')) return have === 2 ? 'expertise' : have ? '' : 'not proficient';
  return have ? 'proficient' : '';
}
export const FeatChoices = observer(({ f }: { f: Feature }) => {
  const list = openChoices(f);
  if (!list.length) return null;
  const left = choicesLeft(f);
  return (
    <div className={`feat-choices${left ? ' todo' : ''}`}>
      {list.map(c => (
        <div key={c.label} className="fc-row">
          <span className="fc-lbl">{c.label}</span>
          {Array.from({ length: c.n || 1 }, (_, i) => {
            const v = picksOf(f, c)[i] || '';
            const only = v ? '' : onlyAnswer(f, c);
            if (only)
              return (
                <button key={i} type="button" className="add-btn" onClick={() => setPick(f, c, i, only)}>
                  {`Add ${only}`}
                </button>
              );
            return (
              <Pick key={i} className="fc-sel" value={v} onPick={x => setPick(f, c, i, x)} aria-label={c.label}>
                <option value="">Choose…</option>
                {options(f, c, v).map(([k, n]) => {
                  const note = skillNote(c, k, v);
                  return (
                    <option key={k} value={k}>
                      {note ? `${n} (${note})` : n}
                    </option>
                  );
                })}
              </Pick>
            );
          })}
        </div>
      ))}
    </div>
  );
});
