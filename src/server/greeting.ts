import { DIALECT } from '../net/wire.ts';
import type { Likeness } from './realm.ts';

const NAME = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]{0,19}$/u;

export interface Hello { name: string; password: string; /** Which browser it is. */ me: string; /** What makes somebody the owner of a public server, '' = nothing. */ key: string; like: Likeness }
/** What somebody says first, or why they cannot come in like that, or null if it was something else. `built`: how new the pages are that are handed out here. */
export function greeting(text: string, built: number): Hello | { no: string; what?: 'version' } | null {
  const m = JSON.parse(text) as unknown, o = Array.isArray(m) && m[0] === 'hello' ? (m[1] as Record<string, unknown> | null) : null;
  if (!o) return null;
  const name = typeof o.name === 'string' ? o.name.trim().replace(/\s+/g, ' ') : '';
  // pages act on the last word by themselves; older ones only show the text
  if (o.dialect !== DIALECT) return { no: 'This server runs another version of the game. Open its own address in the browser instead', what: 'version' };
  if (typeof o.built === 'number' && o.built > 0 && o.built < built) return { no: 'This server runs a newer version of the game. Load its page again', what: 'version' };
  if (!NAME.test(name)) return { no: 'Please choose a name of up to 20 letters' };
  return { name, password: typeof o.password === 'string' ? o.password : '', me: typeof o.me === 'string' ? o.me.slice(0, 64) : '', key: typeof o.key === 'string' ? o.key.slice(0, 64) : '', like: { look: o.look, since: o.since } };
}

/** A closing remark may have 123 bytes. */
export const cut = (s: string) => { const e = new TextEncoder(); let t = s; while (e.encode(t).length > 120) t = t.slice(0, -1); return t; };
