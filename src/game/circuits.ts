import { clamp } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { chunkKey, type Chunk } from '../world/world.ts';
import type { Machines } from './machines.ts';
import { pull, push } from './pistons.ts';
import { SIDES, SIDE_OF, pos, unX, unY, unZ } from './places.ts';
import { layRail, meeting, onwards } from './rails.ts';
import type { Stage } from './stage.ts';

/** Everything that reacts to signals or passes them on. */
const PART = new Uint8Array(256);
for (const id of [B.DUST, B.THRUM_TORCH, B.LEVER, B.STONE_BUTTON, B.WOOD_BUTTON, ...B.PLATES, B.REPEATER, B.COMPARATOR, B.LAMP, B.PISTON, B.STICKY_PISTON, B.WATCHER, B.DISPENSER, B.DROPPER, B.HOPPER, B.CHIME, B.WORKBENCH, B.DAYLIGHT, B.BLAST_KEG, ...B.DOORS, ...B.HATCHES, ...B.GATES, ...B.RAIL_KINDS]) PART[id] = 1;
/** Parts that have to look around themselves again and again. */
const ALERT = new Set([B.COMPARATOR, B.DAYLIGHT, B.HOPPER]);
const BUTTONS = new Set([B.STONE_BUTTON, B.WOOD_BUTTON]);
const FLAT = [0, 1, 4, 5] as const;
/** Rails that hand a signal on among themselves. */
const DRIVEN = new Set([B.DRIVE_RAIL, B.TRIGGER_RAIL]);
/** Longest stretch of such rails one signal keeps going. */
const DRIVE = 8;

/** Which way a wall or floor torch leans against something: the side of the block that holds it. */
const footing = (s: number) => ((s & 7) === 0 ? 3 : SIDE_OF[((s & 7) - 1) & 3]! ^ 1);

export interface CircuitSave { due: [number, number][]; moves: [number, number][] }

/**
 * Signals: dust, torches, repeaters and all the machines they drive. Whatever changes marks the parts around it; once a
 * tick they are looked at again until nothing more happens. Parts that take their time are put on a list for later.
 */
export class Circuits {
  readonly machines: Machines;
  private readonly game: Stage;
  private readonly dirty = new Set<number>();
  /** Parts whose surroundings are not loaded yet. */
  private readonly later = new Set<number>();
  private readonly due = new Map<number, number[]>();
  private readonly waiting = new Map<number, number>();
  private readonly alert = new Set<number>();
  /** Blocks on their way, by the place they are going to: what they will be, and when. */
  readonly moves = new Map<number, { v: number; at: number }>();
  private readonly flicker = new Map<number, number[]>();
  private now = 0;
  /** Dust does not count while the signal of dust itself is worked out. */
  private mute = false;
  private solving = false;

  constructor(game: Stage, machines: Machines) { this.game = game; this.machines = machines; }

  // ------------------------------------------------------------ noticing

  /** A block changed: everything within two steps may have to react. */
  touch(x: number, y: number, z: number, now: number, before: number) {
    const { game: g } = this, k = pos(x, y, z), is = now & 255, was = before & 255;
    if (ALERT.has(is)) this.alert.add(k); else if (ALERT.has(was)) this.alert.delete(k);
    if (is !== was) { this.waiting.delete(k); if (was === B.THRUM_TORCH) this.flicker.delete(k); }
    for (let dy = -2; dy <= 2; dy++) for (let dz = -2 + Math.abs(dy); dz <= 2 - Math.abs(dy); dz++) { const r = 2 - Math.abs(dy) - Math.abs(dz); for (let dx = -r; dx <= r; dx++) this.mark(x + dx, y + dy, z + dz); }
    for (let d = 0; d < 6; d++) {
      const [dx, dy, dz] = SIDES[d]!, n = g.get(x + dx, y + dy, z + dz);
      if ((n & 255) === B.WATCHER && ((n >> 8) & 7) === (d ^ 1) && !((n >> 8) & 8)) this.schedule(x + dx, y + dy, z + dz, 2);
    }
    if (!DRIVEN.has(is) || was !== is) for (let d = 0; d < 6; d++) { const [dx, dy, dz] = SIDES[d]!; if (DRIVEN.has(g.get(x + dx, y + dy, z + dz) & 255)) this.track(x + dx, y + dy, z + dz, (a, b, c) => { this.dirty.add(pos(a, b, c)); return false; }); }
  }
  private mark(x: number, y: number, z: number) {
    if (y < 0) return;
    const id = this.game.get(x, y, z) & 255;
    if (PART[id] && !(this.solving && id === B.DUST)) this.dirty.add(pos(x, y, z));
  }
  /** A piece of the world has come up: its parts take up their work. */
  arrive(c: Chunk) {
    const e = this.game.world.edits.get(chunkKey(c.cx, c.cz));
    if (e) for (const [i, v] of e) if (PART[v & 255]) { const k = pos((c.cx << 5) + ((i >> 8) & 31), i & 255, (c.cz << 5) + (i >> 13)); if (ALERT.has(v & 255)) this.alert.add(k); this.dirty.add(k); }
    for (const k of this.later) this.dirty.add(k);
    this.later.clear();
  }
  /** Signals reach two blocks far, so the neighbourhood has to be there. */
  private ready(x: number, z: number): boolean {
    const w = this.game.world, i = x & 31, j = z & 31;
    if (i > 1 && i < 30 && j > 1 && j < 30) return w.loaded(x, z);
    return w.loaded(x - 2, z - 2) && w.loaded(x + 2, z - 2) && w.loaded(x - 2, z + 2) && w.loaded(x + 2, z + 2);
  }
  schedule(x: number, y: number, z: number, delay: number) {
    const k = pos(x, y, z);
    if (this.waiting.has(k)) return;
    this.plan(k, delay);
  }
  private plan(k: number, delay: number) {
    const at = this.now + Math.max(1, delay), l = this.due.get(at);
    this.waiting.set(k, at);
    if (l) l.push(k); else this.due.set(at, [k]);
  }

  // ------------------------------------------------------------ once a tick

  tick() {
    this.now++;
    if (this.moves.size) this.settleMoves();
    const list = this.due.get(this.now);
    if (list) {
      this.due.delete(this.now);
      for (const k of list) {
        if (this.waiting.get(k) !== this.now) continue;
        this.waiting.delete(k);
        const x = unX(k), y = unY(k), z = unZ(k);
        if (this.ready(x, z)) this.act(x, y, z, this.game.get(x, y, z)); else this.plan(k, 20);
      }
    }
    this.press();
    if (this.alert.size) this.attend();
    this.settle();
  }
  /** Lets signals run until everything has come to rest. */
  settle() {
    for (let round = 0; this.dirty.size && round < 64; round++) {
      const parts: number[] = [], dust: number[] = [];
      for (const k of this.dirty) {
        const x = unX(k), y = unY(k), z = unZ(k), id = this.game.get(x, y, z) & 255;
        if (!this.ready(x, z)) { this.later.add(k); continue; }
        if (id === B.DUST) dust.push(k); else if (PART[id]) parts.push(k);
      }
      this.dirty.clear();
      if (dust.length) this.lines(dust);
      for (const k of parts) { const x = unX(k), y = unY(k), z = unZ(k); this.look(x, y, z, this.game.get(x, y, z)); }
    }
  }

  // ------------------------------------------------------------ signals

  /** What a block sends out on side d. */
  private weak(v: number, d: number, x: number, y: number, z: number): number {
    const s = v >> 8;
    switch (v & 255) {
      case B.THRUM_BLOCK: return 15;
      case B.DUST: {
        const l = s & 15;
        if (this.mute || !l || d === 2) return 0;
        return d === 3 || B.dustArms(s, (dx, dy, dz) => this.game.get(x + dx, y + dy, z + dz))[d < 2 ? d : d - 2] ? l : 0;
      }
      case B.THRUM_TORCH: return s & 8 || d === footing(s) ? 0 : 15;
      case B.LEVER: case B.STONE_BUTTON: case B.WOOD_BUTTON: return s & 8 ? 15 : 0;
      case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: return s & 15;
      case B.REPEATER: return s & 16 && d === SIDE_OF[s & 3] ? 15 : 0;
      case B.COMPARATOR: return d === SIDE_OF[s & 3] ? s >> 4 : 0;
      case B.WATCHER: return s & 8 && d === ((s & 7) ^ 1) ? 15 : 0;
      case B.DAYLIGHT: return s & 15;
      case B.SENSOR_RAIL: return s & 16 ? 15 : 0;
      default: return 0;
    }
  }
  /** What it sends into the block on side d so strongly that it comes out on the other sides again. */
  private strong(v: number, d: number, x: number, y: number, z: number): number {
    const s = v >> 8;
    switch (v & 255) {
      case B.DUST: case B.REPEATER: case B.COMPARATOR: case B.WATCHER: return this.weak(v, d, x, y, z);
      case B.THRUM_TORCH: return !(s & 8) && d === 2 ? 15 : 0;
      case B.LEVER: case B.STONE_BUTTON: case B.WOOD_BUTTON: return s & 8 && d === ((s & 7) ^ 1) ? 15 : 0;
      case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: return d === 3 ? s & 15 : 0;
      case B.SENSOR_RAIL: return s & 16 && d === 3 ? 15 : 0;
      default: return 0;
    }
  }
  private into(x: number, y: number, z: number): number {
    let r = 0;
    for (let d = 0; d < 6 && r < 15; d++) { const [dx, dy, dz] = SIDES[d]!, nx = x + dx, ny = y + dy, nz = z + dz, v = this.game.get(nx, ny, nz); if (v) r = Math.max(r, this.strong(v, d ^ 1, nx, ny, nz)); }
    return r;
  }
  /** The signal that reaches a cell from its neighbour on side d. */
  from(x: number, y: number, z: number, d: number): number {
    const [dx, dy, dz] = SIDES[d]!, nx = x + dx, ny = y + dy, nz = z + dz, v = this.game.get(nx, ny, nz);
    if (!v) return 0;
    const r = this.weak(v, d ^ 1, nx, ny, nz);
    return r < 15 && B.CONDUCT[v & 255] ? Math.max(r, this.into(nx, ny, nz)) : r;
  }
  /** The strongest signal around a cell; one side may be left out. */
  charge(x: number, y: number, z: number, but = -1): number { let r = 0; for (let d = 0; d < 6 && r < 15; d++) if (d !== but) r = Math.max(r, this.from(x, y, z, d)); return r; }

  /** Works out all lines of dust that hang together with the given ones. */
  private lines(seeds: number[]) {
    const { game: g } = this, at = new Map<number, number>(), xs: number[] = [], ys: number[] = [], zs: number[] = [], out: number[][] = [], level: number[] = [], fixed: boolean[] = [];
    const node = (x: number, y: number, z: number): number => {
      const k = pos(x, y, z);
      let i = at.get(k);
      if (i === undefined) { at.set(k, (i = xs.length)); xs.push(x); ys.push(y); zs.push(z); out.push([]); }
      return i;
    };
    const dust = (x: number, y: number, z: number) => (g.get(x, y, z) & 255) === B.DUST, solid = (x: number, y: number, z: number) => B.CONDUCT[g.get(x, y, z) & 255] === 1;
    for (const k of seeds) node(unX(k), unY(k), unZ(k));
    this.mute = true;
    const shelf: number[][] = Array.from({ length: 16 }, () => []);
    for (let i = 0; i < xs.length && i < 8192; i++) {
      const x = xs[i]!, y = ys[i]!, z = zs[i]!;
      fixed.push(!this.ready(x, z));
      const l = fixed[i] ? (g.get(x, y, z) >> 8) & 15 : this.charge(x, y, z);
      level.push(l);
      if (l) shelf[l]!.push(i);
      if (fixed[i]) continue;
      const roofed = solid(x, y + 1, z);
      for (const d of FLAT) { // out: who reads this one
        const [dx, , dz] = SIDES[d]!, nx = x + dx, nz = z + dz;
        if (dust(nx, y, nz)) out[i]!.push(node(nx, y, nz));
        const side = solid(nx, y, nz);
        if (!roofed && dust(nx, y + 1, nz)) out[i]!.push(node(nx, y + 1, nz)); // the one a step up looks down past the edge
        if (!side && dust(nx, y - 1, nz)) { const n = node(nx, y - 1, nz); if (solid(x, y - 1, z)) out[i]!.push(n); } // down a step only along a full block
      }
    }
    this.mute = false;
    for (let l = 15; l > 1; l--) for (const i of shelf[l]!) {
      if (level[i] !== l) continue;
      for (const n of out[i]!) if (n < level.length && !fixed[n] && level[n]! < l - 1) { level[n] = l - 1; shelf[l - 1]!.push(n); }
    }
    this.solving = true;
    level.forEach((l, i) => { const v = g.get(xs[i]!, ys[i]!, zs[i]!), s = v >> 8; if (!fixed[i] && (v & 255) === B.DUST && (s & 15) !== l) g.world.set(xs[i]!, ys[i]!, zs[i]!, B.voxel(B.DUST, (s & 16) | l)); });
    this.solving = false;
  }

  // ------------------------------------------------------------ parts

  private set(x: number, y: number, z: number, id: number, s: number) { this.game.world.set(x, y, z, B.voxel(id, s)); }
  private sound(name: string, x: number, y: number, z: number, vol = 0.5) { this.game.audio.play(name, x + 0.5, y + 0.5, z + 0.5, vol); }

  private openDoor(x: number, y: number, z: number, id: number, s: number) {
    const { game: g } = this;
    if (s & 8) { if ((g.get(x, y - 1, z) & 255) === id) this.look(x, y - 1, z, g.get(x, y - 1, z)); return; }
    const up = g.get(x, y + 1, z), on = Math.max(this.charge(x, y, z, 2), (up & 255) === id ? this.charge(x, y + 1, z, 3) : 0) > 0;
    if (on === ((s & B.HELD) !== 0)) return;
    if (on !== ((s & 4) !== 0)) this.sound(on ? 'doorOpen' : 'doorShut', x, y, z, 0.8);
    const t = (s & 3) | (on ? 4 | B.HELD : 0);
    this.set(x, y, z, id, t);
    if ((up & 255) === id) this.set(x, y + 1, z, id, t | 8);
  }
  private openHatch(x: number, y: number, z: number, id: number, s: number) {
    const on = this.charge(x, y, z) > 0;
    if (on === ((s & B.HELD) !== 0)) return;
    if (on !== ((s & 4) !== 0)) this.sound(on ? 'doorOpen' : 'doorShut', x, y, z, 0.7);
    this.set(x, y, z, id, (s & ~(4 | B.HELD)) | (on ? 4 | B.HELD : 0));
  }

  /** Something around this part has changed. */
  private look(x: number, y: number, z: number, v: number) {
    const id = v & 255, s = v >> 8, { game: g } = this;
    if (B.DOORS.has(id)) { this.openDoor(x, y, z, id, s); return; }
    if (B.HATCHES.has(id) || B.GATES.has(id)) { this.openHatch(x, y, z, id, s); return; }
    switch (id) {
      case B.THRUM_TORCH: if ((this.from(x, y, z, footing(s)) > 0) === !(s & 8)) this.schedule(x, y, z, 2); return;
      case B.STONE_BUTTON: case B.WOOD_BUTTON: if (s & 8) this.schedule(x, y, z, id === B.STONE_BUTTON ? 20 : 30); return;
      case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: if (s & 15) this.schedule(x, y, z, 20); return;
      case B.SENSOR_RAIL: if (s & 16) this.schedule(x, y, z, 20); return;
      case B.REPEATER: {
        const locked = this.locked(x, y, z, s);
        if (locked !== ((s & 32) !== 0)) { this.set(x, y, z, id, s ^ 32); return; }
        if (!locked && this.fed(x, y, z, s) !== ((s & 16) !== 0)) this.schedule(x, y, z, (((s >> 2) & 3) + 1) * 2);
        return;
      }
      case B.COMPARATOR: if (this.weigh(x, y, z, s) !== s >> 4) this.schedule(x, y, z, 2); return;
      case B.LAMP: { const on = this.charge(x, y, z) > 0; if (on && !(s & 1)) this.set(x, y, z, id, 1); else if (!on && s & 1) this.schedule(x, y, z, 4); return; }
      case B.PISTON: case B.STICKY_PISTON: {
        if (this.moves.has(pos(x, y, z))) return;
        const on = this.charge(x, y, z, s & 7) > 0;
        if (on && !(s & 8)) push(g, this, x, y, z, v); else if (!on && s & 8) pull(g, this, x, y, z, v);
        return;
      }
      case B.DISPENSER: case B.DROPPER: { const on = this.charge(x, y, z) > 0; if (on !== ((s & 8) !== 0)) { this.set(x, y, z, id, s ^ 8); if (on) this.schedule(x, y, z, 4); } return; }
      case B.HOPPER: if (this.charge(x, y, z) > 0 !== ((s & 8) !== 0)) this.set(x, y, z, id, s ^ 8); return;
      case B.CHIME: { const on = this.charge(x, y, z) > 0; if (on !== ((s & 32) !== 0)) { this.set(x, y, z, id, s ^ 32); if (on) this.machines.ring(x, y, z, s & 31); } return; }
      case B.WORKBENCH: { // of those only a bell
        const on = B.stationOf(v) === 'bell' && this.charge(x, y, z) > 0;
        if (B.stationOf(v) === 'bell' && on !== (s >> 2 === B.TOLLED)) { this.set(x, y, z, id, ((on ? B.TOLLED : B.TOLLED - 1) << 2) | (s & 3)); if (on) this.game.sim.posts.ring(x, y, z); }
        return;
      }
      case B.BLAST_KEG: if (this.charge(x, y, z) > 0) this.machines.light(x, y, z); return;
      case B.RAIL: if (meeting(g.get, x, y, z) === 3) layRail(g.get, (a, b, c, w) => g.world.set(a, b, c, w), x, y, z, this.charge(x, y, z) > 0); return;
      case B.DRIVE_RAIL: case B.TRIGGER_RAIL: { const on = this.track(x, y, z, (a, b, c) => this.charge(a, b, c) > 0); if (on !== ((s & 16) !== 0)) this.set(x, y, z, id, s ^ 16); return; }
    }
  }

  /** The moment a part has been waiting for. */
  private act(x: number, y: number, z: number, v: number) {
    const id = v & 255, s = v >> 8, { game: g } = this;
    switch (id) {
      case B.THRUM_TORCH: {
        const off = this.from(x, y, z, footing(s)) > 0;
        if (off === ((s & 8) !== 0)) return;
        if (!off && this.tired(x, y, z)) { this.plan(pos(x, y, z), 160); return; }
        this.set(x, y, z, id, s ^ 8);
        if (off && this.tired(x, y, z, true)) { this.sound('hiss', x, y, z, 0.4); g.fx.smoke(x + 0.5, y + 0.8, z + 0.5, 4); this.plan(pos(x, y, z), 160); }
        return;
      }
      case B.STONE_BUTTON: case B.WOOD_BUTTON: if (s & 8) { this.set(x, y, z, id, s & ~8); this.sound('switchOff', x, y, z, 0.35); } return;
      case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: this.load(x, y, z, id, s); return;
      case B.SENSOR_RAIL: { const on = g.rides.over(x, y, z) !== null; if (!on) this.set(x, y, z, id, s & ~16); else this.schedule(x, y, z, 10); return; }
      case B.REPEATER: {
        if (this.locked(x, y, z, s)) return;
        const fed = this.fed(x, y, z, s);
        if (s & 16) { if (!fed) this.set(x, y, z, id, s & ~16); } else { this.set(x, y, z, id, s | 16); if (!fed) this.schedule(x, y, z, (((s >> 2) & 3) + 1) * 2); }
        return;
      }
      case B.COMPARATOR: { const l = this.weigh(x, y, z, s); if (l !== s >> 4) this.set(x, y, z, id, (s & 15) | (l << 4)); return; }
      case B.LAMP: if (s & 1 && !this.charge(x, y, z)) this.set(x, y, z, id, 0); return;
      case B.WATCHER: if (s & 8) this.set(x, y, z, id, s & 7); else { this.set(x, y, z, id, s | 8); this.schedule(x, y, z, 2); } return;
      case B.DISPENSER: case B.DROPPER: this.machines.fire(x, y, z, v); return;
      case B.PISTON: case B.STICKY_PISTON: this.look(x, y, z, v); return;
    }
  }

  /** Torches that flicker too fast go out for a while. */
  private tired(x: number, y: number, z: number, count = false): boolean {
    const k = pos(x, y, z), l = (this.flicker.get(k) ?? []).filter((t) => t > this.now - 60);
    if (count) l.push(this.now);
    if (l.length) this.flicker.set(k, l); else this.flicker.delete(k);
    return l.length >= 8;
  }
  private fed(x: number, y: number, z: number, s: number): boolean { return this.intake(x, y, z, SIDE_OF[s & 3]! ^ 1) > 0; }
  /** What comes in at the back of a repeater or comparator; dust need not point at it. */
  private intake(x: number, y: number, z: number, d: number): number { const [dx, dy, dz] = SIDES[d]!, v = this.game.get(x + dx, y + dy, z + dz); return Math.max(this.from(x, y, z, d), (v & 255) === B.DUST ? (v >> 8) & 15 : 0); }
  private locked(x: number, y: number, z: number, s: number): boolean {
    const a = SIDE_OF[(s + 1) & 3]!;
    return [a, a ^ 1].some((d) => { const [dx, dy, dz] = SIDES[d]!, v = this.game.get(x + dx, y + dy, z + dz), id = v & 255; return (id === B.REPEATER || id === B.COMPARATOR) && this.weak(v, d ^ 1, x + dx, y + dy, z + dz) > 0; });
  }
  /** What a comparator passes on. */
  private weigh(x: number, y: number, z: number, s: number): number {
    const g = this.game, back = SIDE_OF[s & 3]! ^ 1, [bx, , bz] = SIDES[back]!, behind = this.machines.measure(x + bx, y, z + bz);
    let main = behind;
    if (main < 0) { main = this.intake(x, y, z, back); if (main < 15 && B.CONDUCT[g.get(x + bx, y, z + bz) & 255]) { const far = this.machines.measure(x + bx * 2, y, z + bz * 2); if (far >= 0) main = Math.max(main, far); } }
    let side = 0;
    const a = SIDE_OF[(s + 1) & 3]!;
    for (const d of [a, a ^ 1]) { const [dx, , dz] = SIDES[d]!, v = g.get(x + dx, y, z + dz), id = v & 255; side = Math.max(side, id === B.THRUM_BLOCK ? 15 : id === B.DUST ? (v >> 8) & 15 : this.strong(v, d ^ 1, x + dx, y, z + dz)); }
    return s & 4 ? Math.max(0, main - side) : main >= side ? main : 0;
  }

  /** Follows drive rails both ways from one of them; true as soon as the test holds for any. */
  private track(x: number, y: number, z: number, test: (x: number, y: number, z: number) => boolean): boolean {
    if (test(x, y, z)) return true;
    const { get } = this.game, kind = get(x, y, z) & 255;
    for (const e of [0, 1] as const) {
      let c = { x, y, z }, out: 0 | 1 = e;
      for (let i = 0; i < DRIVE; i++) {
        const n = onwards(get, c.x, c.y, c.z, out);
        if (!n || n.enter < 0 || (get(n.x, n.y, n.z) & 255) !== kind) break;
        if (test(n.x, n.y, n.z)) return true;
        c = n;
        out = n.enter ? 0 : 1;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ weight

  /** Whoever and whatever stands on plates and sensor rails. */
  private press() {
    const { game: g } = this;
    const step = (b: { x: number; y: number; z: number; w: number }, alive: boolean) => {
      const y = Math.floor(b.y + 0.02), r = b.w / 2;
      for (let x = Math.floor(b.x - r); x <= Math.floor(b.x + r); x++) for (let z = Math.floor(b.z - r); z <= Math.floor(b.z + r); z++) { const v = g.get(x, y, z), id = v & 255; if (B.PLATES.has(id) && !(v >> 8) && (alive || id !== B.STONE_PLATE)) this.load(x, y, z, id, 0); }
    };
    for (const p of g.people) if (!p.dead && !p.flying) step(p.body, true);
    for (const m of g.mobs.list) if (!m.dead && !m.spec.flies) step(m.body, true);
    for (const d of g.things.drops) if (d.taken < 0) step(d.m, false);
    for (const r of g.rides.list) {
      step(r.m, false);
      const c = r.rail;
      if (c && (g.get(c.x, c.y, c.z) & 255) === B.SENSOR_RAIL) { const s = g.get(c.x, c.y, c.z) >> 8; if (!(s & 16)) { this.set(c.x, c.y, c.z, B.SENSOR_RAIL, s | 16); this.sound('switchOn', c.x, c.y, c.z, 0.3); this.schedule(c.x, c.y, c.z, 20); } }
    }
  }
  /** Sets a plate to the weight it carries. */
  private load(x: number, y: number, z: number, id: number, s: number) {
    const { game: g } = this, on = (b: { x: number; y: number; z: number; w: number }) => { const r = b.w / 2; return Math.abs(b.y - y) < 0.3 && b.x + r > x + 0.06 && b.x - r < x + 0.94 && b.z + r > z + 0.06 && b.z - r < z + 0.94; };
    let n = 0;
    for (const p of g.people) if (!p.dead && !p.flying && on(p.body)) n++;
    for (const m of g.mobs.list) if (!m.dead && !m.spec.flies && on(m.body)) n++;
    if (id !== B.STONE_PLATE) { for (const d of g.things.drops) if (d.taken < 0 && on(d.m)) n++; for (const r of g.rides.list) if (on(r.m)) n++; }
    const l = !n ? 0 : id === B.COPPER_PLATE ? Math.min(15, n) : id === B.IRON_PLATE ? Math.min(15, Math.ceil(n / 10)) : 15, scale = id === B.COPPER_PLATE || id === B.IRON_PLATE;
    if (l !== s) { this.set(x, y, z, id, l); if (!l !== !s) this.sound(l ? 'switchOn' : 'switchOff', x, y, z, 0.35); }
    if (l) this.schedule(x, y, z, scale ? 10 : 20);
  }

  /** Daylight plates, comparators at crates, hoppers. */
  private attend() {
    const { game: g, now } = this;
    for (const k of this.alert) {
      const slot = k % 61;
      if ((now + slot) % 4) continue;
      const x = unX(k), y = unY(k), z = unZ(k);
      if (!this.ready(x, z)) continue;
      const v = g.get(x, y, z), id = v & 255;
      if (!ALERT.has(id)) { this.alert.delete(k); continue; }
      if (id === B.COMPARATOR) this.look(x, y, z, v);
      else if (id === B.HOPPER) { if ((now + slot) % 8 === 0 && !((v >> 8) & 8)) this.machines.pass(x, y, z, (v >> 8) & 7); }
      else if ((now + slot) % 20 === 0) { const s = v >> 8, l = this.daylight(x, y, z, (s & 16) !== 0); if (l !== (s & 15)) this.set(x, y, z, id, (s & 16) | l); }
    }
  }
  private daylight(x: number, y: number, z: number, dark: boolean): number {
    const { game: g } = this, l = Math.max(0, g.world.lightAt(x, y, z).sky - g.dim);
    return dark ? 15 - l : clamp(Math.round(l * Math.cos((g.day - 0.5) * Math.PI * 1.6)), 0, 15);
  }

  // ------------------------------------------------------------ moving blocks

  /** Keeps a cell busy until something has arrived in it. */
  bring(x: number, y: number, z: number, v: number) { this.moves.set(pos(x, y, z), { v, at: this.now + 2 }); }
  private settleMoves() {
    const done: [number, number][] = [];
    for (const [k, m] of this.moves) if (m.at <= this.now && this.game.world.loaded(unX(k), unZ(k))) done.push([k, m.v]);
    for (const [k] of done) this.moves.delete(k);
    for (const [k, v] of done) { const x = unX(k), y = unY(k), z = unZ(k), is = this.game.get(x, y, z) & 255; if (is === B.MOVING || is === (v & 255)) this.game.world.set(x, y, z, v); this.mark(x, y, z); }
  }

  /** What a click does to a switch or a machine, or null when it does not mind being touched. */
  static flip(v: number): number | null {
    const id = v & 255, s = v >> 8;
    if (id === B.LEVER) return B.voxel(id, s ^ 8);
    if (BUTTONS.has(id)) return s & 8 ? v : B.voxel(id, s | 8);
    if (id === B.REPEATER) return B.voxel(id, (s & ~12) | ((s + 4) & 12));
    if (id === B.COMPARATOR) return B.voxel(id, s ^ 4);
    if (id === B.DAYLIGHT) return B.voxel(id, s ^ 16);
    return null;
  }

  save(): CircuitSave { return { due: [...this.waiting].map(([k, at]) => [k, at - this.now]), moves: [...this.moves].map(([k, m]) => [k, m.v]) }; }
  restore(s: CircuitSave) { for (const [k, d] of s.due) this.plan(k, d); for (const [k, v] of s.moves) this.moves.set(k, { v, at: this.now + 1 }); }
}
