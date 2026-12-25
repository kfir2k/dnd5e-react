import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef, useState } from 'react';
import { longRest, shortRest } from '../components/ambience';
import { LineIcon, Modal } from '../components/common';
import { ABILITIES, SKILLS, TABS } from '../data/classes-races';
import { RULES_DB } from '../data/rules';
import { openDm } from '../features/dm/open';
import { openLevelUp } from '../features/levelup/LevelUp';
import { openMap } from '../features/map/MapModal';
import { partyAvailable } from '../party/party';
import { atkSummary } from '../rules/attacks';
import { conditionGroups } from '../rules/conditions';
import { saveTotal, skillTotal } from '../rules/tempMods';
import { showTab } from '../store/roster';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { fmt, num, srch } from '../util';
import { TAB_ICON } from './Tabs';
import { ICON } from './tools';

// ---------- Search the whole sheet ----------
// One field over everything this hero has: a bonus is answered in the list itself, a spell opens, a feature or an item is
// shown where it lives, a rule is read on the spot, and anything the sheet can do is done. Ctrl+K or "/" opens it. It only
// finds: every change goes through the same functions as its own button.

interface Hit {
  key: string;
  group: 'Do' | 'Numbers' | 'Attacks' | 'Spells' | 'Features' | 'Items' | 'Notes' | 'Rules' | 'Go to';
  text: string;
  /** The answer itself, shown at the end of the row. */
  value?: string;
  sub?: string;
  icon?: string;
  /** The player's own words: shown as typed. */
  own?: boolean;
  run?: () => void;
}

const goTo = (tab: string, then?: () => void) => () => {
  then?.();
  showTab(tab);
  scrollTo(0, 0);
};

function commands(): Hit[] {
  const out: Hit[] = [];
  const add = (text: string, icon: string, run: () => void) =>
    out.push({ key: `do:${text}`, group: 'Do', text, icon, run });
  add('Take damage', ICON.caret, () => {
    ui.keypad = 'dmg';
  });
  add('Regain hit points', ICON.up, () => {
    ui.keypad = 'heal';
  });
  add('Temporary hit points', ICON.star, () => {
    ui.keypad = 'temp';
  });
  add('Add a condition', ICON.star, () => {
    ui.conditions = true;
  });
  add('Short Rest', ICON.moon, shortRest);
  add('Long Rest', ICON.sun, longRest);
  add('Level Up', ICON.up, openLevelUp);
  add('Characters', ICON.chars, () => {
    ui.charSelect = true;
  });
  add('Map', ICON.map, openMap);
  if (partyAvailable())
    add('Party table', ICON.chars, () => {
      ui.party = true;
    });
  add('DM Screen', ICON.star, openDm);
  add('Appearance', ICON.star, () => {
    ui.look = true;
  });
  add('Settings', ICON.star, () => {
    ui.settings = true;
  });
  return out;
}

const MAX = 6;

function search(q: string): Hit[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...texts: unknown[]) => {
    const hay = texts.map(srch).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  };
  const tabs: Hit[] = TABS.filter(([, l]) => has(l)).map(([id, l]) => ({
    key: `tab:${id}`,
    group: 'Go to',
    text: l,
    icon: TAB_ICON[id],
    run: goTo(id),
  }));
  const todo = commands().filter(h => has(h.text));
  // Nothing typed yet: what can be done. The sheet's contents come in with the first letter.
  if (!words.length) return todo;

  const hits: Hit[] = [];
  const take = (list: Hit[]) => hits.push(...list.slice(0, MAX));
  take([
    ...SKILLS.filter(([, l]) => has(l)).map(
      ([k, l]): Hit => ({ key: `sk:${k}`, group: 'Numbers', text: l, value: fmt(skillTotal(k)), run: goTo('skills') }),
    ),
    ...ABILITIES.filter(([, l]) => has(`${l} save`, 'saving throw')).map(
      ([k, l]): Hit => ({
        key: `sv:${k}`,
        group: 'Numbers',
        text: `${l} save`,
        value: fmt(saveTotal(k)),
        run: goTo('skills'),
      }),
    ),
  ]);
  take(
    S.attacks.flatMap((a, i): Hit[] => {
      if (!(a.name || '').trim() || !has(a.name)) return [];
      const c = atkSummary(a);
      return [{ key: `atk:${i}`, group: 'Attacks', text: a.name, value: `${c.bonus} · ${c.dmg}`, run: goTo('combat') }];
    }),
  );
  take(
    S.spellLevels.flatMap((lv, L) =>
      lv.spells.flatMap((sp, i): Hit[] =>
        (sp.name || '').trim() && has(sp.name)
          ? [
              {
                key: `sp:${L}:${i}`,
                group: 'Spells',
                text: sp.name,
                sub: L ? `Level ${L}` : 'Cantrip',
                run: () => {
                  ui.spellModal = { L, i };
                },
              },
            ]
          : [],
      ),
    ),
  );
  take(
    S.features.flatMap((f, i): Hit[] =>
      (f.title || '').trim() && has(f.title)
        ? [
            {
              key: `ft:${i}`,
              group: 'Features',
              text: f.title,
              sub: f.desc,
              run: goTo('features', () => {
                ui.featKind = '';
                ui.featOpen.add(i); // in the table, the line it leads to is unrolled
                ui.featQ = S.features.length > 5 ? f.title : '';
              }),
            },
          ]
        : [],
    ),
  );
  take(
    S.equipment.flatMap((e, i): Hit[] =>
      (e.name || '').trim() && has(e.name)
        ? [
            {
              key: `it:${i}`,
              group: 'Items',
              text: e.name,
              own: true,
              value: num(e.qty) > 1 ? `×${num(e.qty)}` : undefined,
              run: goTo('inventory', () => {
                ui.eqDrawer = { idx: i };
              }),
            },
          ]
        : [],
    ),
  );
  take(
    S.notes.flatMap((n, i): Hit[] =>
      has(n.title, n.body)
        ? [
            {
              key: `nt:${i}`,
              group: 'Notes',
              text: (n.title || '').trim() || 'Untitled',
              own: true,
              run: goTo('notes', () => {
                ui.noteSearch = '';
                ui.noteFilters.clear();
                ui.noteSel = i;
              }),
            },
          ]
        : [],
    ),
  );
  hits.push(...tabs, ...todo);
  const rules: Hit[] = [
    ...conditionGroups().flatMap(g => g.presets.map((p): [string, string] => [p.name, p.blurb])),
    ...RULES_DB.flatMap(s => s.items),
  ]
    .filter(([n], i, all) => has(n) && all.findIndex(x => x[0] === n) === i)
    .map(([n, d]) => ({ key: `ru:${n}`, group: 'Rules', text: n, sub: d }));
  take(rules);
  return hits;
}

const Results = observer(() => {
  const [q, setQ] = useState('');
  const [at, setAt] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  const hits = search(q);
  const cur = Math.max(
    0,
    hits.findIndex(h => h.key === at),
  );
  useEffect(() => {
    list.current?.children[cur]?.scrollIntoView({ block: 'nearest' });
  }, [cur]);
  const run = (h: Hit | undefined) => {
    if (!h) return;
    setAt(h.key);
    if (!h.run) return; // a rule is already readable where it is
    const go = h.run;
    runInAction(() => {
      ui.finder = false;
      ui.heroOpen = false;
      go();
    });
  };
  return (
    <>
      <div className="find-field">
        <LineIcon d={ICON.search} />
        <input
          type="search"
          id="findQ"
          ref={field}
          role="combobox"
          aria-expanded="true"
          aria-controls="findList"
          aria-activedescendant={hits[cur] ? `find-${cur}` : undefined}
          aria-label="Search this hero"
          placeholder="A skill, a spell, an item, a rule, or what to do"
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
        <button
          type="button"
          className="find-x"
          aria-label="Close"
          onClick={() => {
            ui.finder = false;
          }}
        >
          ✕
        </button>
      </div>
      {hits.length ? (
        <ul className="find-list" id="findList" role="listbox" aria-label="Results" ref={list}>
          {hits.map((h, i) => (
            <li key={h.key} role="presentation">
              {i === 0 || hits[i - 1].group !== h.group ? <h3>{h.group}</h3> : null}
              {/* The field keeps the focus and the keys; a row is only tapped. */}
              <div
                className={`find-row g-${h.group.replace(/\s/g, '')}`}
                role="option"
                tabIndex={-1}
                id={`find-${i}`}
                aria-selected={i === cur}
                onPointerMove={() => i !== cur && setAt(h.key)}
                onClick={() => run(h)}
              >
                {h.icon ? <LineIcon d={h.icon} /> : null}
                <span className="find-txt">
                  {h.own ? (
                    <bdi className="find-n" translate="no">
                      {h.text}
                    </bdi>
                  ) : (
                    <span className="find-n">{h.text}</span>
                  )}
                  {h.sub ? <span className="find-sub">{h.sub}</span> : null}
                </span>
                {h.value ? <b className="find-v">{h.value}</b> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="find-none">Nothing by that name. Try fewer letters.</p>
      )}
    </>
  );
});

export const Finder = observer(() => (
  <Modal
    open={ui.finder}
    onClose={() => {
      ui.finder = false;
    }}
    className="modal finder"
    bgClass="finder-bg"
    bgId="finder"
  >
    {ui.finder ? <Results /> : null}
  </Modal>
));
