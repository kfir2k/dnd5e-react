import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  get,
  getDatabase,
  goOffline,
  goOnline,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { normalizeCard, type PartyCard } from './card';
import type { FIREBASE_CONFIG } from './firebaseConfig';
import { type Members, PartyError, type PartyTransport } from './transport';

// ---------- Firebase Realtime Database transport ----------
// Loaded only when a table is opened (party.ts imports it dynamically), so the SDK never weighs on the sheet.
// Layout, enforced by database.rules.json:
//   rooms/<CODE>/created            server time the table was opened (written once)
//   rooms/<CODE>/members/<uid>/card  one player's card — only that player can write it
//   rooms/<CODE>/members/<uid>/pic   their 64 px portrait, apart from the card
// Each device signs in anonymously; its card is removed when it leaves or its connection drops (onDisconnect).
// Only the fields that changed are sent, so a session costs a few megabytes, not gigabytes.

const errCode = (e: unknown) => String((e as { code?: string })?.code || (e as Error)?.message || '').toLowerCase();

function readable(e: unknown, joining: boolean): Error {
  const c = errCode(e);
  if (c.includes('permission') || c.includes('denied'))
    return new PartyError(
      joining
        ? 'There is no open table with that code. Check the code, or ask for a new invite link.'
        : 'Could not open a table right now. Try again in a moment.',
    );
  if (c.includes('operation-not-allowed') || c.includes('admin-restricted'))
    return new PartyError('Anonymous sign-in is not switched on in the Firebase project (see docs/party-table.md).');
  if (c.includes('network') || c.includes('offline'))
    return new PartyError('No internet connection. The table needs one to start; your sheet works as normal.');
  return e instanceof Error ? e : new Error(String(e));
}

/** What the database stores for a value: it has no empty lists, and `undefined` is refused outright. */
const stored = (v: unknown) => (v === undefined || (Array.isArray(v) && !v.length) ? null : v);

export function firebaseTransport(config: typeof FIREBASE_CONFIG): PartyTransport {
  const app = getApps()[0] ?? initializeApp(config);
  const auth = getAuth(app);
  const db = getDatabase(app);
  let code = '';
  let base = '';
  /** The card as last sent, to send only what changed; reset after a reconnect so the whole card goes again. */
  let sent: Record<string, unknown> = {};
  let card: PartyCard | null = null;
  let pic = '';
  let stopConn: (() => void) | null = null;
  let me = '';
  /** Players at the table besides this device, as last seen: the last one out deletes the room. */
  let others = 0;

  async function sendCard() {
    if (!base || !card) return;
    const changes: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(sent), ...Object.keys(card)])) {
      const v = (card as unknown as Record<string, unknown>)[k];
      if (JSON.stringify(v) !== JSON.stringify(sent[k])) changes[`card/${k}`] = stored(v);
    }
    if (!Object.keys(changes).length) return;
    await update(ref(db, base), changes);
    sent = JSON.parse(JSON.stringify(card));
  }

  return {
    async join(c, create) {
      try {
        goOnline(db);
        const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
        code = c;
        if (create) await set(ref(db, `rooms/${code}/created`), serverTimestamp());
        // Reading the table's own timestamp is refused for a code that doesn't exist or has expired.
        else if (!(await get(ref(db, `rooms/${code}/created`))).exists())
          throw Object.assign(new Error('no such table'), { code: 'permission_denied' });
        me = user.uid;
        base = `rooms/${code}/members/${user.uid}`;
        sent = {};
        await onDisconnect(ref(db, base)).remove();
        // After a dropped connection the database has already removed this card: arm the removal again and
        // send the whole card (and picture) back.
        stopConn = onValue(ref(db, '.info/connected'), s => {
          if (s.val() !== true || !base) return;
          onDisconnect(ref(db, base))
            .remove()
            .catch(() => {});
          sent = {};
          sendCard()
            .then(() => (pic ? set(ref(db, `${base}/pic`), pic) : undefined))
            .catch(() => {});
        });
        return user.uid;
      } catch (e) {
        throw readable(e, !create);
      }
    },
    async publish(next) {
      card = next;
      await sendCard();
    },
    async publishPic(p) {
      pic = p;
      if (base && card) await set(ref(db, `${base}/pic`), p || null);
    },
    subscribe(cb, onError) {
      return onValue(
        ref(db, `rooms/${code}/members`),
        snap => {
          const out: Members = {};
          others = 0;
          snap.forEach(ch => {
            if (ch.key !== me) others++;
            const v = ch.val();
            const c = normalizeCard(v?.card);
            if (c && ch.key) out[ch.key] = { card: c, pic: typeof v.pic === 'string' ? v.pic : undefined };
          });
          cb(out);
        },
        e => onError?.(readable(e, true)),
      );
    },
    async leave() {
      stopConn?.();
      stopConn = null;
      const b = base;
      base = '';
      card = null;
      sent = {};
      if (b) {
        await onDisconnect(ref(db, b))
          .cancel()
          .catch(() => {});
        await remove(ref(db, b)).catch(() => {});
        // The last one out takes the room with them (the rules allow it only once nobody is left). A room whose
        // players all just closed the binder keeps its 30-byte timestamp and expires after 24 hours.
        if (!others) await remove(ref(db, `rooms/${code}/created`)).catch(() => {});
      }
      // Free the connection: the free plan counts open ones (100 at a time).
      goOffline(db);
    },
  };
}
