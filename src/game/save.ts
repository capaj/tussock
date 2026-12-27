import type { World } from '../world/world.ts';
import type { GameSave } from './game.ts';
import type { Mode } from './player.ts';

/** Saved worlds live in the browser's own database. Only changes are stored, the rest grows from the seed again. */
export interface WorldInfo { id: string; name: string; seed: number; mode: Mode; peaceful: boolean; flat?: boolean; helix?: boolean; created: number; played: number; days: number; picture?: string }
export interface Saved { info: WorldInfo; state: GameSave | null; edits: [number, Uint32Array][] }

let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, bad) => {
  const r = indexedDB.open('tussock', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('worlds', { keyPath: 'id' }); d.createObjectStore('state'); d.createObjectStore('chunks'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => bad(r.error);
}));
const wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, bad) => { t.oncomplete = () => ok(); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });
const range = (id: string) => IDBKeyRange.bound([id, -Infinity], [id, Infinity]);

export async function listWorlds(): Promise<WorldInfo[]> {
  const d = await open(), all = await wait(d.transaction('worlds').objectStore('worlds').getAll() as IDBRequest<WorldInfo[]>);
  return all.sort((a, b) => b.played - a.played);
}
export async function createWorld(o: Pick<WorldInfo, 'name' | 'seed' | 'mode' | 'peaceful' | 'flat' | 'helix'>): Promise<WorldInfo> {
  const info: WorldInfo = { ...o, id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, created: Date.now(), played: Date.now(), days: 0 }, t = (await open()).transaction('worlds', 'readwrite');
  t.objectStore('worlds').put(info);
  await done(t);
  return info;
}
export async function deleteWorld(id: string) {
  const t = (await open()).transaction(['worlds', 'state', 'chunks'], 'readwrite');
  t.objectStore('worlds').delete(id);
  t.objectStore('state').delete(id);
  t.objectStore('chunks').delete(range(id));
  await done(t);
}
export async function loadWorld(id: string): Promise<Saved | null> {
  const t = (await open()).transaction(['worlds', 'state', 'chunks']), info = wait(t.objectStore('worlds').get(id) as IDBRequest<WorldInfo | undefined>), state = wait(t.objectStore('state').get(id) as IDBRequest<GameSave | undefined>), keys = wait(t.objectStore('chunks').getAllKeys(range(id))), data = wait(t.objectStore('chunks').getAll(range(id)) as IDBRequest<Uint32Array[]>);
  const [i, s, k, d] = await Promise.all([info, state, keys, data]);
  return i ? { info: i, state: s ?? null, edits: k.map((key, n) => [(key as [string, number])[1], d[n]!]) } : null;
}

/** Puts stored changes back in place before the world starts loading. */
export function applyEdits(w: World, edits: Saved['edits']) {
  for (const [k, a] of edits) { const m = new Map<number, number>(); for (let i = 0; i < a.length; i += 2) m.set(a[i]!, a[i + 1]!); w.edits.set(k, m); }
}
/** Writes the state and all chunks touched since the last time. */
export async function saveWorld(info: WorldInfo, state: GameSave, w: World) {
  const keys = [...w.dirtyEdits], packed = keys.map((k) => { const m = w.edits.get(k)!, a = new Uint32Array(m.size * 2); let i = 0; for (const [at, v] of m) { a[i++] = at; a[i++] = v; } return a; });
  w.dirtyEdits.clear();
  try {
    const t = (await open()).transaction(['worlds', 'state', 'chunks'], 'readwrite');
    t.objectStore('worlds').put(info);
    t.objectStore('state').put(state, info.id);
    keys.forEach((k, i) => t.objectStore('chunks').put(packed[i], [info.id, k]));
    await done(t);
  } catch (e) { for (const k of keys) w.dirtyEdits.add(k); throw e; }
}
