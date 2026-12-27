import type { Feedback, Trouble } from '../cloud/api.ts';
import { keep, own, type Mine } from '../net/keys.ts';

// What the page with the public servers asks for, and the links that lead to them.

export interface No extends Trouble { status: number }
/** Asks for something about the servers. What goes wrong comes back as words for whoever asked. */
export async function ask<T extends object>(path: string, method = 'GET', body?: unknown, key = ''): Promise<T | No> {
  try {
    const r = await fetch(`/api/servers${path}`, { method, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), a = (await r.json()) as T | Trouble;
    return 'error' in a ? { error: a.error, status: r.status } : a;
  } catch { return { error: 'Nobody answers at the moment. Check your connection and try again', status: 0 }; }
}

/** Sends visitor feedback to the site API. */
export async function sendFeedback(body: Feedback): Promise<{ ok: true } | No> {
  try {
    const r = await fetch('/api/feedback', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const a = (await r.json()) as { ok: true } | Trouble;
    return 'error' in a ? { error: a.error, status: r.status } : a;
  } catch { return { error: 'Nobody answers at the moment. Check your connection and try again', status: 0 }; }
}

const views = new Map<string, Promise<string>>();
/** The view into a world, see cloud/view.ts. It never changes, so it is only fetched once. */
export function viewOf(id: string): Promise<string> {
  let v = views.get(id);
  if (!v) views.set(id, (v = fetch(`/api/servers/${id}/view`).then((r) => (r.ok ? r.text() : ''), () => '').then((t) => { if (!t) views.delete(id); return t; })));
  return v;
}
export const know = (id: string, view: string) => { if (view) views.set(id, Promise.resolve(view)); };

export const linkTo = (id: string) => `${location.origin}/s/${id}`;
/** Whoever opens this one is an owner as well. What comes after the # no browser passes on. */
export const ownerLink = (m: Mine) => `${linkTo(m.id)}#owner=${m.key}`;
/** Takes the key out of such a link, before anybody copies the address again. */
export function handed(id: string): boolean {
  const key = /^#owner=([\w-]{8,64})$/.exec(location.hash)?.[1];
  if (!key) return false;
  history.replaceState(null, '', location.pathname);
  return keep({ id, key, name: own(id)?.name ?? '' });
}
