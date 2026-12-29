import * as B from '../world/blocks.ts';
import { ID, PIECES } from '../world/furniture.ts';
import type { Circuits } from './circuits.ts';
import { SIDES, pos } from './places.ts';
import type { Stage } from './stage.ts';

type Spot = [x: number, y: number, z: number];
/** How many blocks one piston can move. */
export const STRENGTH = 12;

/** 0 nothing there, 1 gives way and breaks, 2 can be moved, 3 stays where it is. */
const NONE = 0, FRAIL = 1, LOOSE = 2, FIRM = 3;
const FIXED = new Set([B.ROOTROCK, B.MOVING, B.PISTON_HEAD, ...B.KILNS, B.RUNE_TABLE, B.ANVIL, B.STILL, B.WAYSTONE, B.OBSIDIAN, B.REINFORCED, B.END_CRYSTAL, B.MODERN_TALL, ...B.GATEWORK, ...B.HOMES, ...Object.keys(B.ROOM).map(Number)]);
const DELICATE = new Set([B.TORCH, B.LADDER, B.LANTERN, ...B.TALL, B.BED, B.CAKE, B.POT, B.CACTUS, B.SNOW_LAYER, B.GLOWCRYSTAL, B.CARPET, B.CAMPFIRE, B.SIGN, B.DUST, B.THRUM_TORCH, B.LEVER, B.STONE_BUTTON, B.WOOD_BUTTON, B.REPEATER, B.COMPARATOR, B.DRAGON_EGG, B.CHORUS_PLANT, B.COBWEB, ...B.PLATES, ...B.RAIL_KINDS]);
/** Furniture that does not simply stand there but hangs, lies, is one half of something, or has things on it. */
for (const p of PIECES) { const id = ID[p.key]!; if (!FIXED.has(id) && (p.small || p.put !== 'floor' || p.show || B.HALVED.has(id) || !B.SOLID[id])) DELICATE.add(id); }
export function hold(v: number): number {
  const id = v & 255;
  if (!id) return NONE;
  if (FIXED.has(id) || (id === B.WORKBENCH && B.keyOf(v) === 'ender_chest') || B.caged(v) >= 0) return FIRM;
  if (B.KIND[id] === 4 || B.KIND[id] === 3 || B.IS_LEAF[id] || id === B.GOURD || DELICATE.has(id)) return FRAIL;
  if (!Number.isFinite(B.BLOCKS[id]!.hardness)) return FIRM;
  return (id === B.PISTON || id === B.STICKY_PISTON) && (v >> 8) & 8 ? FIRM : LOOSE;
}

/** Finds everything that has to move along with the block at `start`, or null when that is too much. `piston` never gives way; `gap` counts as empty. */
function plan(g: Stage, start: Spot, d: number, piston: Spot, gap: Spot | null): { move: Spot[]; crush: Spot[] } | null {
  const [dx, dy, dz] = SIDES[d]!, move = new Map<number, Spot>(), crush = new Map<number, Spot>(), home = pos(...piston), empty = gap ? pos(...gap) : -1;
  const go = (at: Spot, ahead: boolean): boolean => {
    const k = pos(...at);
    if (move.has(k) || k === empty) return true;
    const how = k === home ? FIRM : hold(g.get(...at));
    if (how === NONE) return true;
    if (how !== LOOSE) { if (!ahead) return true; if (how === FRAIL) crush.set(k, at); return how === FRAIL; }
    move.set(k, at);
    if (move.size > STRENGTH) return false;
    const [x, y, z] = at;
    if (!go([x + dx, y + dy, z + dz], true)) return false;
    return (g.get(x, y, z) & 255) !== B.RESIN_BLOCK || SIDES.every(([a, b, c], e) => e === d || go([x + a, y + b, z + c], false));
  };
  return go(start, true) ? { move: [...move.values()], crush: [...crush.values()] } : null;
}

function shift(g: Stage, c: Circuits, d: number, p: { move: Spot[]; crush: Spot[] }) {
  const [dx, dy, dz] = SIDES[d]!, taken = new Set<number>(), all = p.move.map((at) => ({ at, v: g.get(...at) }));
  for (const at of p.crush) if (g.get(...at)) g.breakBlock(...at, { drops: !g.creative, quiet: true });
  for (const { at: [x, y, z], v } of all) {
    const to: Spot = [x + dx, y + dy, z + dz];
    taken.add(pos(...to));
    g.things.slide(x, y, z, v, d);
    c.bring(...to, v);
  }
  // first everything arrives, then what is left behind becomes empty, so that nothing loses its hold in between
  for (const { at: [x, y, z] } of all) g.world.set(x + dx, y + dy, z + dz, B.MOVING);
  for (const { at } of all) if (!taken.has(pos(...at))) g.world.set(...at, B.AIR);
}

/** The piston at this place got a signal. */
export function push(g: Stage, c: Circuits, x: number, y: number, z: number, v: number) {
  const id = v & 255, d = (v >> 8) & 7, [dx, dy, dz] = SIDES[d]!, hx = x + dx, hy = y + dy, hz = z + dz;
  if (hy < 1 || hy > 250) return;
  const p = plan(g, [hx, hy, hz], d, [x, y, z], null);
  if (!p) return;
  const head = B.voxel(B.PISTON_HEAD, d | (id === B.STICKY_PISTON ? 8 : 0));
  g.world.set(x, y, z, B.voxel(id, d | 8));
  shift(g, c, d, p);
  g.things.slide(x, y, z, head, d);
  c.bring(hx, hy, hz, head);
  g.world.set(hx, hy, hz, B.MOVING);
  g.audio.play('pistonOut', x + 0.5, y + 0.5, z + 0.5, 0.6);
}
/** Its signal is gone. */
export function pull(g: Stage, c: Circuits, x: number, y: number, z: number, v: number) {
  const id = v & 255, d = (v >> 8) & 7, [dx, dy, dz] = SIDES[d]!, hx = x + dx, hy = y + dy, hz = z + dz, front = g.get(hx, hy, hz);
  if (c.moves.has(pos(hx, hy, hz))) { c.schedule(x, y, z, 2); return; } // still on its way out
  const headed = (front & 255) === B.PISTON_HEAD && ((front >> 8) & 7) === d, far: Spot = [hx + dx, hy + dy, hz + dz];
  if (id === B.STICKY_PISTON && c.moves.has(pos(...far))) { c.schedule(x, y, z, 2); return; }
  c.bring(x, y, z, B.voxel(id, d));
  const p = id === B.STICKY_PISTON && headed && hold(g.get(...far)) === LOOSE ? plan(g, far, d ^ 1, [x, y, z], [hx, hy, hz]) : null;
  if (p) shift(g, c, d ^ 1, p);
  if (headed) { if (!p) g.world.set(hx, hy, hz, B.AIR); g.things.slide(hx, hy, hz, front, d ^ 1); }
  g.audio.play('pistonIn', x + 0.5, y + 0.5, z + 0.5, 0.6);
}
