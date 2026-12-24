import { Rng } from '../src/core/math.ts';
import type { Stage } from '../src/game/stage.ts';
import type { Stack } from '../src/game/inventory.ts';
import { Sim } from '../src/game/sim.ts';
import * as B from '../src/world/blocks.ts';
import { WORLD_H } from '../src/world/gen/terrain.ts';

const nothing = new Proxy({}, { get: () => () => {} });

/** A small world held in a map: solid stone below y = 0 level `floor`, air above. */
export class Sandbox {
  readonly cells = new Map<string, number>();
  readonly floor: number;
  readonly dropped: Stack[] = [];
  readonly fell: [number, number, number, number][] = [];
  readonly sim: Sim;
  constructor(floor = 10) {
    this.floor = floor;
    const game = {
      get: this.get, tick: 0, dim: 0, rng: new Rng(5), fx: nothing, audio: nothing, people: [{ body: { x: 0, y: floor + 1, z: 0 } }], creative: false, day: 0.5, hung: () => {}, mobs: { list: [] }, rides: { list: [], over: () => null, of: () => null, byId: () => undefined },
      world: { get: this.get, set: this.set, loaded: () => true, edits: new Map(), chunk: () => undefined, lightAt: () => ({ sky: 15, block: 0 }) },
      things: { drops: [], shed: () => {}, drop: (_x: number, _y: number, _z: number, s: Stack) => { this.dropped.push(s); }, fall: (x: number, y: number, z: number, v: number) => { this.fell.push([x, y, z, v]); } },
      breakBlock: (x: number, y: number, z: number) => this.set(x, y, z, B.AIR),
    };
    this.sim = new Sim(game as unknown as Stage);
  }
  readonly get = (x: number, y: number, z: number): number => this.cells.get(`${x},${y},${z}`) ?? (y >= WORLD_H ? 0 : y <= this.floor ? B.STONE : 0);
  readonly set = (x: number, y: number, z: number, v: number): boolean => {
    const before = this.get(x, y, z);
    if (before === v) return false;
    this.cells.set(`${x},${y},${z}`, v);
    this.sim.changed(x, y, z, v, before);
    return true;
  };
  run(ticks: number) { for (let i = 0; i < ticks; i++) this.sim.tick(); }
  /** Cells of one kind of block. */
  count(id: number) { let n = 0; for (const v of this.cells.values()) if ((v & 255) === id) n++; return n; }
}
