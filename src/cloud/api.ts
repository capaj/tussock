// What the page with the public servers and the servers themselves say to each other. Nothing in here may need the game.

/** A public server, as everybody may see it. What its world looks like is asked for once and never changes: GET /api/servers/:id/view, see view.ts. */
export interface Entry {
  id: string; name: string; mode: 'survival' | 'creative'; flat?: boolean; helix?: boolean; peaceful: boolean; duel: boolean; locked: boolean; most: number; listed: boolean; /** Whether people may talk to each other there. */ voice: boolean;
  players: number; /** Time of day in ticks, and how many days have passed. */ clock: number; days: number;
  /** When it was founded, and when somebody was last there, 0 = never yet. */ made: number; seen: number;
  /** For how long people have been in its world, all of them added up, in ms. */ played: number;
  /** The data centre it runs in, as three letters, '' = nobody knows yet. Those in the same one are equally far away for everybody. Only the register knows it. */ place: string;
}

/** What the list may go by: who has the most people right now, the shortest line, or the most hours of play. */
export const SORTS = ['players', 'ping', 'played'] as const;
export type Sort = (typeof SORTS)[number];
/** What somebody wants to see of the list. `near`: the places of servers, the nearest first, which only their own computer can find out. `not`: servers they see elsewhere already. */
export interface Search { sort: Sort; page: number; near: readonly string[]; not: readonly string[] }
/** How many servers there are on one page of the list. */
export const PAGE = 20;
/** Answer to GET /api/servers?sort=ping&page=2&near=PRG.VIE&not=one.another, all of which may be left out: one page of those that may be listed. */
export interface Listing {
  servers: Entry[]; /** Which page this is, the last one if there are not that many, and how many there are. */ page: number; pages: number; /** How many servers are on all pages together. */ open: number;
  /** Every place where a server of the list runs, and one of those that answer there. */ places: { place: string; id: string }[];
  /** All of them, also those that do not want to be in the list. */ total: number; playing: number;
}

/** What somebody wants who founds one. */
export interface Wish { name: string; mode: 'survival' | 'creative'; flat?: boolean; helix?: boolean; peaceful: boolean; duel: boolean; most: number; listed: boolean; voice: boolean; password: string; seed: string }
/** `key` is what makes them its owner. Nobody else ever gets to see it, and it cannot be found out again. */
export interface Founded { id: string; key: string }
/** What its owner may change later. An empty password takes the lock off, and without one everything stays as it is. */
export interface Change { name?: string; most?: number; listed?: boolean; voice?: boolean; password?: string }
/** Who is on a public server right now, and who its owner does not let in. */
export interface Crowd { online: { name: string; owner?: boolean }[]; banned: string[] }
/** Something an owner asks a server to do about somebody. */
export interface Order { act: 'kick' | 'ban' | 'pardon'; name: string }
/** Feedback written or dictated on the public site. */
export interface Feedback { message: string; dictated: boolean; page: string }
export interface Trouble { error: string }

export const SEATS: readonly number[] = [4, 8, 16], LONGEST_NAME = 32, LONGEST_WORD = 64, LONGEST_FEEDBACK = 4000;

/** The name of a server: something to read, on one line. */
export const named = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, LONGEST_NAME).trim() : '');
/** Its address: readable, and with an end that nobody guesses. For a hidden server that end is all that keeps strangers out, and may be tried as often as they like, so it is longer. */
export function addressed(name: string, hidden = false): string {
  const word = name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '') || 'world';
  return `${word}-${[...crypto.getRandomValues(new Uint8Array(hidden ? 11 : 6))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')}`;
}
export const isAddress = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);

// ------------------------------------------------------------------ nothing from outside is taken on trust

const several = (v: string | null, fits: (s: string) => boolean, most: number) => [...new Set((v ?? '').split('.'))].filter(fits).slice(0, most);
export function searched(q: URLSearchParams): Search {
  const sort = SORTS.find((s) => s === q.get('sort')) ?? 'players', page = Math.floor(Number(q.get('page')));
  return { sort, page: page >= 1 && page <= 1e6 ? page : 1, near: several(q.get('near'), (s) => /^[A-Z]{3}$/.test(s), 200), not: several(q.get('not'), isAddress, 100) };
}
/** The same as part of an address, without what goes without saying. */
export function searching({ sort, page, near, not }: Search): string {
  const q = new URLSearchParams({ ...(sort === 'players' ? {} : { sort }), ...(page > 1 ? { page: String(page) } : {}), ...(near.length ? { near: near.join('.') } : {}), ...(not.length ? { not: not.join('.') } : {}) }).toString();
  return q && `?${q}`;
}

const record = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>, word = (v: unknown) => (typeof v === 'string' ? v.slice(0, LONGEST_WORD) : '');
/** Puts what somebody asks for in order, or says what is wrong with it. */
export function wishes(v: unknown): Wish | Trouble {
  const o = record(v), name = named(o.name);
  if (!name) return { error: 'Your server needs a name' };
  return { name, mode: o.mode === 'creative' ? 'creative' : 'survival', ...(o.helix === true ? { helix: true } : o.flat === true ? { flat: true } : {}), peaceful: o.peaceful === true, duel: o.duel === true, most: SEATS.includes(o.most as number) ? (o.most as number) : 8, listed: o.listed !== false, voice: o.voice !== false, password: word(o.password), seed: word(o.seed).trim() };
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
export function feedbackOf(v: unknown): Feedback | Trouble {
  const o = record(v);
  const message = typeof o.message === 'string' ? o.message.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n\t]/gu, '').trim() : '';
  if (!message) return { error: 'Write or dictate something first' };
  if (message.length > LONGEST_FEEDBACK) return { error: `Keep feedback under ${LONGEST_FEEDBACK} characters` };
  const page = typeof o.page === 'string' && o.page.startsWith('/') ? o.page.slice(0, 120) : '/';
  return { message, dictated: o.dictated === true, page };
}
