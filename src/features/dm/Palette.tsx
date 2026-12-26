import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef, useState } from 'react';
import { PARTY, partyAvailable } from '../../party/party';
import type { Monster } from '../../types';
import { srch } from '../../util';
import { openDmMap } from '../map/MapModal';
import { loadSaved } from './Encounters';
import { type Fight, label, missingRolls, nextTurn, prevTurn, rollMissing, SIDES, startFight, undo } from './fight';
import { addMonster, blankMonster, countOf, crText, type Found, findMonsters, loadMonsters } from './library';
import { addMember, waiting } from './link';
import { closeDm } from './open';
import { DmWindow, Face, focusSoon, Nm, view } from './parts';
import { DM, LIB } from './store';

// ---------- Search everything ----------
// One field for the whole screen: someone in the fight, a player at the table, a monster, a saved encounter, or something
// to do. Ctrl+K or "/" opens it; arrows and Enter do the rest. It only finds and opens: every change goes the usual way.

interface Hit {
  key: string;
  group: 'In the fight' | 'At the table' | 'Do' | 'Saved encounters' | 'Monsters';
  /** A name (the DM's, a player's, a monster's) is shown as it is; anything else is a label of the screen's own. */
  name?: string;
  text?: string;
  sub?: string;
  /** What Enter does. */
  does: string;
  art?: string;
  /** How many of this monster are in the fight. */
  n?: number;
  /** Stays open: the same key again adds another. */
  keep?: boolean;
  run: () => void;
}

const look = (id: string, narrow: boolean) => () =>
  runInAction(() => {
    view.sel = id;
    view.preview = null;
    if (narrow) view.sheet = true;
  });

/** What can be done from here, in the words on its own button. */
function commands(f: Fight | null): Hit[] {
  const out: Hit[] = [];
  const add = (text: string, run: () => void, does = 'Go') =>
    out.push({ key: `do:${text}`, group: 'Do', text, does, run });
  if (f?.started) {
    const pass = (step: () => boolean) => () => {
      if (step()) view.sel = null;
    };
    add('Next turn', pass(nextTurn), 'Do it');
    add('Previous turn', pass(prevTurn), 'Do it');
  } else if (f?.list.some(c => !c.out)) {
    add(
      'Start fight',
      () => {
        if (startFight()) focusSoon('#dmNext');
      },
      'Do it',
    );
  }
  if (f && missingRolls(f).length) add('Roll the missing initiative', () => rollMissing(), 'Do it');
  if (f?.undo.length) add('Undo the last change', () => undo(), 'Do it');
  const adding = (finder: boolean) => () =>
    runInAction(() => {
      view.finder = finder;
      view.adding = true;
      view.building = true;
      focusSoon(finder ? '#dmMq' : '#dmName');
    });
  add('Add someone by name', adding(false));
  add('Browse the monsters', adding(true));
  if (f?.list.length) {
    add('Add an effect', () => {
      view.fx = { kind: 'effect', who: '' };
    });
    add('Add a reminder', () => {
      view.fx = { kind: 'reminder', who: '' };
    });
  }
  const encounters = () => {
    view.encounters = true;
  };
  if (f?.list.length) add('Save this fight as an encounter', encounters);
  add('Saved encounters', encounters);
  if (partyAvailable())
    add('Invite the players', () => {
      view.party = true;
    });
  add('Open the map', openDmMap);
  add('Make your own monster', () => {
    view.edit = { m: blankMonster(), forId: '' };
  });
  add('Back to Characters', closeDm);
  return out;
}

const MAX = { fight: 12, table: 8, saved: 6, monsters: 8 };

function search(q: string, f: Fight | null, monsters: Found[], narrow: boolean): Hit[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const has = (hay: string) => words.every(w => hay.includes(w));
  const hits: Hit[] = [];
  for (const c of f?.list ?? []) {
    const side = SIDES.find(s => s[0] === c.side)?.[1] ?? '';
    if (!has(`${label(c)} ${srch(side)}`.toLowerCase())) continue;
    hits.push({
      key: `c:${c.id}`,
      group: 'In the fight',
      name: label(c),
      sub: side,
      does: 'Show',
      art: f?.stats[c.stat]?.art,
      run: look(c.id, narrow),
    });
  }
  hits.splice(MAX.fight);
  if (PARTY.status === 'on')
    for (const [id, m] of waiting().slice(0, MAX.table))
      if (has(m.card.name.toLowerCase()))
        hits.push({
          key: `p:${id}`,
          group: 'At the table',
          name: m.card.name,
          sub: m.card.cls,
          does: 'Add to fight',
          run: () => addMember(id, m),
        });
  hits.push(...commands(f).filter(h => has(srch(h.text))));
  // With nothing typed, the list is what is at hand; the libraries come in with the first letter.
  if (!words.length) return hits;
  const saved = [...LIB.encounters].sort((a, b) => b.t - a.t).filter(e => has(e.name.toLowerCase()));
  for (const e of saved.slice(0, MAX.saved))
    hits.push({ key: `e:${e.id}`, group: 'Saved encounters', name: e.name, does: 'Load', run: () => loadSaved(e) });
  for (const m of findMonsters(monsters, q, '', '', new Set(LIB.favs)).slice(0, MAX.monsters))
    hits.push({
      key: `m:${m.id}`,
      group: 'Monsters',
      name: m.n,
      sub: `${m.type} · CR ${crText(m.cr)} · AC ${m.ac} · HP ${m.hp}`,
      does: 'Add to fight',
      art: m.art,
      n: countOf(f, m.id),
      keep: true,
      run: () => addMonster(m, 1, view.hidden),
    });
  return hits;
}

const Results = observer(({ narrow }: { narrow: boolean }) => {
  const [q, setQ] = useState('');
  // By what it is, not where it is: adding a monster puts its new rows above it, and Enter must still add another.
  const [at, setAt] = useState('');
  const [srd, setSrd] = useState<Monster[]>([]);
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    loadMonsters().then(setSrd, () => {});
    focusSoon('#dmFindQ'); // after the window has taken the focus for itself
  }, []);
  const hits = search(q, DM.fight, [...LIB.monsters, ...srd], narrow);
  const cur = Math.max(
    0,
    hits.findIndex(h => h.key === at),
  );
  useEffect(() => {
    box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [cur]);
  const run = (h: Hit | undefined) => {
    if (!h) return;
    if (!h.keep) view.search = false;
    setAt(h.key);
    h.run();
  };
  return (
    <div className="dm-find" id="dmFind">
      <input
        type="search"
        id="dmFindQ"
        role="combobox"
        aria-expanded="true"
        aria-controls="dmFindList"
        aria-activedescendant={hits[cur] ? `dmHit${cur}` : undefined}
        aria-label="Search the DM Screen"
        placeholder="A name, a monster, an encounter, or what to do"
        autoComplete="off"
        dir="auto"
        value={q}
        onChange={e => {
          setQ(e.target.value);
          setAt('');
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (hits.length) setAt(hits[(cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length].key);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            run(hits[cur]);
          }
        }}
      />
      {hits.length ? (
        <ul id="dmFindList" role="listbox" aria-label="Results" ref={box}>
          {hits.map((h, i) => (
            <li key={h.key} role="presentation">
              {i === 0 || hits[i - 1].group !== h.group ? <h3>{h.group}</h3> : null}
              {/* The field above keeps the focus and the keys; a row is only tapped. */}
              <div
                role="option"
                tabIndex={-1}
                id={`dmHit${i}`}
                data-hit={h.key}
                aria-selected={i === cur}
                onPointerMove={() => i !== cur && setAt(h.key)}
                onClick={() => run(h)}
              >
                {h.name ? <Face key={h.art} art={h.art} name={h.name} /> : <span className="dm-find-ic" />}
                <span className="dm-who">
                  {h.name ? <Nm>{h.name}</Nm> : <span>{h.text}</span>}
                  {h.sub ? (
                    <span className="dm-sub" translate={h.group === 'Monsters' ? 'no' : undefined}>
                      {h.sub}
                    </span>
                  ) : null}
                </span>
                {h.n ? <b className="dm-ltr">{`×${h.n}`}</b> : null}
                <small>{h.does}</small>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dm-empty" id="dmFindNone">
          Nothing by that name. Try fewer letters.
        </p>
      )}
      <p className="dm-find-keys" aria-hidden="true">
        <kbd>↑</kbd>
        <kbd>↓</kbd>
        <span>to choose</span>
        <kbd>Enter</kbd>
        <span>to go</span>
        <kbd>Esc</kbd>
        <span>to close</span>
      </p>
    </div>
  );
});

export const SearchWindow = observer(({ narrow }: { narrow: boolean }) => (
  <DmWindow
    open={view.search}
    onClose={() => {
      view.search = false;
    }}
    id="dmSearch"
    title="Search"
    quiet
    back="#dmSearchBtn"
  >
    {view.search ? <Results narrow={narrow} /> : null}
  </DmWindow>
));
