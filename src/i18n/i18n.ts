// UI language. English installs nothing; Hebrew lazy-loads the overlay engine and its dictionaries
// (about 700 KB an English player never downloads).
//
// The language is a UI-only preference: its own localStorage key, never part of a character sheet
// or an export. Switching it saves, stores the key and reloads, so there is never a half-translated
// page to undo.
export const LANG_KEY = 'dnd5e-binder-lang-v1';
export const LANG_RELOAD_KEY = 'dnd5e-binder-lang-reload';

function storedLang(): 'en' | 'he' {
  try {
    if (localStorage.getItem(LANG_KEY) === 'he') return 'he';
  } catch {}
  return 'en';
}

export const I18N = {
  lang: storedLang(),
  /** Translate one whole string (the identity in English). */
  t: (s: string): string => s,
  missing: (): string[] => [],
  missingSkeleton: (): string => '',
  /** Re-show the Hebrew for an editable field whose value was just written by the app. */
  field: (_el: HTMLInputElement | HTMLTextAreaElement): void => {},
  /** `from` names the screen the switch was made on, so the reload can put the user back there. */
  setLang(next: string, from?: string) {
    try {
      localStorage.setItem(LANG_KEY, next === 'he' ? 'he' : 'en');
      sessionStorage.setItem(LANG_RELOAD_KEY, from || 'settings');
    } catch {}
    location.reload();
  },
  /** Once after a language switch's reload: the screen it was made on. '' otherwise. */
  consumeReload(): string {
    try {
      const v = sessionStorage.getItem(LANG_RELOAD_KEY);
      if (v) {
        sessionStorage.removeItem(LANG_RELOAD_KEY);
        return v === '1' ? 'settings' : v;
      }
    } catch {}
    return '';
  },
};

/** Must finish before React renders: the engine watches the DOM from the first commit on. */
export async function initI18n() {
  if (I18N.lang !== 'he') return;
  const { installHebrew } = await import('./engine');
  installHebrew();
  (window as any).I18N = I18N; // I18N.missing() from the console, as documented
}
