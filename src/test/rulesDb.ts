import fs from 'node:fs';

// A Realtime Database in memory that enforces the real database.rules.json: every read and write is decided by the
// expressions in that file, the way Firebase does it.
//   .read / .write   granted by any level from the root down to the path
//   .validate        checked at every level of the path and everywhere below it, for what exists after the write
//   data / root      before the write; newData after it (a multi-path update is one write)
// It is not Firebase: it knows only what these rules use. But it runs the file itself, not a copy of its ideas.

type Json = any;
const at = (tree: Json, path: string[]): Json =>
  path.reduce((o, k) => (o !== null && typeof o === 'object' ? (o[k] ?? null) : null), tree);
const split = (p: string) => p.split('/').filter(Boolean);

/** The rules language's data snapshots. */
class Snap {
  constructor(
    private tree: Json,
    private path: string[],
  ) {}
  val() {
    return at(this.tree, this.path);
  }
  exists() {
    return this.val() !== null;
  }
  child(p: string) {
    return new Snap(this.tree, [...this.path, ...split(p)]);
  }
  parent() {
    return new Snap(this.tree, this.path.slice(0, -1));
  }
  hasChild(k: string) {
    return this.child(k).exists();
  }
  hasChildren(list?: string[]) {
    const v = this.val();
    return list ? list.every(k => this.hasChild(k)) : v !== null && typeof v === 'object';
  }
  isString() {
    return typeof this.val() === 'string';
  }
  isNumber() {
    return typeof this.val() === 'number';
  }
  isBoolean() {
    return typeof this.val() === 'boolean';
  }
}
// Strings have two methods of their own there.
Object.assign(String.prototype, {
  matches(this: string, re: RegExp) {
    return re.test(String(this));
  },
  beginsWith(this: string, s: string) {
    return this.startsWith(s);
  },
});

const RULES = JSON.parse(fs.readFileSync('database.rules.json', 'utf8')).rules;
/** The file as it was before the DM Screen: what a database keeps running until the new one is pasted in. */
function oldRules() {
  const r = structuredClone(RULES);
  const room = r.rooms.$code;
  delete room.dm;
  delete room.rtc;
  delete room.members.$uid.more;
  room.created['.write'] =
    'auth != null && $code.matches(/^[A-HJKMNP-Z2-9]{6}$/) && ((!data.exists() && newData.exists()) || (data.exists() && !newData.exists() && !data.parent().child("members").exists()))';
  return r;
}

const TIMESTAMP = { '.sv': 'timestamp' };
export const denied = () => Object.assign(new Error('permission_denied'), { code: 'PERMISSION_DENIED' });

export function makeDb() {
  let rules = RULES;
  let tree: Json = {};
  let now = 1_800_000_000_000;
  let listeners: { path: string; cb: (s: Json) => void; err: (e: Error) => void }[] = [];
  const dropped: string[] = [];
  const self = {
    /** Who is writing and reading from here on. */
    uid: 'me' as string | null,
    writes: [] as string[],
    reset(old = false) {
      rules = old ? oldRules() : RULES;
      tree = {};
      listeners = [];
      dropped.length = 0;
      self.writes = [];
      self.uid = 'me';
    },
    pass(ms: number) {
      now += ms;
    },
    peek: (path: string) => at(tree, split(path)),
    /** Paths whose removal is armed for when the connection drops. */
    armed: dropped,
    TIMESTAMP,
    read(path: string) {
      if (!allowed('.read', split(path), tree, tree)) throw denied();
      return view(path);
    },
    write(changes: Record<string, Json>) {
      const next = structuredClone(tree);
      for (const [p, v] of Object.entries(changes)) put(next, split(p), v);
      for (const p of Object.keys(changes)) {
        if (!allowed('.write', split(p), tree, next) || !valid(split(p), tree, next)) throw denied();
      }
      tree = next;
      self.writes.push(...Object.keys(changes));
      tell();
    },
    listen(path: string, cb: (s: Json) => void, err: (e: Error) => void) {
      const l = { path, cb, err };
      if (!allowed('.read', split(path), tree, tree)) {
        err(denied());
        return () => {};
      }
      listeners.push(l);
      cb(view(path));
      return () => {
        listeners = listeners.filter(x => x !== l);
      };
    },
  };
  function put(t: Json, path: string[], v: Json) {
    const stamp = (x: Json): Json =>
      x && typeof x === 'object'
        ? x['.sv']
          ? now
          : Array.isArray(x)
            ? x.map(stamp)
            : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, stamp(y)]))
        : x;
    let o = t;
    for (const k of path.slice(0, -1)) {
      if (o[k] === null || typeof o[k] !== 'object') o[k] = {};
      o = o[k];
    }
    if (v === null || v === undefined) delete o[path.at(-1)!];
    else o[path.at(-1)!] = stamp(v);
    prune(t);
  }
  /** Empty branches don't exist. */
  function prune(o: Json) {
    for (const [k, v] of Object.entries(o)) {
      if (v === null || typeof v !== 'object') continue;
      prune(v);
      if (!Object.keys(v as object).length) delete o[k];
    }
  }
  /** Walks the rules along a path; calls `see` at each level with its rules and the `$variables` so far. */
  function walk(path: string[], see: (node: Json, vars: Record<string, string>, here: string[]) => void) {
    let node: Json = rules;
    const vars: Record<string, string> = {};
    see(node, vars, []);
    path.forEach((k, i) => {
      const wild = node && Object.keys(node).find(x => x.startsWith('$'));
      if (node && !(k in node) && wild) vars[wild] = k;
      node = node?.[k] ?? (wild ? node[wild] : undefined);
      see(node, { ...vars }, path.slice(0, i + 1));
    });
  }
  function test(rule: Json, vars: Record<string, string>, here: string[], before: Json, after: Json): boolean {
    if (rule === undefined) return false;
    if (typeof rule === 'boolean') return rule;
    const names = Object.keys(vars);
    // The expressions are this project's own rules file.
    const fn = new Function('auth', 'now', 'root', 'data', 'newData', ...names, `return (${rule})`);
    const auth = self.uid ? { uid: self.uid } : null;
    const args = [auth, now, new Snap(before, []), new Snap(before, here), new Snap(after, here)];
    return fn(...args, ...names.map(n => vars[n])) === true;
  }
  function allowed(kind: '.read' | '.write', path: string[], before: Json, after: Json) {
    let ok = false;
    walk(path, (node, vars, here) => {
      if (!ok && node?.[kind] !== undefined) ok = test(node[kind], vars, here, before, after);
    });
    return ok;
  }
  function valid(path: string[], before: Json, after: Json) {
    let ok = true;
    const check = (p: string[], from: number) =>
      walk(p, (node, vars, here) => {
        if (here.length < from || node?.['.validate'] === undefined || at(after, here) === null) return;
        if (!test(node['.validate'], vars, here, before, after)) ok = false;
      });
    check(path, 0);
    const below = (p: string[]) => {
      const v = at(after, p);
      if (v === null || typeof v !== 'object') return;
      for (const k of Object.keys(v)) {
        check([...p, k], p.length + 1);
        below([...p, k]);
      }
    };
    below(path);
    return ok;
  }
  function view(path: string) {
    const v = at(tree, split(path));
    return {
      val: () => structuredClone(v),
      exists: () => v !== null,
      forEach: (fn: (c: Json) => void) => {
        for (const [key, x] of Object.entries(v ?? {})) fn({ key, val: () => structuredClone(x) });
      },
    };
  }
  function tell() {
    for (const l of [...listeners]) {
      if (allowed('.read', split(l.path), tree, tree)) l.cb(view(l.path));
      else {
        listeners = listeners.filter(x => x !== l);
        l.err(denied());
      }
    }
  }
  return self;
}
