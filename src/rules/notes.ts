import { S } from '../store/state';
import { ui } from '../store/ui';
import type { Note } from '../types';
// A handful of common tags get a fixed elemental color (same palette as the ability cards) so
// they read consistently across a whole campaign's worth of notes; anything else falls back to
// a neutral gold-dim so custom tags still look intentional, not broken.
export const NOTE_TAG_COLORS: Record<string, string> = {
  combat: 'var(--rust)',
  lore: 'var(--blue)',
  npc: 'var(--amber)',
  loot: 'var(--verdant)',
  personal: 'var(--rose)',
  quest: 'var(--gold)',
};
export function noteTagColor(tag: string) {
  return NOTE_TAG_COLORS[tag.toLowerCase()] || 'var(--gold-dim)';
}
// A new note's session marker fills itself in: "Session N" where N is one past the highest
// session number already used (so it climbs on its own instead of the player tracking it by
// hand), plus today's date so the timeline entry is dated the moment it's created.
export function nextSessionLabel() {
  let max = 0;
  S.notes.forEach(n => {
    const m = /session\s*(\d+)/i.exec(n.session || '');
    if (m) max = Math.max(max, +m[1]);
  });
  const date = new Date().toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `Session ${max + 1} · ${date}`;
}
// "Smart" here means: every typed word has to appear SOMEWHERE across title/body/session/tags,
// in any order, in any field — not one exact substring match against the whole note. That's what
// lets "bridge combat" find a note titled "Ambush at Miller's Bridge" tagged Combat.
export function noteMatches(n: Note, terms: string[]) {
  if (!terms.length) return true;
  const hay = [n.title, n.body, n.session, ...(n.tags || [])].join('\n').toLowerCase();
  return terms.every(t => hay.includes(t));
}
// The Notes tab is a notebook, not a column of cards: an index of every note down one side (title,
// session, a line of the text — or, while searching, the line that matched), and ONE note open on
// a full page beside it. Long notes are found from the index instead of by scrolling past every
// other note's full text. NOTE_SEL is the open note; nothing about the layout is saved.
export function noteRows() {
  const terms = ui.noteSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Newest first, each keeping its real index into S.notes.
  const rows = S.notes
    .map((n, i) => ({
      n,
      i,
    }))
    .filter(
      ({ n }) => noteMatches(n, terms) && (!ui.noteFilters.size || (n.tags || []).some(t => ui.noteFilters.has(t))),
    )
    .reverse();
  return {
    terms,
    rows,
  };
}
