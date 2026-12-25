import { SKILLS } from '../../data/classes-races';
import { effSkill } from '../../rules/effects';
import { skillTotal } from '../../rules/tempMods';
import { S } from '../../store/state';

// Which skills the Overview shows: the trained ones, and any the player pinned. Hiding a trained one (S.ovHidden) leaves
// its proficiency on the Skills tab alone; a pinned one is simply un-pinned. Both come back through the same picker.
export interface ShownSkill {
  k: string;
  label: string;
  ab: string;
  /** 0 untrained, 1 proficient, 2 expertise. */
  eff: number;
  b: number;
}
const all = (): ShownSkill[] => SKILLS.map(([k, label, ab]) => ({ k, label, ab, eff: effSkill(k), b: skillTotal(k) }));
export function shownSkills() {
  const rows = all();
  return {
    trained: rows.filter(r => r.eff > 0 && !S.ovHidden.includes(r.k)),
    hidden: rows.filter(r => r.eff > 0 && S.ovHidden.includes(r.k)),
    // A pinned skill that becomes trained shows among those; the pin stays, for when it no longer is.
    pinned: rows.filter(r => r.eff === 0 && S.favSkills.includes(r.k)),
    pickable: rows.filter(r => r.eff === 0 && !S.favSkills.includes(r.k)),
  };
}
export function hideSkill(k: string) {
  if (!S.ovHidden.includes(k)) S.ovHidden.push(k);
}
export function unpinSkill(k: string) {
  S.favSkills = S.favSkills.filter(x => x !== k);
}
export function addSkillChip(v: string) {
  if (!v) return;
  const [kind, key] = v.split(':');
  if (kind === 'h') S.ovHidden = S.ovHidden.filter(k => k !== key);
  else S.favSkills.push(key);
}
