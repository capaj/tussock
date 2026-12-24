import { clear, free, type Get, type Mover } from '../game/physics.ts';
import { findAirway } from './path.ts';

type Spot = readonly [number, number, number];
/** Farther away than this it does not know its way around. */
const FAR = 22;

/** Finds its way through the air around whatever stands between somebody with wings and their goal: over a roof, or in by an open door. */
export class Airway {
  /** The middles of the cells that still lie ahead, where they lead to, and for how long it has been making for the next one. */
  private way: number[] = [];
  private end: Spot = [0, 0, 0];
  private since = 0;
  /** When it looks around again, and how often it has found no way in a row. */
  private at = 0;
  private vain = 0;
  /** How many cells it looks at before it gives up. */
  private readonly limit: number;
  constructor(limit = 2400) { this.limit = limit; }
  /** There is something in the way, nothing leads past it, and it does not look again yet. */
  shut(tick: number) { return this.vain > 0 && tick < this.at; }

  /** The place to make for first on the way to x, y, z. Null when nothing is in between, and when there is no way past it. */
  via(get: Get, b: Mover, x: number, y: number, z: number, tick: number): Spot | null {
    const mid = b.y + b.h / 2, tall = Math.ceil(b.h - 0.05), { way } = this;
    if (tick >= this.at || tick < this.at - 200) {
      this.at = tick + 8;
      if (clear(get, b.x, mid, b.z, x, y, z)) { way.length = this.vain = 0; return null; }
      const [ex, ey, ez] = this.end;
      if (way.length && tick - this.since > 50) way.length = 0; // it does not get there
      if (!way.length || Math.hypot(x - ex, y - ey, z - ez) > 2.5) {
        way.length = 0;
        const X = Math.floor(x), Y = Math.round(y - tall / 2), Z = Math.floor(z), sx = Math.floor(b.x), sy = Math.round(mid - tall / 2), sz = Math.floor(b.z);
        const all = Math.hypot(x - b.x, y - mid, z - b.z) > FAR ? [] : findAirway(get, sx, sy, sz, X, Y, Z, tall, this.limit);
        for (let i = 0; i < all.length; i += 3) way.push(all[i]! + 0.5, all[i + 1]! + tall / 2, all[i + 2]! + 0.5);
        this.end = [x, y, z];
        this.since = tick;
        if (!way.length) { this.vain = Math.min(this.vain + 1, 3); this.at = tick + 30 * this.vain; return null; }
        this.vain = 0;
      }
    }
    while (way.length && Math.hypot(way[0]! - b.x, way[1]! - mid, way[2]! - b.z) < 0.4) { way.splice(0, 3); this.since = tick; }
    // straight to the farthest place it has room to fly to
    if (tick % 4 === 0) for (let i = Math.min(way.length - 3, 18); i > 0; i -= 3) if (this.roomy(get, b, mid, way[i]!, way[i + 1]!, way[i + 2]!)) { way.splice(0, i); this.since = tick; break; }
    return way.length ? [way[0]!, way[1]!, way[2]!] : null;
  }
  /** Could its whole body go there in a straight line? */
  private roomy(get: Get, b: Mover, mid: number, x: number, y: number, z: number): boolean {
    const dx = x - b.x, dy = y - mid, dz = z - b.z, n = Math.ceil(Math.hypot(dx, dy, dz) * 2.5);
    for (let k = 1; k <= n; k++) if (!free(get, b.x + (dx * k) / n, b.y + (dy * k) / n, b.z + (dz * k) / n, b.w + 0.08, b.h)) return false;
    return true;
  }
}
