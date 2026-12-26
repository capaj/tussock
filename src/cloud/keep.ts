import type { Realm, RealmSave } from '../server/realm.ts';
import type { Entry } from './api.ts';
import type { Storage, Value } from './platform.ts';

/** All that is settled about a server. `owner` and `lock` only tell the right key and the right password from wrong ones, see secrets.ts. Servers from before there was voice chat say nothing about it, and have it. Those from before the hours were counted begin with none. */
export interface Plan extends Omit<Entry, 'locked' | 'players' | 'voice' | 'played' | 'place'> { voice?: boolean; played?: number; seed: number; spawn: [number, number, number, number]; salt: string; owner: string; /** '' = open to everybody. */ lock: string }
type Edits = Map<number, Map<number, number>>;

/** The world without its changed blocks is one long text. It is kept in pieces of this many bytes. */
const PIECE = 1 << 20;

/** Where a public server keeps its world: a small database of its own. */
export class Keep {
  private readonly store: Storage;
  private readonly piece: number;
  constructor(store: Storage, piece = PIECE) { this.store = store; this.piece = piece; }
  private ask(query: string, ...values: Value[]) { return this.store.sql.exec(query, ...values).toArray(); }

  /** Null where nobody has founded anything. Whoever tries addresses leaves no trace. */
  plan(): Plan | null {
    if (!this.ask("SELECT name FROM sqlite_master WHERE name = 'facts'").length) return null;
    const [row] = this.ask("SELECT value FROM facts WHERE name = 'plan'");
    return row ? (JSON.parse(row.value as string) as Plan) : null;
  }
  found(p: Plan) {
    this.store.transactionSync(() => {
      this.ask('CREATE TABLE facts (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
      this.ask('CREATE TABLE land (at INTEGER PRIMARY KEY, changes BLOB NOT NULL)');
      this.ask('CREATE TABLE rest (piece INTEGER PRIMARY KEY, bytes BLOB NOT NULL)');
      this.ask('CREATE TABLE people (name TEXT PRIMARY KEY, who TEXT NOT NULL, seen INTEGER NOT NULL)');
      this.ask('CREATE TABLE barred (who TEXT PRIMARY KEY, name TEXT NOT NULL)');
      this.note(p);
    });
  }
  note(p: Plan) { this.ask("INSERT INTO facts (name, value) VALUES ('plan', ?1) ON CONFLICT (name) DO UPDATE SET value = ?1", JSON.stringify(p)); }

  // ------------------------------------------------------------ the world

  world(): { save: RealmSave | null; edits: Edits } {
    const edits: Edits = new Map();
    for (const { at, changes } of this.ask('SELECT at, changes FROM land')) { const l = new Uint32Array(changes as ArrayBuffer), m = new Map<number, number>(); for (let i = 0; i < l.length; i += 2) m.set(l[i]!, l[i + 1]!); edits.set(at as number, m); }
    const pieces = this.ask('SELECT bytes FROM rest ORDER BY piece').map((r) => new Uint8Array(r.bytes as ArrayBuffer));
    if (!pieces.length) return { save: null, edits };
    const all = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
    let n = 0;
    for (const p of pieces) { all.set(p, n); n += p.length; }
    return { save: JSON.parse(new TextDecoder().decode(all)) as RealmSave, edits };
  }
  /** Writes down everything that has changed, or nothing at all. Returns how long the text has become, in bytes. */
  save(r: Realm, p: Plan): number {
    const w = r.world, rest = new TextEncoder().encode(JSON.stringify(r.save()));
    this.store.transactionSync(() => {
      for (const k of w.dirtyEdits) {
        const m = w.edits.get(k), l = new Uint32Array((m?.size ?? 0) * 2);
        let i = 0;
        for (const [at, v] of m ?? []) { l[i++] = at; l[i++] = v; }
        this.ask('INSERT INTO land (at, changes) VALUES (?1, ?2) ON CONFLICT (at) DO UPDATE SET changes = ?2', k, l.buffer);
      }
      const n = Math.ceil(rest.length / this.piece);
      for (let i = 0; i < n; i++) this.ask('INSERT INTO rest (piece, bytes) VALUES (?1, ?2) ON CONFLICT (piece) DO UPDATE SET bytes = ?2', i, rest.slice(i * this.piece, (i + 1) * this.piece).buffer);
      this.ask('DELETE FROM rest WHERE piece >= ?', n);
      this.note(p);
    });
    w.dirtyEdits.clear();
    return rest.length;
  }

  // ------------------------------------------------------------ people

  /** Whose name it is: '' = anybody's, null = nobody ever came with it. */
  whose(name: string): string | null { return (this.ask('SELECT who FROM people WHERE name = ?', name.toLowerCase())[0]?.who as string | undefined) ?? null; }
  meet(name: string, who: string, now: number) { this.ask('INSERT INTO people (name, who, seen) VALUES (?1, ?2, ?3) ON CONFLICT (name) DO UPDATE SET who = ?2, seen = ?3', name.toLowerCase(), who, now); }
  /** The next one to come with it gets it, and all that belongs to it. */
  free(name: string): boolean { const had = !!this.whose(name); this.ask("UPDATE people SET who = '' WHERE name = ?", name.toLowerCase()); return had; }
  /** Everybody who was ever here, whoever came last first. */
  known(): string[] { return this.ask('SELECT name FROM people ORDER BY seen DESC').map((r) => r.name as string); }
  count(): number { return this.ask('SELECT COUNT(*) AS n FROM people')[0]!.n as number; }
  forget(names: readonly string[]) { for (const n of names) this.ask('DELETE FROM people WHERE name = ?', n); }

  bar(name: string, who: readonly string[]) {
    const shown = name.trim();
    if (!shown) return;
    for (const w of new Set([...who.filter(Boolean), `name:${shown.toLowerCase()}`])) this.ask('INSERT INTO barred (who, name) VALUES (?1, ?2) ON CONFLICT (who) DO UPDATE SET name = ?2', w, shown);
  }
  barred(who: readonly string[], name = ''): boolean {
    const key = name.trim().toLowerCase();
    return who.some((w) => w !== '' && this.ask('SELECT name FROM barred WHERE who = ?', w).length > 0) || (key !== '' && this.ask('SELECT who FROM barred WHERE LOWER(name) = ?', key).length > 0);
  }
  pardon(name: string): boolean {
    const key = name.trim().toLowerCase();
    if (!key) return false;
    const had = this.ask('SELECT who FROM barred WHERE LOWER(name) = ?', key).length > 0;
    this.ask('DELETE FROM barred WHERE LOWER(name) = ?', key);
    return had;
  }
  /** Everybody who is not let in, by name. */
  banned(): string[] { return this.ask('SELECT MIN(name) AS name FROM barred GROUP BY LOWER(name) ORDER BY LOWER(name)').map((r) => r.name as string); }

  wipe(): Promise<void> { return this.store.deleteAlarm().then(() => this.store.deleteAll()); }
}
