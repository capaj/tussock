// What the page with the public servers and the servers themselves say to each other. Nothing in here may need the game.

/** A public server, as everybody may see it. What its world looks like is asked for once and never changes: GET /api/servers/:id/view, see view.ts. */
export interface Entry {
  id: string; name: string; mode: 'survival' | 'creative'; peaceful: boolean; duel: boolean; locked: boolean; most: number; listed: boolean; /** Whether people may talk to each other there. */ voice: boolean;
  players: number; /** Time of day in ticks, and how many days have passed. */ clock: number; days: number;
  /** When it was founded, and when somebody was last there, 0 = never yet. */ made: number; seen: number;
}
/** Answer to GET /api/servers: those that may be listed, the liveliest first. */
export interface Listing { servers: Entry[]; /** All of them, also those that do not want to be in the list. */ total: number; playing: number }

/** What somebody wants who founds one. */
export interface Wish { name: string; mode: 'survival' | 'creative'; peaceful: boolean; duel: boolean; most: number; listed: boolean; voice: boolean; password: string; seed: string }
/** `key` is what makes them its owner. Nobody else ever gets to see it, and it cannot be found out again. */
export interface Founded { id: string; key: string }
/** What its owner may change later. An empty password takes the lock off, and without one everything stays as it is. */
export interface Change { name?: string; most?: number; listed?: boolean; voice?: boolean; password?: string }
/** Who is on a public server right now, and who its owner does not let in. */
export interface Crowd { online: { name: string; owner?: boolean }[]; banned: string[] }
/** Something an owner asks a server to do about somebody. */
export interface Order { act: 'kick' | 'ban' | 'pardon'; name: string }
export interface Trouble { error: string }

export const SEATS: readonly number[] = [4, 8, 16], LONGEST_NAME = 32, LONGEST_WORD = 64;

/** The name of a server: something to read, on one line. */
export const named = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, LONGEST_NAME).trim() : '');
/** Its address: readable, and with an end that nobody guesses. */
export function addressed(name: string): string {
  const word = name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '') || 'world';
  return `${word}-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')}`;
}
export const isAddress = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);

// ------------------------------------------------------------------ nothing from outside is taken on trust

const record = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>, word = (v: unknown) => (typeof v === 'string' ? v.slice(0, LONGEST_WORD) : '');
/** Puts what somebody asks for in order, or says what is wrong with it. */
export function wishes(v: unknown): Wish | Trouble {
  const o = record(v), name = named(o.name);
  if (!name) return { error: 'Your server needs a name' };
  return { name, mode: o.mode === 'creative' ? 'creative' : 'survival', peaceful: o.peaceful === true, duel: o.duel === true, most: SEATS.includes(o.most as number) ? (o.most as number) : 8, listed: o.listed !== false, voice: o.voice !== false, password: word(o.password), seed: word(o.seed).trim() };
}
export function changes(v: unknown): Change | Trouble {
  const o = record(v), c: Change = {};
  if (o.name !== undefined) { c.name = named(o.name); if (!c.name) return { error: 'Your server needs a name' }; }
  if (SEATS.includes(o.most as number)) c.most = o.most as number;
  if (typeof o.listed === 'boolean') c.listed = o.listed;
  if (typeof o.voice === 'boolean') c.voice = o.voice;
  if (typeof o.password === 'string') c.password = word(o.password);
  return c;
}
export function orders(v: unknown): Order | Trouble {
  const o = record(v), name = named(o.name).slice(0, 20);
  if (o.act !== 'kick' && o.act !== 'ban' && o.act !== 'pardon') return { error: 'That is not possible' };
  if (!name) return { error: 'Choose somebody first' };
  return { act: o.act, name };
}
