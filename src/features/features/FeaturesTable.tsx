import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { KindBadges, UsePips } from '../../components/badges';
import { inOrder, type Row, Table, TableLine } from '../../components/table';
import { isUsable, type Kind, kindsOf, limitsOf } from '../../rules/describe';
import { choicesLeft, usesUnlimited } from '../../rules/effects';
import { FEAT_GROUP_DEFS, featureGroupKind, featureSortOrder, featureSourceMeta, usesLeft } from '../../rules/features';
import { newsKind } from '../../rules/ruleNews';
import { S } from '../../store/state';
import { type FeatCol, ui } from '../../store/ui';
import type { Feature } from '../../types';
import { num } from '../../util';
import { switchFeature } from './switches';

// ---------- Features as a table (new design) ----------
// For a hero with many: what each is, what it takes, what is left of it, how it begins. Uses are spent and features switched right
// on the line; unrolled, it says the rest (the card's editor, while editing).

const COLS: { id?: FeatCol; cls: string; label: string; most?: boolean }[] = [
  { id: 'name', cls: 'name', label: 'Feature' },
  { id: 'kind', cls: 'kind', label: 'Type' },
  { id: 'uses', cls: 'uses', label: 'Uses', most: true },
  { cls: 'text', label: 'What it does' },
  { id: 'source', cls: 'source', label: 'Source' },
  { id: 'level', cls: 'level', label: 'Level' },
];
const KINDS: Kind[] = ['action', 'bonus', 'reaction', 'free', 'passive'];

/** Where it comes from, in as few words as say it: the subclass without its class, "Custom" for what has no source. */
function sourceOf(f: Feature) {
  const group = featureGroupKind(f);
  const own = (group === 'subclass' && f.source?.subclassName) || featureSourceMeta(f).byline;
  return own || FEAT_GROUP_DEFS.find(g => g.key === group)!.label([f]);
}
function sortKey(f: Feature, by: FeatCol): number | string | null {
  if (by === 'name') return f.title || null;
  if (by === 'kind') {
    const k = kindsOf(f)[0];
    return k ? KINDS.indexOf(k) : null;
  }
  if (by === 'uses') return usesUnlimited(f) || num(f.usesMax) > 0 ? usesLeft(f) : null;
  if (by === 'level') return f.levelAt == null || f.levelAt === '' ? null : num(f.levelAt);
  return featureSortOrder(f);
}
/** As "By Source" has them: where from, then the level. */
const bySource = (a: Feature, b: Feature) =>
  featureSortOrder(a) - featureSortOrder(b) || (num(a.levelAt) || 99) - (num(b.levelAt) || 99);

const Line = observer(({ it: f, i, detail }: Row<Feature> & { detail: (f: Feature, i: number) => ReactNode }) => {
  const facts = limitsOf(f, false);
  return (
    <TableLine
      i={i}
      open={ui.featOpen}
      className={`is-${isUsable(f) ? kindsOf(f)[0] || 'free' : 'on'}${f.toggle && f.on ? ' tg-on' : ''}`}
      cells={
        <>
          <th scope="row" className="ft-name">
            <div>
              <button type="button" dir="auto" aria-expanded={ui.featOpen.has(i)} title={f.title}>
                {f.title || 'Feature'}
              </button>
              {newsKind(f) === 'offer' ? (
                <span className="rn-mark" role="img" aria-label="This feature has a correction" />
              ) : null}
              {f.choices?.length && choicesLeft(f) > 0 ? (
                <span className="ft-asks" role="img" aria-label="Choose…">
                  ?
                </span>
              ) : null}
            </div>
          </th>
          <td className="ft-kind">
            <KindBadges f={f} />
          </td>
          <td className="ft-use">
            <div>
              {f.toggle ? (
                <button
                  type="button"
                  className={`feat-switch${f.on ? ' on' : ''}`}
                  role="switch"
                  aria-checked={!!f.on}
                  aria-label={f.title}
                  onClick={() => switchFeature(i)}
                >
                  <span className="fs-track">
                    <span className="fs-knob" />
                  </span>
                </button>
              ) : null}
              {num(f.usesMax) > 0 && !usesUnlimited(f) ? <UsePips f={f} /> : null}
              {facts.map(t => (
                <span key={t} className="ft-fact">
                  {t}
                </span>
              ))}
            </div>
          </td>
          <td className="ft-text">
            <div>{f.desc}</div>
          </td>
          <td className="ft-src">{sourceOf(f)}</td>
          <td className="ft-lv">{f.levelAt ?? ''}</td>
        </>
      }
      detail={() => (
        <>
          {/* what a narrow page has no column for */}
          {S.featuresLocked ? (
            <div className="ft-also">
              <span>{sourceOf(f)}</span>
              {f.levelAt == null || f.levelAt === '' ? null : <span>{`Lv ${f.levelAt}`}</span>}
              {facts.map(t => (
                <span key={t}>{t}</span>
              ))}
            </div>
          ) : null}
          {detail(f, i)}
        </>
      )}
    />
  );
});

export const FeaturesTable = observer(
  ({ rows, detail }: { rows: Row<Feature>[]; detail: (f: Feature, i: number) => ReactNode }) => (
    <Table
      cols={COLS}
      sort={ui.featSort}
      onSort={s => {
        ui.featSort = s;
      }}
    >
      {inOrder(rows, ui.featSort, sortKey, bySource).map(({ it, i }) => (
        <Line key={i} it={it} i={i} detail={detail} />
      ))}
    </Table>
  ),
);
