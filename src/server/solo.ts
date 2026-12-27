import { CV, generateChunk } from '../world/gen/generate.ts';
import { Terrain, WORLD_H, worldKind } from '../world/gen/terrain.ts';
import { PW, lightChunk } from '../world/light.ts';
import { WorkerPool, type Send } from '../world/pool.ts';

// Every answer is dealt with before the next question comes, so everybody in this thread shares the paper it is reckoned on.
const volume = new Uint16Array(PW * PW * WORLD_H), blocks = new Uint16Array(CV), light = { light: new Uint8Array(CV), cool: new Uint8Array(CV >> 1) };

/** Raises and lights the land itself, piece by piece, where a server has a single thread. It has to keep its pieces small, see `SmallChunk`. */
export class Solo extends WorkerPool {
  override room() { return volume; }
  private terrain: Terrain | null = null;
  constructor() { super(0); }
  /** Whoever runs the server says when there is time for a piece, see `work`. */
  override pump() {}
  /** Does the most urgent piece of work. Returns false if there is none. */
  work(): boolean {
    for (;;) {
      const p = this.take();
      if (!p) return false;
      const made = p.make();
      if (made) { p.done(this.answer(made.job) as never); return true; }
    }
  }
  private answer(j: Send) {
    if (j.type === 'light') return lightChunk(j, light);
    if (j.type !== 'gen') throw new Error(`A server has no use for a ${j.type}`);
    const kind = worldKind(j);
    if (!this.terrain || this.terrain.seed !== j.seed >>> 0 || this.terrain.kind !== kind) this.terrain = new Terrain(j.seed, kind);
    this.terrain.refuse(j.without);
    return generateChunk(this.terrain, j.cx, j.cz, blocks);
  }
}
