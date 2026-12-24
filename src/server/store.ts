import { copyFile, mkdir, open, readFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { Realm, RealmSave } from './realm.ts';

const pack = promisify(gzip), unpack = promisify(gunzip), FORMAT = 1;
type Edits = Map<number, Map<number, number>>;
interface File extends RealmSave { tussock: number; edits: [number, string][] }

/** Reads a world, or returns null if there is none. If the file is damaged, the one saved before it has to do; `tell` hears of that. */
export async function readWorld(path: string, tell: (text: string) => void = () => {}): Promise<{ save: RealmSave; edits: Edits } | null> {
  try { return (await read(path)) ?? (await read(`${path}.old`)); } catch (e) {
    const old = await read(`${path}.old`).catch(() => null);
    if (!old) throw e; // it must not be written over
    await copyFile(path, `${path}.damaged`);
    tell(`${(e as Error).message}. Going on from the save before it; the damaged file is kept as ${path}.damaged`);
    return old;
  }
}
async function read(path: string): Promise<{ save: RealmSave; edits: Edits } | null> {
  let raw: Buffer;
  try { raw = await readFile(path); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
  let f: File;
  try { f = JSON.parse((await unpack(raw)).toString()) as File; } catch { throw new Error(`${path} is damaged and was left alone`); }
  if (f.tussock !== FORMAT) throw new Error(`${path} was written by another version of the server`);
  const edits: Edits = new Map();
  for (const [k, text] of f.edits) { const b = Buffer.from(text, 'base64'), m = new Map<number, number>(); for (let i = 0; i + 8 <= b.length; i += 8) m.set(b.readUInt32LE(i), b.readUInt32LE(i + 4)); edits.set(k, m); }
  return { save: f, edits };
}

/** Writes the world into one file. The old one stays until the new one is complete. */
export class Store {
  readonly path: string;
  private readonly packed = new Map<number, string>();
  private busy: Promise<void> = Promise.resolve();
  constructor(path: string) { this.path = path; }

  save(r: Realm): Promise<void> { return (this.busy = this.busy.catch(() => {}).then(() => this.write(r))); }
  private async write(r: Realm) {
    const w = r.world;
    for (const k of w.edits.keys()) {
      if (this.packed.has(k) && !w.dirtyEdits.has(k)) continue;
      const m = w.edits.get(k)!, b = Buffer.alloc(m.size * 8);
      let i = 0;
      for (const [at, v] of m) { b.writeUInt32LE(at, i); b.writeUInt32LE(v, i + 4); i += 8; }
      this.packed.set(k, b.toString('base64'));
    }
    w.dirtyEdits.clear();
    const f: File = { tussock: FORMAT, ...r.save(), edits: [...this.packed] }, data = await pack(JSON.stringify(f), { level: 4 });
    await mkdir(dirname(this.path), { recursive: true });
    // on the disk for good before it takes the place of the old one, so that a power cut at any moment leaves a whole file
    const h = await open(`${this.path}.new`, 'w');
    try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
    await rename(this.path, `${this.path}.old`).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; });
    await rename(`${this.path}.new`, this.path);
  }
}
