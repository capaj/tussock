import { ALBEDO } from './albedo.ts';
import * as B from './blocks.ts';

/*
 * Light for whatever moves. The blocks have theirs baked in, see mesher.ts: how much of the sky a corner sees, and what comes back from the walls around it.
 * People, animals and things on a shelf get the same here, cell by cell, or they would stand in a room as blue as the sky outside.
 */

/** Everything between 0 and 1: how much of the sky is seen from there, the colour of what comes back from the blocks around (as its root, the way the shaders want it), fire and crystal. */
export interface Shade { sky: number; r: number; g: number; b: number; warm: number; cool: number; until: number }
interface Space { get(x: number, y: number, z: number): number; lightAt(x: number, y: number, z: number): { sky: number; block: number; warm?: number; cool?: number } }

const REACH = 14, KEEP = 700, LEVEL = Float32Array.from({ length: 16 }, (_, i) => Math.pow(i / 15, 1.6));
/** Light comes from above and through windows, and some is thrown back by the floor. */
const LOOKS: readonly (readonly [number, number, number])[] = [
  [0, 1, 0], [1, 1.1, 0.2], [-1, 1.1, -0.2], [0.2, 1.1, -1], [-0.2, 1.1, 1], [1, 0.45, 0.9], [-1, 0.45, 0.9], [0.9, 0.45, -1], [-0.9, 0.45, -1], [1, 0.10, -0.25], [-1, 0.10, 0.25], [0.25, 0.10, 1], [-0.25, 0.10, -1],
  [0, -1, 0], [1, -0.8, 0.3], [-1, -0.8, -0.3], [0.3, -0.8, -1], [-0.3, -0.8, 1],
];
/** The cells each of them goes through, three numbers a cell. */
const RAYS = LOOKS.map((d) => {
  const at = [0, 0, 0], next = d.map((v) => (v ? 0.5 / Math.abs(v) : 1e9)), step = d.map((v) => (v ? 1 / Math.abs(v) : 1e9)), out: number[] = [], l = Math.hypot(...d);
  for (;;) { const k = next[0]! < next[1]! ? (next[0]! < next[2]! ? 0 : 2) : next[1]! < next[2]! ? 1 : 2; if (next[k]! * l > REACH) return Int8Array.from(out); at[k]! += Math.sign(d[k]!); next[k]! += step[k]!; out.push(...at); }
});
const UP = LOOKS.filter(([, y]) => y > 0).length;
/** What an open meadow throws back at whoever stands on it. */
const MEADOW = [0.11, 0.13, 0.064] as const;

export class Shades {
  private readonly space: Space;
  private readonly known = new Map<number, Shade>();
  constructor(space: Space) { this.space = space; }

  /** Kept for a moment, for most of what is asked about stands still. */
  at(x: number, y: number, z: number, now = performance.now()): Shade {
    const k = ((x + 32768) * 65536 + (z + 32768)) * 512 + y + 64, was = this.known.get(k);
    if (was && was.until > now) return was;
    if (this.known.size > 6000) this.known.clear();
    const s = this.look(x, y, z); s.until = now + KEEP * (0.75 + 0.5 * Math.random());
    this.known.set(k, s);
    return s;
  }
  private look(x: number, y: number, z: number): Shade {
    const { space } = this, l = space.lightAt(x, y, z), out: Shade = { sky: 0, r: 0, g: 0, b: 0, warm: (l.warm ?? l.block) / 15, cool: (l.cool ?? 0) / 15, until: 0 };
    if (!l.sky) return out;
    let open = 0, r = 0, g = 0, b = 0;
    RAYS.forEach((cells, n) => {
      let before = l.sky;
      for (let i = 0; i < cells.length; i += 3) {
        const X = x + cells[i]!, Y = y + cells[i + 1]!, Z = z + cells[i + 2]!, id = space.get(X, Y, Z) & 255;
        if (id && B.OPAQUE[id]) {
          const leaf = B.IS_LEAF[id] ? 0.55 : 0, f = LEVEL[before]! * (1 - leaf), o = id * 6 + (n < UP ? 3 : 0);
          r += ALBEDO[o]! * f; g += ALBEDO[o + 1]! * f; b += ALBEDO[o + 2]! * f; if (n < UP) open += LEVEL[before]! * leaf; // some of it comes through the leaves
          return;
        }
        before = space.lightAt(X, Y, Z).sky;
      }
      if (n < UP) open += LEVEL[before]!; else { const f = LEVEL[before]!; r += 0.13 * f; g += 0.15 * f; b += 0.1 * f; }
    });
    open /= UP;
    const free = Math.min(1, open / LEVEL[l.sky]!), k = 1.6 / RAYS.length, m = MEADOW.map((v) => v * LEVEL[l.sky]! * 1.6 * free);
    out.sky = 0.92 * open;
    out.r = Math.sqrt(r * k * (1 - free) + m[0]!); out.g = Math.sqrt(g * k * (1 - free) + m[1]!); out.b = Math.sqrt(b * k * (1 - free) + m[2]!);
    return out;
  }
}
