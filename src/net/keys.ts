// The public servers that belong to this browser. The game and the page with all of them share this.

/** `key` is what proves it. */
export interface Mine { id: string; name: string; key: string }
const MINE = 'tussock.servers';
export function mine(): Mine[] {
  try { const l = JSON.parse(localStorage.getItem(MINE) ?? '[]') as Mine[]; return Array.isArray(l) ? l.filter((m) => typeof m?.id === 'string' && typeof m.key === 'string') : []; } catch { return []; }
}
const store = (l: Mine[]): boolean => { try { localStorage.setItem(MINE, JSON.stringify(l)); return true; } catch { return false; } };
export const own = (id: string) => mine().find((m) => m.id === id);
/** False if this browser keeps nothing: private windows often refuse. */
export const keep = (m: Mine) => store([m, ...mine().filter((o) => o.id !== m.id)]);
export const forget = (id: string) => store(mine().filter((m) => m.id !== id));
/** The key to the server at an address like example.com/s/name. No other site ever gets to see one. */
export const keyTo = (host: string) => { const at = `${location.host}/s/`; return host.startsWith(at) ? own(host.slice(at.length))?.key ?? '' : ''; };
