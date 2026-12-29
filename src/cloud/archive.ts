import type { Bucket, Storage, Value } from './platform.ts';

export const ARCHIVE_AFTER = 14 * 86400000;
const RETRY = 10 * 60000;

/** A versioned copy of the two world tables, without parsing the simulation or expanding block edits.
 * Each row is an integer key (stored as a double), a byte count and the original blob. */
function pack(land: Record<string, Value>[], rest: Record<string, Value>[]) {
  const size = (n: number, row: Record<string, Value>) => n + 12 + (row.bytes as ArrayBuffer).byteLength;
  const bytes = new Uint8Array(rest.reduce(size, land.reduce(size, 12))), view = new DataView(bytes.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, land.length);
  view.setUint32(8, rest.length);
  let at = 12;
  for (const rows of [land, rest]) for (const row of rows) {
    const blob = new Uint8Array(row.bytes as ArrayBuffer);
    view.setFloat64(at, row.id as number);
    view.setUint32(at + 8, blob.length);
    bytes.set(blob, at + 12);
    at += 12 + blob.length;
  }
  return bytes.buffer;
}

async function checksum(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
}

/** The facts, name claims and bans stay local so we can check a greeting before reading R2.
 * Only the 'archive' pointer makes R2 authoritative. A 'discard' key is safe to remove on
 * the next alarm, even if the object restarted partway through a transfer. */
export class Archive {
  private readonly store: Storage;
  private readonly bucket: Bucket;
  constructor(store: Storage, bucket: Bucket) { this.store = store; this.bucket = bucket; }
  private ask(q: string, ...args: Value[]) { return this.store.sql.exec(q, ...args).toArray(); }
  private key(name: string) { return this.ask('SELECT value FROM facts WHERE name = ?', name)[0]?.value as string | undefined; }
  get archived() { return !!this.key('archive'); }

  async put(id: string, stillIdle: () => boolean): Promise<boolean> {
    if (this.archived) return true;
    if (this.key('discard')) {
      await this.cleanup();
      if (this.key('discard') || !stillIdle()) return false;
    }
    const bytes = pack(this.ask('SELECT at AS id, changes AS bytes FROM land'), this.ask('SELECT piece AS id, bytes FROM rest'));
    const sha256 = await checksum(bytes), key = `worlds/${id}/${crypto.randomUUID()}/${sha256}`;
    await this.store.setAlarm(Date.now() + RETRY);
    this.ask("INSERT INTO facts VALUES ('discard', ?)", key);
    if (!await this.bucket.put(key, bytes, { sha256 })) throw new Error('World archive upload failed');
    if (!stillIdle()) return false;
    this.store.transactionSync(() => {
      if (!this.ask("UPDATE facts SET name = 'archive' WHERE name = 'discard' AND value = ? RETURNING name", key).length) throw new Error('Missing upload record');
      this.ask('DELETE FROM land');
      this.ask('DELETE FROM rest');
    });
    return true;
  }

  async restore() {
    const key = this.key('archive');
    if (!key) return;
    const object = await this.bucket.get(key);
    if (!object) throw new Error('Missing world archive');
    const bytes = await object.arrayBuffer(), view = new DataView(bytes);
    if (await checksum(bytes) !== key.split('/').at(-1) || view.getUint32(0) !== 1) throw new Error('Invalid world archive');
    await this.store.setAlarm(Date.now() + RETRY);
    this.store.transactionSync(() => {
      let at = 12;
      for (const [offset, table] of [[4, 'land'], [8, 'rest']] as const) {
        for (let i = 0; i < view.getUint32(offset); i++) {
          const id = view.getFloat64(at), end = at + 12 + view.getUint32(at + 8);
          if (!Number.isSafeInteger(id) || end > bytes.byteLength) throw new Error('Invalid archive row');
          this.ask(`INSERT INTO ${table} VALUES (?, ?)`, id, bytes.slice(at + 12, end));
          at = end;
        }
      }
      if (at !== bytes.byteLength) throw new Error('Unexpected archive length');
      if (!this.ask("UPDATE facts SET name = 'discard' WHERE name = 'archive' AND value = ? RETURNING name", key).length) throw new Error('Missing archive record');
    });
  }

  async cleanup() {
    const key = this.key('discard');
    if (!key) return;
    try {
      await this.bucket.delete(key);
      this.ask("DELETE FROM facts WHERE name = 'discard' AND value = ?", key);
    } catch (e) {
      await this.store.setAlarm(Date.now() + RETRY);
      console.error('Retrying archive cleanup', e);
    }
  }

  async remove() {
    const key = this.key('archive') ?? this.key('discard');
    if (key) await this.bucket.delete(key);
  }
}
