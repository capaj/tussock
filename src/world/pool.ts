import type { Job } from './jobs.ts';

export type Send = Job extends infer J ? (J extends Job ? Omit<J, 'id'> : never) : never;
export interface Pending { make: () => { job: Send; transfer: Transferable[] } | null; done: (r: never) => void; priority: () => number; /** Does nobody need it any more? */ stale: () => boolean }

/** What a worker has to be able to do; browsers and servers each have their own kind. */
export interface Helper { onmessage: ((e: { data: { id: number; r: never; room?: Uint16Array | undefined } }) => void) | null; onerror: ((e: { message: string }) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void; terminate(): unknown }
const inBrowser = (): Helper => {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.addEventListener('error', (e) => { if (!('message' in e)) window.startOver?.(); }); // not even its file has arrived, and without it there is no world
  return w as unknown as Helper;
};

/** Priority queue over a set of web workers. Inputs are built only when a worker is free, so they are never stale. */
export class WorkerPool {
  private readonly workers: { w: Helper; busy: number }[] = [];
  private readonly calls = new Map<number, (r: never) => void>();
  private readonly queue: Pending[] = [];
  private next = 1;
  private readonly depth = 2;
  /** What the blocks of earlier jobs were in. It goes back and forth, because fresh room for every job would call in the garbage collector all the time. */
  private readonly empty: Uint16Array[] = [];
  /** Room for the blocks of a job, if there is any that nobody needs any more. */
  room(): Uint16Array | undefined { return this.empty.pop(); }

  constructor(size: number, hire: () => Helper = inBrowser) {
    for (let i = 0; i < size; i++) {
      const w = hire();
      const slot = { w, busy: 0 };
      w.onmessage = (e) => {
        slot.busy--;
        if (e.data.room) this.empty.push(e.data.room);
        const cb = this.calls.get(e.data.id);
        this.calls.delete(e.data.id);
        cb?.(e.data.r);
      };
      w.onerror = (e) => console.error('world worker failed:', e.message);
      this.workers.push(slot);
    }
  }

  get pending() { return this.queue.length + this.calls.size; }

  /** Lower priority values run first; the function is re-evaluated each time work is handed out. */
  submit<R>(make: Pending['make'], done: (r: R) => void, priority: () => number, stale: () => boolean = () => false) {
    this.queue.push({ make, done: done as (r: never) => void, priority, stale });
  }
  /** Forgets what nobody needs any more, or somebody who is always somewhere else would make the queue longer and longer. */
  prune() { const left = this.queue.filter((p) => !p.stale()); this.queue.length = 0; for (const p of left) this.queue.push(p); }

  /** The most urgent piece of work. */
  protected take(): Pending | undefined {
    let best = 0, bp = Infinity;
    for (let i = 0; i < this.queue.length; i++) { const p = this.queue[i]!.priority(); if (p < bp) { bp = p; best = i; } }
    const p = this.queue[best], last = this.queue.pop();
    if (best < this.queue.length) this.queue[best] = last!;
    return p;
  }
  /** Hands out work. Called once per frame with a cap so that building inputs stays cheap. */
  pump(limit = 6) {
    let given = 0;
    while (given < limit && this.queue.length) {
      const slot = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
      if (slot.busy >= this.depth) return;
      const p = this.take()!, built = p.make();
      if (!built) continue;
      const id = this.next++;
      this.calls.set(id, p.done);
      slot.busy++;
      slot.w.postMessage({ ...built.job, id }, built.transfer);
      given++;
    }
  }

  dispose() {
    for (const s of this.workers) s.w.terminate();
    this.queue.length = 0;
    this.calls.clear();
  }
}
