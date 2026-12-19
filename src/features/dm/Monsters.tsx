import { toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useState } from 'react';
import { uiConfirm } from '../../components/dialogs';
import { Pick } from '../../components/fields';
import type { Monster, MonsterAction } from '../../types';
import { readDice } from './dice';
import { byId, parseNum, setStat } from './fight';
import {
  addMonster,
  blankMonster,
  cloneMonster,
  countOf,
  crText,
  deleteMonster,
  dropMonster,
  type Found,
  findMonsters,
  isFav,
  keepFaces,
  loadMonsters,
  quickPicks,
  readCr,
  saveMonster,
  toggleFav,
} from './library';
import { DmWindow, Face, focusSoon, MonsterArt, Nm, view } from './parts';
import { AB, StatBlock } from './StatBlock';
import { DM, LIB } from './store';

// ---------- Find a monster ----------
// The built-in SRD monsters and the DM's own in one list. Tapping a name opens its stat block; the plus adds one straight
// to the fight. Neither touches the search.

const TYPES = [
  'aberration',
  'beast',
  'celestial',
  'construct',
  'dragon',
  'elemental',
  'fey',
  'fiend',
  'giant',
  'humanoid',
  'monstrosity',
  'ooze',
  'plant',
  'undead',
];

/** − n + : how many of this one are in the fight. */
export const Stepper = observer(({ m }: { m: Found }) => {
  const n = countOf(DM.fight, m.id);
  return (
    <span className="dm-step-n">
      {n ? (
        <>
          <button type="button" aria-label={`Remove one ${m.n}`} onClick={() => dropMonster(m.id)}>
            −
          </button>
          <b className="dm-ltr">{`×${n}`}</b>
        </>
      ) : null}
      <button
        type="button"
        data-plus={m.id}
        aria-label={`Add ${m.n} to the fight`}
        onClick={() => addMonster(m, 1, view.hidden)}
      >
        +
      </button>
    </span>
  );
});

/** Keeps a monster at the top of the list, and in the list of favourites. */
const Star = observer(({ m }: { m: Found }) => {
  const on = isFav(m.id);
  return (
    <button
      type="button"
      className="dm-star"
      data-fav={m.id}
      aria-pressed={on}
      aria-label={`Favorite: ${m.n}`}
      title={on ? 'Remove from favorites' : 'Add to favorites'}
      onClick={() => toggleFav(m.id)}
    >
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
        <path d="M12 3.4l2.65 5.45 5.95.82-4.33 4.16 1.05 5.92L12 16.93l-5.32 2.82 1.05-5.92L3.4 9.67l5.95-.82z" />
      </svg>
    </button>
  );
});

export const Finder = observer(() => {
  const [srd, setSrd] = useState<Monster[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    loadMonsters().then(
      list => {
        setSrd(list);
        keepFaces(list);
      },
      () => setFailed(true),
    );
  };
  useEffect(load, []);
  const all: Found[] = [...LIB.monsters, ...(srd ?? [])];
  const types = TYPES.filter(t => all.some(m => m.type === t));
  const badCr = !!view.mcr.trim() && !readCr(view.mcr);
  const favs = new Set(LIB.favs.filter(id => all.some(m => m.id === id)));
  const mine = LIB.monsters.length;
  const list = findMonsters(
    view.mtab === 'own' ? all.filter(m => m.custom) : all,
    view.mq,
    view.mtype,
    view.mcr,
    favs,
    view.mtab === 'fav',
  );
  // One tap for the usual suspects, while nothing narrows the list.
  const quick = srd && view.mtab === 'all' && !view.mq.trim() && !view.mtype && !view.mcr.trim() ? quickPicks(all) : [];
  const tab = (t: typeof view.mtab, id: string, text: string, cls = '') => (
    <button
      type="button"
      id={id}
      className={cls || undefined}
      aria-pressed={view.mtab === t}
      onClick={() => {
        // Tapping the one that is on goes back to everything.
        view.mtab = view.mtab === t ? 'all' : t;
      }}
    >
      {text}
    </button>
  );
  return (
    <div className="dm-finder" id="dmFinder">
      <div className="dm-add-main">
        <label className="dm-fld dm-fld-name">
          <span>Search monsters</span>
          <input
            type="search"
            id="dmMq"
            autoComplete="off"
            placeholder="Name or type"
            value={view.mq}
            onChange={e => {
              view.mq = e.target.value;
            }}
          />
        </label>
        <label className="dm-fld">
          <span title="Challenge rating: 1/4, 2 or 1-3">CR</span>
          <input
            type="text"
            id="dmMcr"
            autoComplete="off"
            placeholder="1/4, 1-3"
            aria-invalid={badCr}
            value={view.mcr}
            onChange={e => {
              view.mcr = e.target.value;
            }}
          />
        </label>
        <label className="dm-fld fld dm-typesel">
          <span>Type</span>
          <Pick
            id="dmMtype"
            value={view.mtype}
            onPick={v => {
              view.mtype = v;
            }}
          >
            <option value="">Any</option>
            {types.map(t => (
              <option key={t} value={t} translate="no">
                {t}
              </option>
            ))}
          </Pick>
        </label>
      </div>
      <div className="dm-add-opts">
        <div className="dm-seg sm" role="group" aria-label="Which monsters">
          {tab('all', 'dmAllMons', 'All')}
          {tab('fav', 'dmFavOnly', favs.size ? `Favorites: ${favs.size}` : 'Favorites', 'dm-favonly')}
          {mine || view.mtab === 'own' ? tab('own', 'dmOwnOnly', mine ? `Yours: ${mine}` : 'Yours') : null}
        </div>
        <span className="dm-act-btns">
          <button
            type="button"
            className="dm-btn sm"
            id="dmHiddenAdd"
            aria-pressed={view.hidden}
            title="Hidden reinforcements take their turns as usual. Nothing shared with the players mentions them."
            onClick={() => {
              view.hidden = !view.hidden;
            }}
          >
            Add as hidden
          </button>
          <button
            type="button"
            className="dm-btn sm"
            id="dmNewMonster"
            onClick={() => {
              view.edit = { m: blankMonster(), forId: '' };
            }}
          >
            Make your own
          </button>
        </span>
      </div>
      {quick.length ? (
        <div className="dm-quickadd" id="dmQuick" role="group" aria-label="Quick add">
          <small>Quick add</small>
          {quick.map(m => {
            const n = countOf(DM.fight, m.id);
            return (
              <button
                key={m.id}
                type="button"
                data-quick={m.id}
                className={favs.has(m.id) ? 'fav' : undefined}
                aria-label={`Add ${m.n} to the fight`}
                onClick={() => addMonster(m, 1, view.hidden)}
              >
                <Face key={m.art} art={m.art} name={m.n} />
                <Nm>{m.n}</Nm>
                {n ? <b className="dm-ltr">{`×${n}`}</b> : <i aria-hidden="true">+</i>}
              </button>
            );
          })}
        </div>
      ) : null}
      {badCr ? <p className="dm-hint">Write a CR like 1/4, 2 or 1-3.</p> : null}
      {failed ? (
        <p className="dm-hint" role="alert" id="dmMonErr">
          <span>The monster list could not be loaded.</span>{' '}
          <button type="button" className="dm-btn sm" onClick={load}>
            Try again
          </button>
        </p>
      ) : !srd ? (
        <p className="dm-hint">Loading the monsters…</p>
      ) : null}
      {srd && list.length ? (
        <p className="dm-found" role="status" id="dmFound">
          {list.length === 1 ? '1 monster' : `${list.length} monsters`}
        </p>
      ) : null}
      {list.length ? (
        <ul className="dm-mons" id="dmMons" aria-label="Monsters">
          {list.map(m => (
            <li key={m.id} className={view.preview?.id === m.id ? 'on' : ''}>
              <button
                type="button"
                className="dm-mon"
                data-mon={m.id}
                aria-pressed={view.preview?.id === m.id}
                onClick={() => {
                  view.preview = m;
                }}
              >
                <Face key={m.art} art={m.art} name={m.n} />
                <span className="dm-who">
                  <Nm>{m.n}</Nm>
                  <span className="dm-sub">
                    <span translate="no">{`${m.size} ${m.type}`.trim()}</span>
                    {m.custom ? <span className="dm-tie">Yours</span> : null}
                  </span>
                </span>
                <span className="dm-monstat dm-cr dm-ltr">{`CR ${crText(m.cr)}`}</span>
                <span className="dm-monstat dm-ltr">{`AC ${m.ac}`}</span>
                <span className="dm-monstat dm-ltr">{`HP ${m.hp}`}</span>
              </button>
              <Star m={m} />
              <Stepper m={m} />
            </li>
          ))}
        </ul>
      ) : srd ? (
        <p className="dm-empty" id="dmNoMons">
          {view.mtab === 'fav' && !favs.size
            ? 'No favorites yet. Tap the star beside a monster to keep it here.'
            : view.mtab === 'own' && !mine
              ? 'You have not made a monster yet. Make your own, or copy one and change it.'
              : 'No monster matches. Try another word, or make your own.'}
        </p>
      ) : null}
      <p className="dm-credit">
        {'From the System Reference Document 5.1 by Wizards of the Coast LLC, '}
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">
          CC BY 4.0
        </a>
        {'. Pictures: '}
        <a href="https://www.dnd5eapi.co" target="_blank" rel="noopener">
          D&D 5e API
        </a>
      </p>
    </div>
  );
});

/** The stat block of the monster picked in the list, with everything that can be done with it. */
export const Preview = observer(({ m }: { m: Found }) => (
  <div className="dm-preview" id="dmPreview">
    <div className="dm-h">
      <h2>
        <Nm>{m.n}</Nm>
      </h2>
      <Star m={m} />
      <Stepper m={m} />
    </div>
    {m.art ? <MonsterArt key={m.id} m={m} banner /> : null}
    <dl className="dm-keys">
      {(
        [
          ['AC', String(m.ac)],
          ['HP', String(m.hp)],
          ['CR', crText(m.cr)],
          ['Speed', m.speed.split(',')[0]],
        ] as const
      ).map(([l, v]) => (
        <div key={l}>
          <dt>{l}</dt>
          <dd className="dm-ltr" translate="no">
            {v}
          </dd>
        </div>
      ))}
    </dl>
    <StatBlock m={m} />
    <div className="dm-insp-foot">
      <button
        type="button"
        className="dm-btn sm"
        id="dmClone"
        onClick={() => {
          view.edit = { m: cloneMonster(m), forId: '' };
        }}
      >
        Copy and change
      </button>
      {m.custom ? (
        <>
          <button
            type="button"
            className="dm-btn sm"
            onClick={() => {
              view.edit = { m: toJS(m), forId: '' };
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className="dm-btn sm danger"
            onClick={async () => {
              const ok = await uiConfirm('It is removed from your monsters. Creatures already in a fight stay.', {
                title: 'Delete this monster?',
                ok: 'Delete',
                danger: true,
              });
              if (!ok) return;
              deleteMonster(m.id);
              view.preview = null;
              focusSoon('#dmMq');
            }}
          >
            Delete
          </button>
        </>
      ) : null}
      <button
        type="button"
        className="dm-btn sm"
        onClick={() => {
          const id = m.id;
          view.preview = null;
          focusSoon(`[data-mon="${id}"]`, '#dmMq');
        }}
      >
        Close
      </button>
    </div>
  </div>
));

// ---------- The editor ----------
interface Act {
  n: string;
  hit: string;
  dice: string;
  t: string;
  d: string;
  was?: MonsterAction;
}
const toAct = (a: MonsterAction): Act => ({
  n: a.n,
  hit: a.hit == null ? '' : `${a.hit >= 0 ? '+' : ''}${a.hit}`,
  dice: a.dmg?.[0]?.d ?? '',
  t: a.dmg?.[0]?.t ?? '',
  d: a.d,
  was: a,
});
function fromAct(a: Act): MonsterAction | null {
  if (!a.n.trim()) return null;
  const hit = parseNum(a.hit);
  const dice = readDice(a.dice) ? a.dice.replace(/\s/g, '') : '';
  // What the form doesn't show (second damage, save DC, recharge) is kept.
  const rest = a.was?.dmg?.slice(1) ?? [];
  const { hit: _h, dmg: _d, ...keep } = a.was ?? { n: '', d: '' };
  return {
    ...keep,
    n: a.n.trim(),
    d: a.d.trim(),
    ...(hit != null ? { hit } : {}),
    ...(dice ? { dmg: [{ ...(a.was?.dmg?.[0] ?? {}), d: dice, t: a.t.trim() }, ...rest] } : {}),
  };
}

const Editor = observer(({ m, forId }: { m: Monster; forId: string }) => {
  const [v, setV] = useState({
    n: m.n,
    type: m.type,
    cr: crText(m.cr),
    ac: String(m.ac),
    hp: String(m.hp),
    speed: m.speed,
    senses: m.senses ?? '',
    resist: m.resist ?? '',
    immune: m.immune ?? '',
    vuln: m.vuln ?? '',
  });
  const [ab, setAb] = useState(m.ab.map(String));
  const [acts, setActs] = useState<Act[]>(
    m.actions.length ? m.actions.map(toAct) : [{ n: '', hit: '', dice: '', t: '', d: '' }],
  );
  const [bad, setBad] = useState('');
  const put = (x: Partial<typeof v>) => {
    setBad('');
    setV({ ...v, ...x });
  };
  const act = (i: number, x: Partial<Act>) => {
    setBad('');
    setActs(acts.map((a, j) => (j === i ? { ...a, ...x } : a)));
  };
  const c = byId(forId);
  const text = (k: keyof typeof v, l: string, numeric = false, id?: string) => (
    <label className="dm-fld">
      <span>{l}</span>
      <input
        type="text"
        id={id}
        dir={numeric ? undefined : 'auto'}
        autoComplete="off"
        inputMode={numeric ? 'numeric' : undefined}
        value={v[k]}
        onChange={e => put({ [k]: e.target.value })}
      />
    </label>
  );
  const submit = () => {
    const [ac, hp, cr] = [parseNum(v.ac), parseNum(v.hp), readCr(v.cr)];
    if (!v.n.trim()) return setBad('Give the monster a name.');
    if (ac == null || ac < 0 || hp == null || hp < 1) return setBad('AC and HP need whole numbers.');
    if (!cr) return setBad('Write a CR like 1/4 or 2.');
    if (acts.some(a => a.dice.trim() && !readDice(a.dice))) return setBad('Write damage dice like 2d6+3.');
    const out: Monster = {
      ...toJS(m),
      n: v.n.trim(),
      type: v.type,
      cr: cr[0],
      ac,
      hp,
      ...(hp !== m.hp ? { hpDice: undefined } : {}),
      ...(ac !== m.ac ? { acNote: undefined } : {}),
      speed: v.speed.trim(),
      ab: ab.map((x, i) => parseNum(x) ?? m.ab[i]),
      senses: v.senses.trim() || undefined,
      resist: v.resist.trim() || undefined,
      immune: v.immune.trim() || undefined,
      vuln: v.vuln.trim() || undefined,
      actions: acts.map(fromAct).filter(a => !!a),
      custom: true,
    };
    if (forId) setStat(forId, out);
    else {
      saveMonster(out);
      view.preview = LIB.monsters.find(x => x.id === out.id) ?? null;
    }
    view.edit = null;
  };
  return (
    <form
      className="dm-form"
      id="dmMonForm"
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
    >
      {c ? <p className="dm-hint">This changes only this one creature, and only in this fight.</p> : null}
      {text('n', 'Name', false, 'dmMonName')}
      <div className="dm-grid">
        {text('ac', 'AC', true, 'dmMonAc')}
        {text('hp', 'HP', true, 'dmMonHp')}
        {text('cr', 'CR')}
      </div>
      <div className="dm-two">
        <label className="dm-fld fld">
          <span>Type</span>
          <Pick value={v.type} onPick={x => put({ type: x })}>
            {[...new Set([...TYPES, v.type])].filter(Boolean).map(t => (
              <option key={t} value={t} translate="no">
                {t}
              </option>
            ))}
          </Pick>
        </label>
        {text('speed', 'Speed')}
      </div>
      <div className="dm-abedit">
        {AB.map((a, i) => (
          <label key={a} className="dm-fld">
            <span>{a.toUpperCase()}</span>
            <input
              type="text"
              inputMode="numeric"
              value={ab[i]}
              onChange={e => setAb(ab.map((x, j) => (j === i ? e.target.value : x)))}
            />
          </label>
        ))}
      </div>
      <h3>Actions</h3>
      {acts.map((a, i) => (
        <fieldset key={i} className="dm-actedit">
          <legend className="dm-sr">{`Action ${i + 1}`}</legend>
          <input
            type="text"
            aria-label="Action name"
            placeholder="Bite"
            dir="auto"
            value={a.n}
            onChange={e => act(i, { n: e.target.value })}
          />
          <input
            type="text"
            inputMode="numeric"
            aria-label="To hit"
            placeholder="+5"
            value={a.hit}
            onChange={e => act(i, { hit: e.target.value })}
          />
          <input
            type="text"
            aria-label="Damage dice"
            placeholder="2d6+3"
            value={a.dice}
            onChange={e => act(i, { dice: e.target.value })}
          />
          <input
            type="text"
            aria-label="Damage type"
            placeholder="piercing"
            value={a.t}
            onChange={e => act(i, { t: e.target.value })}
          />
          <textarea
            rows={2}
            aria-label="What it does"
            placeholder="Reach, saves, anything else"
            dir="auto"
            value={a.d}
            onChange={e => act(i, { d: e.target.value })}
          />
        </fieldset>
      ))}
      <button
        type="button"
        className="dm-link"
        onClick={() => setActs([...acts, { n: '', hit: '', dice: '', t: '', d: '' }])}
      >
        + Another action
      </button>
      <div className="dm-two">
        {text('resist', 'Resists')}
        {text('immune', 'Immune to')}
        {text('vuln', 'Weak to')}
        {text('senses', 'Senses')}
      </div>
      {bad ? (
        <p className="dm-bad" role="alert">
          {bad}
        </p>
      ) : null}
      <div className="dm-formfoot">
        <button
          type="button"
          className="dm-btn"
          onClick={() => {
            view.edit = null;
          }}
        >
          Cancel
        </button>
        <button type="submit" className="dm-btn gold" id="dmMonSave">
          {c ? 'Change this creature' : 'Save monster'}
        </button>
      </div>
    </form>
  );
});
export const EditorWindow = observer(() => {
  const o = view.edit;
  return (
    <DmWindow
      open={!!o}
      onClose={() => {
        view.edit = null;
      }}
      id="dmEdit"
      title={o?.forId ? 'Stat block' : 'Your monster'}
      back="#dmMq"
    >
      {o ? <Editor key={o.m.id} m={o.m} forId={o.forId} /> : null}
    </DmWindow>
  );
});
