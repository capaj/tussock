import { PAGE, type Entry, type Listing, type Search } from './api.ts';
import { ARCHIVE_AFTER } from './archive.ts';
import type { Storage, Value } from './platform.ts';
import { digest, random } from './secrets.ts';

/** What the public servers may cost, as they are paid by the hour. */
export interface Limits {
  /** For how many hours all of them together may be awake on one day, by the clock of Greenwich. */ hours: number;
  /** How many at the same time. */ awake: number;
  /** How many somebody may found on one day, without those they have taken away again, and how many unarchived servers there may be before creation stops. */ daily: number; total: number;
}

const HOUR = 3600000, DAY = 24 * HOUR, /** Whoever has not reported for so long is not awake any more, whatever it said last. */ LOST = 150000;
/** Servers nobody has been to for so long are not in the list any more. They are still there for whoever knows their address. */
const OLD = 30 * DAY;
/** What the register has learned to ask about since it was opened. */
const LATER = { played: 'INTEGER NOT NULL DEFAULT 0', place: "TEXT NOT NULL DEFAULT ''" };

/** Knows all public servers: which ones there are, who is where, and how much of the day's hours is left. */
export class Register {
  private readonly store: Storage;
  private readonly limits: Limits;
  private readonly salt: string;
  constructor(store: Storage, limits: Limits) {
    this.store = store; this.limits = limits;
    this.ask('CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
    // `up`: when it last said that it is awake, 0 = it sleeps
    this.ask("CREATE TABLE IF NOT EXISTS houses (id TEXT PRIMARY KEY, entry TEXT NOT NULL, listed INTEGER NOT NULL, players INTEGER NOT NULL, last INTEGER NOT NULL, up INTEGER NOT NULL, view TEXT NOT NULL DEFAULT '')");
    const has = String(this.ask("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'houses'")[0]!.sql);
    for (const [name, kind] of Object.entries(LATER)) if (!new RegExp(`\\b${name}\\b`).test(has)) this.ask(`ALTER TABLE houses ADD COLUMN ${name} ${kind}`);
    // 0 = never visited, -1 = archived, otherwise the next time to check this world.
    if (!/\barchive_at\b/.test(has)) store.transactionSync(() => {
      this.ask('ALTER TABLE houses ADD COLUMN archive_at INTEGER NOT NULL DEFAULT 0');
      this.ask("UPDATE houses SET archive_at = last + ? WHERE json_extract(entry, '$.seen') > 0", ARCHIVE_AFTER);
    });
    this.ask('CREATE INDEX IF NOT EXISTS archive_due ON houses (archive_at)');
    this.ask('CREATE TABLE IF NOT EXISTS days (day INTEGER PRIMARY KEY, spent INTEGER NOT NULL)');
    this.ask('CREATE TABLE IF NOT EXISTS founders (id TEXT PRIMARY KEY, who TEXT NOT NULL, day INTEGER NOT NULL)');
    this.ask("INSERT INTO facts (name, value) VALUES ('salt', ?) ON CONFLICT (name) DO NOTHING", random());
    this.salt = this.ask("SELECT value FROM facts WHERE name = 'salt'")[0]!.value as string;
  }
  private ask(query: string, ...values: Value[]) { return this.store.sql.exec(query, ...values).toArray(); }
  private number(query: string, ...values: Value[]): number { return Number(this.ask(query, ...values)[0]?.n ?? 0); }

  /** Somebody would like to found another one at the address `id`. Says why not, or nothing. */
  async allow(from: string, id: string, now = Date.now()): Promise<string> {
    const who = await digest(this.salt, from), day = Math.floor(now / DAY);
    if (this.number('SELECT COUNT(*) AS n FROM founders WHERE who = ? AND day = ?', who, day) >= this.limits.daily) return 'You have created enough servers for one day. Try again tomorrow';
    if (this.number('SELECT COUNT(*) AS n FROM houses WHERE archive_at >= 0') >= this.limits.total) return 'There is no room for another server at the moment';
    this.ask('DELETE FROM founders WHERE day < ?', day);
    this.ask('INSERT OR REPLACE INTO founders (id, who, day) VALUES (?, ?, ?)', id, who, day);
    return '';
  }
  /** A server wants to wake up. Says why it cannot, or nothing. */
  rise(id: string, now = Date.now()): string {
    if (this.number('SELECT COUNT(*) AS n FROM houses WHERE up > ? AND id <> ?', now - LOST, id) >= this.limits.awake) return 'Too many servers are being played on at the moment. Try again in a few minutes';
    if (this.spent(now)) return this.tired(now);
    this.ask('UPDATE houses SET up = ?, archive_at = CASE WHEN archive_at = 0 THEN 0 ELSE last + ? END WHERE id = ?', now, ARCHIVE_AFTER, id);
    return '';
  }
  /** There is a new one, and this is what one sees first in its world. */
  found(e: Entry, view: string) { this.ask('INSERT OR REPLACE INTO houses (id, entry, listed, players, last, up, view, archive_at) VALUES (?, ?, ?, 0, ?, 0, ?, ?)', e.id, JSON.stringify(e), e.listed ? 1 : 0, Math.max(e.seen, e.made), view, e.seen ? e.seen + ARCHIVE_AFTER : 0); }
  view(id: string): string { return String(this.ask('SELECT view FROM houses WHERE id = ?', id)[0]?.view ?? ''); }
  /** What a server tells about itself. Says why it has to go to sleep, or nothing. One that is gone does not come back because its last word was late. */
  news(e: Entry, awake: boolean, now = Date.now()): string {
    const [was] = this.ask('SELECT up FROM houses WHERE id = ?', e.id), up = Number(was?.up ?? 0);
    if (!was) return '';
    if (up) this.ask('INSERT INTO days (day, spent) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET spent = spent + ?2', Math.floor(now / DAY), Math.max(0, Math.min(LOST, now - up)));
    this.ask('UPDATE houses SET entry = ?2, listed = ?3, players = ?4, last = ?5, up = ?6, played = ?7, archive_at = CASE WHEN ?5 > last OR ?6 > 0 THEN ?8 ELSE archive_at END WHERE id = ?1', e.id, JSON.stringify(e), e.listed ? 1 : 0, awake ? e.players : 0, Math.max(e.seen, e.made), awake ? now : 0, e.played, e.seen ? e.seen + ARCHIVE_AFTER : 0);
    return awake && this.spent(now) ? this.tired(now) : '';
  }
  /** Lease a bounded batch. Failures go behind other due worlds and are retried after an hour.
   * A join changes archive_at so a late reply cannot mark a restored world as archived. */
  due(now = Date.now()) {
    const retry = now + HOUR;
    const rows = this.ask(`UPDATE houses SET archive_at = ? WHERE id IN (
      SELECT id FROM houses WHERE archive_at > 0 AND archive_at <= ? AND up <= ? ORDER BY archive_at LIMIT 32
    ) RETURNING id`, retry, now, now - LOST);
    return { retry, ids: rows.map((r) => r.id as string) };
  }
  archived(id: string, retry: number) { this.ask('UPDATE houses SET archive_at = -1 WHERE id = ? AND archive_at = ?', id, retry); }

  /** Where a server runs. Most of the time that is nothing new. */
  settled(id: string, place: string) { this.ask('UPDATE houses SET place = ?2 WHERE id = ?1 AND place <> ?2', id, place); }
  gone(id: string) { this.ask('DELETE FROM houses WHERE id = ?', id); this.ask('DELETE FROM founders WHERE id = ?', id); }
  private spent(now: number) { return this.number('SELECT spent AS n FROM days WHERE day = ?', Math.floor(now / DAY)) >= this.limits.hours * HOUR; }
  private tired(now: number) { const left = Math.ceil((DAY - (now % DAY)) / HOUR); return `All servers together have been played on for as long as they may in one day. They open again ${left > 1 ? `in ${left} hours` : 'within the hour'}`; }

  private entryOf(r: Record<string, Value>, now: number): Entry { const e = JSON.parse(r.entry as string) as Entry; return { ...e, players: (r.up as number) > now - LOST ? (r.players as number) : 0, played: r.played as number, place: r.place as string }; }
  one(id: string, now = Date.now()): Entry | null { const [r] = this.ask('SELECT entry, players, up, played, place FROM houses WHERE id = ?', id); return r ? this.entryOf(r, now) : null; }
  /** One page of the list. Whoever comes out the same is in the order of who was there last, so that nobody is on two pages. */
  list({ sort = 'players', page = 1, near = [], not = [] }: Partial<Search> = {}, now = Date.now(), size = PAGE): Listing {
    const lost = now - LOST, old = now - OLD, which = 'FROM houses WHERE listed = 1 AND last > ?1 AND id NOT IN (SELECT value FROM json_each(?2))', without = JSON.stringify(not);
    const open = this.number(`SELECT COUNT(*) AS n ${which}`, old, without), pages = Math.max(1, Math.ceil(open / size)), at = Math.min(page, pages);
    const first = { players: '', played: 'played DESC,', ping: `COALESCE((SELECT key FROM json_each(?6) WHERE value = place), ${near.length}),` }[sort];
    return {
      servers: this.ask(`SELECT entry, players, up, played, place ${which} ORDER BY ${first} (CASE WHEN up > ?3 THEN players ELSE 0 END) DESC, last DESC, id LIMIT ?4 OFFSET ?5`, old, without, lost, size, (at - 1) * size, ...(sort === 'ping' ? [JSON.stringify(near)] : [])).map((r) => this.entryOf(r, now)),
      page: at, pages, open,
      places: this.ask("SELECT place, id, MAX(last) AS last FROM houses WHERE listed = 1 AND last > ? AND place <> '' GROUP BY place", old).map((r) => ({ place: r.place as string, id: r.id as string })),
      total: this.number('SELECT COUNT(*) AS n FROM houses'), playing: this.number('SELECT SUM(players) AS n FROM houses WHERE up > ?', lost),
    };
  }
  /** For whoever pays: the hours of the last days. */
  hours(): [day: string, hours: number][] { return this.ask('SELECT day, spent FROM days ORDER BY day DESC LIMIT 31').map((r) => [new Date((r.day as number) * DAY).toISOString().slice(0, 10), Math.round((r.spent as number) / HOUR * 10) / 10]); }
}
