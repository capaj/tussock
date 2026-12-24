import type { Get } from '../game/physics.ts';
import type { Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';

/** A door that a hand can open. */
export const isDoor = (v: number) => B.DOORS.has(v & 255) && !B.LOCKED.has(v & 255);
/** The world for those who know what a handle is for: doors are not in their way. */
export const handy = (g: Stage): Get => (x, y, z) => { const v = g.get(x, y, z); return isDoor(v) ? 0 : v; };
/** Ticks a door stays open behind somebody. */
const LINGER = 14;

/**
 * The people of the homesteads open doors on their way. Whatever they open they close again, so that everything stays the way it was
 * left. Doors that stood open before, and those that a signal holds, are none of their business.
 */
export class Doors {
  private list: { x: number; y: number; z: number; until: number }[] = [];
  private readonly g: Stage;
  constructor(g: Stage) { this.g = g; }

  /** Somebody comes through this cell. */
  pass(x: number, y: number, z: number) {
    const { g } = this;
    if (!isDoor(g.get(x, y, z))) return;
    if ((g.get(x, y, z) >> 8) & 8) y--;
    const v = g.get(x, y, z);
    if (!isDoor(v) || (v >> 8) & B.HELD) return;
    const own = this.list.find((d) => d.x === x && d.y === y && d.z === z);
    if (own) own.until = g.tick + LINGER;
    if ((v >> 8) & 4) return;
    this.swing(x, y, z, true);
    if (!own) this.list.push({ x, y, z, until: g.tick + LINGER });
  }
  /** Closes them again as soon as nobody stands in between. */
  tick() {
    const { g } = this;
    if (!this.list.length) return;
    this.list = this.list.filter((d) => {
      if (g.tick < d.until || !g.world.loaded(d.x, d.z)) return true;
      const v = g.get(d.x, d.y, d.z);
      if (!isDoor(v) || !((v >> 8) & 4) || (v >> 8) & B.HELD) return false; // gone, or somebody else has seen to it
      if (this.taken(d.x, d.y, d.z)) { d.until = g.tick + 6; return true; }
      this.swing(d.x, d.y, d.z, false);
      return false;
    });
  }
  private taken(x: number, y: number, z: number) { const { g } = this; return [...g.mobs.list, ...g.people].some(({ body: b, dead }) => !dead && Math.abs(b.x - x - 0.5) < 0.55 + b.w / 2 && Math.abs(b.z - z - 0.5) < 0.55 + b.w / 2 && b.y < y + 2 && b.y + b.h > y); }
  private swing(x: number, y: number, z: number, open: boolean) {
    const { g } = this;
    for (const Y of [y, y + 1]) { const v = g.get(x, Y, z); if (isDoor(v)) g.world.set(x, Y, z, B.voxel(v & 255, open ? (v >> 8) | 4 : (v >> 8) & ~4)); }
    g.audio.play(open ? 'doorOpen' : 'doorShut', x + 0.5, y + 0.5, z + 0.5, 0.55);
  }

  /** Those that are still open. They are closed when the world wakes up again. */
  save(): number[][] { return this.list.map((d) => [d.x, d.y, d.z]); }
  restore(list: unknown) { if (Array.isArray(list)) for (const l of list) if (Array.isArray(l) && l.length === 3 && l.every(Number.isInteger)) this.list.push({ x: l[0], y: l[1], z: l[2], until: 0 }); }
}
