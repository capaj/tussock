import type { Entry, Listing } from './api.ts';
import type { Storage, Value } from './platform.ts';
import { digest, random } from './secrets.ts';

/** What the public servers may cost, as they are paid by the hour. */
export interface Limits {
  /** For how many hours all of them together may be awake on one day, by the clock of Greenwich. */ hours: number;
  /** How many at the same time. */ awake: number;
  /** How many somebody may found on one day, without those they have taken away again, and how many there may be altogether. */ daily: number; total: number;
}

const HOUR = 3600000, DAY = 24 * HOUR, /** Whoever has not reported for so long is not awake any more, whatever it said last. */ LOST = 150000;
/** Servers nobody has been to for so long are not in the list any more. They are still there for whoever knows their address. */
const OLD = 30 * DAY, SHOWN = 120;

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
    if (this.number('SELECT COUNT(*) AS n FROM houses') >= this.limits.total) return 'There is no room for another server at the moment';
    this.ask('DELETE FROM founders WHERE day < ?', day);
    this.ask('INSERT OR REPLACE INTO founders (id, who, day) VALUES (?, ?, ?)', id, who, day);
    return '';
  }
  /** A server wants to wake up. Says why it cannot, or nothing. */
  rise(id: string, now = Date.now()): string {
    if (this.number('SELECT COUNT(*) AS n FROM houses WHERE up > ? AND id <> ?', now - LOST, id) >= this.limits.awake) return 'Too many servers are being played on at the moment. Try again in a few minutes';
    if (this.spent(now)) return this.tired(now);
    this.ask('UPDATE houses SET up = ? WHERE id = ?', now, id);
    return '';
  }
  /** There is a new one, and this is what one sees first in its world. */
  found(e: Entry, view: string) { this.ask('INSERT OR REPLACE INTO houses (id, entry, listed, players, last, up, view) VALUES (?, ?, ?, 0, ?, 0, ?)', e.id, JSON.stringify(e), e.listed ? 1 : 0, Math.max(e.seen, e.made), view); }
  view(id: string): string { return String(this.ask('SELECT view FROM houses WHERE id = ?', id)[0]?.view ?? ''); }
  /** What a server tells about itself. Says why it has to go to sleep, or nothing. One that is gone does not come back because its last word was late. */
  news(e: Entry, awake: boolean, now = Date.now()): string {
    const [was] = this.ask('SELECT up FROM houses WHERE id = ?', e.id), up = Number(was?.up ?? 0);
    if (!was) return '';
    if (up) this.ask('INSERT INTO days (day, spent) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET spent = spent + ?2', Math.floor(now / DAY), Math.max(0, Math.min(LOST, now - up)));
    this.ask('UPDATE houses SET entry = ?2, listed = ?3, players = ?4, last = ?5, up = ?6 WHERE id = ?1', e.id, JSON.stringify(e), e.listed ? 1 : 0, awake ? e.players : 0, Math.max(e.seen, e.made), awake ? now : 0);
    return awake && this.spent(now) ? this.tired(now) : '';
  }
  gone(id: string) { this.ask('DELETE FROM houses WHERE id = ?', id); this.ask('DELETE FROM founders WHERE id = ?', id); }
  private spent(now: number) { return this.number('SELECT spent AS n FROM days WHERE day = ?', Math.floor(now / DAY)) >= this.limits.hours * HOUR; }
  private tired(now: number) { const left = Math.ceil((DAY - (now % DAY)) / HOUR); return `All servers together have been played on for as long as they may in one day. They open again ${left > 1 ? `in ${left} hours` : 'within the hour'}`; }

  private entryOf(r: Record<string, Value>, now: number): Entry { const e = JSON.parse(r.entry as string) as Entry; return { ...e, players: (r.up as number) > now - LOST ? (r.players as number) : 0 }; }
  one(id: string, now = Date.now()): Entry | null { const [r] = this.ask('SELECT entry, players, up FROM houses WHERE id = ?', id); return r ? this.entryOf(r, now) : null; }
  list(now = Date.now()): Listing {
    const lost = now - LOST;
    return {
      servers: this.ask('SELECT entry, players, up FROM houses WHERE listed = 1 AND last > ?1 ORDER BY (CASE WHEN up > ?2 THEN players ELSE 0 END) DESC, last DESC LIMIT ?3', now - OLD, lost, SHOWN).map((r) => this.entryOf(r, now)),
      total: this.number('SELECT COUNT(*) AS n FROM houses'), playing: this.number('SELECT SUM(players) AS n FROM houses WHERE up > ?', lost),
    };
  }
  /** For whoever pays: the hours of the last days. */
  hours(): [day: string, hours: number][] { return this.ask('SELECT day, spent FROM days ORDER BY day DESC LIMIT 31').map((r) => [new Date((r.day as number) * DAY).toISOString().slice(0, 10), Math.round((r.spent as number) / HOUR * 10) / 10]); }
}
