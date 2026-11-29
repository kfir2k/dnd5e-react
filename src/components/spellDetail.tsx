import { SP_SCHOOL, SPELL_DB, spellSlug } from '../data/spells';
// Tap-open extras: what the always-visible card no longer needs to repeat — school, components,
// wrong-level warning, and the link to the full rules text.
export function spellDetailView(name: string, rowLevel?: number) {
  const sp = SPELL_DB[(name || '').trim().toLowerCase()];
  if (!sp) return null;
  const lvlTxt = sp.lv === 0 ? 'Cantrip' : 'Level ' + sp.lv;
  const warn =
    rowLevel !== undefined && rowLevel !== sp.lv ? (
      <span className="sd-warn">{`⚠ placed as a ${lvlTxt} spell here`}</span>
    ) : null;
  const facts = [
    ['Level', lvlTxt],
    ['School', SP_SCHOOL[sp.sc]],
    ['Components', sp.cp.split('').join(', ')],
  ];
  return (
    <>
      <div className="sd-facts">
        {facts.map(([k, v]) => (
          <span key={k} className="sd-fact">
            <b>{k}</b>
            {v}
          </span>
        ))}
      </div>
      <a className="sd-link" href={`https://dnd5e.wikidot.com/spell:${spellSlug(sp.n)}`} target="_blank" rel="noopener">
        Read full description ↗
      </a>
      {warn}
    </>
  );
}
