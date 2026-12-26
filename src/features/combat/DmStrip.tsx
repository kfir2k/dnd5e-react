import { observer } from 'mobx-react-lite';
import type { DmFx } from '../../party/dmView';
import { PARTY } from '../../party/party';
import { STATE_PRESETS } from '../../rules/conditions';
import { myTurn } from './follow';

// ---------- From the DM (top of Combat) ----------
// While the DM runs a fight at this table: the round, and what the DM has put on this character. It only shows: the
// sheet's own conditions are the player's, and nothing here changes them. (In the new design its clock follows: follow.ts.)

function until(e: DmFx) {
  if (!e.w || !e.l) return '';
  if (e.w === 'r') return e.l === 1 ? 'until the next round' : `for ${e.l} more rounds`;
  if (e.l > 1) return `for ${e.l} more of your turns`;
  return e.w === 's' ? 'until the start of your next turn' : 'until the end of your next turn';
}

export const DmStrip = observer(() => {
  const v = PARTY.status === 'on' && !PARTY.watch ? PARTY.dm : null;
  if (!v) return null;
  const mine = v.fx[PARTY.me] ?? [];
  return (
    <section className="dmv" id="dmStrip" aria-label="From the DM" aria-live="polite">
      <span className="dmv-round">
        <small>The DM’s round</small>
        <b>{v.round}</b>
      </span>
      {myTurn() ? <b className="dmv-now">Your turn</b> : null}
      {mine.length ? (
        <ul>
          {mine.map((e, i) => {
            // A condition's rules are one tap away, as on the rest of the tab.
            const rule = STATE_PRESETS.find(p => p.bad && p.name.toLowerCase() === e.n.trim().toLowerCase());
            return (
              <li key={`${e.n}${i}`} title={rule?.blurb}>
                <b>
                  <bdi>{e.n}</bdi>
                </b>
                {until(e) ? <small>{until(e)}</small> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <span className="dmv-none">No effects on you from the DM</span>
      )}
    </section>
  );
});
