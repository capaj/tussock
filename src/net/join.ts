import type { Lan } from './wire.ts';

/** Where the player wants to go after the page has started over. */
export interface Ticket {
  /** Its address in the network with the port, or where a public one is, see `isPublic`. */
  host: string; name: string; password: string;
  /** The page with all public servers, if they came through it. Leaving leads back there. */
  home?: string;
  /** They were in before. If nobody answers now, somebody will later. */
  back?: boolean;
  /** Page loads in a row that came to nothing. Neither the server's absence counts nor somebody who loads the page again themselves. */
  tries?: number;
  /** The page they were on, see `built`. */
  built?: number;
}
const KEY = 'tussock.join', LAST = 'tussock.last', ME = 'tussock.me', OVER = '#over&';
/** Why somebody did not get in, for the page with all public servers. */
export const NEWS = 'tussock.news';

/** Public servers have no port, but a place on the site they are all on: example.com/s/name. */
const PUBLIC = /^([^/\s]+)\/s\/([a-z0-9-]+)$/;
export const isPublic = (host: string) => PUBLIC.test(host);
/** This page came from a server in the network over a safe line, and goes on talking to it that way. */
const safely = (host: string) => { const { protocol, host: own } = globalThis.location ?? {}; return protocol === 'https:' && host === own; };
/** Lines through the internet are safe. A site with a port is only tried out on somebody's own computer. */
const web = (host: string) => ((isPublic(host) ? !/:\d/.test(host) : safely(host)) ? 'https' : 'http');
/** Where a server waits for players, or for their voices, and where it only shows that it is there. */
export const lineTo = (host: string, what: 'play' | 'voice' = 'play') => { const h = host.replace(/^(ws|http)s?:\/\//, ''), at = isPublic(h) ? h : h.replace(/\/.*$/, ''); return `${web(at).replace('http', 'ws')}://${at}/${what}`; };
export const doorOf = (host: string) => `${web(host)}://${host}/lan`;
/** Where the server's own page has to go in: a page that came over a safe line is not allowed to open any other, and public servers know a browser by what it keeps for their site. */
export const abroad = (host: string) => (isPublic(host) ? !host.startsWith(`${location.host}/`) : location.protocol === 'https:' && !safely(host));
/** Where all public servers are. */
export const SQUARE = 'https://tussock.capaj.workers.dev/';
/** This page sits inside another site's frame (itch.io, for example), where navigating the frame to another site is often refused. */
export const framed = () => { try { return typeof window !== 'undefined' && window.self !== window.top; } catch { return true; } };

/** Good until the player leaves: a page that has to start over, for whatever reason, goes back in. */
export function book(t: Ticket) { sessionStorage.setItem(KEY, JSON.stringify(t)); try { localStorage.setItem(LAST, t.host); } catch { /* it only saves some typing */ } }
export function tear() { sessionStorage.removeItem(KEY); }
/** `q`: what the address asks for, which comes first. */
export function ticket(q: URLSearchParams): Ticket | null {
  if (location.hash.startsWith(OVER)) {
    const m = new URLSearchParams(location.hash.slice(OVER.length)), to = q.get('join') ?? '', open = isPublic(to) && !abroad(to);
    const t: Ticket = { host: open ? to : location.host, name: q.get('name') ?? '', password: m.get('key') ?? '', back: m.has('back'), tries: Number(m.get('tries')) || 0, built: Number(m.get('built')) || 0, ...(open ? { home: '/' } : {}) };
    history.replaceState(null, '', location.pathname); // others may copy the address, and that must not turn them into this player
    return t;
  }
  if (q.has('join')) return { host: q.get('join')!, name: q.get('name') ?? 'Fern', password: q.get('password') ?? '' };
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Ticket | null; } catch { return null; }
}

/** The address that takes a player over to a server's own page. Pages from before there was a # understand the rest; what comes after it no browser passes on. `safe`: to the one with https. */
export const over = (t: Ticket, safe = false) => `${safe ? 'https' : web(t.host)}://${PUBLIC.exec(t.host)?.[1]?.concat('/play') ?? t.host}/?${new URLSearchParams({ join: t.host, name: t.name })}${OVER}${new URLSearchParams({ key: t.password, tries: String(t.tries ?? 0), built: String(t.built ?? 0), ...(t.back ? { back: '1' } : {}) })}`;
/** Starts this page over, which then goes in. Whoever sent it sends the newest one they have. */
export function start(t: Ticket) { book(t); location.replace(location.pathname); }
/** Goes in from the server's own page, which is always the version that runs there. */
export function move(t: Ticket) {
  let own = t.host;
  try { own = new URL(`http://${t.host}`).host; } catch { /* then it is not this one */ }
  if (own === location.host) { start(t); return; }
  tear();
  if (framed() && window.open(over(t), '_blank', 'noopener')) return;
  location.replace(over(t));
}
/** How new this page is: when the newest of its sources was written. 0 = it comes straight from them. */
export const built = () => Number(document.querySelector<HTMLMetaElement>('meta[name=built]')?.content) || 0;
/** A number only this browser knows. */
export function me(): string {
  try {
    let id = localStorage.getItem(ME);
    if (!id) localStorage.setItem(ME, (id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')));
    return id;
  } catch { return ''; }
}
export const lastHost = () => { try { return localStorage.getItem(LAST) ?? ''; } catch { return ''; } };

/** "192.168.1.5" or "box:5000" as host and port, and the link to a public server as where it is. */
export function address(text: string, port: number): string | null {
  const all = text.trim().replace(/^[a-z]+:\/\//i, ''), place = /^[^/\s]+\/s\/[a-z0-9-]+/.exec(all)?.[0], t = all.replace(/\/.*$/, '');
  if (place) return place;
  if (!t || /\s/.test(t)) return null;
  return /:\d+$/.test(t) ? t : `${t}:${port}`;
}

/** Servers in the local network. A browser cannot look for them itself, so whoever sent this page is asked. */
export async function look(): Promise<Lan | null> {
  try {
    const r = await fetch(new URL('lan', location.href), { signal: AbortSignal.timeout(3000), cache: 'no-store' });
    const l = r.ok ? ((await r.json()) as Lan) : null;
    return l && Array.isArray(l.servers) ? l : null;
  } catch { return null; }
}

const NAMES = ['Fern', 'Lark', 'Moss', 'Heron', 'Bracken', 'Amber', 'Thistle', 'Rowan', 'Otter', 'Mallow', 'Sorrel', 'Curlew', 'Juniper', 'Wren', 'Hazel', 'Flint'];
/** A name for those who have not chosen one. */
export const someName = () => NAMES[Math.floor(Math.random() * NAMES.length)]!;
