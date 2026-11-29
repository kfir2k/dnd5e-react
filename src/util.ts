import { I18N } from './i18n/i18n';

export const mod = (score: unknown) => Math.floor((Number(score) || 0) / 2) - 5;
export const fmt = (n: number) => (n >= 0 ? '+' : '') + n;
export const num = (v: unknown): number => {
  const n = parseInt(v as string, 10);
  return Number.isNaN(n) ? 0 : n;
};
export const genId = (prefix?: string) =>
  (prefix || 'id') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const cssUrl = (url: string) => `url("${String(url).replace(/"/g, '%22')}")`;
/**
 * Art and icons live in public/, next to the page, wherever the app is hosted. Absolute, because a relative url()
 * inside a custom property would resolve against the stylesheet that reads it.
 */
export const asset = (path: string) => new URL(path, document.baseURI).href;

/** The seal letter on a feature card: the title's first letter, taken from its Hebrew display text in Hebrew mode. */
export const capLetter = (title?: string) => {
  const t = (title || '?').trim();
  const h = I18N.lang === 'he' ? I18N.t(t).replace(/[⁦-⁩]/g, '') : t;
  return h.charAt(0).toUpperCase() || '?';
};

/**
 * Lower-cased haystack for the pickers' text search: the English game text plus, in Hebrew mode,
 * its Hebrew display text, so a name typed in either language finds it.
 */
export const srch = (v: unknown) => {
  const t = String(v ?? '');
  const h = I18N.lang === 'he' ? I18N.t(t) : '';
  return (h && h !== t ? `${t} ${h}` : t).toLowerCase();
};

export function getPath(obj: any, path: string): any {
  return path.split('.').reduce((o, k) => o?.[k], obj);
}
export function setPath(obj: any, path: string, val: unknown) {
  const ks = path.split('.');
  const last = ks.pop() as string;
  ks.reduce((o, k) => o[k], obj)[last] = val;
}

/** Local date, so two backups of the same hero sort by name and never collide as "Hero (1).json". */
export function dateStamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
