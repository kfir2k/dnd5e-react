// Map and bestiary pictures, kept out of localStorage (about 5 MB for the whole app). They live in IndexedDB as
// data-URL strings under keys such as 'map:<id>' or 'beast:<id>'; the small text records that point at them stay in
// localStorage. Without IndexedDB (some private-browsing modes) it falls back to one localStorage key per picture.
const DB_NAME = 'dnd5e-binder-media';
const STORE = 'kv';
const LS_PREFIX = 'dnd5e-binder-media:';

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
  dbPromise.catch(() => {});
  return dbPromise;
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('transaction failed'));
  });
}
const fallback = (key: string) => {
  try {
    return localStorage.getItem(LS_PREFIX + key);
  } catch {
    return null;
  }
};
export const MEDIA = {
  async get(key: string): Promise<string | null> {
    try {
      return (await tx<string | undefined>('readonly', s => s.get(key))) ?? fallback(key);
    } catch {
      return fallback(key);
    }
  },
  /** True when the picture is safely stored, false when neither store would take it. */
  async set(key: string, value: string): Promise<boolean> {
    try {
      await tx('readwrite', s => s.put(value, key));
      return true;
    } catch {
      try {
        localStorage.setItem(LS_PREFIX + key, value);
        return true;
      } catch {
        return false;
      }
    }
  },
  async del(key: string): Promise<void> {
    try {
      localStorage.removeItem(LS_PREFIX + key);
      await tx('readwrite', s => s.delete(key));
    } catch {}
  },
};

/**
 * Gives a canvas's memory back at once. Safari has only so much for all of a page's canvases, and one that is merely
 * dropped keeps its share for a long time; past the limit, new ones stay empty.
 */
export function freeCanvas(c: HTMLCanvasElement) {
  c.width = c.height = 0;
}

/**
 * Reads an image file and shrinks it so its longest side is at most maxDim (and it has at most `pixels` in all), as a
 * JPEG data URL. `keep`: a JPEG that fits already is taken as it is, so it loses nothing.
 */
export function readImage(
  file: File,
  maxDim: number,
  quality = 0.85,
  { pixels = Number.POSITIVE_INFINITY, keep = false } = {},
): Promise<{ url: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type || '')) {
      reject(new Error('not an image'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('bad image'));
      img.onload = () => {
        const { naturalWidth: W, naturalHeight: H } = img;
        const scale = Math.min(1, maxDim / Math.max(W, H), Math.sqrt(pixels / (W * H)));
        if (keep && scale === 1 && file.type === 'image/jpeg') {
          resolve({ url: reader.result as string, w: W, h: H });
          return;
        }
        // Down, so the limit holds.
        const w = Math.max(1, Math.floor(W * scale));
        const h = Math.max(1, Math.floor(H * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const g = canvas.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, w, h);
        const url = canvas.toDataURL('image/jpeg', quality);
        freeCanvas(canvas);
        resolve({ url, w, h });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
