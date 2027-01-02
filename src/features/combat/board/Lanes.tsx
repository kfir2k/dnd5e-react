import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useHeroPanel } from '../../../app/layout';
import { LineIcon } from '../../../components/common';
import { Field } from '../../../components/fields';
import { ck } from '../../../rules/cockpit';
import { PACT_SLOT, slotPool } from '../../../rules/slots';
import { ordinalLevel, toRoman } from '../../../rules/spells';
import { S } from '../../../store/state';
import { ui } from '../../../store/ui';
import { num } from '../../../util';
import { addAttack, editAttack } from '../Attacks';
import { addCustomCard } from '../cards';
import { Cast, Stone } from './art';
import {
  addStep,
  board,
  countReady,
  countRows,
  draw,
  type Group,
  giveBack,
  HAND,
  isDry,
  itemKinds,
  LANES,
  looksSpent,
  MOVE,
  type Row,
  spend,
} from './board';
import { face } from './face';

const DOWN = 'M12 5v14M6 13l6 6 6-6';
const PLUS = 'M12 5v14M5 12h14';
const LOOK = 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.3 15.3L20.5 20.5';
const NAME: Record<string, string> = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction' };

/** What anyone can do, by what it takes. Their text is the rules sheet's own (data/rules.ts). */
export const MOVES: Record<string, string[]> = {
  action: ['Dash', 'Disengage', 'Dodge', 'Help', 'Hide', 'Ready', 'Search', 'Use an object', 'Grapple', 'Shove'],
  bonus: ['Two-weapon fighting'],
  reaction: ['Opportunity attack'],
};

/** A level's slots beside its name. One tap changes one, as everywhere. */
const Slots = observer(({ at }: { at: number }) => {
  const lv = slotPool(at);
  if (!lv?.total) return null;
  return (
    <span className="pips bslots">
      {Array.from({ length: lv.total }, (_, k) => (
        <button
          key={k}
          type="button"
          className={`pip${k < lv.used ? ' used' : ''}${at === PACT_SLOT ? ' pact' : ''}`}
          aria-label={k < lv.used ? 'Get one back' : 'Spend one'}
          onClick={() => {
            lv.used += k < lv.used ? -1 : 1;
          }}
        />
      ))}
    </span>
  );
});

const RowView = observer(({ row, as }: { row: Row; as: string }) => {
  const { card, n } = row;
  const f = face(card);
  const adding = HAND.planning;
  return (
    <button
      type="button"
      className={`brow k-${card.kind}${isDry(card) ? ' dry' : ''}${card.kind === 'ft' && S.features[card.gi]?.on ? ' lit' : ''}`}
      data-card={card.key}
      title={adding ? 'Add to the plan' : undefined}
      onClick={e => (adding ? addStep(card, as) : draw(card.key, as, e.currentTarget))}
    >
      <span
        className={`bic${adding ? ' add' : ''}`}
        style={f.el ? { '--el-data': f.el } : undefined}
        data-el={f.el ? '' : undefined}
      >
        {adding ? <LineIcon d={PLUS} /> : f.icon}
      </span>
      <span className="btx">
        <span className="bn">
          <span>{card.name}</span>
          {n > 1 ? <i>{`×${n}`}</i> : null}
        </span>
        <span className="bhow">{f.how}</span>
      </span>
      <span className="bdoes" style={f.el ? { '--el-data': f.el } : undefined} data-el={f.el ? '' : undefined}>
        {f.does}
      </span>
    </button>
  );
});

/** One part of a lane. A spell level nothing can be cast from any more folds to a line, so what is left stays in sight. */
const Part = observer(({ g, as, plain, whole }: { g: Group; as: string; plain: boolean; whole: boolean }) => {
  const [open, setOpen] = useState(false);
  const empty = !!g.L && g.rows.length > 1 && g.rows.every(r => isDry(r.card));
  const fold = empty && !whole && !HAND.planning;
  return (
    <div className={`bgroup g-${g.id}`}>
      {plain ? null : (
        <h3>
          <span>{g.label}</span>
          {g.L ? <Slots at={g.L} /> : null}
          {fold ? (
            <button type="button" className="bfold" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Fold' : `Show ${g.rows.length} spells`}
            </button>
          ) : null}
        </h3>
      )}
      {fold && !open ? null : (
        <div className="brows">
          {g.rows.map(r => (
            <RowView key={r.card.key} row={r} as={as} />
          ))}
        </div>
      )}
    </div>
  );
});
/** `whole`: everything asked for is shown, whatever is left to use it with (a search, one part chosen in the index). */
const Groups = ({
  list,
  as,
  plain = false,
  whole = false,
}: {
  list: Group[];
  as: string;
  plain?: boolean;
  whole?: boolean;
}) => (
  <>
    {list.map(g => (
      <Part key={g.id} g={g} as={as} plain={plain} whole={whole} />
    ))}
  </>
);

/** A long list is kept in order by its index: one tap leaves only that part of the lane, another brings all of it back.
 *  It appears when there is something to look for, and stays in reach while the lane scrolls. */
const SHORT: Record<string, string> = { feat: 'Features' };
const LONG = 12;
const Index = observer(({ id, list }: { id: string; list: Group[] }) => {
  // What it was narrowed to may be gone since (the last weapon unpinned): then all of it is shown, and says so.
  const at = list.some(g => g.id === ui.laneAt[id]) ? ui.laneAt[id] : '';
  const pick = (to: string, e: React.MouseEvent) => {
    ui.laneAt[id] = to;
    const lane = e.currentTarget.closest('.lane');
    if (lane && lane.getBoundingClientRect().top < 0) lane.scrollIntoView({ block: 'start' });
  };
  const key = (g: Group) => {
    const lv = g.L ? slotPool(g.L) : null;
    const left = lv ? lv.total - lv.used : 0;
    return (
      <button
        key={g.id}
        type="button"
        className={`${at === g.id ? 'on' : ''}${g.L ? ' lv' : ''}${g.L && !left ? ' none' : ''}`}
        aria-pressed={at === g.id}
        aria-label={g.label}
        title={g.label}
        onClick={e => pick(at === g.id ? '' : g.id, e)}
      >
        {g.L ? toRoman(g.L) : SHORT[g.id] || g.label}
      </button>
    );
  };
  return (
    <div className="bindex" role="group" aria-label="Show only">
      <span>
        <button type="button" className={at ? '' : 'on'} aria-pressed={!at} onClick={e => pick('', e)}>
          All
        </button>
        {list.filter(g => !g.L).map(key)}
      </span>
      <span>{list.filter(g => g.L).map(key)}</span>
    </div>
  );
});

interface LaneProps {
  id: string;
  list: Group[];
  searching: boolean;
  children?: ReactNode;
  foot?: ReactNode;
}
const Lane = observer(({ id, list, searching, children, foot }: LaneProps) => {
  const spent = ui.spentTurn.has(id);
  const long = !searching && list.length > 2 && countRows(list) > LONG;
  const only = long ? list.filter(g => g.id === ui.laneAt[id]) : [];
  return (
    <section className={`lane ln-${id}${looksSpent(id) ? ' spent' : ''}`} aria-label={NAME[id]}>
      {/* It stays at the top while its lane scrolls: whether the action is still there is never out of sight. */}
      <div className="lane-top">
        <Cast kind={id} />
        <h2>
          <button
            type="button"
            className="lane-h"
            aria-pressed={spent}
            title={spent ? 'Take it back' : 'Tap once you have used it'}
            onClick={() => (spent ? giveBack(id) : spend(id))}
          >
            <Stone kind={id} spent={looksSpent(id)} />
            <span className="lane-n">{NAME[id]}</span>
            <span className="lane-s">{spent ? 'Used. Tap to take it back' : 'Yours to use'}</span>
          </button>
        </h2>
        {long ? <Index id={id} list={list} /> : null}
      </div>
      <div className="lane-b">
        <Groups list={only.length ? only : list} as={id} whole={searching || !!only.length} />
        {only.length ? null : children}
        {list.length ? null : (
          <p className="bnone">{searching ? 'No matches here' : 'Nothing on this sheet needs it yet.'}</p>
        )}
      </div>
      {searching ? null : (
        <div className="moves" role="group" aria-label="Anyone can">
          <span>Anyone can</span>
          <div>
            {MOVES[id].map(m => (
              <button key={m} type="button" onClick={e => draw(MOVE + m, id, e.currentTarget)}>
                {m}
              </button>
            ))}
          </div>
        </div>
      )}
      {foot}
    </section>
  );
});

/** What is carried: one list in the order of its kinds, and an index of them once it is long. */
const Items = observer(({ list, searching }: { list: Group[]; searching: boolean }) => {
  const kinds = itemKinds(list);
  const long = !searching && kinds.length > 1 && countRows(kinds) > LONG;
  const only = long ? kinds.filter(g => g.id === ui.laneAt.item) : [];
  const rows = (only.length ? only : kinds).flatMap(g => g.rows);
  return (
    <>
      {long ? <Index id="item" list={kinds} /> : null}
      <div className="lane-b">
        <Groups list={[{ id: 'item', label: 'Items', rows }]} as="item" plain />
      </div>
    </>
  );
});

/** Slots of a level that no spell on the board belongs to, when the hero panel is not beside the page to show them. */
const LooseSlots = observer(({ shown }: { shown: Group[] }) => {
  if (useHeroPanel()) return null;
  const seen = new Set(shown.map(g => g.L));
  const levels = S.spellLevels.flatMap((lv, L) => (L && lv.total && !seen.has(L) ? [L] : []));
  const pact = num(S.pact?.total) > 0;
  if (!levels.length && !pact) return null;
  return (
    <div className="bgroup bloose">
      {pact ? (
        <h3>
          <span>{`Pact slots (${ordinalLevel(num(S.pact!.lv))})`}</span>
          <Slots at={PACT_SLOT} />
        </h3>
      ) : null}
      {levels.map(L => (
        <h3 key={L}>
          <span>{`${ordinalLevel(L)} Level`}</span>
          <Slots at={L} />
        </h3>
      ))}
    </div>
  );
});

export const SearchBox = observer(() => (
  <label className="bsearch">
    <LineIcon d={LOOK} size={18} />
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
  </label>
));

/** The shorter column stands still while the longer one scrolls; one taller than the screen scrolls to its own end first.
 *  For that the stylesheet has to know how tall each is. */
function useHeights() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cols = [...(ref.current?.children ?? [])] as HTMLElement[];
    const ro = new ResizeObserver(all => {
      for (const { target } of all)
        (target as HTMLElement).style.setProperty('--h', `${(target as HTMLElement).offsetHeight}px`);
    });
    for (const c of cols) ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return ref;
}

/** More than this beside the lanes makes a column longer than all of them: then it gets the board's whole width. */
const BESIDE = 6;
export const BattleBoard = observer(() => {
  const cols = useHeights();
  const q = ui.ckSearch.trim();
  const b = board(q);
  const c = ck();
  const anyPrep = S.spellLevels.some((lv, L) => L > 0 && lv.spells.some(s => s.prep));
  const more = countRows(b.items) + countRows(b.other) + b.always.length;
  // Told from all of it, so a search doesn't move what it finds.
  const all = q ? board() : b;
  const wide = countRows(all.items) + countRows(all.other) > BESIDE;
  // On a phone one lane fills the screen and these choose it; wider, all of them stand side by side.
  const at = ui.ckFilter === 'more' || (LANES as readonly string[]).includes(ui.ckFilter) ? ui.ckFilter : 'action';
  const tab = (id: string, label: string, n: number) => (
    <button
      key={id}
      type="button"
      className={`btab t-${id} ln-${id}${at === id ? ' on' : ''}`}
      aria-pressed={at === id}
      onClick={() => {
        ui.ckFilter = id;
      }}
    >
      {id === 'more' ? null : <Stone kind={id} spent={looksSpent(id)} />}
      <span>{label}</span>
      <i title="Can be used now">{n}</i>
    </button>
  );
  const tools = (
    <div className="btools">
      {anyPrep ? (
        <button
          type="button"
          id="ckSpellsToggle"
          onClick={() => {
            c.showAllSpells = !c.showAllSpells;
          }}
        >
          {c.showAllSpells ? 'Show only prepared spells' : 'Show unprepared spells too'}
        </button>
      ) : null}
      <button
        type="button"
        id="ckAddWeapon"
        onClick={() => {
          addAttack();
          editAttack(S.attacks.length - 1);
        }}
      >
        + Add a weapon
      </button>
      <button
        type="button"
        id="ckAddCustom"
        onClick={() => {
          addCustomCard();
          draw(`cc:${S.customCards.length - 1}`, 'action');
        }}
      >
        + Custom card
      </button>
    </div>
  );
  const heading = (label: string) => <h2 className="lane-sm">{label}</h2>;
  const rest =
    more || !q ? (
      <section className="lane ln-more" aria-label="More">
        {b.items.length ? (
          <div className="ln-item">
            {heading('Items')}
            <Items list={b.items} searching={!!q} />
          </div>
        ) : null}
        {b.other.length ? (
          <div className="lane-b ln-other">
            {heading('Other')}
            <Groups list={b.other} as="other" plain={b.other.length < 2} />
          </div>
        ) : null}
        {b.always.length ? (
          <div className="lane-b">
            {heading('Always on')}
            <div className="bchips">
              {b.always.map(card => (
                <button key={card.key} type="button" onClick={e => draw(card.key, 'other', e.currentTarget)}>
                  {card.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {more ? null : (
          <p className="bnone">Items you flag “Show in Combat” on the Inventory tab, and feats, stand here.</p>
        )}
      </section>
    ) : null;
  return (
    <div className={`bb at-${at}${HAND.planning ? ' adding' : ''}`} id="battleBoard">
      <div className="btabs" role="group" aria-label="What to do with">
        {LANES.map(id => tab(id, NAME[id], countReady(b.lanes[id])))}
        {tab('more', 'More', more)}
      </div>
      {/* The columns stay in view while the longer one scrolls, and only inside this: never over the items below. */}
      <div ref={cols} className="bcols">
        <Lane id="action" list={b.lanes.action} searching={!!q} foot={tools}>
          {q ? null : <LooseSlots shown={[...b.lanes.action, ...b.lanes.bonus, ...b.lanes.reaction]} />}
        </Lane>
        <div className="bside">
          <Lane id="bonus" list={b.lanes.bonus} searching={!!q} />
          <Lane id="reaction" list={b.lanes.reaction} searching={!!q} />
          {wide ? null : rest}
          {wide && rest ? (
            <button
              type="button"
              className="bjump"
              onClick={() => document.querySelector('#battleBoard > .ln-more')?.scrollIntoView({ block: 'start' })}
            >
              <span>{b.items.length ? 'Items' : 'More'}</span>
              <i>{b.items.length ? countRows(b.items) : more}</i>
              <LineIcon d={DOWN} size={18} />
            </button>
          ) : null}
        </div>
      </div>
      {wide ? rest : null}
    </div>
  );
});

/** "Round 4", across the board, as the stones light up again. */
export const RoundCall = observer(() => {
  const round = num(S.encounter?.round);
  const [shown, setShown] = useState({ round, id: 0 });
  useEffect(() => {
    setShown(s => (s.round === round ? s : { round, id: round > s.round && s.round >= 0 ? s.id + 1 : 0 }));
  }, [round]);
  if (!shown.id || !round || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return (
    <div className="fx-round" key={shown.id} aria-hidden="true">
      <span>{`Round ${shown.round}`}</span>
    </div>
  );
});
