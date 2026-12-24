import type { Get } from '../game/physics.ts';
import * as B from '../world/blocks.ts';

/**
 * Where a dog or a cat makes itself comfortable when it is told to stay: on a bed, on wool, on a rug, or on what people build sofas
 * from. x, y and z are where its feet are then, `cell` is the height of the cell a path leads to, and `yaw` which way it looks.
 */
export interface Nook { x: number; y: number; z: number; cell: number; yaw: number | null }

/** Blocks to every side. */
const REACH = 6;
/** Wooden stairs: a seat with a back to lean on. */
const SEATS = new Set(B.STAIRS.filter((id) => B.BLOCKS[id]!.sound === 'wood'));
/** Which way the back of a stair is, by its state. */
const BACK = Array.from({ length: 4 }, (_, s) => { const b = B.BLOCKS[B.STAIRS[0]!]!.model!(s, () => 0)[1]!; return [Math.sign(b.from[0] + b.to[0] - 16), Math.sign(b.from[2] + b.to[2] - 16)] as const; });

/** All of them around somebody who is so wide, the best first. */
export function nooks(get: Get, at: { x: number; y: number; z: number }, wide: number): Nook[] {
  const X = Math.floor(at.x), Y = Math.floor(at.y + 0.1), Z = Math.floor(at.z), all: [Nook, number][] = [], solid = (x: number, y: number, z: number) => !!B.SOLID[get(x, y, z) & 255];
  for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - REACH; z <= Z + REACH; z++) for (let x = X - REACH; x <= X + REACH; x++) {
    const v = get(x, y, z), id = v & 255, s = v >> 8;
    if (solid(x, y + 1, z)) continue;
    let n: Nook | null = null, worse = 0;
    if (id === B.BED) n = { x: x + 0.5, y: y + 0.55, z: z + 0.5, cell: y + 1, yaw: null };
    else if (id === B.WOOL) { n = { x: x + 0.5, y: y + 1, z: z + 0.5, cell: y + 1, yaw: null }; worse = 1; }
    else if (id === B.CARPET) { n = { x: x + 0.5, y: y + 0.06, z: z + 0.5, cell: y, yaw: null }; worse = 3; }
    else if (SEATS.has(id) && !(s & 4)) {
      const [bx, bz] = BACK[s & 3]!, behind = get(x + bx, y + 1, z + bz), up = SEATS.has(behind & 255) && ((behind >> 8) & 7) === (s & 7);
      // stairs that lead somewhere are stairs, and nobody sits down on them
      if (up || (solid(x + bx, y, z + bz) && !solid(x + bx, y + 1, z + bz)) || solid(x - bx, y, z - bz)) continue;
      const out = wide / 2 + 0.02;
      n = { x: x + 0.5 - bx * out, y: y + 0.5, z: z + 0.5 - bz * out, cell: y + 1, yaw: Math.atan2(-bx, -bz) };
    }
    if (n) all.push([n, Math.hypot(n.x - at.x, n.z - at.z) + worse]);
  }
  return all.filter(([, d]) => d < REACH + 3).sort((a, b) => a[1] - b[1]).map(([n]) => n);
}
