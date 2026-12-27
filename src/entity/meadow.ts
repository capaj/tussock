import * as B from '../world/blocks.ts';
import { cidx } from '../world/gen/generate.ts';
import { chunkKey, type World } from '../world/world.ts';

export type Cell = readonly [number, number, number];
/** How high the heads of the wildflowers are, by kind. */
export const TALL = [0.44, 0.46, 0.38, 0.3, 0.13, 0.62, 0.55] as const;
const potFlowers = B.POTTED.map((key) => key.startsWith('flower_') ? Number(key.slice(7)) : -1);
/** Which wildflower grows here or stands here in a pot, or -1. */
export const bloomOf = (v: number): number => { const id = v & 255, s = v >> 8; return id === B.FLOWER ? s : id === B.POT ? potFlowers[s] ?? -1 : -1; };

interface Bed { changes: number; since: number; flowers: Cell[] }

/** Knows where flowers stand. Every piece of land is only searched again after something has changed there. */
export class Meadow {
  private readonly beds = new Map<number, Bed>();
  private readonly world: World;
  constructor(world: World) { this.world = world; }

  private bed(cx: number, cz: number, now: number): readonly Cell[] {
    const c = this.world.chunk(cx, cz), k = chunkKey(cx, cz), old = this.beds.get(k);
    if (!c) { this.beds.delete(k); return []; }
    if (old && (old.changes === c.changes || (now >= old.since && now - old.since < 100))) return old.flowers;
    const flowers: Cell[] = [];
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
      const o = cidx(x, 0, z);
      // open ground, also below the crowns of trees
      for (let y = c.maxY; y > 0; y--) { const v = c.at(o + y), id = v & 255; if (!id) continue; if (bloomOf(v) >= 0) flowers.push([cx * 32 + x, y, cz * 32 + z]); if (B.SOLID[id] && !B.IS_LEAF[id] && !B.TREE_TRUNKS.has(id)) break; }
    }
    this.beds.set(k, { changes: c.changes, since: now, flowers });
    if (this.beds.size > 400) this.beds.delete(this.beds.keys().next().value!);
    return flowers;
  }
  /** All flowers around a spot. */
  near(x: number, y: number, z: number, r: number, now: number): Cell[] {
    const out: Cell[] = [];
    for (let cz = Math.floor((z - r) / 32); cz <= Math.floor((z + r) / 32); cz++) for (let cx = Math.floor((x - r) / 32); cx <= Math.floor((x + r) / 32); cx++) for (const f of this.bed(cx, cz, now)) if ((f[0] + 0.5 - x) ** 2 + (f[2] + 0.5 - z) ** 2 < r * r && Math.abs(f[1] - y) < 12) out.push(f);
    return out;
  }
}
