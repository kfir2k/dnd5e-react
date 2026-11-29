import type { ReactNode } from 'react';
/** The line-drawn socket glyph of each paperdoll slot. */
export const SLOT_ICON: Record<string, ReactNode> = {
  head: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M5 14a7 7 0 0 1 14 0v3H5z" />
      <path d="M8 14h8" />
      <path d="M12 7v-2" />
    </svg>
  ),
  neck: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M5 4c1 5 4 7 7 7s6-2 7-7" />
      <path d="M12 11v3" />
      <path d="M12 14l2.5 3-2.5 4-2.5-4z" />
    </svg>
  ),
  cloak: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M12 3C7 6 6 13 7.5 20l4.5-3 4.5 3C18 13 17 6 12 3z" />
      <path d="M9.5 5.5h5" />
    </svg>
  ),
  hands: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M8 21V9a4 4 0 0 1 8 0v12" />
      <path d="M8 12h8" />
      <path d="M12 9v3" />
    </svg>
  ),
  boots: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M9 3v10l-4 5v3h14v-3l-6-5V3z" />
      <path d="M9 8h4" />
    </svg>
  ),
  mainhand: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M12 2v13" />
      <path d="M12 2l2 3-2 2-2-2z" />
      <path d="M7.5 15h9" />
      <path d="M12 15v6" />
      <path d="M10 21h4" />
    </svg>
  ),
  offhand: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <path d="M5 3l9 9" />
      <path d="M5 3h3l8 8" />
      <path d="M13 14l-2 2 4 4 2-2z" />
      <path d="M15 12l3 3" />
    </svg>
  ),
  ring1: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <circle cx="12" cy="14" r="6" />
      <path d="M9.5 6.5L12 3l2.5 3.5-2.5 1.7z" />
    </svg>
  ),
  ring2: (
    <svg viewBox="0 0 24 24" aria-hidden={true}>
      <circle cx="12" cy="14" r="6" />
      <path d="M9.5 6.5L12 3l2.5 3.5-2.5 1.7z" />
    </svg>
  ),
};
