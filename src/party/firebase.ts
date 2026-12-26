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
import { normalizeCard, normalizeMore, type PartyCard, type PartyMore } from './card';
import { directPictures } from './direct';
import { type DmLive, normalizeLive } from './dmLive';
import { type DmTurn, normalizeTurn } from './dmTurn';
import { type DmView, normalizeView } from './dmView';
import type { FIREBASE_CONFIG } from './firebaseConfig';
import { type Members, PartyError, type PartyTransport } from './transport';

// ---------- Firebase Realtime Database transport ----------
// Loaded only when a table is opened (party.ts imports it dynamically), so the SDK never weighs on the sheet.
// Layout, enforced by database.rules.json:
//   rooms/<CODE>/created            server time the table was opened (written once)
//   rooms/<CODE>/members/<uid>/card  one player's card — only that player can write it
//   rooms/<CODE>/members/<uid>/pic   their 64 px portrait, apart from the card
//   rooms/<CODE>/members/<uid>/more  a few extra numbers for a DM; refused by a database with the older rules
//   rooms/<CODE>/dm/uid              who opened the table as its DM. It can only be written together with `created`, so
//                                    knowing a code never makes anyone the DM
//   rooms/<CODE>/dm/view             what that DM shows the players (dmView.ts): the round and the effects on them
//   rooms/<CODE>/dm/turn             whose turn it is among the players (dmTurn.ts), never anyone else's
//   rooms/<CODE>/dm/live             the DM's live map and feed (dmLive.ts), only while the DM is live
//   rooms/<CODE>/rtc/<uid>           how a player's device and the DM's find each other (direct.ts): two short texts, gone
//                                    once they have. The pictures themselves never come here
// A DM never appears under members. Beyond the two lines above, a DM's device writes nothing.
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

/**
 * Helps two devices find each other where their own addresses aren't enough. It is told a network address and nothing
 * else: no picture ever passes through it.
 */
const STUN = 'stun:stun.l.google.com:19302';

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
  let more: PartyMore | null = null;
  /** This database's rules don't know `more`: asked once, then left alone. */
  let noMore = false;
  let watching = false;
  let dm = false;
  let view: DmView | null = null;
  let turn: DmTurn | null = null;
  let live: DmLive | null = null;
  /** Everything a DM's device has put up, by its name under `dm/`. */
  const shown = (): Record<string, unknown> => ({
    view,
    turn,
    live,
  });
  const rtc = (uid: string) => ref(db, `rooms/${code}/rtc/${uid}`);
  const direct = directPictures(
    {
      async offer(text) {
        if (text) await onDisconnect(rtc(me)).remove();
        // The whole of it, so an answer to an earlier one goes too.
        await set(rtc(me), text ? { offer: text } : null);
      },
      answer: (to, text) => set(ref(db, `rooms/${code}/rtc/${to}/answer`), text),
      onAnswer: cb =>
        onValue(
          ref(db, `rooms/${code}/rtc/${me}/answer`),
          s => typeof s.val() === 'string' && cb(s.val()),
          () => {},
        ),
      onOffers: cb =>
        onValue(
          ref(db, `rooms/${code}/rtc`),
          s => {
            const out: Record<string, string> = {};
            for (const [uid, v] of Object.entries((s.val() ?? {}) as Record<string, { offer?: unknown }>))
              if (typeof v?.offer === 'string') out[uid] = v.offer;
            cb(out);
          },
          () => {},
        ),
      // Rules from before the direct links refuse every word of an introduction. Better to learn it at once.
      async check() {
        await set(rtc(me), { offer: '?' });
        await remove(rtc(me));
      },
    },
    () => new RTCPeerConnection({ iceServers: [{ urls: STUN }] }),
  );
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

  async function sendMore() {
    if (!base || !card || !more || noMore) return;
    try {
      await set(ref(db, `${base}/more`), more);
    } catch {
      noMore = true;
    }
  }

  /** Opens the table with this device in the DM's seat; just the table, where the rules don't know that seat yet. */
  async function openAsDm() {
    const room = ref(db, `rooms/${code}`);
    await update(room, { created: serverTimestamp(), 'dm/uid': me }).catch(() =>
      set(ref(db, `rooms/${code}/created`), serverTimestamp()),
    );
  }
  async function takeSeat() {
    const path = `rooms/${code}/dm`;
    dm = (await get(ref(db, `${path}/uid`)).catch(() => null))?.val() === me;
    if (!dm) return;
    // Gone with the connection, so nobody reads a round from a DM who isn't there; sent again when it is back.
    stopConn = onValue(ref(db, '.info/connected'), s => {
      if (s.val() !== true || !dm) return;
      // One by one: a database with older rules knows only `view`.
      for (const key of Object.keys(shown())) {
        onDisconnect(ref(db, `${path}/${key}`))
          .remove()
          .then(() => (dm && shown()[key] ? set(ref(db, `${path}/${key}`), shown()[key]) : undefined))
          .catch(() => {});
      }
    });
  }

  return {
    ...direct.api,
    async join(c, create, watch = false) {
      try {
        goOnline(db);
        const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
        code = c;
        me = user.uid;
        if (create && watch) {
          // Coming back to a table the DM opened, this is refused, and that is fine: the seat is still theirs.
          await openAsDm().catch(() => {});
          await get(ref(db, `rooms/${code}/created`));
        } else if (create) await set(ref(db, `rooms/${code}/created`), serverTimestamp());
        // Reading the table's own timestamp is refused for a code that doesn't exist or has expired.
        else if (!(await get(ref(db, `rooms/${code}/created`))).exists())
          throw Object.assign(new Error('no such table'), { code: 'permission_denied' });
        watching = watch;
        if (watch) {
          await takeSeat();
          return me;
        }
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
            .then(sendMore)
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
    async publishMore(m) {
      more = m;
      await sendMore();
    },
    subscribe(cb, onError) {
      let stop = () => {};
      let live = true;
      let tries = 0;
      // The last player to leave closes the table, which also cuts off a DM who is only watching. The DM opens it again
      // under the same code (the rules let anyone open a code nobody is using), so players can come and go all evening.
      const lost = async (e: Error) => {
        if (live && watching && tries++ < 20) {
          try {
            await openAsDm();
            if (live) listen();
            return;
          } catch {}
        }
        if (live) onError?.(readable(e, true));
      };
      const listen = () => {
        stop = onValue(
          ref(db, `rooms/${code}/members`),
          snap => {
            const out: Members = {};
            others = 0;
            snap.forEach(ch => {
              if (ch.key !== me) others++;
              const v = ch.val();
              const c = normalizeCard(v?.card);
              if (c && ch.key)
                out[ch.key] = {
                  card: c,
                  pic: typeof v.pic === 'string' ? v.pic : undefined,
                  more: normalizeMore(v.more),
                };
            });
            if (dm) direct.seats(Object.keys(out).filter(id => id !== me));
            cb(out);
          },
          lost,
        );
      };
      listen();
      return () => {
        live = false;
        stop();
      };
    },
    isDm: () => dm,
    async publishView(v) {
      view = v;
      if (dm) await set(ref(db, `rooms/${code}/dm/view`), v);
    },
    subscribeView(cb) {
      return onValue(
        ref(db, `rooms/${code}/dm/view`),
        s => cb(normalizeView(s.val())),
        () => cb(null),
      );
    },
    async publishTurn(v) {
      turn = v;
      if (dm) await set(ref(db, `rooms/${code}/dm/turn`), v);
    },
    subscribeTurn(cb) {
      return onValue(
        ref(db, `rooms/${code}/dm/turn`),
        s => cb(normalizeTurn(s.val())),
        () => cb(null),
      );
    },
    async publishLive(v) {
      // The database refuses `undefined`.
      live = v && JSON.parse(JSON.stringify(v));
      if (dm) await set(ref(db, `rooms/${code}/dm/live`), live);
    },
    subscribeLive(cb) {
      return onValue(
        ref(db, `rooms/${code}/dm/live`),
        s => {
          const v = normalizeLive(s.val());
          direct.live(v);
          cb(v);
        },
        () => {
          direct.live(null);
          cb(null);
        },
      );
    },
    async leave() {
      direct.stop();
      stopConn?.();
      stopConn = null;
      const b = base;
      base = '';
      card = null;
      sent = {};
      if (dm) {
        dm = false;
        view = null;
        turn = null;
        live = null;
        const path = `rooms/${code}/dm`;
        for (const key of Object.keys(shown())) {
          await onDisconnect(ref(db, `${path}/${key}`))
            .cancel()
            .catch(() => {});
          // While the seat is still this device's: afterwards nobody may remove them.
          if (key !== 'view') await remove(ref(db, `${path}/${key}`)).catch(() => {});
        }
        await update(ref(db, path), { view: null, uid: null }).catch(() => {});
      }
      // A DM leaving an empty table closes it, as the last player would.
      if (watching && !others) await remove(ref(db, `rooms/${code}/created`)).catch(() => {});
      watching = false;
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
